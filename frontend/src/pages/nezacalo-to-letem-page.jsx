import { useEffect, useState } from "react";
import BackButton from "../components/BackButton";
import { getChapters } from "../services/booksService";
import { Link } from "react-router-dom";
import BookAccessGate from "../components/BookAccessGate";
import CommentPanel from "../components/CommentPanel";
import { getPublicBookPanelAccess } from "../services/accessService";
import "./nezacalo-to-letem-page.css";

import beachTexture from "../assets/images/Nezacalo-to/beach-texture.png";
import blueOrange from "../assets/images/Nezacalo-to/blue-orange.png";
import aquarel from "../assets/images/Nezacalo-to/aquarel.png";
import waves from "../assets/images/Nezacalo-to/waves.png";
import frameBlueOrange from "../assets/frames/frame-blue-orange.png";
import startRead from "../assets/images/Nezacalo-to/start-read.png";
import fourSeasons from "../assets/images/Nezacalo-to/four-seasons.png";
import charactersImage from "../assets/images/Nezacalo-to/charakters.png";
import chaptersImage from "../assets/images/Nezacalo-to/chapters.png";
import photoImage from "../assets/images/Nezacalo-to/photo.png";
import musicImage from "../assets/images/Nezacalo-to/music.png";
import commentsImage from "../assets/images/Nezacalo-to/coments.png";

