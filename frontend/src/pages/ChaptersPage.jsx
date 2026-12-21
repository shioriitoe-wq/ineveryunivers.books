import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import BackButton from "../components/BackButton";
import { getChapters, getParts } from "../services/booksService";

import BookAccessGate from "../components/BookAccessGate";
import "./ChaptersPage.css";
import DragonflyLoader from "../components/DragonflyLoader";

const BOOK_ID = 1;

const SEASONS = [
  { title: "LÉTO", partNumber: 1, className: "summer-season", video: "/season-videos/summer.mp4" },
  { title: "PODZIM", partNumber: 2, className: "autumn-season", video: "/season-videos/autumn.mp4" },
  { title: "ZIMA", partNumber: 3, className: "winter-season", video: "/season-videos/winter.mp4" },
  { title: "JARO", partNumber: 4, className: "spring-season", video: "/season-videos/spring.mp4" },
];

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
      <rect x="4.5" y="10" width="15" height="11" rx="2" />
      <path d="M12 14v3" />
      <circle cx="12" cy="14" r=".7" />
    </svg>
  );
}

function LockedNotice({ compact = false }) {
  return (
    <span className={`chapter-lock-notice${compact ? " chapter-lock-notice-compact" : ""}`}>
      <span className="chapter-lock-icon">
        <LockIcon />
      </span>
      {!compact && (
        <span className="chapter-lock-copy">
          <strong>Každý příběh má svůj čas.</strong>
          <span>Tenhle ještě nenastal.</span>
        </span>
      )}
    </span>
  );
}

function ChapterSeason({ title, chapters, className, video, accessStatus = "active" }) {
  const listRef = useRef(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const [touchExpanded, setTouchExpanded] = useState(false);

  function updateScrollState() {
    const element = listRef.current;
    if (!element) return;

    const hasOverflow = element.scrollHeight > element.clientHeight + 2;
    setCanScrollUp(element.scrollTop > 2);
    setCanScrollDown(
      hasOverflow &&
      element.scrollTop + element.clientHeight < element.scrollHeight - 2
    );
  }

  useEffect(() => {
    const element = listRef.current;
    if (!element || accessStatus !== "active") return undefined;

    const update = () => requestAnimationFrame(updateScrollState);
    update();
    element.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", update);

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    resizeObserver?.observe(element);

    return () => {
      element.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", update);
      resizeObserver?.disconnect();
    };
  }, [chapters, accessStatus]);

  const seasonLocked = accessStatus === "locked";

  function handleSeasonTap(event) {
    if (!window.matchMedia("(hover: none)").matches || touchExpanded) return;
    if (event.target.closest("a")) return;
    event.preventDefault();
    setTouchExpanded(true);
  }

  return (
    <section
      className={`chapter-season ${className}${seasonLocked ? " chapter-season-locked" : ""}${touchExpanded ? " is-touch-expanded" : ""}`}
      onClick={handleSeasonTap}
    >
      <video
        className="chapter-season-image"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={`${title} – animované pozadí`}
      >
        <source src={video} type="video/mp4" />
      </video>

      <div className="chapter-season-overlay">
        <h2>{title}</h2>

        {seasonLocked ? (
          <div className="chapter-season-lock-content" role="group" aria-label={`${title} – uzamčeno`}>
            <LockedNotice />
          </div>
        ) : (
          <>
            <div
              className="chapter-list"
              ref={listRef}
              onMouseEnter={updateScrollState}
              onScroll={updateScrollState}
              aria-label={`Kapitoly – ${title.toLowerCase()}`}
            >
              {chapters.map((chapter) => {
                const chapterLocked = chapter.access_status === "locked";

                if (chapter.access_status === "hidden") return null;

                if (chapterLocked) {
                  return (
                    <span
                      className="chapter-list-item chapter-list-item-locked"
                      key={chapter.id}
                      aria-label={`Kapitola ${chapter.number}, uzamčeno`}
                      title="Každý příběh má svůj čas. Tenhle ještě nenastal."
                    >
                      <span>Kapitola {chapter.number}</span>
                      <LockedNotice compact />
                    </span>
                  );
                }

                return (
                  <Link
                    to={`/books/nezacalo/chapters/${chapter.id}`}
                    key={chapter.id}
                  >
                    Kapitola {chapter.number}
                  </Link>
                );
              })}
            </div>

            {canScrollUp && (
              <div className="chapter-scroll-arrow chapter-scroll-up" aria-hidden="true">↑</div>
            )}
            {canScrollDown && (
              <div className="chapter-scroll-arrow chapter-scroll-down" aria-hidden="true">↓</div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function ChaptersPageContent() {
  const [chapters, setChapters] = useState([]);
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        setLoading(true);
        setError("");

        const [chaptersData, partsData] = await Promise.all([
          getChapters(BOOK_ID),
          getParts(BOOK_ID),
        ]);

        if (cancelled) return;
        setChapters(Array.isArray(chaptersData) ? chaptersData : []);
        setParts(Array.isArray(partsData) ? partsData : []);
      } catch (err) {
        console.error("ChaptersPage – načítání kapitol:", err);
        if (!cancelled) {
          setError(err?.message || "Nepodařilo se načíst kapitoly.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  function chaptersForPart(partNumber) {
    const part = parts.find(
      (item) => Number(item.number) === Number(partNumber)
    );
    if (!part) return [];

    return chapters
      .filter((chapter) => Number(chapter.part_id) === Number(part.id))
      .sort((a, b) => Number(a.number) - Number(b.number));
  }

  if (loading) {
    return (
      <main className="chapters-page">
        <div className="chapters-loading"><DragonflyLoader size={58} /></div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="chapters-page">
        <div className="chapters-error">
          <p>{error}</p>
          <BackButton to="/books/nezacalo" />
        </div>
      </main>
    );
  }

  return (
    <main className="chapters-page">
      <div className="chapters-back">
        <BackButton to="/books/nezacalo" />
      </div>

      {SEASONS
        .map((season) => {
          const part = parts.find(
            (item) => Number(item.number) === Number(season.partNumber)
          );
          return { ...season, part };
        })
        .filter(({ part }) => part && part.access_status !== "hidden")
        .map((season) => (
          <ChapterSeason
            key={season.partNumber}
            title={season.title}
            chapters={chaptersForPart(season.partNumber)}
            className={season.className}
            video={season.video}
            accessStatus={season.part.access_status || "active"}
          />
        ))}
    </main>
  );
}

export default function ChaptersPage() {
  return (
    <BookAccessGate bookId={1} volumeId={1}>
      <ChaptersPageContent />
    </BookAccessGate>
  );
}
