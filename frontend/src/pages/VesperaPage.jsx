import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import BackButton from "../components/BackButton";
import CommentPanel from "../components/CommentPanel";
import "./vespera-page.css";
import { getPublicBookPanelAccess } from "../services/accessService";

/* =========================================================
   HLAVNÍ OBRÁZKY VESPERA
========================================================= */

import vesperaBase
    from "../assets/images/Vespera/vespera.webp";

import vesperaStart
    from "../assets/images/Vespera/vespera-start.webp";

import vesperaBack
    from "../assets/images/Vespera/vespera-back.webp";




/* =========================================================
   SEDM PANELŮ
========================================================= */

import charactersImage
    from "../assets/images/Vespera/vespera-characters.webp";

import chaptersImage
    from "../assets/images/Vespera/vespera-chapters.webp";

import soundtrackImage
    from "../assets/images/Vespera/vespera-soundtrack.webp";

import videoImage
    from "../assets/images/Vespera/vespera-video.webp";

import mapImage
    from "../assets/images/Vespera/vespera-map.webp";

import wordsImage
    from "../assets/images/Vespera/vespera-words.webp";

import documentsImage
    from "../assets/images/Vespera/vespera-documents.webp";


/* =========================================================
   KOVOVÝ RÁMEČEK
========================================================= */

import vesperaFrame
    from "../assets/frames/vespera-frame.png";

import comments5Image
    from "../assets/images/comments5.png";


const renderAccessLock = (locked) => locked ? (
    <>
        <span className="book-panel-access-lock" aria-label="Zamčeno">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
                <rect x="4.5" y="10" width="15" height="11" rx="2" />
                <path d="M12 14v3" />
                <circle cx="12" cy="14" r=".7" />
            </svg>
        </span>
        <span className="book-panel-access-note">
            <strong>Každý příběh má svůj čas.</strong>
            <span>Tenhle ještě nenastal.</span>
        </span>
    </>
) : null;

