import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./PublicSurveysPage.css";
import surveyBackdrop from "../assets/images/q&a.png";
import surveyFrame from "../assets/frames/frame-q&a.png";
import surveyFrameBack from "../assets/frames/frame-q&aback.webp";
import libraryLogo from "../assets/images/library-logo.png";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";
const CATEGORIES = [
  { id: "community", label: "Komunita", icon: "users", hint: "Členové a společný život" },
  { id: "books", label: "Knihy a postavy", icon: "book", hint: "Příběhy, postavy a světy" },
  { id: "music", label: "Hudba", icon: "music", hint: "Soundtracky a hudební vkus" },
  { id: "design", label: "Design webu", icon: "palette", hint: "Vzhled a funkce webu" },
  { id: "ideas", label: "Tvoje nápady", icon: "bulb", hint: "Nápady a inspirace" },
  { id: "other", label: "Ostatní", icon: "spark", hint: "Další ankety a dotazníky" },
];
const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((item) => [item.id, item.label]));
const token = () => sessionStorage.getItem("userToken");

// Persistent browser respondent identity for surveys that are configured
// to accept anonymous responses. Profile-based responses are still tied to
// the authenticated account on the server.
function surveyRespondentToken() {
  const storageKey = "iu_survey_respondent_id";
  try {
    let value = window.localStorage.getItem(storageKey);
    if (!value) {
      value = (typeof crypto !== "undefined" && crypto.randomUUID)
        ? crypto.randomUUID()
        : `iu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(storageKey, value);
    }
    return value;
  } catch {
    // A session-scoped fallback still allows this submission when local
    // storage is disabled; it remains stable for the current tab.
    try {
      let value = window.sessionStorage.getItem(storageKey);
      if (!value) {
        value = `iu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
        window.sessionStorage.setItem(storageKey, value);
      }
      return value;
    } catch {
      return "";
    }
  }
}

async function api(path, options = {}) {
  const respondentId = surveyRespondentToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      ...(respondentId ? { "X-Survey-Respondent": respondentId } : {}),
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Požadavek selhal (${response.status}).`);
  return data;
}

function CategoryIcon({ name }) {
  const paths = {
    users: <><circle cx="9" cy="8" r="3"/><path d="M3.5 20c.4-3.5 2.2-5.2 5.5-5.2s5.1 1.7 5.5 5.2M16 5.5a3 3 0 0 1 0 5.8M17 15c2.2.4 3.4 2 3.7 4"/></>,
    book: <><path d="M3 5.5c3.4-1.6 6.4-1.2 9 1v14c-2.6-2.2-5.6-2.6-9-1zM21 5.5c-3.4-1.6-6.4-1.2-9 1v14c2.6-2.2 5.6-2.6 9-1z"/></>,
    music: <><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></>,
    palette: <><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3c-.8-.9-.2-2.2 1-2.2H18a3 3 0 0 0 3-3c0-5.2-4-9.5-9-9.5Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="16" cy="9" r="1"/></>,
    bulb: <><path d="M9 18h6M10 21h4M8 14.5a7 7 0 1 1 8 0c-.8.6-1 1.2-1 2H9c0-.8-.2-1.4-1-2Z"/></>,
    spark: <><path d="m12 2 2.1 7.9L22 12l-7.9 2.1L12 22l-2.1-7.9L2 12l7.9-2.1z"/></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name] || paths.spark}</svg>;
}

function getVideoEmbedUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";
    if (host === "youtu.be") videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
    else if (host.endsWith("youtube.com")) {
      videoId = parsed.searchParams.get("v") || parsed.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1] || "";
    }
    if (videoId) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`;
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const vimeoId = parsed.pathname.split("/").filter(Boolean).pop();
      if (vimeoId && /^\d+$/.test(vimeoId)) return `https://player.vimeo.com/video/${vimeoId}?autoplay=1`;
    }
    return url;
  } catch {
    return "";
  }
}

