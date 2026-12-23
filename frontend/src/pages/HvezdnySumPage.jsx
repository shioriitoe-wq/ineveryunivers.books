import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import RichTextEditor from "../components/RichTextEditor";
import nightBackground from "../assets/images/night.webp";
import dayBackground from "../assets/images/day.webp";
import "./HvezdnySumPage.css";

const THEME_STORAGE_KEY = "iu-hvezdny-sum-theme";

const CATEGORIES = [
  { id: "all", label: "Vše", icon: "sparkles", description: "Všechna témata z Hvězdného šumu." },
  { id: "theories", label: "Teorie a konspirace", icon: "orbit", description: "Tajemství, rozbory a fanouškovské teorie." },
  { id: "fanfiction", label: "Fanfikce", icon: "book", description: "Vlastní příběhy, pokračování a alternativní konce." },
  { id: "fanart", label: "Fanart", icon: "palette", description: "Ilustrace, kresby, koláže a další tvorba." },
  { id: "soundtrack", label: "Soundtrack", icon: "headphones", description: "Vlastní skladby, playlisty a hudba k příběhům." },
  { id: "filmoteka", label: "Filmotéka", icon: "film", description: "Videa, fan editace, trailery a filmové inspirace." },
  { id: "free", label: "Volná témata", icon: "messages", description: "Všechno ostatní, co chcete sdílet." },
];

function getAutomaticTheme(date = new Date()) {
  const hour = date.getHours();
  return hour >= 5 && hour < 17 ? "day" : "night";
}

function getNextThemeBoundary(date = new Date()) {
  const next = new Date(date);
  const hour = date.getHours();
  if (hour >= 5 && hour < 17) {
    next.setHours(17, 0, 0, 0);
  } else {
    next.setHours(5, 0, 0, 0);
    if (hour >= 17) next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

function readThemePreference() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "null");
    if (saved?.mode && ["day", "night"].includes(saved.mode) && Number(saved.expiresAt) > Date.now()) {
      return saved;
    }
  } catch {
    // Ignore damaged or unavailable local storage and use the automatic mode.
  }
  return { mode: "auto", expiresAt: 0 };
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></>,
    orbit: <><circle cx="12" cy="12" r="2.3"/><ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-32 12 12)"/><path d="m18.7 5.8.1.1"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M4 6v14a2 2 0 0 1 2-2h14M8 7h8M8 11h7"/></>,
    palette: <><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.7 1.7 0 0 1 1.2-2.9H18a3 3 0 0 0 3-3c0-4.8-4-8.7-9-8.7Z"/><circle cx="7.5" cy="11" r=".8"/><circle cx="10" cy="7.5" r=".8"/><circle cx="15" cy="8" r=".8"/></>,
    headphones: <><path d="M3 13v-1a9 9 0 0 1 18 0v1"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/><path d="M21 18a4 4 0 0 1-4 4h-2"/></>,
    film: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></>,
    messages: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5a2.5 2.5 0 0 1-1-2V5.5Z"/><path d="M8 8h8M8 12h5"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2Z"/>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chat: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5a2.5 2.5 0 0 1-1-2v-8Z"/></>,
    upload: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return <svg {...common}>{paths[name] || paths.sparkles}</svg>;
}

function ThemeSwitch({ preference, onSelect, theme }) {
  return (
    <div className="hs-theme-switch" role="group" aria-label="Vzhled Hvězdného šumu">
      <button type="button" className={preference.mode === "auto" ? "is-active" : ""} onClick={() => onSelect("auto")} title="Automaticky podle místního času" aria-label="Automatický režim">
        <span className="hs-auto-symbol">A</span><span className="hs-switch-label">Auto</span>
      </button>
      <button type="button" className={preference.mode === "day" ? "is-active" : ""} onClick={() => onSelect("day")} title="Zapnout denní režim" aria-label="Denní režim"><Icon name="sun" size={17}/></button>
      <button type="button" className={preference.mode === "night" ? "is-active" : ""} onClick={() => onSelect("night")} title="Zapnout noční režim" aria-label="Noční režim"><Icon name="moon" size={17}/></button>
      <span className="hs-theme-current">{theme === "day" ? "Východ slunce" : "Hvězdná obloha"}</span>
    </div>
  );
}

