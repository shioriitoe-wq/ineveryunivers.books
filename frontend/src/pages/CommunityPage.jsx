import "./CommunityPage.css";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

function bookPath(bookId) {
  return ({ 1: "/books/nezacalo", 2: "/books/aeil", 3: "/books/vespera" })[Number(bookId)] || "/books";
}

function characterPath(bookId) {
  // The book landing page displays the existing lock overlay for the book
  // and its character section, rather than opening a protected detail directly.
  return bookPath(bookId);
}

const panels = [
  { icon: "comments", title: "Hvězdný šum", description: "Podělte se o své názory, teorie a oblíbené momenty.", tone: "rose", number: "01" },
  { icon: "fans", title: "Všechny mozkové buňky", description: "Poznejte komunitu lidí, kteří milují naše příběhy stejně jako vy.", tone: "gold", number: "02" },
  { icon: "updates", title: "Zápisky z vesmíru", description: "Novinky, zákulisí, fotografie, videa a všechno, co sdílíme.", tone: "sage", number: "03" },
  { icon: "calendar", title: "Kalendář", description: "Sledujte, co chystáme a kdy vychází nové kapitoly.", tone: "blue", number: "04" },
  { icon: "survey", title: "Dotazníky a anketa", description: "Řekněte nám, co si myslíte. Vaše zpětná vazba je důležitá.", tone: "lilac", number: "05" },
  { icon: "universe", title: "Universe", description: "Nové možnosti a zážitky ze světa InEveryUniverse.", tone: "peach", number: "06", inactive: true },
];

function CommunityPanelIcon({ name }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  const paths = {
    comments: <><path d="M4 5.5h16v11H9l-5 4v-15Z"/><path d="M8 9h8M8 13h5"/></>,
    fans: <><circle cx="9" cy="8" r="3"/><path d="M3.5 20c.5-3.4 2.4-5 5.5-5s5 1.6 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17 15c2.2.4 3.4 2 3.7 4"/></>,
    updates: <><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m5 17 4-4 3 3 3-4 4 5"/></>,
    calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M7.5 3v4M16.5 3v4M4 9.5h16M8 13h2M14 13h2M8 16.5h2"/></>,
    survey: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M8.5 10h7M8.5 14h7M8.5 18h4"/><path d="m7.5 9.8.8.8 1.5-1.7"/></>,
    universe: <><path d="M12 2.5 14 9l6.5 3-6.5 2-2 7-2-7L3.5 12 10 9l2-6.5Z"/><path d="M19 2v4M17 4h4M4 17v4M2 19h4"/></>
  };
  return <svg className="community-v2-icon-svg" viewBox="0 0 24 24" aria-hidden="true" {...common}>{paths[name] || paths.universe}</svg>;
}