function NezacaloToLetemPageContent() {
    const [firstPublishedChapterId, setFirstPublishedChapterId] = useState(null);
    const [panelAccess, setPanelAccess] = useState({});
    const [panelAccessLoaded, setPanelAccessLoaded] = useState(false);

    useEffect(() => {
        let active = true;
        getPublicBookPanelAccess(1)
            .then((items) => { if (active) setPanelAccess(items); })
            .catch((error) => console.error("Nepodařilo se načíst přístup k panelům:", error))
            .finally(() => { if (active) setPanelAccessLoaded(true); });
        return () => { active = false; };
    }, []);

    const panelState = (key) => !panelAccessLoaded
        ? "loading"
        : (panelAccess[key]?.access_status || "active");
    const panelLock = (key) => panelState(key) === "locked";
    const panelHidden = (key) => panelState(key) === "hidden";
    const renderPanelLock = (key) => panelLock(key) ? (
        <>
            <span className="summer-panel-lock" aria-label="Zamčeno">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
                    <rect x="4.5" y="10" width="15" height="11" rx="2" />
                    <path d="M12 14v3" />
                    <circle cx="12" cy="14" r=".7" />
                </svg>
            </span>
            <span className="summer-panel-lock-note">
                <strong>Každý příběh má svůj čas.</strong>
                <span>Tenhle ještě nenastal.</span>
            </span>
        </>
    ) : null;

    useEffect(() => {
        let active = true;
        getChapters(1)
            .then((items) => {
                if (!active) return;
                const first = (Array.isArray(items) ? items : [])
                    .filter((chapter) => chapter.status === "published")
                    .sort((a, b) => {
                        const byNumber = (Number(a.number) || 0) - (Number(b.number) || 0);
                        return byNumber || (Number(a.id) - Number(b.id));
                    })[0];
                setFirstPublishedChapterId(first?.id ?? null);
            })
            .catch((error) => {
                console.error("Nepodařilo se načíst první publikovanou kapitolu:", error);
                if (active) setFirstPublishedChapterId(null);
            });
        return () => { active = false; };
    }, []);

    return (
        <main className="summer-page">

            {/* =====================================================
                POZADÍ – BEACH TEXTURE
            ===================================================== */}

            <img
                src={beachTexture}
                alt=""
                className="summer-beach-texture"
                aria-hidden="true"
            />


            {/* =====================================================
                BLUE / ORANGE AKVAREL
            ===================================================== */}

            <img
                src={blueOrange}
                alt=""
                className="summer-blue-orange"
                aria-hidden="true"
            />

            <img
                src={aquarel}
                alt=""
                className="summer-aquarel"
                aria-hidden="true"
            />

            <img
                src={waves}
                alt=""
                className="summer-waves"
                aria-hidden="true"
            />


            {/* =====================================================
                ZPĚT
            ===================================================== */}

            <div className="summer-back">

                <BackButton to="/books/nezacalo-series" />

            </div>


            {/* =====================================================
                HLAVNÍ HERO
            ===================================================== */}

            <section className="summer-hero">


                {/* =================================================
                    LEVÁ ČÁST – OBAL KNIHY
                ================================================= */}

                <div className="summer-cover-area">

                    <div className="summer-cover-wrapper">

                        <div className="summer-cover-circle">

                            <img
                                src={fourSeasons}
                                alt=""
                                className="summer-four-seasons"
                            />

                        </div>


                        <img
                            src={frameBlueOrange}
                            alt=""
                            className="summer-cover-frame"
                            aria-hidden="true"
                        />

                    </div>

                </div>


                {/* =================================================
                    PRAVÁ ČÁST – TEXT
                ================================================= */}

                <div className="summer-intro">

                    <h1>
                        (NE)ZAČALO TO LÉTEM
                    </h1>

                    <div className="summer-divider"></div>


                    {/* =================================================
                        ČTYŘI ŘÁDKY POD SEBOU
                    ================================================= */}

                    <div className="summer-description">

                        <p>Léto je pro začátky.</p>
                        <p>Podzim pro otázky.</p>
                        <p>Zima pro pravdu.</p>
                        <p>A jaro pro rozhodnutí.</p>

                    </div>


                    {/* =================================================
                        ZAČÍT ČÍST – PRVNÍ KAPITOLA
                    ================================================= */}

                    <Link
                        to={firstPublishedChapterId
                            ? `/books/nezacalo/chapters/${firstPublishedChapterId}`
                            : "/books/nezacalo/chapters"}
                        className={`summer-read-button${firstPublishedChapterId ? "" : " is-unavailable"}`}
                        aria-disabled={!firstPublishedChapterId}
                        onClick={(event) => {
                            if (!firstPublishedChapterId) event.preventDefault();
                        }}
                    >

                        <img
                            src={startRead}
                            alt=""
                            className="summer-start-read"
                        />

                        <span className="summer-start-read-text">
                            ZAČÍT ČÍST
                        </span>

                    </Link>

                </div>

            </section>


            {/* =====================================================
                SPODNÍ ČTYŘI PANELY
            ===================================================== */}

            <section className="summer-panels">
                {!panelHidden("characters") && (
                    <Link
                        to="/project/1/volume/1/characters"
                        className={`summer-panel-wrapper ${panelLock("characters") ? "is-locked" : ""}`}
                        aria-disabled={panelLock("characters") || !panelAccessLoaded}
                        onClick={(event) => { if (panelLock("characters") || !panelAccessLoaded) event.preventDefault(); }}
                    >
                        <div className="summer-panel">
                            <img src={charactersImage} alt="" className="summer-panel-image" />
                        </div>
                        <img src={frameBlueOrange} alt="" className="summer-panel-frame" aria-hidden="true" />
                        <span className="summer-panel-label">POSTAVY</span>
                        {renderPanelLock("characters")}
                    </Link>
                )}

                {!panelHidden("chapters") && (
                    <Link
                        to="/books/nezacalo/chapters"
                        className={`summer-panel-wrapper ${panelLock("chapters") ? "is-locked" : ""}`}
                        aria-disabled={panelLock("chapters") || !panelAccessLoaded}
                        onClick={(event) => { if (panelLock("chapters") || !panelAccessLoaded) event.preventDefault(); }}
                    >
                        <div className="summer-panel">
                            <img src={chaptersImage} alt="" className="summer-panel-image" />
                        </div>
                        <img src={frameBlueOrange} alt="" className="summer-panel-frame" aria-hidden="true" />
                        <span className="summer-panel-label">KAPITOLY</span>
                        {renderPanelLock("chapters")}
                    </Link>
                )}

                {!panelHidden("videos") && (
                    <div className={`summer-panel-wrapper ${panelLock("videos") ? "is-locked" : ""}`} aria-disabled={panelLock("videos") || !panelAccessLoaded}>
                        <div className="summer-panel">
                            <img src={photoImage} alt="" className="summer-panel-image" />
                        </div>
                        <img src={frameBlueOrange} alt="" className="summer-panel-frame" aria-hidden="true" />
                        <span className="summer-panel-label">VIDEA</span>
                        {renderPanelLock("videos")}
                    </div>
                )}

                {!panelHidden("soundtrack") && (
                    <Link
                        to="/soundtracks/books?book=volume-number%3A1%3A1"
                        className={`summer-panel-wrapper ${panelLock("soundtrack") ? "is-locked" : ""}`}
                        aria-disabled={panelLock("soundtrack") || !panelAccessLoaded}
                        onClick={(event) => { if (panelLock("soundtrack") || !panelAccessLoaded) event.preventDefault(); }}
                    >
                        <div className="summer-panel">
                            <img src={musicImage} alt="" className="summer-panel-image" />
                        </div>
                        <img src={frameBlueOrange} alt="" className="summer-panel-frame" aria-hidden="true" />
                        <span className="summer-panel-label">SOUNDTRACK</span>
                        {renderPanelLock("soundtrack")}
                    </Link>
                )}

                <CommentPanel
                    targetType="book"
                    targetId={1}
                    theme="summer"
                    triggerClassName="summer-panel-wrapper summer-comments-panel"
                    triggerContent={
                        <>
                            <div className="summer-panel">
                                <img src={commentsImage} alt="" className="summer-panel-image" />
                            </div>
                            <img src={frameBlueOrange} alt="" className="summer-panel-frame" aria-hidden="true" />
                            <span className="summer-panel-label">KOMENTÁŘE</span>
                        </>
                    }
                />
            </section>

        </main>
    );
}



export default function NezacaloToLetemPage() {
    return (
        <BookAccessGate bookId={1} volumeId={1}>
            <NezacaloToLetemPageContent />
        </BookAccessGate>
    );
}