function CommunityChat({ mobile = false, onClose }) {
  const [draft, setDraft] = useState("");
  return (
    <aside className={`hs-chat ${mobile ? "hs-chat--mobile" : ""}`} aria-label="Hvězdný chat">
      <div className="hs-chat-heading">
        <div className="hs-chat-heading-icon"><Icon name="chat" size={20}/></div>
        <div className="hs-chat-title-wrap"><h2>Hvězdný chat</h2><span><i/> Komunitní prostor</span></div>
        {mobile && <button className="hs-icon-button hs-chat-close" onClick={onClose} aria-label="Zavřít chat"><Icon name="close"/></button>}
      </div>
      <div className="hs-chat-content">
        <div className="hs-chat-orbit"><Icon name="sparkles" size={28}/></div>
        <h3>Potkejme se pod hvězdami</h3>
        <p>Krátké zprávy, pozdravy a povídání s ostatními členy komunity budou právě tady.</p>
        <span className="hs-chat-coming">Živý chat připravujeme</span>
      </div>
      <form className="hs-chat-compose" onSubmit={(event) => event.preventDefault()}>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Napsat zprávu…" aria-label="Napsat zprávu" disabled />
        <button type="submit" disabled aria-label="Odeslat zprávu"><Icon name="arrow"/></button>
      </form>
      <p className="hs-chat-note">Chat bude aktivní po napojení živé komunikace.</p>
    </aside>
  );
}

function TopicComposer({ onClose }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("theories");
  const [book, setBook] = useState("all");
  const [body, setBody] = useState("");
  return (
    <div className="hs-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="hs-topic-modal" role="dialog" aria-modal="true" aria-labelledby="hs-topic-modal-title">
        <div className="hs-modal-heading"><div><span className="hs-eyebrow">NOVÉ VLÁKNO</span><h2 id="hs-topic-modal-title">Začni nový rozhovor</h2></div><button className="hs-icon-button" onClick={onClose} aria-label="Zavřít"><Icon name="close"/></button></div>
        <label className="hs-field"><span>Název tématu</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="O čem si chceš povídat?" maxLength={140}/></label>
        <div className="hs-modal-fields">
          <label className="hs-field"><span>Rubrika</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.filter((item) => item.id !== "all").map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
          <label className="hs-field"><span>Kniha</span><select value={book} onChange={(event) => setBook(event.target.value)}><option value="all">Obecné téma / všechny knihy</option><option value="nezacalo">(Ne)začalo to létem</option><option value="aeil">AEIL</option><option value="fireflies">Fireflies</option><option value="vespera">Vespera</option></select></label>
        </div>
        <label className="hs-field"><span>Obsah příspěvku</span></label>
        <div className="hs-editor-frame"><RichTextEditor value={body} onChange={setBody} placeholder="Napiš svůj příspěvek…" minHeight={230} className="hs-topic-rich-editor" ariaLabel="Obsah nového tématu"/></div>
        <div className="hs-modal-footer"><p>Editor používá stávající nástroj InEveryUniverse. Ukládání témat zapojíme v další části, až bude připravené API.</p><button type="button" className="hs-primary-button" disabled><Icon name="plus" size={17}/> Publikovat téma</button></div>
      </section>
    </div>
  );
}