function CommunityPage() {
  const [dailyQuote, setDailyQuote] = useState(null);
  const [news, setNews] = useState([]);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteError, setQuoteError] = useState("");
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [quoteHoverColor, setQuoteHoverColor] = useState("#e9a1b5");
  const quoteTextRef = useRef(null);
  const [quoteOverflows, setQuoteOverflows] = useState(false);

  useEffect(() => {
    const element = quoteTextRef.current;
    if (!element || !dailyQuote?.text) {
      setQuoteOverflows(false);
      return undefined;
    }

    const checkOverflow = () => {
      setQuoteOverflows(element.scrollHeight > element.clientHeight + 1);
    };

    checkOverflow();
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);

    return () => observer.disconnect();
  }, [dailyQuote?.text]);


  const quoteHoverPalette = ["#f0a5bd", "#c5a2e8", "#9fc9e8", "#a4d5c4", "#efc28f", "#d9a6d8"];
  const handleQuoteCardEnter = () => {
    const choices = quoteHoverPalette.filter((color) => color !== quoteHoverColor);
    setQuoteHoverColor(choices[Math.floor(Math.random() * choices.length)]);
  };

  const userToken = () => sessionStorage.getItem("userToken");

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/newsletter/articles`)
      .then((response) => response.json().then((data) => ({ response, data })))
      .then(({ response, data }) => {
        if (!response.ok) throw new Error(data.message || "Novinky se nepodařilo načíst.");
        if (active) setNews(Array.isArray(data.articles) ? data.articles.slice(0, 6) : []);
      })
      .catch(() => { if (active) setNews([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadDailyQuote() {
      try {
        const token = userToken();
        const response = await fetch(`${API_BASE}/community/daily-quote`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Citát dne se nepodařilo načíst.");
        if (active) setDailyQuote(data.quote || null);
      } catch (error) {
        if (active) setQuoteError(error.message || "Citát dne se nepodařilo načíst.");
      } finally {
        if (active) setQuoteLoading(false);
      }
    }
    loadDailyQuote();
    return () => { active = false; };
  }, []);

  async function toggleQuoteFavorite() {
    if (!dailyQuote || favoriteBusy) return;
    const token = userToken();
    if (!token) return;
    setFavoriteBusy(true);
    setQuoteError("");
    try {
      const method = dailyQuote.is_favorite ? "DELETE" : "POST";
      const response = await fetch(
        `${API_BASE}/auth/profile/favorites/quotes/${dailyQuote.id}`,
        { method, headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Citát se nepodařilo uložit.");
      setDailyQuote((current) => current ? { ...current, is_favorite: Boolean(data.is_favorite) } : current);
    } catch (error) {
      setQuoteError(error.message || "Citát se nepodařilo uložit.");
    } finally {
      setFavoriteBusy(false);
    }
  }

  return (
    <main className="community-page-v2">
      <div className="community-v2-texture" aria-hidden="true" />
      <header className="community-v2-topbar">
        <Link to="/" className="community-v2-back"><span>‹</span> ZPĚT NA ÚVODNÍ STRÁNKU</Link>

      </header>

      <div className="community-v2-heading-row">
        <div className="community-v2-heading-spacer" aria-hidden="true" />
        <div className="community-v2-page-title">
          <div className="community-v2-title">KOMUNITA</div>
        </div>
        <Link to="/account" className="community-v2-join-banner community-v2-join-banner-top">
          <span className="community-v2-join-mark" aria-hidden="true">✧</span>
          <span className="community-v2-join-copy">
            <strong>{userToken() ? "Můj profil" : "Přihlášení"}</strong>
            <small>{userToken() ? "Vítej zpět ve své komunitě" : "Staň se součástí našeho světa"}</small>
          </span>
          <span className="community-v2-join-arrow" aria-hidden="true">→</span>
        </Link>
      </div>

      <div className="community-v2-layout">
        <div className="community-v2-sidebar">
          <div
            className="community-v2-quote-card"
            style={{ "--quote-neon": quoteHoverColor }}
            onMouseEnter={handleQuoteCardEnter}
          >
            <span className="community-v2-quote-kicker">✦ CITÁT DNE ✦</span>
            {quoteLoading ? (
              <p className="community-v2-quote-card-text is-loading">Načítáme dnešní citát…</p>
            ) : dailyQuote ? (
              <>
                <Link to={bookPath(dailyQuote.book_id)} className="community-v2-quote-card-link" title="Otevřít knihu a poznat příběh">
                  <span
                    ref={quoteTextRef}
                    className={`community-v2-quote-card-text${quoteOverflows ? " has-overflow" : ""}`}
                  >„{dailyQuote.text}“</span>
                  <span className="community-v2-quote-card-author">— {dailyQuote.author || dailyQuote.character_name}</span>
                  <span className="community-v2-quote-card-book">{dailyQuote.book_title}</span>
                </Link>
                {quoteError && <span className="community-v2-quote-error">{quoteError}</span>}
              </>
            ) : (
              <p className="community-v2-quote-card-text is-loading">
                {quoteError || "Zatím tu nemáme žádné citáty."}
              </p>
            )}
            {dailyQuote && (
              userToken() ? (
                <button type="button" className={`community-v2-quote-heart ${dailyQuote.is_favorite ? "is-favorite" : ""}`} onClick={toggleQuoteFavorite} disabled={favoriteBusy} aria-label={dailyQuote.is_favorite ? "Odebrat citát z oblíbených" : "Přidat citát k oblíbeným"} aria-pressed={Boolean(dailyQuote.is_favorite)} title={dailyQuote.is_favorite ? "Odebrat z oblíbených" : "Přidat k oblíbeným"}>
                  <svg className="community-v2-heart-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <defs>
                      <linearGradient id="communityHeartRainbow" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f4b4c8" />
                        <stop offset="48%" stopColor="#d7a9e8" />
                        <stop offset="100%" stopColor="#b8a4ed" />
                      </linearGradient>
                    </defs>
                    <path d="M20.8 8.7c0 5.2-8.8 10.1-8.8 10.1S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z" />
                  </svg>
                </button>
              ) : (
                <Link to="/account" className="community-v2-quote-heart" aria-label="Přihlas se a přidej citát k oblíbeným" title="Přihlas se a přidej citát k oblíbeným">
                  <svg className="community-v2-heart-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <defs>
                      <linearGradient id="communityHeartRainbow" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f4b4c8" />
                        <stop offset="48%" stopColor="#d7a9e8" />
                        <stop offset="100%" stopColor="#b8a4ed" />
                      </linearGradient>
                    </defs>
                    <path d="M20.8 8.7c0 5.2-8.8 10.1-8.8 10.1S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z" />
                  </svg>
                </Link>
              )
            )}
          </div>
          <aside className="community-v2-news">
          <div className="community-v2-news-window">
            <div className="community-v2-news-track">
              {news.length ? [...news, ...news].map((item, index) => {
                const tone = ["rose", "sage", "gold"][index % 3];
                return (
                  <Link to={`/community/newsletter/${item.slug}`} className={`community-v2-news-item ${tone}`} key={`${item.id}-${index}`}>
                    <div className={`community-v2-news-image image-${item.cover_class || "books"}`} aria-hidden="true">
                      {item.cover_image ? <img src={item.cover_image} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span>✧</span>}
                    </div>
                    <div className="community-v2-news-copy">
                      <span className="community-v2-tag">{item.category}</span>
                      <h3>{item.title}</h3>
                      <p>{item.excerpt}</p>
                      <span className="community-v2-news-action">PROHLÉDNOUT →</span>
                    </div>
                    <span className="community-v2-news-dot" />
                  </Link>
                );
              }) : <p className="community-v2-news-empty">Nové zápisky se tu objeví už brzy.</p>}
            </div>
          </div>
          <Link to="/community/newsletter" className="community-v2-all-news">ZOBRAZIT VŠECHNY NOVINKY <span>⌄</span></Link>
          </aside>
        </div>

        <section className="community-v2-main">
          <div className="community-v2-panels">
            {panels.map((panel) => {
              const content = <>
                <div className="community-v2-panel-icon"><CommunityPanelIcon name={panel.icon} /></div>
                <h2>{panel.title}</h2>
                <p>{panel.description}</p>
                {panel.inactive ? <span className="community-v2-panel-status">PŘIPRAVUJEME</span> : <span className="community-v2-panel-arrow">→</span>}
              </>;
              return panel.icon === "comments" ? (
                <Link to="/community/hvezdny-sum" className={`community-v2-panel ${panel.tone} community-v2-panel-link`} key={panel.title}>{content}</Link>
              ) : panel.icon === "fans" ? (
                <Link to="/community/fans" className={`community-v2-panel ${panel.tone} community-v2-panel-link`} key={panel.title}>{content}</Link>
              ) : panel.icon === "updates" ? (
                <Link to="/community/newsletter" className={`community-v2-panel ${panel.tone} community-v2-panel-link`} key={panel.title}>{content}</Link>
              ) : panel.icon === "survey" ? (
                <Link to="/community/surveys" className={`community-v2-panel ${panel.tone} community-v2-panel-link`} key={panel.title}>{content}</Link>
              ) : panel.icon === "calendar" ? (
                <Link to="/community/calendar" className={`community-v2-panel ${panel.tone} community-v2-panel-link`} key={panel.title}>{content}</Link>
              ) : (
                <article className={`community-v2-panel ${panel.tone} ${panel.inactive ? "is-inactive" : ""}`} key={panel.title}>{content}</article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}

export default CommunityPage;
