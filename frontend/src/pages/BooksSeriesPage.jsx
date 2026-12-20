import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { getVolumes } from "../services/booksService";
import BackButton from "../components/BackButton";
import BookAccessGate from "../components/BookAccessGate";
import CommentPanel from "../components/CommentPanel";
import "./BooksSeriesPage.css";

import libraryLogo from "../assets/images/library-logo.png";
import commentsImage from "../assets/images/comments2.png";

import panelLetem from "../assets/images/panels/panel-nezacalo-letem.png";
import panelNami from "../assets/images/panels/panel-nezacalo-nami.png";
import panelSpravne from "../assets/images/panels/panel-nezacalo-spravne.png";
import panelTady from "../assets/images/panels/panel-nezacalo-tady.png";
import panelTemnotou from "../assets/images/panels/panel-nezacalo-v-temnote.png";

import texture from "../assets/images/Nezacalo-to/texture.png";
import house from "../assets/images/Nezacalo-to/house.png";
import threeStars from "../assets/images/Nezacalo-to/threestars.png";
import motto from "../assets/images/Nezacalo-to/motto.png";
import DragonflyLoader from "../components/DragonflyLoader";

const VOLUME_PRESENTATION = {
  1: { title: "(Ne)začalo to létem", hover: "Tady začíná problém.", image: panelLetem, className: "panel-summer" },
  2: { title: "(Ne)začalo to správně", hover: "Odvážná volba.", image: panelSpravne, className: "panel-message" },
  3: { title: "(Ne)začalo to v temnotě", hover: "Nebojíš se tmy?", image: panelTemnotou, className: "panel-dream" },
  4: { title: "(Ne)začalo to tady", hover: "Co by se mohlo pokazit?", image: panelTady, className: "panel-story" },
  5: { title: "(Ne)začalo to naším příběhem", hover: "Dobrá volba. Asi.", image: panelNami, className: "panel-story-blue" },
};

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

function VolumeLockNotice() {
  return (
    <span className="series-volume-lock" aria-label="Zamčený svazek">
      <span className="series-volume-lock-copy">
        <strong>Každý příběh má svůj čas.</strong>
        <span>Tenhle ještě nenastal.</span>
      </span>
      <span className="series-volume-lock-icon"><LockIcon /></span>
    </span>
  );
}

