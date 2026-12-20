import "./BookCircle.css";
import { Link } from "react-router-dom";
import { useState } from "react";

function BookCircle({
  title,
  hoverTitle,
  image,
  frame,
  watercolor,
  splatter,
  link,
  accessStatus = "active",
  lockedMessage = null,
}) {
  const locked = accessStatus === "locked";
  const [touchHover, setTouchHover] = useState(false);

  // Na dotykovém zařízení první klepnutí zobrazí alternativní text.
  // Druhé klepnutí už pokračuje na stránku knihy.
  const handleBookClick = (event) => {
    if (window.matchMedia?.("(hover: none)").matches && !touchHover) {
      event.preventDefault();
      setTouchHover(true);
    }
  };
  const content = (
    <article className={`book-circle${locked ? " book-circle-locked" : ""}${touchHover ? " is-touch-hover" : ""}`}>
      <img src={splatter} className="book-splatter splatter-a" alt="" />
      <img src={watercolor} className="book-watercolor" alt="" />
      <img src={image} className="book-image book-image-color" alt={title} />
      <img src={image} className="book-image book-image-faded" alt="" aria-hidden="true" />
      <img src={frame} className="book-frame" alt="" />

      <h2 className="book-title">
        <span className="book-title-normal">{title}</span>
        <span className="book-title-hover">{hoverTitle}</span>
      </h2>

      {locked && (
        <span className="book-lock-mark" aria-label="Uzamčený obsah">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
            <rect x="4.5" y="10" width="15" height="11" rx="2" />
            <path d="M12 14v3" />
          </svg>
        </span>
      )}
    </article>
  );

  const lockMessage = locked && (
    <span className="book-lock-message" role="tooltip">
      <strong>Každý příběh má svůj čas.</strong>
      <span>Tenhle ještě nenastal.</span>
      {lockedMessage && lockedMessage !== "Tento obsah je momentálně uzamčen." && (
        <small>{lockedMessage}</small>
      )}
    </span>
  );

  if (locked) {
    return (
      <div
        className="book-link book-link-locked"
        aria-disabled="true"
        tabIndex={0}
        aria-label={`${title}. Uzamčeno. Každý příběh má svůj čas. Tenhle ještě nenastal.`}
      >
        {content}
        {lockMessage}
      </div>
    );
  }

  return <Link to={link} className="book-link" onClick={handleBookClick} onBlur={() => setTouchHover(false)}>{content}</Link>;
}

export default BookCircle;
