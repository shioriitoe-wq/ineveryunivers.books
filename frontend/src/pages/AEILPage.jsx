import { useEffect, useRef, useState } from "react";
import BackButton from "../components/BackButton";
import CommentPanel from "../components/CommentPanel";
import { Link } from "react-router-dom";
import "./aeil-page.css";
import { getPublicBookPanelAccess } from "../services/accessService";

import aeilGif from "../assets/images/AEIL/aeil-gif.mp4";
import aeilBase from "../assets/images/AEIL/aeil.webp";

import aeilLace from "../assets/images/AEIL/aeil-lace.webp";
import aeilText from "../assets/images/AEIL/aeil-text.webp";
import aeilLine from "../assets/images/AEIL/aeil-line.webp";

import charactersImage from "../assets/images/AEIL/aeil-characters.webp";
import chaptersImage from "../assets/images/AEIL/aeil-chapters.webp";
import videoImage from "../assets/images/AEIL/aeil-video.webp";
import soundtrackImage from "../assets/images/AEIL/aeil-soundtrack.webp";
import mapsImage from "../assets/images/AEIL/aeil-maps.webp";
import wordsImage from "../assets/images/AEIL/aeil-words.webp";
import aeilEntityImage from "../assets/images/AEIL/aeil-entita.webp";
import comments4Image from "../assets/images/comments4.png";

import startRead from "../assets/images/AEIL/aeil-start-read.webp";

import frameGold from "../assets/frames/frame-gold.png";
import frameSixPanels from "../assets/frames/frame-sixpanels.png";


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

