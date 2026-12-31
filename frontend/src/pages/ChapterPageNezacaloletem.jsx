import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import {
    getChapters,
    getParts,
    recordChapterRead,
    completeChapterRead,
} from "../services/booksService";

import BookAccessGate from "../components/BookAccessGate";
import "./ChapterPageNezacaloletem.css";
import "./ChapterRichTextDisplay.css";

import libraryLogo from "../assets/images/library-logo.png";

import hotdog from "../assets/images/Nezacalo-to/hotdog.png";
import pumpkin from "../assets/images/Nezacalo-to/pumpkin.png";
import ice from "../assets/images/Nezacalo-to/ice.png";
import pills from "../assets/images/Nezacalo-to/pills.png";
import moto from "../assets/images/Nezacalo-to/moto.png";
import matcha from "../assets/images/Nezacalo-to/matcha.png";
import DragonflyLoader from "../components/DragonflyLoader";
import CommentPanel from "../components/CommentPanel";
import TimedSecretLink from "../components/TimedSecretLink";
import SecretSymbol from "../components/SecretSymbol";

const BOOK_ID = 1;

const ALLOWED_THEMES = [
    "summer",
    "autumn",
    "winter",
    "spring",
];

function ChapterPageNezacaloletemContent() {

    const { chapterId } = useParams();
    const navigate = useNavigate();

    const [chapter, setChapter] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [parts, setParts] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const recordedReadIds = useRef(new Set());
    const [winterVideoOpen, setWinterVideoOpen] = useState(false);
    const [autumnSecretOpen, setAutumnSecretOpen] = useState(false);
    const [autumnSecretImage, setAutumnSecretImage] = useState(0);
    const [autumnZoom, setAutumnZoom] = useState(1);
    const [autumnPan, setAutumnPan] = useState({ x: 0, y: 0 });
    const autumnDrag = useRef(null);

    const completedReadIds = useRef(new Set());
    useEffect(() => {
        if (!chapter || chapter.status !== "published" || chapter.access_status === "locked") return undefined;
        let activeSeconds = 0;
        let submitted = false;
        const reader = document.querySelector(".chapter-text:not(.chapter-locked-wrap)");
        if (!reader) return undefined;
        const progress = () => {
            const max = reader.scrollHeight - reader.clientHeight;
            return max <= 0 ? 100 : Math.min(100, Math.max(0, (reader.scrollTop / max) * 100));
        };
        const timer = window.setInterval(() => {
            if (document.visibilityState === "visible") activeSeconds += 1;
            if (!submitted && activeSeconds >= 30 && progress() >= 80) {
                submitted = true;
                const key = `${BOOK_ID}:${chapter.id}`;
                if (!completedReadIds.current.has(key)) {
                    completedReadIds.current.add(key);
                    completeChapterRead(BOOK_ID, chapter.id, { active_seconds: activeSeconds, scroll_percent: progress() })
                        .catch((error) => { completedReadIds.current.delete(key); console.warn("Nepodařilo se potvrdit dočtení kapitoly:", error); });
                }
            }
        }, 1000);
        return () => window.clearInterval(timer);
    }, [chapter]);

    useEffect(() => {

        async function loadChapter() {

            try {

                setLoading(true);
                setError("");

                const [chapterData, partsData] =
                    await Promise.all([
                        getChapters(BOOK_ID),
                        getParts(BOOK_ID),
                    ]);

                setChapters(chapterData);
                setParts(partsData);

                const foundChapter =
                    chapterData.find(
                        (item) =>
                            Number(item.id) ===
                            Number(chapterId)
                    );

                if (!foundChapter) {

                    setError(
                        "Kapitola nebyla nalezena."
                    );

                    setChapter(null);

                    return;
                }

                setChapter(foundChapter);

                if (foundChapter.status === "published" && foundChapter.access_status !== "locked") {
                    const readKey = `${BOOK_ID}:${foundChapter.id}`;
                    if (!recordedReadIds.current.has(readKey)) {
                        recordedReadIds.current.add(readKey);
                        recordChapterRead(BOOK_ID, foundChapter.id).catch((badgeError) => {
                            recordedReadIds.current.delete(readKey);
                            console.warn("Nepodařilo se zaznamenat přečtení kapitoly pro odznaky:", badgeError);
                        });
                    }
                }

            } catch (err) {

                console.error(err);

                setError(
                    err.message ||
                    "Nepodařilo se načíst kapitolu."
                );

            } finally {

                setLoading(false);

            }

        }

        loadChapter();

    }, [chapterId]);


    if (loading) {

        return (
            <main className="chapter-page chapter-summer">

                <div className="chapter-loading"><DragonflyLoader size={58} /></div>

            </main>
        );

    }


    if (error || !chapter) {

        return (
            <main className="chapter-page chapter-summer">

                <div className="chapter-error">

                    <h1>
                        {error ||
                            "Kapitola nebyla nalezena."}
                    </h1>

                    <button
                        type="button"
                        onClick={() =>
                            navigate(
                                "/books/nezacalo/chapters"
                            )
                        }
                    >
                        ← Zpět na kapitoly
                    </button>

                </div>

            </main>
        );

    }


    /* =========================================================
       ČÁST, KE KTERÉ KAPITOLA PATŘÍ
    ========================================================= */

    const foundPart = parts.find(
        (part) =>
            Number(part.id) ===
            Number(chapter.part_id)
    );


    /* =========================================================
       DESIGN ČÁSTI
    ========================================================= */

    const partTheme =
        foundPart &&
        ALLOWED_THEMES.includes(foundPart.theme)
            ? foundPart.theme
            : "summer";


    /* =========================================================
       PŘEDCHOZÍ / DALŠÍ KAPITOLA
    ========================================================= */

    const currentIndex =
        chapters.findIndex(
            (item) =>
                Number(item.id) ===
                Number(chapterId)
        );


    const previousChapter =
        currentIndex > 0
            ? chapters[currentIndex - 1]
            : null;


    const nextChapter =
        currentIndex >= 0 &&
        currentIndex < chapters.length - 1
            ? chapters[currentIndex + 1]
            : null;


    /* =========================================================
       DEKORACE PODLE DESIGNU
    ========================================================= */

    const renderDecoration = () => {

        /* =====================================================
           LÉTO
           VOZÍK VLEVO DOLE
        ===================================================== */

        if (partTheme === "summer") {

            return (
                <img
                    src={hotdog}
                    alt=""
                    className="chapter-decoration-summer"
                    aria-hidden="true"
                />
            );

        }


        /* =====================================================
           PODZIM
           DÝNĚ VPRAVO DOLE
        ===================================================== */

        if (partTheme === "autumn") {

            return (
                <img
                    src={pumpkin}
                    alt=""
                    className="chapter-decoration-autumn"
                    aria-hidden="true"
                />
            );

        }


        /* =====================================================
           ZIMA
           MATCHA VLEVO DOLE
           ICE VPRAVO DOLE
        ===================================================== */

        if (partTheme === "winter") {

            return (
                <>
                    <img
                        src={matcha}
                        alt=""
                        className="chapter-decoration-winter-matcha"
                        aria-hidden="true"
                    />

                    <img
                        src={ice}
                        alt=""
                        className="chapter-decoration-winter"
                        aria-hidden="true"
                    />
                </>
            );

        }


        /* =====================================================
           JARO
           MOTORKA VLEVO DOLE
           PILULKY VPRAVO DOLE
        ===================================================== */

        if (partTheme === "spring") {

            return (
                <>
                    <img
                        src={moto}
                        alt=""
                        className="chapter-decoration-spring-moto"
                        aria-hidden="true"
                    />

                    <img
                        src={pills}
                        alt=""
                        className="chapter-decoration-spring-pills"
                        aria-hidden="true"
                    />
                </>
            );

        }


        return null;

    };


    return (

        <main
            className={`chapter-page chapter-${partTheme}`}
        >

            {/* =========================================
                DEKORACE PODLE DESIGNU ČÁSTI
            ========================================= */}

            {renderDecoration()}

            {/* Tajné listy jsou pouze v této jediné podzimní kapitole (ID 41). */}
            {Number(chapter.id) === 41 && chapter.access_status !== "locked" && (
                <SecretSymbol
                    eggKey="autumn_leaves"
                    image="/odznaky/Interakce/Listy.webp"
                    alt="Tajný objev – listy"
                    className="chapter-autumn-secret-leaves"
                    onActivate={() => {
                        setAutumnSecretImage(0);
                        setAutumnZoom(1);
                        setAutumnPan({ x: 0, y: 0 });
                        setAutumnSecretOpen(true);
                    }}
                />
            )}

            {autumnSecretOpen && (
                <div
                    className="chapter-autumn-secret-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Tajné tetování"
                    onMouseDown={(event) => { if (event.target === event.currentTarget) setAutumnSecretOpen(false); }}
                >
                    <button type="button" className="chapter-autumn-secret-close" onClick={() => setAutumnSecretOpen(false)} aria-label="Vypnout" title="Vypnout">×</button>
                    <button type="button" className="chapter-autumn-secret-switch" onClick={() => {
                        setAutumnSecretImage((current) => current === 0 ? 1 : 0);
                        setAutumnZoom(1);
                        setAutumnPan({ x: 0, y: 0 });
                        autumnDrag.current = null;
                    }} aria-label="Přepnout obrázek">{autumnSecretImage === 0 ? "›" : "‹"}</button>
                    <div
                        className={`chapter-autumn-secret-image-wrap${autumnZoom > 1 ? " is-zoomed" : ""}`}
                        onWheel={(event) => {
                            event.preventDefault();
                            const rect = event.currentTarget.getBoundingClientRect();
                            const px = event.clientX - rect.left - rect.width / 2;
                            const py = event.clientY - rect.top - rect.height / 2;
                            setAutumnZoom((current) => {
                                const next = Math.max(1, Math.min(4, current * (event.deltaY < 0 ? 1.18 : 1 / 1.18)));
                                if (next === 1) setAutumnPan({ x: 0, y: 0 });
                                else {
                                    const ratio = next / current;
                                    setAutumnPan((pan) => ({ x: px - (px - pan.x) * ratio, y: py - (py - pan.y) * ratio }));
                                }
                                return next;
                            });
                        }}
                        onPointerDown={(event) => {
                            if (autumnZoom <= 1) return;
                            event.currentTarget.setPointerCapture(event.pointerId);
                            autumnDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: autumnPan.x, panY: autumnPan.y };
                        }}
                        onPointerMove={(event) => {
                            const drag = autumnDrag.current;
                            if (!drag || drag.pointerId !== event.pointerId) return;
                            setAutumnPan({ x: drag.panX + event.clientX - drag.x, y: drag.panY + event.clientY - drag.y });
                        }}
                        onPointerUp={(event) => {
                            if (autumnDrag.current?.pointerId === event.pointerId) autumnDrag.current = null;
                        }}
                        onPointerCancel={() => { autumnDrag.current = null; }}
                        onDoubleClick={() => { setAutumnZoom(1); setAutumnPan({ x: 0, y: 0 }); }}
                    >
                        <img
                            src={autumnSecretImage === 0 ? "/odznaky/Interakce/Tadatattoo.webp" : "/odznaky/Interakce/Matytattoo.webp"}
                            alt={autumnSecretImage === 0 ? "Tetování Tády" : "Tetování Matyho"}
                            draggable="false"
                            style={{ transform: `translate(${autumnPan.x}px, ${autumnPan.y}px) scale(${autumnZoom})` }}
                        />
                    </div>
                    <div className="chapter-autumn-secret-counter">{autumnZoom > 1 ? "Kolečkem přibliž · tažením posouvej · dvojklikem obnov" : "Kolečkem přibliž a tažením posouvej"} · {autumnSecretImage + 1} / 2</div>
                </div>
            )}

            {/* Tajná vánoční ozdoba – pouze zimní kapitola č. 8. */}
            {partTheme === "winter" && Number(chapter.id) === 8 && chapter.access_status !== "locked" && (
                <SecretSymbol
                    eggKey="winter_ornament"
                    image="/odznaky/Interakce/ozdoba.webp"
                    alt="Vánoční ozdoba – tajný objev"
                    className="chapter-winter-ornament-secret"
                    onActivate={() => setWinterVideoOpen(true)}
                />
            )}

            {winterVideoOpen && (
                <div
                    className="chapter-winter-video-overlay"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Vánoční bonusové video"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) setWinterVideoOpen(false);
                    }}
                >
                    <div className="chapter-winter-video-panel">
                        <button
                            type="button"
                            className="chapter-winter-video-close"
                            onClick={() => setWinterVideoOpen(false)}
                            aria-label="Vypnout video"
                            title="Vypnout"
                        >
                            ×
                        </button>
                        <div className="chapter-winter-video-frame">
                            <video
                                src="/odznaky/Interakce/vanoce.mp4"
                                controls
                                autoPlay
                                playsInline
                                preload="metadata"
                            >
                                Tvůj prohlížeč nepodporuje přehrávání videa.
                            </video>
                        </div>
                    </div>
                </div>
            )}

            {/* Tajný štětec je umístěn do jarní kapitoly č. 9 (Adri). */}
            {partTheme === "spring" && Number(chapter.id) === 9 && chapter.access_status !== "locked" && (
                <TimedSecretLink
                    eggKey="secret_brush"
                    to="/tajne/stetec"
                    image="/odznaky/Interakce/stetec.webp"
                    alt="Tajný objev"
                    className="timed-secret-brush-placement"
                    startMinute={22 * 60}
                    endMinute={24 * 60}
                />
            )}

            {/* =========================================
                HLAVIČKA
            ========================================= */}

            <header className="chapter-header">

                <img
                    src={libraryLogo}
                    alt=""
                    className="chapter-library-logo"
                    aria-hidden="true"
                />

                <button
                    type="button"
                    className="chapter-back"
                    onClick={() =>
                        navigate(
                            "/books/nezacalo/chapters"
                        )
                    }
                >
                    ← ZPĚT NA KAPITOLY
                </button>

            </header>


            {/* =========================================
                OBSAH KAPITOLY
            ========================================= */}

            <article className="chapter-content">

                <h1>
                    {chapter.title}
                </h1>


                {/* =====================================
                    SKUTEČNÝ TEXT Z EDITORU
                ===================================== */}

                {chapter.access_status === "locked" ? (
                    <div className="chapter-text chapter-locked-wrap">
                        <section className="chapter-locked-card" role="status" aria-live="polite">
                            <div className="chapter-locked-icon" aria-hidden="true">
                                <svg viewBox="0 0 64 64" focusable="false">
                                    <path d="M18 28v-8a14 14 0 0 1 28 0v8" />
                                    <rect x="12" y="28" width="40" height="29" rx="5" />
                                    <circle cx="32" cy="41" r="3" />
                                    <path d="M32 44v6" />
                                </svg>
                            </div>
                            <h2>Každý příběh má svůj čas.</h2>
                            <p>Tenhle ještě nenastal.</p>
                        </section>
                    </div>
                ) : (
                    <div
                        className="chapter-text"
                        dangerouslySetInnerHTML={{
                            __html:
                                chapter.content_html ||
                                "<p>Kapitola zatím nemá žádný text.</p>",
                        }}
                    />
                )}

            </article>


            {/* =========================================
                SPODNÍ PANELY
            ========================================= */}

            <div className="chapter-tools">

                <button
                    type="button"
                    onClick={() =>
                        navigate("/books/nezacalo")
                    }
                >
                    KNIHA
                </button>

                <button
                    type="button"
                    onClick={() =>
                        navigate(
                            "/project/1/volume/1/characters"
                        )
                    }
                >
                    POSTAVY
                </button>

                <button
                    type="button"
                    onClick={() =>
                        navigate(
                            "/books/nezacalo/videos"
                        )
                    }
                >
                    VIDEA
                </button>

                <button
                    type="button"
                    onClick={() =>
                        navigate(
                            `/soundtracks/books?book=volume:${chapter.volume_id ?? chapter.volumeId ?? 1}`
                        )
                    }
                >
                    SOUNDTRACK
                </button>

                {chapter.access_status !== "locked" && (
                    <CommentPanel
                        targetType="chapter"
                        targetId={chapter.id}
                        theme={partTheme}
                    />
                )}

            </div>


            {/* =========================================
                PŘEDCHOZÍ / DALŠÍ DÍL
            ========================================= */}

            <nav className="chapter-navigation">

                {previousChapter ? (

                    <button
                        type="button"
                        onClick={() =>
                            navigate(
                                `/books/nezacalo/chapters/${previousChapter.id}`
                            )
                        }
                    >
                        ← PŘEDCHOZÍ DÍL
                    </button>

                ) : (

                    <span></span>

                )}


                {nextChapter ? (

                    <button
                        type="button"
                        onClick={() =>
                            navigate(
                                `/books/nezacalo/chapters/${nextChapter.id}`
                            )
                        }
                    >
                        DALŠÍ DÍL →
                    </button>

                ) : (

                    <span></span>

                )}

            </nav>

        </main>
    );
}


export default function ChapterPageNezacaloletem() {
    return (
        <BookAccessGate bookId={1} volumeId={1}>
            <ChapterPageNezacaloletemContent />
        </BookAccessGate>
    );
}