function BooksSeriesPageContent() {
  const [volumes, setVolumes] = useState([]);
  const [loadingVolumes, setLoadingVolumes] = useState(true);
  const [volumesError, setVolumesError] = useState("");
  const [activeTouchVolumeId, setActiveTouchVolumeId] = useState(null);

  useEffect(() => {
    let active = true;
    getVolumes(1)
      .then((data) => {
        if (!active) return;
        setVolumes(Array.isArray(data) ? data : []);
      })
      .catch((error) => {
        console.error("Nepodařilo se načíst veřejné svazky knihy.", error);
        if (active) {
          setVolumes([]);
          setVolumesError("Svazky se nepodařilo načíst.");
        }
      })
      .finally(() => {
        if (active) setLoadingVolumes(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <main
      className="books-series-page"
      style={{
        backgroundImage: `url(${texture})`,
      }}
    >

      {/* =========================================
          PAPÍROVÁ TEXTURA
          ========================================= */}

      <div className="paper-texture" aria-hidden="true" />


      {/* =========================================
          TŘPYTKY
          ========================================= */}

      <div className="series-sparkles" aria-hidden="true">

        <span className="sparkle tiny c-summer s1"></span>
        <span className="sparkle tiny c-message s2"></span>
        <span className="sparkle tiny c-dream s3"></span>
        <span className="sparkle tiny c-story s4"></span>
        <span className="sparkle tiny c-blue s5"></span>

        <span className="sparkle tiny c-summer s6"></span>
        <span className="sparkle tiny c-message s7"></span>
        <span className="sparkle tiny c-dream s8"></span>
        <span className="sparkle tiny c-story s9"></span>
        <span className="sparkle tiny c-blue s10"></span>

        <span className="sparkle tiny c-summer s11"></span>
        <span className="sparkle tiny c-message s12"></span>
        <span className="sparkle tiny c-dream s13"></span>
        <span className="sparkle tiny c-blue s14"></span>
        <span className="sparkle tiny c-story s15"></span>

        <span className="sparkle tiny c-summer s16"></span>
        <span className="sparkle tiny c-message s17"></span>
        <span className="sparkle tiny c-dream s18"></span>
        <span className="sparkle tiny c-blue s19"></span>
        <span className="sparkle tiny c-story s20"></span>


        <span className="sparkle medium c-summer s21"></span>
        <span className="sparkle medium c-message s22"></span>
        <span className="sparkle medium c-dream s23"></span>
        <span className="sparkle medium c-story s24"></span>
        <span className="sparkle medium c-blue s25"></span>

        <span className="sparkle medium c-summer s26"></span>
        <span className="sparkle medium c-message s27"></span>
        <span className="sparkle medium c-dream s28"></span>
        <span className="sparkle medium c-blue s29"></span>
        <span className="sparkle medium c-story s30"></span>

        <span className="sparkle medium c-summer s31"></span>
        <span className="sparkle medium c-message s32"></span>
        <span className="sparkle medium c-dream s33"></span>
        <span className="sparkle medium c-story s34"></span>
        <span className="sparkle medium c-blue s35"></span>


        <span className="sparkle large c-summer s36"></span>
        <span className="sparkle large c-message s37"></span>
        <span className="sparkle large c-dream s38"></span>
        <span className="sparkle large c-story s39"></span>
        <span className="sparkle large c-blue s40"></span>

      </div>


      {/* =========================================
          HLAVIČKA
          ========================================= */}

      <header className="series-header">

        <div className="series-top-row">

          <BackButton to="/books" />

          <div className="series-site-name">
            ineveryunivers.books
          </div>

        </div>


        <div className="series-logo-wrap">

          <img
            src={libraryLogo}
            alt=""
            className="series-logo"
          />

        </div>

      </header>


      {/* =========================================
          PANELY
          ========================================= */}

      <section className="series-panels">


        {/* DEKORACE */}

        <img
          src={house}
          alt=""
          className="series-house"
          aria-hidden="true"
        />

        <img
          src={threeStars}
          alt=""
          className="series-stars"
          aria-hidden="true"
        />

        <img
          src={motto}
          alt=""
          className="series-motto"
          aria-hidden="true"
        />


        {loadingVolumes ? (
          <div className="series-loading"><DragonflyLoader size={58} /></div>
        ) : volumesError ? (
          <div className="series-error">{volumesError}</div>
        ) : (
          volumes
            .filter((volume) => volume.access_status !== "hidden")
            .slice()
            .sort((a, b) => Number(a.number || a.id) - Number(b.number || b.id))
            .map((volume) => {
              const number = Number(volume.number || volume.id);
              const presentation = VOLUME_PRESENTATION[number] || {};
              const title = presentation.title || volume.title || `Svazek ${number}`;
              const hover = presentation.hover || "Otevřít svazek.";
              const image = presentation.image || panelLetem;
              const className = presentation.className || "panel-summer";
              const to = number === 1
                ? "/books/nezacalo"
                : `/books/nezacalo/volume/${volume.id}`;

              const locked = volume.access_status === "locked" || volume.locked === true;
              const isTouchActive = String(activeTouchVolumeId) === String(volume.id);
              const slotClassName = `series-panel-slot${isTouchActive ? " is-touch-active" : ""}`;
              const handlePanelTap = (event) => {
                // Na desktopu ponecháváme původní hover a běžné kliknutí.
                if (!window.matchMedia("(hover: none)").matches) return;

                if (!isTouchActive) {
                  // První klepnutí pouze odhalí alternativní text.
                  event.preventDefault();
                  setActiveTouchVolumeId(volume.id);
                } else {
                  // Druhé klepnutí pokračuje na svazek.
                  setActiveTouchVolumeId(null);
                }
              };
              const panelContent = (
                <>
                  <img src={image} alt="" className="brush-panel" />
                  <span className="panel-text panel-text-normal">{title}</span>
                  <span className="panel-text panel-text-hover">{hover}</span>
                </>
              );

              return (
                <div key={volume.id} className={slotClassName}>
                  {locked ? (
                    <div
                      className={`series-panel ${className} series-panel-locked`}
                      aria-disabled="true"
                      aria-expanded={isTouchActive}
                      aria-label={`${title} – zamčený svazek`}
                      title="Tento svazek je zamčený"
                      onClick={handlePanelTap}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setActiveTouchVolumeId(isTouchActive ? null : volume.id);
                        }
                      }}
                    >
                      {panelContent}
                    </div>
                  ) : (
                    <Link
                      to={to}
                      className={`series-panel ${className}`}
                      onClick={handlePanelTap}
                      aria-expanded={isTouchActive}
                    >
                      {panelContent}
                    </Link>
                  )}
                  {locked && <VolumeLockNotice />}
                </div>
              );
            })
        )}
      </section>


      {/* =========================================
          PATIČKA
          ========================================= */}

      <footer className="series-footer">

        <div className="series-footer-line"></div>

        <div className="series-footer-content">

          <span>
            Vyber si problém. Máme jich dost.
          </span>

          <span className="series-heart">
            ♡
          </span>

        </div>

      </footer>

      {/* Samostatné komentáře k celé sérii (Ne)začalo to. */}
      <CommentPanel
        targetType="book"
        targetId={1}
        theme="series-gold"
        triggerClassName="series-comments-trigger"
        triggerContent={
          <img
            src={commentsImage}
            alt="Komentáře"
            className="series-comments-trigger-image"
          />
        }
      />

    </main>
  );
}


export default function BooksSeriesPage() {
    return (
        <BookAccessGate bookId={1}>
            <BooksSeriesPageContent />
        </BookAccessGate>
    );
}