const API_BASE = (import.meta.env.VITE_API_URL || (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://localhost:5000" : "https://ineveryunivers-books-api.onrender.com")).replace(/\/$/, "");

export default function AeilPage() {

    const BOOK_ID = 2;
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


    const [gifActive, setGifActive] = useState(false);
    const [gifKey, setGifKey] = useState(0);
    const [activeTouchPanel, setActiveTouchPanel] = useState(null);
    const [coverSecretMessage, setCoverSecretMessage] = useState("");
    const coverSecretRecorded = useRef(false);

    const handlePanelTouchEnd = (key, event) => {
        // První dotyk pouze aktivuje efekt (i u zamčeného panelu).
        // U zamčeného panelu se navigace blokuje vždy.
        if (panelDisabled(key) || activeTouchPanel !== key) {
            event.preventDefault();
            setActiveTouchPanel(key);
        }
    };


    const startGif = () => {

        setGifKey((previous) => previous + 1);

        setGifActive(true);

    };


    const stopGif = () => {

        setGifActive(false);

    };

    const handleCoverSecret = async () => {
        // Kliknutí má vždy viditelnou odezvu a zároveň spustí animaci obálky.
        startGif();
        if (coverSecretRecorded.current) {
            setCoverSecretMessage("Tajemství AEIL už máš objevené.");
            return;
        }

        const token = sessionStorage.getItem("userToken");
        if (!token) {
            setCoverSecretMessage("Tajemství se probudilo. Přihlas se, aby se objev uložil do tvých odznaků.");
            return;
        }

        setCoverSecretMessage("AEIL se probouzí…");
        try {
            const response = await fetch(`${API_BASE}/api/badge-events`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    event: "secret_found",
                    subject_key: "aeil_castle",
                    reference_key: "aeil_castle",
                    event_data: { egg_key: "aeil_castle", source: "aeil_cover_circle", page_path: "/books/aeil" }
                })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                setCoverSecretMessage(data?.message || "Objev se nepodařilo uložit. Zkus to prosím znovu.");
                return;
            }
            coverSecretRecorded.current = true;
            setCoverSecretMessage("Tajemství AEIL objeveno!");
            window.dispatchEvent(new Event("iu-auth-changed"));
        } catch (error) {
            console.error("Nepodařilo se uložit tajný objev AEIL:", error);
            setCoverSecretMessage("Tajemství se probudilo, ale nepodařilo se ho uložit. Zkus to znovu.");
        }
    };


    return (

        <main className="aeil-page">



            {/* =====================================================
                POZADÍ – KRAJKA
            ===================================================== */}

            <img
                src={aeilLace}
                alt=""
                className="aeil-lace"
                aria-hidden="true"
            />


            {/* =====================================================
                ZLATÉ JISKRY
            ===================================================== */}

            <div
                className="aeil-sparks aeil-sparks-one"
                aria-hidden="true"
            />

            <div
                className="aeil-sparks aeil-sparks-two"
                aria-hidden="true"
            />

            <div
                className="aeil-sparks aeil-sparks-three"
                aria-hidden="true"
            />


            {/* =====================================================
                ZPĚT
            ===================================================== */}

            <div className="aeil-back">

                <BackButton to="/books" />

            </div>


            {/* =====================================================
                HLAVNÍ HERO
            ===================================================== */}

            <section className="aeil-hero">


                {/* =================================================
                    HLAVNÍ KRUH
                ================================================= */}

                <div className="aeil-cover-area">

                    <div
                        className={`aeil-cover-wrapper ${gifActive ? "is-active" : ""}`}
                        onMouseEnter={() => {
                            if (!window.matchMedia("(pointer: coarse)").matches) startGif();
                        }}
                        onMouseLeave={() => {
                            if (!window.matchMedia("(pointer: coarse)").matches) stopGif();
                        }}
                        onClick={handleCoverSecret}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                handleCoverSecret();
                            }
                        }}
                        aria-label="Objevit tajemství AEIL"
                    >

                        <div className="aeil-cover-circle">


                            {/* =====================================
                                ZÁKLADNÍ OBRÁZEK
                            ===================================== */}

                            <img
                                src={aeilBase}
                                alt=""
                                className="aeil-cover-base"
                            />


                            {/* =====================================
                                GIF – POUZE PŘI HOVERU
                            ===================================== */}

                            {gifActive && (

                                <video
                                    key={gifKey}
                                    src={aeilGif}
                                    className="aeil-cover-gif"
                                    autoPlay
                                    muted
                                    playsInline
                                    preload="metadata"
                                    aria-hidden="true"
                                />

                            )}


                        </div>


                        {/* =========================================
                            ZLATÝ RÁMEČEK
                        ========================================= */}

                        <img
                            src={frameGold}
                            alt=""
                            className="aeil-cover-frame"
                            aria-hidden="true"
                        />

                    </div>

                    {coverSecretMessage && (
                        <div className="aeil-cover-secret-hint" role="status" aria-live="polite">
                            {coverSecretMessage}
                        </div>
                    )}

                </div>


                {/* =================================================
                    PRAVÁ ČÁST
                ================================================= */}

                <div className="aeil-intro">


                    {/* =================================================
                        AEIL
                    ================================================= */}

                    <div className="aeil-title">

                        <img
                            src={aeilText}
                            alt="AEIL"
                            className="aeil-title-image"
                        />

                    </div>


                    <p className="aeil-subtitle">
                        Ael'sha va'ren, va'ren ael'sha.
                    </p>


                    {/* =================================================
                        LINKA
                    ================================================= */}

                    <div className="aeil-line-wrapper">

                        <img
                            src={aeilLine}
                            alt=""
                            className="aeil-line"
                            aria-hidden="true"
                        />

                    </div>


                    {/* =================================================
                        TEXT
                    ================================================= */}

                    <div className="aeil-description">

                        <p>
                            Ve světě, kde magie dýchá a stíny šeptají,
                        </p>

                        <p>
                            začíná příběh, který změní vše.
                        </p>

                        <p>
                            Prozkoumejte svět Aeilu, jeho bytosti,
                        </p>

                        <p>
                            pravidla i minulost.
                        </p>

                    </div>


                    {/* =================================================
                        ZAČÍT ČÍST
                    ================================================= */}

                    <Link
                        to="/books/aeil/chapters/1"
                        className="aeil-read-button"
                    >

                        <img
                            src={startRead}
                            alt=""
                            className="aeil-start-read"
                        />

                        <span className="aeil-start-read-text">
                            ZAČÍT ČÍST
                        </span>

                    </Link>


                </div>

            </section>


            {/* =====================================================
                SPODNÍCH ŠEST PANELŮ
            ===================================================== */}

            <section className="aeil-panels">
                {!isPanelHidden("characters") && (
                    <Link to="/books/aeil/characters" className={`aeil-panel-wrapper ${isPanelLocked("characters") ? "is-locked" : ""} ${activeTouchPanel === "characters" ? "is-active" : ""}`} aria-disabled={panelDisabled("characters")} onTouchEnd={(event) => handlePanelTouchEnd("characters", event)} onClick={(event) => { if (panelDisabled("characters")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={charactersImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">POSTAVY</span>
                        {renderPanelLock("characters")}
                    </Link>
                )}
                {!isPanelHidden("chapters") && (
                    <Link to="/books/aeil/chapters" className={`aeil-panel-wrapper ${isPanelLocked("chapters") ? "is-locked" : ""} ${activeTouchPanel === "chapters" ? "is-active" : ""}`} aria-disabled={panelDisabled("chapters")} onTouchEnd={(event) => handlePanelTouchEnd("chapters", event)} onClick={(event) => { if (panelDisabled("chapters")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={chaptersImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">KAPITOLY</span>
                        {renderPanelLock("chapters")}
                    </Link>
                )}
                {!isPanelHidden("soundtrack") && (
                    <Link to="/soundtracks/books?book=book%3A2" className={`aeil-panel-wrapper ${isPanelLocked("soundtrack") ? "is-locked" : ""} ${activeTouchPanel === "soundtrack" ? "is-active" : ""}`} aria-disabled={panelDisabled("soundtrack")} onTouchEnd={(event) => handlePanelTouchEnd("soundtrack", event)} onClick={(event) => { if (panelDisabled("soundtrack")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={soundtrackImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">SOUNDTRACK</span>
                        {renderPanelLock("soundtrack")}
                    </Link>
                )}
                {!isPanelHidden("videos") && (
                    <div  className={`aeil-panel-wrapper ${isPanelLocked("videos") ? "is-locked" : ""} ${activeTouchPanel === "videos" ? "is-active" : ""}`} onTouchEnd={(event) => { if (!panelDisabled("videos")) setActiveTouchPanel("videos"); else event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={videoImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">VIDEA</span>
                        {renderPanelLock("videos")}
                    </div>
                )}
                {!isPanelHidden("map") && (
                    <Link to="/books/aeil/map" className={`aeil-panel-wrapper ${isPanelLocked("map") ? "is-locked" : ""} ${activeTouchPanel === "map" ? "is-active" : ""}`} aria-disabled={panelDisabled("map")} onTouchEnd={(event) => handlePanelTouchEnd("map", event)} onClick={(event) => { if (panelDisabled("map")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={mapsImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">MAPA</span>
                        {renderPanelLock("map")}
                    </Link>
                )}
                {!isPanelHidden("dictionary") && (
                    <Link to="/books/aeil/word" className={`aeil-panel-wrapper ${isPanelLocked("dictionary") ? "is-locked" : ""} ${activeTouchPanel === "dictionary" ? "is-active" : ""}`} aria-disabled={panelDisabled("dictionary")} onTouchEnd={(event) => handlePanelTouchEnd("dictionary", event)} onClick={(event) => { if (panelDisabled("dictionary")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={wordsImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">SLOVNÍK</span>
                        {renderPanelLock("dictionary")}
                    </Link>
                )}
                {!isPanelHidden("races") && (
                    <Link to="/books/aeil/races" className={`aeil-panel-wrapper ${isPanelLocked("races") ? "is-locked" : ""} ${activeTouchPanel === "races" ? "is-active" : ""}`} aria-disabled={panelDisabled("races")} onTouchEnd={(event) => handlePanelTouchEnd("races", event)} onClick={(event) => { if (panelDisabled("races")) event.preventDefault(); }}>
                        <div className="aeil-panel">
                            <img src={aeilEntityImage} alt="" className="aeil-panel-image" />
                        </div>
                        <img src={frameSixPanels} alt="" className="aeil-panel-frame" aria-hidden="true" />
                        <span className="aeil-panel-label">RASY</span>
                        {renderPanelLock("races")}
                    </Link>
                )}
            </section>

            {/* Komentáře k úvodní stránce AEIL */}
            <CommentPanel
                targetType="book"
                targetId={BOOK_ID}
                theme="aeil"
                triggerClassName="character-comments-trigger aeil-comments-trigger"
                triggerContent={
                    <img
                        src={comments4Image}
                        alt="Komentáře"
                        className="character-comments-trigger-image"
                    />
                }
            />

        </main>
    );
}