export default function HvezdnySumPage() {
  const [preference, setPreference] = useState(readThemePreference);
  const [clock, setClock] = useState(() => new Date());
  const [activeCategory, setActiveCategory] = useState("all");
  const [bookFilter, setBookFilter] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [search, setSearch] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (preference.mode !== "auto" && preference.expiresAt <= clock.getTime()) {
      const automatic = { mode: "auto", expiresAt: 0 };
      setPreference(automatic);
      try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(automatic)); } catch { /* Storage is optional. */ }
    }
  }, [clock, preference]);

  const theme = preference.mode === "auto" ? getAutomaticTheme(clock) : preference.mode;
  const background = theme === "day" ? dayBackground : nightBackground;
  const activeCategoryData = useMemo(() => CATEGORIES.find((item) => item.id === activeCategory) || CATEGORIES[0], [activeCategory]);

  function selectTheme(mode) {
    const next = mode === "auto" ? { mode: "auto", expiresAt: 0 } : { mode, expiresAt: getNextThemeBoundary(new Date()) };
    setPreference(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }

  const formattedTime = clock.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });

  return (
    <main className={`hvezdny-sum-page hs-${theme}`}>
      <div className="hs-fixed-background" style={{ backgroundImage: `url(${background})` }} aria-hidden="true" />
      <div className="hs-atmosphere" aria-hidden="true"><i/><i/><i/><i/><i/></div>
      <div className="hs-page-shell">
        <header className="hs-topbar">
          <Link to="/community" className="hs-back-link"><span>‹</span> ZPĚT DO KOMUNITY</Link>
          <span className="hs-brand">IN EVERY UNIVERSE</span>
          <ThemeSwitch preference={preference} onSelect={selectTheme} theme={theme}/>
        </header>

        <section className="hs-hero">
          <div className="hs-hero-ornament"><span/><span/><span/></div>
          <p className="hs-hero-kicker">KOMUNITA · PROSTOR PRO FANOUŠKY</p>
          <h1>Hvězdný šum</h1>
          <p className="hs-hero-subtitle">Místo pro vaše nápady, teorie, tvorbu a nekonečné debaty.</p>
          <div className="hs-hero-meta"><span><Icon name={theme === "day" ? "sun" : "moon"} size={14}/>{theme === "day" ? "Východ slunce" : "Hvězdná obloha"}</span><b>✧</b><span>{formattedTime} místního času</span></div>
        </section>

        <div className="hs-workspace">
          <CommunityChat/>
          <section className="hs-forum" aria-label="Diskuzní prostor Hvězdného šumu">
            <nav className="hs-category-nav" aria-label="Rubriky Hvězdného šumu">
              {CATEGORIES.map((item) => <button key={item.id} type="button" className={`hs-category-pill ${activeCategory === item.id ? "is-active" : ""}`} onClick={() => setActiveCategory(item.id)} aria-pressed={activeCategory === item.id}><Icon name={item.icon} size={19}/><span>{item.label}</span></button>)}
            </nav>

            <div className="hs-forum-panel">
              <div className="hs-forum-toolbar">
                <div className="hs-section-heading"><span className="hs-heading-star">✧</span><div><h2>{activeCategoryData.label === "Vše" ? "Všechna témata" : activeCategoryData.label}</h2><p>{activeCategoryData.description}</p></div></div>
                <div className="hs-filters">
                  <label><span>Kniha</span><select value={bookFilter} onChange={(event) => setBookFilter(event.target.value)}><option value="all">Všechny knihy</option><option value="nezacalo">(Ne)začalo to létem</option><option value="aeil">AEIL</option><option value="fireflies">Fireflies</option><option value="vespera">Vespera</option></select></label>
                  <label><span>Řadit</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="recent">Nejnovější</option><option value="oldest">Nejstarší</option><option value="alphabetical">Abecedně A–Z</option><option value="active">Poslední aktivita</option><option value="popular">Nejvíce komentované</option></select></label>
                  <label className="hs-search"><Icon name="search" size={17}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Hledat témata…" aria-label="Hledat témata"/></label>
                </div>
              </div>

              <div className="hs-empty-state">
                <div className="hs-empty-orbit"><Icon name="sparkles" size={35}/></div>
                <span className="hs-eyebrow">NOVÝ PROSTOR PRO KOMUNITU</span>
                <h3>Vesmír čeká na vaše příběhy</h3>
                <p>Jakmile napojíme diskuzní API, objeví se tu témata od tebe i ostatních fanoušků. Můžeš je pak filtrovat podle knih, řadit a rozvíjet v komentářích.</p>
                <button type="button" className="hs-outline-button" onClick={() => setComposerOpen(true)}><Icon name="plus" size={17}/> Prohlédnout editor tématu</button>
              </div>

              <div className="hs-forum-bottom">
                <div className="hs-result-note">{search.trim() ? `Hledání: „${search.trim()}“` : "Zatím žádná zveřejněná témata"}</div>
                <button type="button" className="hs-primary-button" onClick={() => setComposerOpen(true)}><Icon name="plus" size={18}/> Založit nové téma</button>
              </div>
            </div>

            <div className="hs-upload-actions">
              <div><span className="hs-upload-title">Tvoje tvorba patří do vesmíru</span><span className="hs-upload-copy">Sdílení vlastních skladeb a videí připravujeme.</span></div>
              <div className="hs-upload-buttons"><button type="button" disabled><Icon name="headphones" size={17}/> Nahrát hudbu</button><button type="button" disabled><Icon name="film" size={17}/> Nahrát video</button></div>
            </div>
          </section>
        </div>

        <footer className="hs-footer"><span>IN EVERY UNIVERSE</span><span>✧</span><span>KAŽDÝ PŘÍBĚH MÁ SVŮJ VESMÍR</span></footer>
      </div>

      <button type="button" className="hs-mobile-chat-trigger" onClick={() => setChatOpen(true)} aria-label="Otevřít Hvězdný chat"><Icon name="chat" size={20}/><span>Hvězdný chat</span></button>
      {chatOpen && <div className="hs-mobile-chat-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setChatOpen(false); }}><CommunityChat mobile onClose={() => setChatOpen(false)}/></div>}
      {composerOpen && <TopicComposer onClose={() => setComposerOpen(false)}/>}
    </main>
  );
}
