import { useCallback, useEffect, useMemo, useState } from "react";
import "./SurveysAdminPage.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

const QUESTION_TYPES = [
  ["single", "Jedna možnost"],
  ["multiple", "Více možností"],
  ["short", "Krátký text"],
  ["long", "Dlouhý text"],
  ["rating", "Hvězdičkové hodnocení"],
  ["scale", "Číselná škála"],
  ["yesno", "Ano / Ne"],
  ["media_choice", "Výběr obrázku, videa nebo zvuku"],
];
const CHOICE_TYPES = new Set(["single", "multiple", "media_choice"]);
const STATUS_LABELS = { draft: "Koncept", scheduled: "Naplánováno", active: "Aktivní", closed: "Uzavřeno", archived: "Archivováno" };
const TYPE_LABELS = { survey: "Dotazník", poll: "Anketa" };

const token = () => sessionStorage.getItem("userToken");

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...(token() ? { Authorization: `Bearer ${token()}` } : {}), "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Požadavek selhal (${response.status}).`);
  return data;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("cs-CZ", { dateStyle: "medium", timeStyle: "short" });
}

const blankSurvey = () => ({
  title: "", description: "", category: "community", type: "survey", access_type: "everyone",
  identity_mode: "anonymous", results_visibility: "admin", allow_multiple_responses: false,
  starts_at: "", ends_at: "",
});