export default function VesperaPage() {

    const BOOK_ID = 3;
    const [panelAccess, setPanelAccess] = useState({});
    const [panelAccessLoaded, setPanelAccessLoaded] = useState(false);

    useEffect(() => {
        let active = true;
        getPublicBookPanelAccess(BOOK_ID)
            .then((items) => { if (active) setPanelAccess(items); })
            .catch((error) => console.error("Nepodařilo se načíst přístup k panelům:", error))
            .finally(() => { if (active) setPanelAccessLoaded(true); });
        return () => { active = false; };
    }, []);

    const isPanelLocked = (key) => panelAccess[key]?.access_status === "locked";
    const isPanelHidden = (key) => panelAccess[key]?.access_status === "hidden";
    const panelDisabled = (key) => !panelAccessLoaded || isPanelLocked(key);
    const renderPanelLock = (key) => renderAccessLock(isPanelLocked(key));



    /* =====================================================
       VIDEO
    ===================================================== */

    const [videoActive, setVideoActive] = useState(false);
    const videoRef = useRef(null);

    const startVideo = () => {
        setVideoActive(true);

        const video = videoRef.current;

        if (video) {
            video.currentTime = 0;
            video.play().catch(() => {});
        }
    };

    const stopVideo = () => {
        setVideoActive(false);

        const video = videoRef.current;

        if (video) {
            video.pause();
            video.currentTime = 0;
        }
    };


    return (
        <main
            className="vespera-page"
            style={{
                "--vespera-background-image": `url(${vesperaBack})`
            }}
        >

            {/* =================================================
                SVĚTLUŠKY
            ================================================= */}

            <div
                className="vespera-fireflies"
                aria-hidden="true"
            >
                {Array.from({ length: 46 }, (_, index) => (
                    <span
                        key={index}
                        className={`vespera-firefly fly-${String(index + 1).padStart(2, "0")}`}
                    />
                ))}
            </div>


            {/* =================================================
                HLAVNÍ OBSAH
            ================================================= */}

            <div className="vespera-content">

                {/* =================================================
                    ZPĚT
                ================================================= */}

                <button
  className="dictionary-back"
  onClick={() => window.history.back()}
  aria-label="Zpět"
>
  ←
</button>


                {/* =================================================
                    HERO
                ================================================= */}

                <section className="vespera-hero">


                    {/* =================================================
                        PRAVÁ ČÁST – ZÁKAZ VSTUPU / ZAČÍT ČÍST
                    ================================================= */}

                    <div className="vespera-read-area">

                        <Link
                            to="/books/vespera/chapters/1"
                            className="vespera-read-button"
                        >
                            <img
                                src={vesperaStart}
                                alt="Začít číst"
                                className="vespera-start-image"
                            />
                        </Link>

                    </div>

                </section>


                {/* =================================================
                    SEDM PANELŮ
                ================================================= */}

                <section className="vespera-panels">
                    {!isPanelHidden("characters") && (
                        <Link to="/books/vespera/characters" className={`vespera-panel-wrapper ${isPanelLocked("characters") ? "is-locked" : ""}`} aria-disabled={panelDisabled("characters")} onClick={(event) => { if (panelDisabled("characters")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={charactersImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">POSTAVY</span>
                            {renderPanelLock("characters")}
                        </Link>
                    )}
                    {!isPanelHidden("chapters") && (
                        <Link to="/books/vespera/chapters" className={`vespera-panel-wrapper ${isPanelLocked("chapters") ? "is-locked" : ""}`} aria-disabled={panelDisabled("chapters")} onClick={(event) => { if (panelDisabled("chapters")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={chaptersImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">KAPITOLY</span>
                            {renderPanelLock("chapters")}
                        </Link>
                    )}
                    {!isPanelHidden("soundtrack") && (
                        <Link to="/soundtracks/books?book=book%3A3" className={`vespera-panel-wrapper ${isPanelLocked("soundtrack") ? "is-locked" : ""}`} aria-disabled={panelDisabled("soundtrack")} onClick={(event) => { if (panelDisabled("soundtrack")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={soundtrackImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">SOUNDTRACK</span>
                            {renderPanelLock("soundtrack")}
                        </Link>
                    )}
                    {!isPanelHidden("videos") && (
                        <div  className={`vespera-panel-wrapper ${isPanelLocked("videos") ? "is-locked" : ""}`}>
                            <div className="vespera-panel">
                                <img src={videoImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">VIDEA</span>
                            {renderPanelLock("videos")}
                        </div>
                    )}
                    {!isPanelHidden("map") && (
                        <Link to="/books/vespera/map" className={`vespera-panel-wrapper ${isPanelLocked("map") ? "is-locked" : ""}`} aria-disabled={panelDisabled("map")} onClick={(event) => { if (panelDisabled("map")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={mapImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">MAPA</span>
                            {renderPanelLock("map")}
                        </Link>
                    )}
                    {!isPanelHidden("dictionary") && (
                        <Link to="/books/vespera/word" className={`vespera-panel-wrapper ${isPanelLocked("dictionary") ? "is-locked" : ""}`} aria-disabled={panelDisabled("dictionary")} onClick={(event) => { if (panelDisabled("dictionary")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={wordsImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">SLOVNÍK</span>
                            {renderPanelLock("dictionary")}
                        </Link>
                    )}
                    {!isPanelHidden("documents") && (
                        <Link to="/books/vespera/documents" className={`vespera-panel-wrapper ${isPanelLocked("documents") ? "is-locked" : ""}`} aria-disabled={panelDisabled("documents")} onClick={(event) => { if (panelDisabled("documents")) event.preventDefault(); }}>
                            <div className="vespera-panel">
                                <img src={documentsImage} alt="" className="vespera-panel-image" />
                            </div>
                            <img src={vesperaFrame} alt="" className="vespera-panel-frame" aria-hidden="true" />
                            <span className="vespera-panel-label">DOKUMENTY</span>
                            {renderPanelLock("documents")}
                        </Link>
                    )}
                </section>

            </div>

            <CommentPanel
                targetType="book"
                targetId={BOOK_ID}
                theme="vespera-glass"
                triggerClassName="vespera-comments-trigger"
                drawerClassName="vespera-comments-drawer"
                triggerContent={<img src={comments5Image} alt="Otevřít komentáře" />}
            />

        </main>
    );
}