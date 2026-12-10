import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import "./NewsletterPage.css";
import newsletterBackground from "../assets/images/newsletters.png";
import commentsIcon from "../assets/images/comments7.webp";
import CommentPanel from "../components/CommentPanel";

/*
 * Frontend-only demo data.
 * The object shape is intentionally API-friendly so it can later be replaced
 * with data from the newsletter/articles endpoints without changing the UI.
 */
const NEWSLETTER_ARTICLES = [
  {
    id: "article-piknik",
    commentId: 1,
    slug: "letni-piknik-v-ineveryuniverse",
    title: "Letní piknik v InEveryUniverse",
    category: "Ze zákulisí",
    date: "10. 12. 2026",
    dateValue: "2026-12-10",
    excerpt: "Zveme vás na malé nahlédnutí do toho, co se u nás právě děje, na čem pracujeme a jaké novinky pro vás chystáme.",
    readingTime: "3 min čtení",
    coverClass: "picnic",
    coverEyebrow: "ZE ZÁKULISÍ",
    body: [
      { type: "paragraph", text: "Někdy je nejlepší na chvíli zpomalit, rozsvítit pár světýlek a podívat se, co všechno se kolem nás děje. Přesně takovou atmosféru chceme přenést i sem – do našeho malého koutku novinek." },
      { type: "heading", text: "Co právě připravujeme?" },
      { type: "paragraph", text: "Pracujeme na dalších příbězích, rozšiřujeme hudební a video část webu a postupně chystáme nové možnosti, jak se do světa InEveryUniverse zapojit. Některé věci už brzy uvidíte, jiné si ještě chvíli necháme jako malé překvapení." },
      { type: "quote", text: "Každý příběh má své zákulisí. A to naše právě začíná být trochu živější." },
      { type: "paragraph", text: "Děkujeme, že jste u toho s námi. V dalších článcích vám budeme ukazovat novinky, drobnosti z tvorby i věci, které se na webu právě změnily." },
    ],
  },
  {
    id: "article-aeil",
    commentId: 2,
    slug: "nova-kapitola-aeil",
    title: "Nová kapitola AEIL",
    category: "Knihy",
    date: "9. 12. 2026",
    dateValue: "2026-12-09",
    excerpt: "Příběh pokračuje. Vyšla další kapitola AEIL a čeká v ní nové setkání s naším fantasy světem.",
    readingTime: "2 min čtení",
    coverClass: "book",
    coverEyebrow: "KNIHY",
    body: [
      { type: "paragraph", text: "V knihovně přibyla nová kapitola AEIL. Můžete se vrátit do známého světa, potkat jeho obyvatele a zjistit, kam se příběh posune dál." },
      { type: "heading", text: "Pokračování už čeká" },
      { type: "paragraph", text: "Kapitola je dostupná přímo v sekci knih. Stačí otevřít AEIL a pokračovat ve čtení." },
      { type: "link", text: "Otevřít AEIL", href: "/books/aeil" },
    ],
  },
  {
    id: "article-soundtrack",
    commentId: 3,
    slug: "novy-soundtrack",
    title: "Nový soundtrack",
    category: "Hudba",
    date: "8. 12. 2026",
    dateValue: "2026-12-08",
    excerpt: "Do hudební knihovny přibyla nová skladba. Pusťte si ji a nechte se na chvíli unést atmosférou.",
    readingTime: "2 min čtení",
    coverClass: "music",
    coverEyebrow: "HUDBA",
    body: [
      { type: "paragraph", text: "Hudební knihovna se znovu rozrostla. Přidali jsme novou skladbu, která doplňuje atmosféru našeho světa a může vám dělat společnost při čtení i během dne." },
      { type: "heading", text: "Poslechněte si ji" },
      { type: "paragraph", text: "Novinku najdete v sekci Soundtracky. V dalších aktualitách vám představíme i další hudební přírůstky." },
      { type: "link", text: "Přejít na soundtracky", href: "/soundtracks" },
    ],
  },
  {
    id: "article-video",
    commentId: 4,
    slug: "novinka-ve-filmotece",
    title: "Novinka ve Filmotéce",
    category: "Videa",
    date: "6. 12. 2026",
    dateValue: "2026-12-06",
    excerpt: "Ve Filmotéce najdete další video. Mrkněte, co přibylo na našem filmovém plátně.",
    readingTime: "1 min čtení",
    coverClass: "video",
    coverEyebrow: "VIDEA",
    body: [
      { type: "paragraph", text: "Filmotéka má nový přírůstek. Připravili jsme další video, které rozšiřuje obsah na webu a přináší další pohled do našeho světa." },
      { type: "link", text: "Otevřít Filmotéku", href: "/videos" },
    ],
  },
  {
    id: "article-community",
    commentId: 5,
    slug: "dekujeme-ze-jste-s-nami",
    title: "Děkujeme, že jste s námi",
    category: "Komunita",
    date: "4. 12. 2026",
    dateValue: "2026-12-04",
    excerpt: "Malé poděkování všem, kdo čtou, poslouchají, sledují a pomáhají tvořit InEveryUniverse.",
    readingTime: "2 min čtení",
    coverClass: "community",
    coverEyebrow: "KOMUNITA",
    body: [
      { type: "paragraph", text: "InEveryUniverse tvoří příběhy, hudba, videa a především lidé, kteří se k nim vracejí. Děkujeme, že s námi objevujete jednotlivé části tohoto světa." },
      { type: "paragraph", text: "Budeme rádi, když se zapojíte do komunitních diskusí, podělíte se o své nápady nebo nám napíšete, co byste na webu chtěli najít příště." },
    ],
  },
];

