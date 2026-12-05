import "./DragonflyLoader.css";

/**
 * Jednotný vizuální indikátor načítání.
 * variant="fullscreen" použij pro načítání celé stránky.
 * variant="inline" použij pouze uvnitř právě načítané části stránky.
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
      <video
        className="dragonfly-loader__video"
        width={size}
        height={size}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
      >
        <source src="/DragonflyLoader.webm" type="video/webm" />
      </video>
    </div>
  );
}
