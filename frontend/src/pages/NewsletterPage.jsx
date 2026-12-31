import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import "./NewsletterPage.css";
import newsletterBackground from "../assets/images/newsletters.png";
import commentsIcon from "../assets/images/comments7.webp";
import CommentPanel from "../components/CommentPanel";

import SecretSymbol from "../components/SecretSymbol";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

const CATEGORIES = ["Vše", "Ze zákulisí", "Knihy", "Postavy", "Hudba", "Videa", "Komunita", "Oznámení"];

const FIREFLIES = [
  [5, 14, 0, 9], [12, 72, 2, 11], [19, 34, 4, 10], [27, 86, 1, 12],
  [34, 18, 5, 10], [42, 61, 3, 13], [51, 29, 1, 11], [58, 82, 6, 12],
  [66, 12, 2, 10], [73, 55, 5, 14], [81, 26, 0, 11], [88, 76, 4, 13],
  [94, 43, 3, 10], [24, 53, 7, 12], [47, 8, 6, 14], [77, 91, 2, 11],
];

function SearchIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>;
}

function ArrowLeftIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(date);
}

function readingTime(html) {
  const text = String(html || "").replace(/<[^>]*>/g, " ");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 220))} min čtení`;
}

function ArticleBody({ article }) {
  return <div className="newsletter-article-body" dangerouslySetInnerHTML={{ __html: article.body_html || "" }} />;
}

function NewsletterPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState("Vše");
  const [searchText, setSearchText] = useState("");
  const [categoryDrawer, setCategoryDrawer] = useState(null);
  const [categorySearch, setCategorySearch] = useState("");
  const [categorySort, setCategorySort] = useState("newest");
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`${API_BASE}/newsletter/articles`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Články se nepodařilo načíst.");
        if (active) setArticles(Array.isArray(data.articles) ? data.articles : []);
      } catch (error) {
        if (active) setLoadError(error.message || "Články se nepodařilo načíst.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const categories = useMemo(() => ["Vše", ...new Set([
    ...CATEGORIES.filter((category) => category !== "Vše"),
    ...articles.map((article) => article.category).filter(Boolean),
  ])], [articles]);

  const filteredArticles = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase("cs");
    return articles.filter((article) => {
      const matchesCategory = activeCategory === "Vše" || article.category === activeCategory;
      const searchable = `${article.title} ${article.category} ${article.excerpt} ${(article.tags || []).join(" ")} ${String(article.body_html || "").replace(/<[^>]*>/g, " ")}`.toLocaleLowerCase("cs");
      return matchesCategory && (!query || searchable.includes(query));
    });
  }, [articles, activeCategory, searchText]);

  const activeArticle = filteredArticles.find((article) => article.slug === slug) || filteredArticles[0] || null;

  const categoryArticles = useMemo(() => {
    const category = categoryDrawer;
    const query = categorySearch.trim().toLocaleLowerCase("cs");
    const result = articles.filter((article) => {
      const matchesCategory = !category || category === "Vše" || article.category === category;
      const searchable = `${article.title || ""} ${article.excerpt || ""} ${(article.tags || []).join(" ")}`.toLocaleLowerCase("cs");
      return matchesCategory && (!query || searchable.includes(query));
    });
    return result.sort((a, b) => {
      if (categorySort === "title-asc") return String(a.title || "").localeCompare(String(b.title || ""), "cs", { sensitivity: "base" });
      if (categorySort === "title-desc") return String(b.title || "").localeCompare(String(a.title || ""), "cs", { sensitivity: "base" });
      const dateA = new Date(a.published_at || a.created_at || 0).getTime() || 0;
      const dateB = new Date(b.published_at || b.created_at || 0).getTime() || 0;
      return categorySort === "oldest" ? dateA - dateB : dateB - dateA;
    });
  }, [articles, categoryDrawer, categorySearch, categorySort]);

  function selectArticle(article) {
    setCategoryDrawer(null);
    navigate(`/community/newsletter/${article.slug}`);
  }

  function toggleCategory(category) {
    setActiveCategory(category);
    setCategorySearch("");
    setCategoryDrawer((current) => current === category ? null : category);
  }

  return (
    <main className="newsletter-page" style={{ "--newsletter-background": `url("${newsletterBackground}")` }}>
      <div className="newsletter-atmosphere" aria-hidden="true">
        {FIREFLIES.map(([x, y, delay, duration], index) => (
          <span className="newsletter-firefly" key={index} style={{
            "--firefly-x": `${x}%`, "--firefly-y": `${y}%`,
            "--firefly-delay": `${delay}s`, "--firefly-duration": `${duration}s`,
          }} />
        ))}
      </div>
      <div className="newsletter-shell">
        <header className="newsletter-header">
          <div className="newsletter-header-top">
            <Link to="/community" className="newsletter-back"><ArrowLeftIcon /><span>Komunita</span></Link>
            <span className="newsletter-brand">INEVERYUNIVERSE</span>
            <span className="newsletter-header-caption">NOVINKY · PŘÍBĚHY · ZÁKULISÍ</span>
          </div>
          <div className="newsletter-title-wrap">
            <h1 className="newsletter-title">Zápisky z vesmíru</h1>
            <p className="newsletter-subtitle">Všechno, co stojí za sdílení.</p>
            <SecretSymbol eggKey="dragonfly_notes" image="/odznaky/Interakce/vazkyzapisky.webp" alt="Skrytá vážka v Zápiscích z vesmíru" className="iu-secret-symbol-newsletter-title" />
          </div>
          <div className="newsletter-toolbar">
            <nav className="newsletter-categories" aria-label="Rubriky článků">
              {categories.map((category) => <button type="button" key={category}
                className={`newsletter-category ${activeCategory === category ? "is-active" : ""}`}
                onClick={() => toggleCategory(category)} aria-pressed={activeCategory === category}
                aria-expanded={categoryDrawer === category}>{category}</button>)}
            </nav>
            <label className="newsletter-search">
              <SearchIcon />
              <input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)}
                placeholder="Hledat články…" aria-label="Hledat články" />
              {searchText && <button type="button" onClick={() => setSearchText("")} aria-label="Vymazat hledání">×</button>}
            </label>
          </div>
          {categoryDrawer !== null && <section className="newsletter-category-drawer" aria-label={`Články v rubrice ${categoryDrawer}`}>
            <div className="newsletter-category-drawer-head">
              <div><span>REDAKČNÍ ARCHIV</span><h2>{categoryDrawer === "Vše" ? "Všechny články" : categoryDrawer}</h2>
                <small>{categoryArticles.length} {categoryArticles.length === 1 ? "článek" : categoryArticles.length >= 2 && categoryArticles.length <= 4 ? "články" : "článků"}</small></div>
              <button type="button" className="newsletter-category-drawer-close" onClick={() => setCategoryDrawer(null)} aria-label="Zavřít přehled článků">×</button>
            </div>
            <div className="newsletter-category-drawer-tools">
              <label className="newsletter-category-drawer-search"><SearchIcon /><input type="search" value={categorySearch}
                onChange={(event) => setCategorySearch(event.target.value)} placeholder="Hledat v této rubrice…" aria-label="Hledat v rubrice" /></label>
              <label className="newsletter-category-drawer-sort"><span>Seřadit</span><select value={categorySort} onChange={(event) => setCategorySort(event.target.value)}>
                <option value="newest">Nejnovější</option><option value="oldest">Nejstarší</option>
                <option value="title-asc">Abecedně A–Z</option><option value="title-desc">Abecedně Z–A</option>
              </select></label>
            </div>
            <div className="newsletter-category-drawer-list">
              {loading ? <p>Načítáme články…</p> : categoryArticles.length ? categoryArticles.map((article) => <button type="button" key={article.id}
                className="newsletter-category-drawer-item" onClick={() => selectArticle(article)}>
                <span className={`newsletter-category-drawer-thumb newsletter-cover-${article.resolved_thumbnail_class || "picnic"}`}
                  style={article.resolved_thumbnail_image ? { backgroundImage: `url("${article.resolved_thumbnail_image}")` } : undefined} />
                <span className="newsletter-category-drawer-copy"><strong>{article.title}</strong><small>{formatDate(article.published_at || article.created_at)} · {article.category}</small>
                  {article.excerpt && <span>{article.excerpt}</span>}</span><span className="newsletter-category-drawer-arrow">↗</span>
              </button>) : <p className="newsletter-category-drawer-empty">{loadError || "V této rubrice zatím žádné články nejsou."}</p>}
            </div>
          </section>}
        </header>

        <div className="newsletter-layout">
          <aside className="newsletter-recent-panel">
            <div className="newsletter-panel-heading"><span className="newsletter-heading-sparkle">✧</span>
              <h2>Nejnovější články</h2><span className="newsletter-heading-line" />
              <span className="newsletter-count">{filteredArticles.length}</span>
            </div>
            <div className="newsletter-recent-list" aria-label="Seznam článků">
              {loading ? <div className="newsletter-empty"><span>✧</span><p>Načítáme články…</p></div>
                : filteredArticles.length ? (
                  <div className="newsletter-recent-track" style={{ "--recent-scroll-duration": `${Math.max(24, filteredArticles.length * 8)}s` }}>
                    {[0, 1].map((copyIndex) => <div className="newsletter-recent-track-group" key={`recent-copy-${copyIndex}`} aria-hidden={copyIndex === 1 ? "true" : undefined}>
                      {filteredArticles.map((article) => <button type="button" key={`${copyIndex}-${article.id}`}
                        className={`newsletter-recent-item ${activeArticle?.id === article.id ? "is-selected" : ""}`}
                        onClick={() => selectArticle(article)}
                        tabIndex={copyIndex === 0 ? 0 : -1}
                        aria-label={`Otevřít článek: ${article.title}`}
                        aria-hidden={copyIndex === 1 ? "true" : undefined}>
                        <span className={`newsletter-thumb newsletter-cover-${article.resolved_thumbnail_class || "picnic"}`}
                          style={article.resolved_thumbnail_image ? { backgroundImage: `url("${article.resolved_thumbnail_image}")` } : undefined} aria-hidden="true">
                          <span className="newsletter-thumb-glow">✦</span>
                        </span>
                        <span className="newsletter-recent-copy">
                          <span className="newsletter-recent-title">{article.title}</span>
                          <span className="newsletter-recent-meta">{formatDate(article.published_at || article.created_at)}</span>
                          <span className="newsletter-recent-category">{article.category}</span>
                        </span>
                        {copyIndex === 0 && activeArticle?.id === article.id && <span className="newsletter-selected-dot" />}
                      </button>)}
                    </div>)}
                  </div>
                ) : <div className="newsletter-empty"><span>✧</span><p>{loadError || "Zatím tu nejsou žádné články."}</p>
                  <small>{loadError ? "Zkus stránku načíst později." : "Nové zápisky se tu objeví, jakmile budou publikované."}</small></div>}
            </div>
            <div className="newsletter-recent-footer">VYBER SI, CO SI PŘEČTEŠ <span>✦</span></div>
          </aside>

          <section className="newsletter-article-panel" aria-live="polite">
            {activeArticle ? <>
              <div className="newsletter-article-scroll">
                <div className={`newsletter-article-cover newsletter-cover-${activeArticle.cover_class || "picnic"}`}
                  style={activeArticle.cover_image ? { backgroundImage: `url("${activeArticle.cover_image}")` } : undefined}>
                  <div className="newsletter-cover-vignette" />
                  <span className="newsletter-cover-eyebrow">{activeArticle.cover_eyebrow || activeArticle.category}</span>
                  <span className="newsletter-cover-date">{formatDate(activeArticle.published_at || activeArticle.created_at)}</span>
                  <span className="newsletter-cover-symbol" aria-hidden="true">✧</span>
                </div>
                <div className="newsletter-article-content">
                  <div className="newsletter-article-meta">
                    <div className="newsletter-article-meta-info"><span className="newsletter-article-category">{activeArticle.category}</span>
                      <span>{readingTime(activeArticle.body_html)}</span></div>
                    <CommentPanel key={`newsletter-comments-${activeArticle.id}`} targetType="newsletter_article"
                      targetId={activeArticle.id} title={activeArticle.title} theme="newsletter"
                      triggerContent={<img src={commentsIcon} alt="" />} triggerClassName="newsletter-comments-trigger"
                      drawerClassName="newsletter-comments-drawer" />
                  </div>
                  <h2 className="newsletter-article-title">{activeArticle.title}</h2>
                  {activeArticle.excerpt && <p className="newsletter-article-excerpt">{activeArticle.excerpt}</p>}
                  <div className="newsletter-article-divider"><span>✦</span></div>
                  <ArticleBody article={activeArticle} />
                  <footer className="newsletter-article-footer"><span>INEVERYUNIVERSE</span><span>✧</span>
                    <Link to="/community">ZPĚT DO KOMUNITY</Link></footer>
                </div>
              </div>
            </> : <div className="newsletter-no-article"><span>✧</span><h2>{loading ? "Načítáme zápisky…" : "Žádný článek k zobrazení"}</h2>
              <p>{loadError || "Zkus změnit výběr rubriky nebo hledání."}</p></div>}
          </section>
        </div>
      </div>
    </main>
  );
}

export default NewsletterPage;