const CATEGORIES = ["Vše", "Ze zákulisí", "Knihy", "Hudba", "Videa", "Komunita", "Oznámení"];

const FIREFLIES = [
  [5, 14, 0, 9], [12, 72, 2, 11], [19, 34, 4, 10], [27, 86, 1, 12],
  [34, 18, 5, 10], [42, 61, 3, 13], [51, 29, 1, 11], [58, 82, 6, 12],
  [66, 12, 2, 10], [73, 55, 5, 14], [81, 26, 0, 11], [88, 76, 4, 13],
  [94, 43, 3, 10], [24, 53, 7, 12], [47, 8, 6, 14], [77, 91, 2, 11],
];

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 5 5" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

function ArticleBody({ article }) {
  return (
    <div className="newsletter-article-body">
      {article.body.map((block, index) => {
        if (block.type === "heading") return <h2 key={index}>{block.text}</h2>;
        if (block.type === "quote") return <blockquote key={index}>{block.text}</blockquote>;
        if (block.type === "link") {
          return <Link className="newsletter-inline-link" to={block.href} key={index}>{block.text} <span>→</span></Link>;
        }
        return <p key={index}>{block.text}</p>;
      })}
    </div>
  );
}

function NewsletterPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState("Vše");
  const [searchText, setSearchText] = useState("");
  const filteredArticles = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase("cs");
    return NEWSLETTER_ARTICLES.filter((article) => {
      const matchesCategory = activeCategory === "Vše" || article.category === activeCategory;
      const searchable = `${article.title} ${article.category} ${article.excerpt} ${article.body.map((block) => block.text).join(" ")}`.toLocaleLowerCase("cs");
      return matchesCategory && (!query || searchable.includes(query));
    });
  }, [activeCategory, searchText]);

  const activeArticle = filteredArticles.find((article) => article.slug === slug) || filteredArticles[0] || null;

  function selectArticle(article) {
    navigate(`/community/newsletter/${article.slug}`);
  }

  return (
    <main className="newsletter-page" style={{ "--newsletter-background": `url("${newsletterBackground}")` }}>
      <div className="newsletter-atmosphere" aria-hidden="true">
        {FIREFLIES.map(([x, y, delay, duration], index) => (
          <span
            className="newsletter-firefly"
            key={index}
            style={{
              "--firefly-x": `${x}%`,
              "--firefly-y": `${y}%`,
              "--firefly-delay": `${delay}s`,
              "--firefly-duration": `${duration}s`,
            }}
          />
        ))}
      </div>
      <div className="newsletter-shell">
        <header className="newsletter-header">
          <div className="newsletter-header-top">
            <Link to="/community" className="newsletter-back">
              <ArrowLeftIcon />
              <span>Komunita</span>
            </Link>
            <span className="newsletter-brand">INEVERYUNIVERSE</span>
            <span className="newsletter-header-caption">NOVINKY · PŘÍBĚHY · ZÁKULISÍ</span>
          </div>

          <div className="newsletter-title-wrap">
            <h1 className="newsletter-title">Zápisky z vesmíru</h1>
            <p className="newsletter-subtitle">Všechno, co stojí za sdílení.</p>
          </div>

          <div className="newsletter-toolbar">
            <nav className="newsletter-categories" aria-label="Rubriky článků">
              {CATEGORIES.map((category) => (
                <button
                  type="button"
                  key={category}
                  className={`newsletter-category ${activeCategory === category ? "is-active" : ""}`}
                  onClick={() => setActiveCategory(category)}
                  aria-pressed={activeCategory === category}
                >
                  {category}
                </button>
              ))}
            </nav>

            <label className="newsletter-search">
              <SearchIcon />
              <input
                type="search"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Hledat články…"
                aria-label="Hledat články"
              />
              {searchText && (
                <button type="button" onClick={() => setSearchText("")} aria-label="Vymazat hledání">×</button>
              )}
            </label>
          </div>
        </header>

        <div className="newsletter-layout">
          <aside className="newsletter-recent-panel">
            <div className="newsletter-panel-heading">
              <span className="newsletter-heading-sparkle">✧</span>
              <h2>Nejnovější články</h2>
              <span className="newsletter-heading-line" />
              <span className="newsletter-count">{filteredArticles.length}</span>
            </div>

            <div className="newsletter-recent-list" aria-label="Seznam článků">
              {filteredArticles.length ? (
                <div
                  className="newsletter-recent-track"
                  style={{ "--recent-scroll-duration": `${Math.max(24, filteredArticles.length * 8)}s` }}
                >
                  {[0, 1].map((copyIndex) => (
                    <div
                      className="newsletter-recent-track-group"
                      key={`recent-copy-${copyIndex}`}
                      aria-hidden={copyIndex === 1 ? "true" : undefined}
                    >
                      {filteredArticles.map((article) => (
                        <button
                          type="button"
                          key={`${copyIndex}-${article.id}`}
                          className={`newsletter-recent-item ${copyIndex === 0 && activeArticle?.id === article.id ? "is-selected" : ""}`}
                          onClick={copyIndex === 0 ? () => selectArticle(article) : undefined}
                          tabIndex={copyIndex === 0 ? 0 : -1}
                          aria-hidden={copyIndex === 1 ? "true" : undefined}
                        >
                          <span className={`newsletter-thumb newsletter-cover-${article.coverClass}`} aria-hidden="true">
                            <span className="newsletter-thumb-glow">✦</span>
                          </span>
                          <span className="newsletter-recent-copy">
                            <span className="newsletter-recent-title">{article.title}</span>
                            <span className="newsletter-recent-meta">{article.date}</span>
                            <span className="newsletter-recent-category">{article.category}</span>
                          </span>
                          {copyIndex === 0 && activeArticle?.id === article.id && <span className="newsletter-selected-dot" />}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="newsletter-empty">
                  <span>✧</span>
                  <p>Nenašli jsme žádné články.</p>
                  <small>Zkus jinou rubriku nebo hledaný výraz.</small>
                </div>
              )}
            </div>
            <div className="newsletter-recent-footer">VYBER SI, CO SI PŘEČTEŠ <span>✦</span></div>
          </aside>

          <section className="newsletter-article-panel" aria-live="polite">
            {activeArticle ? (
              <>
                <div className="newsletter-article-scroll">
                  <div className={`newsletter-article-cover newsletter-cover-${activeArticle.coverClass}`}>
                    <div className="newsletter-cover-vignette" />
                    <span className="newsletter-cover-eyebrow">{activeArticle.coverEyebrow}</span>
                    <span className="newsletter-cover-date">{activeArticle.date}</span>
                    <span className="newsletter-cover-symbol" aria-hidden="true">✧</span>
                  </div>

                  <div className="newsletter-article-content">
                    <div className="newsletter-article-meta">
                      <div className="newsletter-article-meta-info">
                        <span className="newsletter-article-category">{activeArticle.category}</span>
                        <span>{activeArticle.readingTime}</span>
                      </div>
                      <CommentPanel
                        key={`newsletter-comments-${activeArticle.commentId}`}
                        targetType="newsletter_article"
                        targetId={activeArticle.commentId}
                        title={activeArticle.title}
                        theme="newsletter"
                        triggerContent={<img src={commentsIcon} alt="" />}
                        triggerClassName="newsletter-comments-trigger"
                        drawerClassName="newsletter-comments-drawer"
                      />
                    </div>
                    <h2 className="newsletter-article-title">{activeArticle.title}</h2>
                    <p className="newsletter-article-excerpt">{activeArticle.excerpt}</p>
                    <div className="newsletter-article-divider"><span>✦</span></div>
                    <ArticleBody article={activeArticle} />
                    <footer className="newsletter-article-footer">
                      <span>INEVERYUNIVERSE</span>
                      <span>✧</span>
                      <Link to="/community">ZPĚT DO KOMUNITY</Link>
                    </footer>
                  </div>
                </div>
              </>
            ) : (
              <div className="newsletter-no-article">
                <span>✧</span>
                <h2>Žádný článek k zobrazení</h2>
                <p>Zkus změnit výběr rubriky nebo hledání.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

export default NewsletterPage;