function SurveyMedia({ media, label }) {
  const [opened, setOpened] = useState(false);
  const audioRef = useRef(null);
  const videoRef = useRef(null);
  const src = media.public_url || media.external_url;
  const isImage = media.media_type === "image";
  const isAudio = media.media_type === "audio";
  const isVideo = media.media_type === "video";
  const embedUrl = isVideo && media.source_type === "embed" ? getVideoEmbedUrl(media.external_url) : "";

  useEffect(() => {
    if (!opened) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpened(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [opened]);

  useEffect(() => {
    if (!opened) return;
    const player = isAudio ? audioRef.current : isVideo && !embedUrl ? videoRef.current : null;
    if (player) {
      const playPromise = player.play();
      if (playPromise?.catch) playPromise.catch(() => {});
    }
  }, [opened, isAudio, isVideo, embedUrl]);

  if (!src && !media.external_url) return null;

  if (isImage) return (
    <>
      <div className="public-survey-media-preview public-survey-image-preview">
        <img className="public-survey-media-thumb" src={src} alt={media.title || label} loading="lazy" />
        <button type="button" className="public-survey-media-button" onClick={() => setOpened(true)} aria-label={`Zvětšit obrázek: ${media.title || label}`}>
          <span className="public-survey-media-button-label"><span aria-hidden="true">⌕</span> Zvětšit obrázek</span>
        </button>
      </div>
      {opened && (
        <div className="public-survey-media-lightbox" role="dialog" aria-modal="true" aria-label="Náhled obrázku" onClick={() => setOpened(false)}>
          <button type="button" className="public-survey-media-close" onClick={() => setOpened(false)} aria-label="Zavřít náhled">×</button>
          <img src={src} alt={media.title || label} onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </>
  );

  if (isAudio) return (
    <div className="public-survey-media-player-wrap">
      <div className="public-survey-media-preview public-survey-audio-preview">
        <audio controls preload="none" src={src} aria-label={media.title || `Hudba – ${label}`} />
        <button type="button" className="public-survey-media-button" onClick={() => setOpened(true)}>
          <span className="public-survey-media-symbol" aria-hidden="true">♫</span>
          <span className="public-survey-media-button-label">Otevřít přehrávač</span>
        </button>
      </div>
      {opened && (
        <div className="public-survey-media-lightbox" role="dialog" aria-modal="true" aria-label="Přehrávač hudby" onClick={() => { audioRef.current?.pause(); setOpened(false); }}>
          <div className="public-survey-media-modal-player" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="public-survey-media-close" onClick={() => { audioRef.current?.pause(); setOpened(false); }} aria-label="Zavřít přehrávač">×</button>
            <p>{media.title || `Hudba – ${label}`}</p>
            <audio ref={audioRef} controls autoPlay preload="none" src={src} />
          </div>
        </div>
      )}
    </div>
  );

  if (isVideo) return (
    <div className="public-survey-media-player-wrap">
      <div className="public-survey-media-preview public-survey-video-preview">
        {embedUrl ? (
          <iframe src={getVideoEmbedUrl(media.external_url).replace(/([?&])autoplay=1/, "$1autoplay=0")} title={media.title || `Video – ${label}`} allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
        ) : (
          <video controls playsInline preload="metadata" src={src} />
        )}
        <button type="button" className="public-survey-media-button" onClick={() => setOpened(true)}>
          <span className="public-survey-media-symbol" aria-hidden="true">▶</span>
          <span className="public-survey-media-button-label">Otevřít video</span>
        </button>
      </div>
      {opened && (
        <div className="public-survey-media-lightbox" role="dialog" aria-modal="true" aria-label="Přehrávač videa" onClick={() => { videoRef.current?.pause(); setOpened(false); }}>
          <div className="public-survey-video-player public-survey-media-modal-player" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="public-survey-media-close" onClick={() => { videoRef.current?.pause(); setOpened(false); }} aria-label="Zavřít video">×</button>
            {embedUrl ? (
              <iframe src={embedUrl} title={media.title || `Video – ${label}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
            ) : (
              <video ref={videoRef} controls autoPlay playsInline preload="metadata" src={src} />
            )}
          </div>
        </div>
      )}
    </div>
  );

  return null;
}

function QuestionField({ question, value, onChange }) {
  const options = (question.options || []).filter((option) => option.is_active);
  const mediaFor = (optionId) => (question.media || []).filter((media) => Number(media.option_id) === Number(optionId));
  const setOption = (id, multiple) => {
    if (multiple) {
      const current = Array.isArray(value?.option_ids) ? value.option_ids : [];
      onChange({ option_ids: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] });
    } else onChange({ option_id: id });
  };
  if (["single", "multiple", "media_choice"].includes(question.question_type)) return <div className="public-survey-options">
    {options.map((option) => (
      <div className="public-survey-option-wrap" key={option.id}>
        <label className={`public-survey-option ${(value?.option_ids || [value?.option_id]).includes(option.id) ? "selected" : ""}`}>
          <input type={question.question_type === "multiple" ? "checkbox" : "radio"} name={`question-${question.id}`} checked={question.question_type === "multiple" ? (value?.option_ids || []).includes(option.id) : Number(value?.option_id) === Number(option.id)} onChange={() => setOption(option.id, question.question_type === "multiple")} />
          <span className="public-survey-option-mark"/>
          <span className="public-survey-option-copy"><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
        </label>
        {mediaFor(option.id).length > 0 && (
          <div className="public-survey-option-media">
            {mediaFor(option.id).map((media) => <SurveyMedia key={media.id} media={media} label={option.label} />)}
          </div>
        )}
      </div>
    ))}
  </div>;
  if (question.question_type === "yesno") return <div className="public-survey-yesno"><button type="button" className={value?.value === true ? "selected" : ""} onClick={() => onChange({ value: true })}>Ano</button><button type="button" className={value?.value === false ? "selected" : ""} onClick={() => onChange({ value: false })}>Ne</button></div>;
  if (question.question_type === "rating") return <div className="public-survey-stars" aria-label="Hodnocení">{[1,2,3,4,5].map((n) => <button type="button" key={n} className={Number(value?.value) >= n ? "selected" : ""} onClick={() => onChange({ value: n })} aria-label={`${n} z 5`}>★</button>)}</div>;
  if (question.question_type === "scale") { const min = Number(question.settings?.min ?? 1); const max = Number(question.settings?.max ?? 10); return <div className="public-survey-scale"><input type="range" min={min} max={max} value={value?.value ?? min} onChange={(e) => onChange({ value: Number(e.target.value) })}/><span>{value?.value ?? min} / {max}</span></div>; }
  if (question.question_type === "short") return <input className="public-survey-text-input" maxLength={1000} value={value?.value || ""} onChange={(e) => onChange({ value: e.target.value })} placeholder="Tvoje odpověď…"/>;
  return <textarea className="public-survey-text-input" rows={4} maxLength={20000} value={value?.value || ""} onChange={(e) => onChange({ value: e.target.value })} placeholder="Napiš svou odpověď…"/>;
}
export default function PublicSurveysPage() {
  const [surveys, setSurveys] = useState([]);
  const [selected, setSelected] = useState(null);
  const [activeCategory, setActiveCategory] = useState("community");
  const [expanded, setExpanded] = useState("community");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [answers, setAnswers] = useState({});
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [publicResults, setPublicResults] = useState(null);
  const [resultsPage, setResultsPage] = useState(0);
  const [showResults, setShowResults] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await api("/surveys");
      const list = Array.isArray(data.surveys) ? data.surveys : [];
      setSurveys(list);
      if (list.length && !selected) {
        const newest = [...list].sort((a,b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];
        setActiveCategory(newest.category || "community"); setExpanded(newest.category || "community");
        await loadDetail(newest.id);
      }
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, []); // Initial load only; detail selection is managed separately.

  const loadDetail = async (id) => {
    setDetailLoading(true); setError(""); setSuccess(false); setAnswers({}); setStep(0); setPublicResults(null); setResultsPage(0); setShowResults(false);
    try {
      const data = await api(`/surveys/${id}`);
      setSelected(data.survey);
      if (data.survey.results_visibility === "public" || (data.survey.results_visibility === "after_close" && data.survey.status === "closed")) {
        try { const resultData = await api(`/surveys/${id}/results`); setPublicResults(resultData.results || null); } catch { setPublicResults(null); }
      }
    }
    catch (err) { setSelected(null); setError(err.message); }
    finally { setDetailLoading(false); }
  };
  useEffect(() => { loadList(); }, []);

  const visibleSurveys = useMemo(() => {
    const list = surveys.filter((item) => item.category === activeCategory && `${item.title} ${item.description || ""}`.toLocaleLowerCase("cs").includes(query.toLocaleLowerCase("cs")));
    return list.sort((a,b) => sort === "alpha" ? a.title.localeCompare(b.title,"cs") : new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [surveys, activeCategory, query, sort]);
  const questions = selected?.questions || [];
  const pageSize = 2;
  const pageQuestions = questions.slice(step * pageSize, (step + 1) * pageSize);
  const pageCount = Math.max(1, Math.ceil(questions.length / pageSize));

  const isQuestionAnswered = (question) => {
    const answer = answers[question.id] || {};
    switch (question.question_type) {
      case "single":
      case "media_choice": return answer.option_id !== undefined && answer.option_id !== null && answer.option_id !== "";
      case "multiple": return Array.isArray(answer.option_ids) && answer.option_ids.length > 0;
      case "yesno": return typeof answer.value === "boolean";
      case "rating": return Number.isInteger(Number(answer.value)) && Number(answer.value) >= 1 && Number(answer.value) <= 5 && answer.value !== undefined;
      case "scale": return true; // The visible slider starts at its configured minimum.
      case "short":
      case "long": return typeof answer.value === "string" && answer.value.trim().length > 0;
      default: return false;
    }
  };

  const validateQuestions = (items) => {
    const missing = items.find((question) => question.is_required && !isQuestionAnswered(question));
    if (missing) {
      setError(`Vyplň povinnou otázku: ${missing.title}`);
      return false;
    }
    setError("");
    return true;
  };

  const goNext = () => {
    if (!validateQuestions(pageQuestions)) return;
    setStep((current) => Math.min(current + 1, pageCount - 1));
  };

  const submit = async () => {
    const missingIndex = questions.findIndex((question) => question.is_required && !isQuestionAnswered(question));
    if (missingIndex !== -1) {
      setStep(Math.floor(missingIndex / pageSize));
      setError(`Vyplň povinnou otázku: ${questions[missingIndex].title}`);
      return;
    }
    setSubmitting(true); setError("");
    try {
      const payload = questions.map((question) => {
        const answer = { ...(answers[question.id] || {}) };
        if (question.question_type === "scale" && answer.value === undefined) {
          answer.value = Number(question.settings?.min ?? 1);
        }
        return { question_id: question.id, ...answer };
      });
      await api(`/surveys/${selected.id}/responses`, { method: "POST", body: JSON.stringify({ answers: payload }) });
      setSuccess(true);
      setShowResults(false);
      setResultsPage(0);
      if (selected.results_visibility === "public" || (selected.results_visibility === "after_close" && selected.status === "closed")) {
        try { const resultData = await api(`/surveys/${selected.id}/results`); setPublicResults(resultData.results || null); } catch { setPublicResults(null); }
      } else {
        setPublicResults(null);
      }
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  };

  const renderPublicResults = () => publicResults ? (
    <section className="public-surveys-results">
      <div className="public-surveys-results-heading"><span>✧</span><div><h3>Výsledky dotazníku</h3><p>{publicResults.response_count} odeslaných odpovědí</p></div></div>
      {publicResults.questions?.length > 0 ? <>
        <div className="public-surveys-results-counter">OTÁZKA {resultsPage + 1} / {publicResults.questions.length}</div>
        <div className="public-surveys-results-viewport">
          {(() => {
            const question = publicResults.questions[Math.min(resultsPage, publicResults.questions.length - 1)];
            return <article className="public-surveys-result-question" key={question.id}>
              <h4>{question.title}</h4>
              {question.options?.length > 0 && <div className="public-surveys-result-options">{question.options.map((option) => <div className="public-surveys-result-option" key={option.id}><div><span>{option.label}</span><b>{option.count} · {publicResults.response_count ? Math.round(option.count / publicResults.response_count * 100) : 0}%</b></div><div className="public-surveys-result-bar"><i style={{ width: `${publicResults.response_count ? option.count / publicResults.response_count * 100 : 0}%` }} /></div></div>)}</div>}
              {question.question_type === "yesno" && <p>Ano: {question.boolean_counts.yes} · Ne: {question.boolean_counts.no}</p>}
              {question.number_answers?.length > 0 && <p>Průměr: <b>{question.average.toLocaleString("cs-CZ", { maximumFractionDigits: 2 })}</b></p>}
              {question.text_answers?.length > 0 && <ul>{question.text_answers.map((answer, i) => <li key={i}>{answer}</li>)}</ul>}
            </article>;
          })()}
        </div>
        <div className="public-surveys-results-navigation">
          <button type="button" className="secondary" disabled={resultsPage === 0} onClick={() => setResultsPage((page) => Math.max(0, page - 1))}>← Předchozí</button>
          <button type="button" disabled={resultsPage >= publicResults.questions.length - 1} onClick={() => setResultsPage((page) => Math.min(publicResults.questions.length - 1, page + 1))}>Další →</button>
        </div>
      </> : <p className="public-surveys-results-empty">Zatím nejsou k dispozici žádné výsledky.</p>}
    </section>
  ) : null;

  return <main className="public-surveys-page" style={{ "--survey-backdrop": `url("${surveyBackdrop}")`, "--survey-frame": `url("${surveyFrame}")`, "--survey-frame-back": `url("${surveyFrameBack}")` }}>
    <div className="public-surveys-atmosphere" aria-hidden="true" />
    <img className="public-surveys-page-logo" src={libraryLogo} alt="" aria-hidden="true" />
    <header className="public-surveys-top">
      <Link to="/community">← ZPĚT DO KOMUNITY</Link>
      <span>IN EVERY UNIVERSE · KOMUNITA</span>
    </header>
    <div className="public-surveys-layout">
      <aside className="public-surveys-sidebar">
        <div className="public-surveys-sidebar-heading"><span>✧</span><div><h1>Dotazníky</h1></div></div>
        <label className="public-surveys-search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat dotazník…"/></label>
        <label className="public-surveys-sort"><span>Řadit podle</span><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="newest">Nejnovější</option><option value="alpha">Abecedně</option></select></label>
        <div className="public-surveys-categories">{CATEGORIES.map((category) => {
          const count = surveys.filter((item) => item.category === category.id).length;
          return <section className={`public-surveys-category ${activeCategory === category.id ? "active" : ""} ${expanded === category.id ? "expanded" : ""}`} key={category.id}>
            <button type="button" className="public-surveys-category-head" onClick={() => { setActiveCategory(category.id); setExpanded(expanded === category.id ? "" : category.id); }}><span className="public-surveys-category-icon"><CategoryIcon name={category.icon}/></span><span className="public-surveys-category-copy"><strong>{category.label}</strong><small>{category.hint}</small></span><span className="public-surveys-category-count">{count}</span><span className="public-surveys-chevron">⌄</span></button>
            {expanded === category.id && <div className="public-surveys-category-items">{visibleSurveys.map((item) => <button type="button" key={item.id} className={`public-surveys-list-item ${selected?.id === item.id ? "selected" : ""}`} onClick={() => loadDetail(item.id)}><span className="public-surveys-list-dot"/><span>{item.title}</span><small>{item.type === "poll" ? "Anketa" : "Dotazník"}</small></button>)}{!visibleSurveys.length && <p className="public-surveys-empty-list">{loading ? "Načítáme…" : "V této rubrice zatím nic není."}</p>}</div>}
          </section>;
        })}</div>
        <div className="public-surveys-sidebar-foot">✦ Děkujeme, že jsi součástí ✦</div>
      </aside>

      <section className="public-surveys-stage">
        <img className="public-surveys-frame-back" src={surveyFrameBack} alt="" aria-hidden="true"/>
        <div className="public-surveys-frame-wrap"><div className="public-surveys-frame"/>
          <div className="public-surveys-form-panel">
            {detailLoading ? <div className="public-surveys-state">Načítáme dotazník…</div> : success ? <div className="public-surveys-success"><span>✧</span><h2>Děkujeme!</h2><p className="public-surveys-confirmation">Odpověď byla úspěšně uložena. Co si myslí ostatní, zůstává prozatím malým vesmírným tajemstvím.</p><p className="public-surveys-voice">Vesmír si už vyslechl tvůj hlas.</p>
              {publicResults && <button type="button" className="public-surveys-results-toggle" onClick={() => { setShowResults((visible) => !visible); setResultsPage(0); }}>{showResults ? "Skrýt výsledky" : "Výsledky"}</button>}
              {showResults && renderPublicResults()}
              <button type="button" onClick={() => { setSuccess(false); setSelected(null); setAnswers({}); setStep(0); setPublicResults(null); setShowResults(false); }}>Zpět k dotazníkům</button></div> : selected?.already_responded ? <div className="public-surveys-state public-surveys-already-responded"><h2>{selected.title}</h2><p className="public-surveys-voice">Vesmír si už vyslechl tvůj hlas.</p>{publicResults && <><button type="button" className="public-surveys-results-toggle" onClick={() => { setShowResults((visible) => !visible); setResultsPage(0); }}>{showResults ? "Skrýt výsledky" : "Výsledky"}</button>{showResults && renderPublicResults()}</>}</div> : selected?.status === "closed" ? <div className="public-surveys-state"><span>✧</span><h2>Dotazník je uzavřený</h2><p>Odpovědi už není možné odesílat. Níže najdeš zveřejněné výsledky, pokud jsou dostupné.</p></div> : selected ? <>
              <div className="public-surveys-form-kicker">{selected.type === "poll" ? "KOMUNITNÍ ANKETA" : "KOMUNITNÍ DOTAZNÍK"} · {CATEGORY_LABELS[selected.category] || "Komunita"}</div>
              <h2>{selected.title}</h2><p className="public-surveys-description">{selected.description}</p>
              <div className="public-surveys-progress"><span>ČÁST {step + 1} / {pageCount}</span><div><i style={{ width: `${((step + 1) / pageCount) * 100}%` }}/></div></div>
              <div className="public-surveys-question-list">{pageQuestions.map((question, index) => <article className="public-surveys-question" key={question.id}><div className="public-surveys-question-number">{step * pageSize + index + 1}</div><div className="public-surveys-question-content"><h3>{question.title}{question.is_required && <sup>*</sup>}</h3>{question.description && <p>{question.description}</p>}<QuestionField question={question} value={answers[question.id]} onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: { ...(current[question.id] || {}), ...value } }))}/></div></article>)}</div>
              {error && <p className="public-surveys-error">{error}</p>}
              <div className="public-surveys-actions">{step > 0 && <button type="button" className="secondary" onClick={() => setStep((v) => v - 1)}>← Zpět</button>}{step < pageCount - 1 ? <button type="button" onClick={goNext}>Další →</button> : <button type="button" disabled={submitting} onClick={submit}>{submitting ? "Odesílám…" : "Odeslat odpovědi →"}</button>}</div>
            </> : <div className="public-surveys-state"><span>✧</span><h2>{loading ? "Načítáme dotazníky…" : "Vyber si svůj dotazník"}</h2><p>{error || "Zvol rubriku vlevo a otevři anketu, která tě zajímá."}</p></div>}

          </div>
        </div>
      </section>
    </div>
  </main>;
}
