import { useCallback, useEffect, useRef, useState } from "react";
import "../styles/VideoPlayer.css";

function formatTime(value = 0) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function VideoPlayer({ src, poster, title = "Video", onPlay, onEnded }) {
  const videoRef = useRef(null);
  const frameRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaAspect, setMediaAspect] = useState(16 / 9);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setMediaAspect(16 / 9);
    setError("");
  }, [src]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

  const togglePlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
        setError("");
      } catch {
        setError("Video se nepodařilo spustit. Zkus to prosím znovu.");
      }
    } else {
      video.pause();
    }
  }, []);

  const seek = (value) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    setCurrentTime(value);
  };

  const skip = (amount) => {
    const video = videoRef.current;
    if (!video) return;
    seek(Math.min(duration || video.duration || 0, Math.max(0, video.currentTime + amount)));
  };

  const toggleFullscreen = async () => {
    const frame = frameRef.current;
    if (!frame) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await frame.requestFullscreen();
    } catch {
      setError("Celou obrazovku tento prohlížeč nepodporuje.");
    }
  };

  const togglePictureInPicture = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      setError("Režim obraz v obraze se nepodařilo spustit.");
    }
  };

  const progress = duration ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="universe-video-player"
      ref={frameRef}
      data-playing={playing ? "true" : "false"}
      data-orientation={mediaAspect < 1 ? "portrait" : "landscape"}
      style={{
        "--video-aspect-ratio": mediaAspect,
        aspectRatio: mediaAspect,
        width: mediaAspect < 1 ? "auto" : "100%",
      }}
    >
      <video
        ref={videoRef}
        key={src}
        className="universe-video-player__media"
        src={src || undefined}
        poster={poster || undefined}
        preload="metadata"
        playsInline
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          setDuration(Number.isFinite(video.duration) ? video.duration : 0);
          if (video.videoWidth > 0 && video.videoHeight > 0) setMediaAspect(video.videoWidth / video.videoHeight);
        }}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onPlay={() => { setPlaying(true); onPlay?.(); }}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); onEnded?.(); }}
        onError={() => { setPlaying(false); setError("Video se nepodařilo načíst."); }}
        onClick={togglePlayback}
        aria-label={title}
      />

      {!playing && (
        <button type="button" className="universe-video-player__center-play" onClick={togglePlayback} aria-label="Přehrát video">
          <span aria-hidden="true">▶</span>
        </button>
      )}

      <div className="universe-video-player__shade" aria-hidden="true" />
      <div className="universe-video-player__topline">
        <span className="universe-video-player__live-dot" />
        <span>{title}</span>
        <div className="universe-video-player__top-actions">
          {document.pictureInPictureEnabled && (
            <button type="button" onClick={togglePictureInPicture} aria-label="Obraz v obraze" title="Obraz v obraze">▣</button>
          )}
          <button type="button" onClick={toggleFullscreen} aria-label="Celá obrazovka" title="Celá obrazovka">⛶</button>
        </div>
      </div>

      <div className="universe-video-player__controls">
        <div className="universe-video-player__progress-row">
          <span>{formatTime(currentTime)}</span>
          <input
            aria-label="Pozice ve videu"
            className="universe-video-player__seek"
            type="range"
            min="0"
            max={duration || 0}
            step="0.1"
            value={Math.min(currentTime, duration || 0)}
            onChange={(event) => seek(Number(event.target.value))}
            style={{ "--video-progress": `${progress}%` }}
          />
          <span>{formatTime(duration)}</span>
        </div>
        <div className="universe-video-player__buttons">
          <button type="button" className="universe-video-player__play" onClick={togglePlayback} aria-label={playing ? "Pozastavit" : "Přehrát"} title={playing ? "Pozastavit" : "Přehrát"}>
            {playing ? "Ⅱ" : "▶"}
          </button>
          <button type="button" onClick={() => skip(-10)} aria-label="Zpět o 10 sekund" title="Zpět o 10 sekund">↶<small>10</small></button>
          <button type="button" onClick={() => skip(10)} aria-label="Vpřed o 10 sekund" title="Vpřed o 10 sekund">↷<small>10</small></button>
          <div className="universe-video-player__spacer" />
          <div className="universe-video-player__volume">
            <button
              type="button"
              onClick={() => {
                if (muted || volume === 0) {
                  if (volume === 0) setVolume(0.85);
                  setMuted(false);
                } else {
                  setMuted(true);
                }
              }}
              aria-label={muted || volume === 0 ? "Zapnout zvuk" : "Ztlumit zvuk"}
              title={muted || volume === 0 ? "Zapnout zvuk" : "Ztlumit zvuk"}
            >{muted || volume === 0 ? "◖×" : "◖))"}</button>
            <input
              aria-label="Hlasitost videa"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={muted ? 0 : volume}
              onChange={(event) => {
                const nextVolume = Number(event.target.value);
                setVolume(nextVolume);
                setMuted(nextVolume === 0);
              }}
              style={{ "--volume-level": `${(muted ? 0 : volume) * 100}%` }}
            />
          </div>
          <button type="button" onClick={toggleFullscreen} aria-label="Celá obrazovka" title="Celá obrazovka">⛶</button>
        </div>
        {error && <p className="universe-video-player__error" role="status">{error}</p>}
      </div>
    </div>
  );
}
