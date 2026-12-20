import { useEffect, useState } from "react";
import "./OrientationGuard.css";

const MOBILE_PORTRAIT_QUERY =
  "(max-width: 600px) and (orientation: portrait) and (pointer: coarse)";

function OrientationGuard() {
  const [shouldAskToRotate, setShouldAskToRotate] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;

    const mediaQuery = window.matchMedia(MOBILE_PORTRAIT_QUERY);
    const updateOrientation = () => setShouldAskToRotate(mediaQuery.matches);

    updateOrientation();
    mediaQuery.addEventListener?.("change", updateOrientation);
    // Fallback for older mobile browsers that do not support MediaQueryList change.
    window.addEventListener("orientationchange", updateOrientation);
    window.addEventListener("resize", updateOrientation);

    return () => {
      mediaQuery.removeEventListener?.("change", updateOrientation);
      window.removeEventListener("orientationchange", updateOrientation);
      window.removeEventListener("resize", updateOrientation);
    };
  }, []);

  if (!shouldAskToRotate) return null;

  return (
    <div
      className="iu-orientation-guard"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iu-orientation-title"
      aria-describedby="iu-orientation-description"
    >
      <div className="iu-orientation-card">
        <div className="iu-orientation-ornament" aria-hidden="true">
          <span className="iu-orientation-star iu-orientation-star-one">✦</span>
          <span className="iu-orientation-star iu-orientation-star-two">✧</span>
          <span className="iu-orientation-star iu-orientation-star-three">·</span>
        </div>

        <div className="iu-orientation-symbol" aria-hidden="true">
          <svg viewBox="0 0 180 112" fill="none">
            <path
              className="iu-orientation-orbit"
              d="M39 79C20 65 19 39 34 22C49 5 75 4 93 16"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="3 5"
            />
            <path
              d="M85 10L96 16L84 22"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <g className="iu-orientation-phone">
              <rect x="72" y="23" width="37" height="65" rx="7" stroke="currentColor" strokeWidth="2" />
              <path d="M85 30H96" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="90.5" cy="80" r="2" fill="currentColor" />
            </g>
            <path
              d="M117 81C133 72 145 59 147 42"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M139 47L148 39L153 51"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="28" cy="91" r="2" fill="currentColor" />
            <circle cx="151" cy="17" r="2" fill="currentColor" />
          </svg>
        </div>

        <p className="iu-orientation-eyebrow">IN EVERY UNIVERSE</p>
        <h1 id="iu-orientation-title">Otoč svůj vesmír</h1>
        <p id="iu-orientation-description" className="iu-orientation-description">
          Tenhle svět je stvořený pro zobrazení na šířku. Otoč prosím telefon
          a pokračuj ve svém objevování.
        </p>
        <div className="iu-orientation-hint">
          <span className="iu-orientation-hint-line" />
          <span>OTOČ TELEFON NA ŠÍŘKU</span>
          <span className="iu-orientation-hint-line" />
        </div>
        <p className="iu-orientation-footnote">
          Vesmír na tebe počká.
        </p>
      </div>
    </div>
  );
}

export default OrientationGuard;
