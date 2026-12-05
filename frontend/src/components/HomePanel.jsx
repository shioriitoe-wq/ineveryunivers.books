
import { Link } from "react-router-dom";
import "./HomePanel.css";

function HomePanel({
  image,
  title,
  link,
  wing,
  setHoveredWing,
  accessStatus = "active",
}) {
  const locked = accessStatus === "locked";
  const messageSide = wing === "lt" || wing === "lb" ? "left" : "right";

  const panelContent = (
    <>
      <img src={image} alt={title} className="home-panel-image" />

      {locked && (
        <>
          <span className="home-panel-lock" aria-label="Uzamčená sekce">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
              <rect x="4.5" y="10" width="15" height="11" rx="2" />
              <path d="M12 14v3" />
            </svg>
          </span>

          <span
            className={`home-panel-lock-message home-panel-lock-message-${messageSide}`}
            role="tooltip"
          >
            <strong>Každý příběh má svůj čas.</strong>
            <span>Tenhle ještě nenastal.</span>
          </span>
        </>
      )}
    </>
  );

  const sharedProps = {
    className: `home-panel${locked ? " home-panel-locked" : ""}`,
    onMouseEnter: () => setHoveredWing(wing),
    onMouseLeave: () => setHoveredWing(null),
    onFocus: () => setHoveredWing(wing),
    onBlur: () => setHoveredWing(null),
  };

  if (locked) {
    return (
      <div
        {...sharedProps}
        aria-disabled="true"
        aria-label={`${title}. Uzamčeno. Každý příběh má svůj čas. Tenhle ještě nenastal.`}
        tabIndex={0}
      >
        {panelContent}
      </div>
    );
  }

  return (
    <Link to={link} {...sharedProps} viewTransition>
      {panelContent}
    </Link>
  );
}

export default HomePanel;