export default function SurveysAdminPage() {
  const [surveys, setSurveys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [mode, setMode] = useState("list");
  const [surveyForm, setSurveyForm] = useState(blankSurvey);
  const [questionForm, setQuestionForm] = useState({ title: "", description: "", question_type: "single", is_required: false, optionsText: "Možnost 1\nMožnost 2" });
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [optionDrafts, setOptionDrafts] = useState({});
  const [results, setResults] = useState(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [resultsView, setResultsView] = useState("summary");

  const selectedQuestions = useMemo(() => detail?.questions || [], [detail]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("/admin/surveys");
      setSurveys(Array.isArray(data.surveys) ? data.surveys : []);
    } catch (err) {
      setError(err.message || "Dotazníky se nepodařilo načíst.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id) => {
    setBusy(true);
    setError("");
    try {
      const data = await api(`/admin/surveys/${id}`);
      setDetail(data.survey);
      setResults(null); setResultsOpen(false);
      setSelectedId(id);
      setMode("detail");
    } catch (err) {
      setError(err.message || "Detail dotazníku se nepodařilo načíst.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  function startCreate() {
    setSurveyForm(blankSurvey());
    setSelectedId(null);
    setDetail(null);
    setMode("create");
    setError("");
    setNotice("");
  }

  function startEditSurvey() {
    if (!detail) return;
    setSurveyForm({
      title: detail.title || "", description: detail.description || "", category: detail.category || "community", type: detail.type || "survey",
      access_type: detail.access_type || "everyone", identity_mode: detail.identity_mode || "anonymous",
      results_visibility: detail.results_visibility || "admin", allow_multiple_responses: Boolean(detail.allow_multiple_responses),
      starts_at: detail.starts_at ? new Date(detail.starts_at).toISOString().slice(0, 16) : "",
      ends_at: detail.ends_at ? new Date(detail.ends_at).toISOString().slice(0, 16) : "",
    });
    setMode("edit");
    setError("");
    setNotice("");
  }

  async function loadResults() {
    if (!detail) return;
    setBusy(true); setError("");
    try {
      const data = await api(`/admin/surveys/${detail.id}/results`);
      setResults(data.results || null);
      setResultsView("summary");
      setResultsOpen(true);
    } catch (err) { setError(err.message || "Odpovědi se nepodařilo načíst."); }
    finally { setBusy(false); }
  }

  async function saveSurvey(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    const payload = {
      ...surveyForm,
      starts_at: surveyForm.starts_at ? new Date(surveyForm.starts_at).toISOString() : null,
      ends_at: surveyForm.ends_at ? new Date(surveyForm.ends_at).toISOString() : null,
    };
    try {
      if (mode === "create") {
        const data = await api("/admin/surveys", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Dotazník byl vytvořen. Teď můžeš přidat otázky.");
        await loadList();
        await loadDetail(data.survey.id);
      } else {
        await api(`/admin/surveys/${selectedId}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Nastavení dotazníku bylo uloženo.");
        await loadDetail(selectedId);
        await loadList();
      }
    } catch (err) {
      setError(err.message || "Dotazník se nepodařilo uložit.");
    } finally { setBusy(false); }
  }

  async function addQuestion(event) {
    event.preventDefault();
    if (!detail) return;
    const options = CHOICE_TYPES.has(questionForm.question_type)
      ? questionForm.optionsText.split("\n").map((label) => label.trim()).filter(Boolean).map((label, index) => ({ label, sort_order: index }))
      : [];
    if (CHOICE_TYPES.has(questionForm.question_type) && options.length < 2) {
      setError("Výběrová otázka potřebuje alespoň dvě možnosti."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/surveys/${detail.id}/questions`, {
        method: "POST",
        body: JSON.stringify({
          title: questionForm.title, description: questionForm.description,
          question_type: questionForm.question_type, is_required: questionForm.is_required,
          sort_order: selectedQuestions.length, options,
        }),
      });
      setQuestionForm({ title: "", description: "", question_type: "single", is_required: false, optionsText: "Možnost 1\nMožnost 2" });
      setNotice("Otázka byla přidána.");
      await loadDetail(detail.id);
      await loadList();
    } catch (err) { setError(err.message || "Otázku se nepodařilo přidat."); }
    finally { setBusy(false); }
  }

  async function saveQuestion(question) {
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/surveys/${detail.id}/questions/${question.id}`, {
        method: "PATCH", body: JSON.stringify({ title: question.title, description: question.description, is_required: question.is_required, sort_order: question.sort_order }),
      });
      setEditingQuestion(null); setNotice("Otázka byla uložena."); await loadDetail(detail.id);
    } catch (err) { setError(err.message || "Otázku se nepodařilo uložit."); }
    finally { setBusy(false); }
  }

  async function addOption(questionId, label) {
    if (!label.trim()) return;
    const question = selectedQuestions.find((item) => item.id === questionId);
    setBusy(true); setError("");
    try {
      await api(`/admin/surveys/${detail.id}/questions/${questionId}/options`, {
        method: "POST", body: JSON.stringify({ label: label.trim(), sort_order: question?.options?.length || 0 }),
      });
      await loadDetail(detail.id); setNotice("Možnost byla přidána.");
    } catch (err) { setError(err.message || "Možnost se nepodařilo přidat."); }
    finally { setBusy(false); }
  }

  async function updateOption(option) {
    const label = window.prompt("Upravit znění možnosti odpovědi:", option.label || "");
    if (label === null || !label.trim() || label.trim() === option.label) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/surveys/${detail.id}/questions/${option.question_id}/options/${option.id}`, {
        method: "PATCH",
        body: JSON.stringify({ label: label.trim(), description: option.description || "", sort_order: option.sort_order || 0, settings: option.settings || {} }),
      });
      await loadDetail(detail.id); setNotice("Možnost odpovědi byla upravena.");
    } catch (err) { setError(err.message || "Možnost se nepodařilo upravit."); }
    finally { setBusy(false); }
  }

  async function removeOption(option) {
    if (!window.confirm("Odebrat tuto možnost odpovědi? Pokud už na ni někdo odpověděl, zůstane zachovaná v historii a pouze se skryje.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/surveys/${detail.id}/questions/${option.question_id}/options/${option.id}`, { method: "DELETE" });
      await loadDetail(detail.id); setNotice("Možnost odpovědi byla odebrána.");
    } catch (err) { setError(err.message || "Možnost se nepodařilo odebrat."); }
    finally { setBusy(false); }
  }

  async function uploadOptionMedia(option, file) {
    if (!file) return;
    const mediaType = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "";
    if (!mediaType) { setError("Vyber obrázek, video nebo zvukový soubor."); return; }
    if (file.size > 50 * 1024 * 1024) { setError("Soubor může mít maximálně 50 MB."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("media_type", mediaType);
      const uploadResponse = await fetch(`${API_BASE}/admin/surveys/media/upload`, {
        method: "POST",
        headers: token() ? { Authorization: `Bearer ${token()}` } : {},
        body: formData,
      });
      const uploaded = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok) {
        throw new Error(uploaded.message || `Soubor se nepodařilo nahrát (${uploadResponse.status}).`);
      }
      await api("/admin/surveys/media", {
        method: "POST", body: JSON.stringify({
          option_id: option.id, placement: "option", media_type: mediaType,
          source_type: "upload", storage_key: uploaded.storage_key, title: file.name,
          mime_type: file.type, file_size: uploaded.file_size || file.size,
        }),
      });
      setNotice("Médium bylo nahráno a připojeno k možnosti odpovědi.");
      await loadDetail(detail.id);
    } catch (err) { setError(err.message || "Médium se nepodařilo nahrát."); }
    finally { setBusy(false); }
  }

  async function addExternalMedia(option, url, selectedType = "image") {
    const trimmed = url.trim();
    if (!trimmed) return;
    let parsed;
    try { parsed = new URL(trimmed); } catch { setError("Zadej platnou URL adresu."); return; }
    if (!["http:", "https:"].includes(parsed.protocol)) { setError("Povolené jsou pouze adresy HTTP a HTTPS."); return; }
    const youtube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(parsed.hostname);
    const mediaType = youtube ? "video" : selectedType;
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/admin/surveys/media", {
        method: "POST", body: JSON.stringify({
          option_id: option.id, placement: "option",
          media_type: mediaType, source_type: youtube ? "embed" : "external_url",
          external_url: trimmed, title: trimmed,
        }),
      });
      setNotice("Externí médium bylo připojeno.");
      await loadDetail(detail.id);
    } catch (err) { setError(err.message || "Externí médium se nepodařilo připojit."); }
    finally { setBusy(false); }
  }

  async function removeMedia(mediaId) {
    if (!window.confirm("Odebrat toto médium z možnosti odpovědi?")) return;
    setBusy(true); setError("");
    try {
      await api(`/admin/surveys/media/${mediaId}`, { method: "DELETE" });
      await loadDetail(detail.id); setNotice("Médium bylo odebráno.");
    } catch (err) { setError(err.message || "Médium se nepodařilo odebrat."); }
    finally { setBusy(false); }
  }

  async function runAction(action, successMessage) {
    if (!detail) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/surveys/${detail.id}/${action}`, { method: "POST", body: "{}" });
      setNotice(successMessage); await loadDetail(detail.id); await loadList();
    } catch (err) { setError(err.message || "Akci se nepodařilo dokončit."); }
    finally { setBusy(false); }
  }

  async function archiveSurvey() {
    if (!detail || !window.confirm("Opravdu chceš dotazník archivovat? Historické odpovědi zůstanou zachované.")) return;
    setBusy(true); setError("");
    try {
      await api(`/admin/surveys/${detail.id}`, { method: "DELETE" });
      setNotice("Dotazník byl archivován."); setDetail(null); setSelectedId(null); setMode("list"); await loadList();
    } catch (err) { setError(err.message || "Archivaci se nepodařilo dokončit."); }
    finally { setBusy(false); }
  }

  function backToList() {
    setMode("list"); setDetail(null); setSelectedId(null); setEditingQuestion(null); setError(""); setNotice(""); loadList();
  }

  return (
    <div className="iu-surveys-admin">
      <div className="iu-surveys-toolbar">
        <div><p className="iu-surveys-eyebrow">REDAKČNÍ SYSTÉM · KOMUNITA</p><h3>Dotazníky a ankety</h3><p className="iu-surveys-subtitle">Vytvářej otázky, nastav pravidla vyplňování a spravuj hlasování.</p></div>
        {mode === "list" && <button className="iu-surveys-primary" onClick={startCreate}>＋ Nový dotazník</button>}
        {mode !== "list" && <button className="iu-surveys-secondary" onClick={backToList}>← Zpět na přehled</button>}
      </div>

      {error && <div className="iu-surveys-alert error" role="alert">{error}</div>}
      {notice && <div className="iu-surveys-alert success" role="status">{notice}</div>}

      {mode === "list" && <>
        <div className="iu-surveys-summary"><div><strong>{surveys.length}</strong><span>Celkem</span></div><div><strong>{surveys.filter((item) => item.status === "active").length}</strong><span>Aktivní</span></div><div><strong>{surveys.reduce((sum, item) => sum + Number(item.response_count || 0), 0)}</strong><span>Odeslané odpovědi</span></div></div>
        {loading ? <div className="iu-surveys-empty">Načítám dotazníky…</div> : surveys.length === 0 ? <div className="iu-surveys-empty"><span>☷</span><h4>Zatím tu nic není</h4><p>Vytvoř první dotazník nebo anketu. Otázky a nastavení můžeš doplnit následně.</p><button className="iu-surveys-primary" onClick={startCreate}>Vytvořit první dotazník</button></div> : <div className="iu-surveys-list">{surveys.map((item) => <button className="iu-survey-row" key={item.id} onClick={() => loadDetail(item.id)}><span className="iu-survey-row-icon">{item.type === "poll" ? "◉" : "☷"}</span><span className="iu-survey-row-main"><strong>{item.title}</strong><small>{TYPE_LABELS[item.type] || "Dotazník"} · {Number(item.question_count || 0)} otázek · {Number(item.response_count || 0)} odpovědí</small><small>Upraveno {formatDate(item.updated_at)}</small></span><span className={`iu-survey-status ${item.status}`}>{STATUS_LABELS[item.status] || item.status}</span><span className="iu-survey-open">Otevřít →</span></button>)}</div>}
      </>}

      {(mode === "create" || mode === "edit") && <form className="iu-surveys-form" onSubmit={saveSurvey}>
        <h4>{mode === "create" ? "Nový dotazník" : "Nastavení dotazníku"}</h4>
        <label>Název<input required maxLength={240} value={surveyForm.title} onChange={(e) => setSurveyForm({ ...surveyForm, title: e.target.value })} placeholder="Například Hlasování o další knize" /></label>
        <label>Popis<textarea rows="3" value={surveyForm.description} onChange={(e) => setSurveyForm({ ...surveyForm, description: e.target.value })} placeholder="Krátce vysvětli, čeho se dotazník týká…" /></label>
        <div className="iu-surveys-fields">
          <label>Rubrika<select value={surveyForm.category} onChange={(e) => setSurveyForm({ ...surveyForm, category: e.target.value })}><option value="community">Komunita</option><option value="books">Knihy a postavy</option><option value="music">Hudba</option><option value="design">Design webu</option><option value="ideas">Nápady</option><option value="other">Ostatní</option></select></label>
          <label>Typ<select value={surveyForm.type} onChange={(e) => setSurveyForm({ ...surveyForm, type: e.target.value })}><option value="survey">Dotazník</option><option value="poll">Anketa</option></select></label>
          <label>Kdo může vyplnit<select value={surveyForm.access_type} onChange={(e) => setSurveyForm({ ...surveyForm, access_type: e.target.value })}><option value="everyone">Všichni návštěvníci</option><option value="logged_in">Pouze přihlášení</option><option value="beta_testers">Pouze beta testeři</option></select></label>
          <label>Identita odpovědi<select value={surveyForm.identity_mode} onChange={(e) => setSurveyForm({ ...surveyForm, identity_mode: e.target.value })}><option value="anonymous">Anonymní</option><option value="profile">Propojená s profilem</option></select></label>
          <label>Viditelnost výsledků<select value={surveyForm.results_visibility} onChange={(e) => setSurveyForm({ ...surveyForm, results_visibility: e.target.value })}><option value="admin">Pouze administrátor</option><option value="public">Veřejně</option><option value="after_close">Veřejně po uzavření</option></select></label>
          <label>Začátek (volitelné)<input type="datetime-local" value={surveyForm.starts_at} onChange={(e) => setSurveyForm({ ...surveyForm, starts_at: e.target.value })} /></label>
          <label>Konec (volitelné)<input type="datetime-local" value={surveyForm.ends_at} onChange={(e) => setSurveyForm({ ...surveyForm, ends_at: e.target.value })} /></label>
        </div>
        <label className="iu-surveys-check"><input type="checkbox" checked={surveyForm.allow_multiple_responses} onChange={(e) => setSurveyForm({ ...surveyForm, allow_multiple_responses: e.target.checked })} /> Povolit opakované vyplnění</label>
        <div className="iu-surveys-form-actions"><button className="iu-surveys-primary" disabled={busy}>{busy ? "Ukládám…" : "Uložit nastavení"}</button><button type="button" className="iu-surveys-secondary" onClick={() => mode === "edit" ? loadDetail(selectedId) : backToList()}>Zrušit</button></div>
      </form>}

      {mode === "detail" && detail && <div className="iu-survey-detail">
        <div className="iu-survey-detail-head"><div><span className={`iu-survey-status ${detail.status}`}>{STATUS_LABELS[detail.status] || detail.status}</span><h4>{detail.title}</h4><p>{detail.description || "Bez popisu"}</p><small>{TYPE_LABELS[detail.type] || "Dotazník"} · {Number(detail.response_count || 0)} odeslaných odpovědí · {formatDate(detail.updated_at)}</small></div><div className="iu-survey-actions"><button className="iu-surveys-secondary" disabled={busy || Number(detail.response_count || 0) === 0} onClick={loadResults}>Zobrazit odpovědi ({Number(detail.response_count || 0)})</button><button className="iu-surveys-secondary" onClick={startEditSurvey}>Upravit nastavení</button>{detail.status === "draft" || detail.status === "scheduled" ? <button className="iu-surveys-primary" disabled={busy || selectedQuestions.filter((q) => q.is_active).length === 0} onClick={() => runAction("publish", "Dotazník byl publikován nebo naplánován.")}>Publikovat</button> : null}{detail.status === "active" && <button className="iu-surveys-secondary" disabled={busy} onClick={() => runAction("close", "Dotazník byl uzavřen.")}>Uzavřít</button>}{detail.status !== "archived" && <button className="iu-surveys-danger" disabled={busy} onClick={archiveSurvey}>Archivovat</button>}</div></div>
        <div className="iu-survey-config"><span>Přístup: <b>{detail.access_type === "beta_testers" ? "Pouze beta testeři" : detail.access_type === "logged_in" ? "Pouze přihlášení" : "Všichni"}</b></span><span>Identita: <b>{detail.identity_mode === "profile" ? "Profilová" : "Anonymní"}</b></span><span>Výsledky: <b>{{ admin: "Pouze admin", public: "Veřejné", after_close: "Po uzavření" }[detail.results_visibility]}</b></span></div>
        <div className="iu-survey-section-heading"><h5>Otázky ({selectedQuestions.filter((q) => q.is_active).length})</h5><span>Pořadí otázek odpovídá jejich pořadí v seznamu.</span></div>
        {resultsOpen && results && <section className="iu-survey-results"><div className="iu-survey-results-head"><div><p className="iu-surveys-eyebrow">VÝSLEDKY DOTAZNÍKU</p><h5>Vyhodnocení odpovědí</h5><p>{results.response_count} odeslaných vyplnění</p></div><button type="button" className="iu-surveys-text-button" onClick={() => setResultsOpen(false)}>Skrýt výsledky ✕</button></div>
          <div className="iu-survey-results-tabs" role="tablist" aria-label="Zobrazení výsledků"><button type="button" className={resultsView === "summary" ? "is-active" : ""} onClick={() => setResultsView("summary")}>Souhrnné výsledky <small>Podle otázek</small></button><button type="button" className={resultsView === "individual" ? "is-active" : ""} onClick={() => setResultsView("individual")}>Jednotlivá vyplnění <small>Podle respondentů</small></button></div>
          {resultsView === "summary" && <div className="iu-survey-results-by-question">{results.questions.map((question, index) => <article className="iu-survey-result-question" key={question.id}><div className="iu-survey-result-title"><span>{index + 1}</span><div><h6>{question.title}</h6><small>{question.answered_count} odpovědí</small></div></div>
            {question.options?.length > 0 && <div className="iu-survey-result-options">{question.options.map((option) => <div className="iu-survey-result-option" key={option.id}><div><span>{option.label}</span><b>{option.count}</b></div><div className="iu-survey-result-bar"><i style={{ width: `${results.response_count ? (option.count / results.response_count) * 100 : 0}%` }} /></div></div>)}</div>}
            {question.boolean_counts && question.question_type === "yesno" && <p className="iu-survey-result-stat">Ano: <b>{question.boolean_counts.yes}</b> · Ne: <b>{question.boolean_counts.no}</b></p>}
            {question.number_answers?.length > 0 && <p className="iu-survey-result-stat">Průměr: <b>{question.average.toLocaleString("cs-CZ", { maximumFractionDigits: 2 })}</b> · Rozsah: {Math.min(...question.number_answers)}–{Math.max(...question.number_answers)}</p>}
            {question.text_answers?.length > 0 && <ul className="iu-survey-result-texts">{question.text_answers.map((answer, i) => <li key={i}>{answer}</li>)}</ul>}
            {question.all_answers?.length > 0 && <details className="iu-survey-question-all-answers"><summary>Zobrazit všech {question.all_answers.length} odpovědí na tuto otázku</summary><div>{question.all_answers.map((answer, i) => <article key={`${answer.response_id}-${i}`}><strong>{answer.respondent_name}</strong><small>{formatDate(answer.submitted_at)}</small><p>{answer.options?.length ? answer.options.join(", ") : answer.text_value ?? (answer.number_value != null ? answer.number_value : answer.boolean_value != null ? (answer.boolean_value ? "Ano" : "Ne") : "—")}</p></article>)}</div></details>}
          </article>)}</div>}
          {resultsView === "individual" && <div className="iu-survey-individual-responses"><div className="iu-survey-individual-intro"><h5>Jednotlivá vyplnění</h5><p>Každý záznam obsahuje všechny odpovědi jednoho respondenta.</p></div>{(results.responses || []).map((response, index) => <details className="iu-survey-response-card" key={response.id}><summary><span className="iu-survey-response-number">#{results.response_count - index}</span><span className="iu-survey-response-person"><strong>{response.respondent_name || (response.respondent_mode === "profile" ? "Neznámý uživatel" : "Anonymní respondent")}</strong><small>{formatDate(response.submitted_at)}</small></span><span className="iu-survey-response-chevron">⌄</span></summary><div className="iu-survey-response-answers">{response.answers.map((answer) => <div className="iu-survey-individual-answer" key={answer.question_id}><b>{answer.title}</b><span>{answer.options?.length ? answer.options.join(", ") : answer.text_value ?? (answer.number_value != null ? answer.number_value : answer.boolean_value != null ? (answer.boolean_value ? "Ano" : "Ne") : "—")}</span></div>)}</div></details>)}</div>}
        </section>}
        {selectedQuestions.filter((q) => q.is_active).map((question, index) => <div className="iu-survey-question-card" key={question.id}>
          {editingQuestion?.id === question.id ? <div className="iu-survey-question-edit"><label>Znění otázky<input value={editingQuestion.title} onChange={(e) => setEditingQuestion({ ...editingQuestion, title: e.target.value })} /></label><label>Popis<textarea rows="2" value={editingQuestion.description || ""} onChange={(e) => setEditingQuestion({ ...editingQuestion, description: e.target.value })} /></label><label className="iu-surveys-check"><input type="checkbox" checked={Boolean(editingQuestion.is_required)} onChange={(e) => setEditingQuestion({ ...editingQuestion, is_required: e.target.checked })} /> Povinná otázka</label><div className="iu-surveys-form-actions"><button className="iu-surveys-primary" disabled={busy} onClick={() => saveQuestion(editingQuestion)}>Uložit otázku</button><button className="iu-surveys-secondary" onClick={() => setEditingQuestion(null)}>Zrušit</button></div></div> : <><div className="iu-survey-question-title"><span>{index + 1}</span><div><strong>{question.title}</strong><small>{QUESTION_TYPES.find(([key]) => key === question.question_type)?.[1] || question.question_type}{question.is_required ? " · Povinná" : " · Nepovinná"}</small>{question.description && <p>{question.description}</p>}</div><button className="iu-surveys-text-button" onClick={() => setEditingQuestion({ ...question })}>Upravit</button></div>{CHOICE_TYPES.has(question.question_type) && <><div className="iu-survey-options-list">{(question.options || []).filter((option) => option.is_active).map((option) => <div className="iu-survey-option-admin" key={option.id}><div className="iu-survey-option-heading"><div className="iu-survey-option-label">{option.label}</div><div className="iu-survey-option-actions"><button type="button" className="iu-surveys-text-button" disabled={busy} onClick={() => updateOption(option)}>Upravit</button><button type="button" className="iu-surveys-text-button" disabled={busy} onClick={() => removeOption(option)}>Odebrat</button></div></div>{(question.media || []).filter((media) => Number(media.option_id) === Number(option.id)).map((media) => <div className="iu-survey-media-preview" key={media.id}>{media.media_type === "image" && <img src={media.public_url || media.external_url} alt={media.title || option.label} />}{media.media_type === "video" && media.source_type === "embed" && <a href={media.external_url} target="_blank" rel="noreferrer">Otevřít video na YouTube ↗</a>}{media.media_type === "video" && media.source_type !== "embed" && <VideoPlayer src={media.public_url || media.external_url} title={media.title || option.label} />}{media.media_type === "audio" && <audio src={media.public_url || media.external_url} controls preload="metadata" />}<button type="button" className="iu-surveys-text-button" onClick={() => removeMedia(media.id)}>Odebrat médium</button></div>)}<div className="iu-survey-media-tools"><label className="iu-surveys-secondary iu-survey-file-label">＋ Nahrát obrázek / video / zvuk<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/wav,audio/ogg,audio/mp4,.m4a" disabled={busy} onChange={(e) => { uploadOptionMedia(option, e.target.files?.[0]); e.target.value = ""; }} /></label><select className="iu-survey-media-type" defaultValue="image" aria-label="Typ externího média"><option value="image">Obrázek</option><option value="video">Video</option><option value="audio">Zvuk</option></select><input className="iu-survey-media-url" type="url" placeholder="Externí URL nebo odkaz YouTube" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const type = e.currentTarget.previousElementSibling.value; addExternalMedia(option, e.currentTarget.value, type); e.currentTarget.value = ""; } }} /><button type="button" className="iu-surveys-text-button" onClick={(e) => { const input = e.currentTarget.previousElementSibling; const type = input.previousElementSibling.value; addExternalMedia(option, input.value, type); input.value = ""; }}>Přidat odkaz</button></div></div>)}</div><div className="iu-survey-add-option"><input type="text" value={optionDrafts[question.id] || ""} onChange={(e) => setOptionDrafts((current) => ({ ...current, [question.id]: e.target.value }))} placeholder="Nová možnost odpovědi…" disabled={busy} /><button type="button" className="iu-surveys-secondary" disabled={busy || !(optionDrafts[question.id] || "").trim()} onClick={async () => { const label = optionDrafts[question.id] || ""; await addOption(question.id, label); setOptionDrafts((current) => ({ ...current, [question.id]: "" })); }}>＋ Přidat možnost</button></div></>}</>}
        </div>)}
        {detail.status !== "archived" && <form className="iu-survey-add-question" onSubmit={addQuestion}><h5>＋ Přidat otázku</h5><label>Znění otázky<input required value={questionForm.title} onChange={(e) => setQuestionForm({ ...questionForm, title: e.target.value })} placeholder="Na co se chceš zeptat?" /></label><label>Doplňující popis<textarea rows="2" value={questionForm.description} onChange={(e) => setQuestionForm({ ...questionForm, description: e.target.value })} placeholder="Nepovinné vysvětlení" /></label><div className="iu-surveys-fields"><label>Typ otázky<select value={questionForm.question_type} onChange={(e) => setQuestionForm({ ...questionForm, question_type: e.target.value })}>{QUESTION_TYPES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label className="iu-surveys-check"><input type="checkbox" checked={questionForm.is_required} onChange={(e) => setQuestionForm({ ...questionForm, is_required: e.target.checked })} /> Povinná otázka</label></div>{CHOICE_TYPES.has(questionForm.question_type) && <label>Možnosti odpovědí <small>(každou napiš na samostatný řádek, minimálně dvě)</small><textarea rows="4" value={questionForm.optionsText} onChange={(e) => setQuestionForm({ ...questionForm, optionsText: e.target.value })} /></label>}<button className="iu-surveys-primary" disabled={busy}>{busy ? "Ukládám…" : "Přidat otázku"}</button></form>}
      </div>}
    </div>
  );
}
