import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./BadgeAwardToast.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

const DISPLAY_MS = 7500;

export default function BadgeAwardToast() {
  const navigate = useNavigate();
  const [award, setAward] = useState(null);
  const activeRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const timerRef = useRef(null);

  const acknowledge = useCallback(async (id) => {
    const token = sessionStorage.getItem("userToken");
    if (!token || !id) return;
    try {
      await fetch(`${API_BASE}/auth/badge-awards/acknowledge`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ids: [id] }),
      });
    } catch {
      // If the request fails, the pending award can be shown again next time.
    }
  }, []);

  const closeAward = useCallback((shouldNavigate = false) => {
    const current = activeRef.current;
    if (!current) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    activeRef.current = null;
    setAward(null);
    acknowledge(current.id);
    if (shouldNavigate) navigate("/account?tab=badges");
  }, [acknowledge, navigate]);

  useEffect(() => {
    let live = true;

    const checkAwards = async () => {
      const token = sessionStorage.getItem("userToken");
      if (!token || activeRef.current) return;

      try {
        const response = await fetch(`${API_BASE}/auth/badge-awards/pending`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!live || activeRef.current) return;

        const next = (Array.isArray(data.awards) ? data.awards : [])
          .find((item) => item?.id && !seenIdsRef.current.has(item.id));

        if (!next) return;
        seenIdsRef.current.add(next.id);
        activeRef.current = next;
        setAward(next);
        timerRef.current = window.setTimeout(() => closeAward(false), DISPLAY_MS);
      } catch {
        // A temporary network error should not interrupt the current page.
      }
    };

    checkAwards();
    // Badge notifications do not need a six-second poll. Check periodically
    // while the tab is visible and refresh immediately when the user returns.
    const onAuthChanged = () => checkAwards();
    window.addEventListener("iu-auth-changed", onAuthChanged);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") checkAwards();
    }, 60000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") checkAwards();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      live = false;
      window.clearInterval(interval);
      window.removeEventListener("iu-auth-changed", onAuthChanged);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [closeAward]);

  useEffect(() => {
    if (!award) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeAward(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [award, closeAward]);

  if (!award) return null;

  return (
    <div className="iu-badge-award-overlay" role="dialog" aria-modal="true" aria-label={`Nový odznak: ${award.title}`}>
      <button
        type="button"
        className="iu-badge-award-trigger"
        onClick={() => closeAward(true)}
        aria-label={`Otevřít odznaky: ${award.title}`}
      >
        <video
          className="iu-badge-award-video"
          src="/odznaky/new.webm"
          autoPlay
          muted
          playsInline
          loop
          preload="auto"
        />
        {award.image_url ? (
          <img
            className="iu-badge-award-image"
            src={award.image_url}
            alt={award.title ? `Odznak: ${award.title}` : "Získaný odznak"}
            draggable="false"
          />
        ) : (
          <span className="iu-badge-award-title">{award.title}</span>
        )}
      </button>
      <button
        type="button"
        className="iu-badge-award-close"
        onClick={() => closeAward(false)}
        aria-label="Zavřít oznámení o získání odznaku"
        title="Zavřít"
      >
        ×
      </button>
    </div>
  );
}
