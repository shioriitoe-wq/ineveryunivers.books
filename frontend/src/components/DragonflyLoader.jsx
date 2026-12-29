import "./DragonflyLoader.css";

/**
 * Jednotný indikátor načítání.
 * Vážka je vykreslená SVG a animovaná CSS – bez videa a GIFu.
 */
export default function DragonflyLoader({
  variant = "inline",
  size = 76,
  className = "",
}) {
  const isFullscreen = variant === "fullscreen";

  return (
    <div
      className={`dragonfly-loader ${
        isFullscreen ? "dragonfly-loader--fullscreen" : "dragonfly-loader--inline"
      } ${className}`.trim()}
      role="status"
      aria-label="Načítání"
    >
      <div
        className="dragonfly-loader__flight"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <svg
          className="dragonfly-loader__svg"
          viewBox="0 0 76 76"
          xmlns="http://www.w3.org/2000/svg"
        >
          <g className="dragonfly-loader__sparkles">
            <circle cx="10" cy="48" r="1.1" />
            <circle cx="17" cy="58" r=".8" />
            <circle cx="27" cy="63" r="1" />
            <circle cx="57" cy="57" r=".8" />
            <circle cx="65" cy="45" r="1" />
            <circle cx="51" cy="66" r=".7" />
          </g>
          <g className="dragonfly-loader__wings">
            <path d="M37 27 C29 13 13 9 10 16 C8 23 22 31 36 30" />
            <path d="M39 27 C47 13 63 9 66 16 C68 23 54 31 40 30" />
            <path d="M36 29 C25 25 14 29 15 35 C17 41 29 38 37 32" />
            <path d="M40 29 C51 25 62 29 61 35 C59 41 47 38 39 32" />
          </g>
          <g className="dragonfly-loader__body">
            <circle cx="38" cy="25" r="2.1" />
            <path d="M38 27 L38 43 C38 49 36 54 35 60" />
            <path d="M38 34 L32 39 M38 34 L44 39 M37 43 L32 48 M39 43 L44 48" />
          </g>
        </svg>
      </div>
    </div>
  );
}
