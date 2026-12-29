import { useState } from "react";
import { useLocation } from "react-router-dom";
import { showSecretDiscoveryToast } from "./secretDiscoveryToast";
import "./SecretSymbol.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api" : "https://ineveryunivers-books-api.onrender.com/api";

function SecretGlyph({ type }) {
  if (type === "envelope") return <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="15" width="48" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="3"/><path d="m10 18 22 18 22-18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/></svg>;
  if (type === "star") return <svg viewBox="0 0 64 64" aria-hidden="true"><path d="m32 5 7.5 18.5L59 32l-19.5 8.5L32 59l-7.5-18.5L5 32l19.5-8.5Z" fill="none" stroke="currentColor" strokeWidth="3"/><circle cx="32" cy="32" r="4" fill="currentColor"/></svg>;
  if (type === "castle") return <svg viewBox="0 0 64 64" aria-hidden="true"><path d="M8 55V27h9V13h9v14h12V13h9v14h9v28Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/><path d="M25 55V41a7 7 0 0 1 14 0v14M28 27h8" fill="none" stroke="currentColor" strokeWidth="2.5"/></svg>;
  return null;
}

export default function SecretSymbol({ eggKey, image, glyph = "", alt = "Tajný objev", className = "", externalUrl = "", onActivate }) {
  const [found, setFound] = useState(false);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const location = useLocation();

  async function discover(event) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    if (found) {
      onActivate?.();
      if (externalUrl) window.open(externalUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const token = sessionStorage.getItem("userToken");
    if (!token) {
      setHint("Tajný objev si můžeš uložit po přihlášení.");
      return;
    }
    const externalWindow = externalUrl ? window.open("about:blank", "_blank") : null;
    if (externalWindow) externalWindow.opener = null;
    setBusy(true);
    setHint("");
    try {
      const response = await fetch(`${API_BASE}/badge-events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ event: "secret_found", subject_key: eggKey, reference_key: eggKey, event_data: { egg_key: eggKey, source: "image_symbol", page_path: location.pathname } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Objev se nepodařilo uložit. Zkus to prosím znovu.");
      setFound(true);
      showSecretDiscoveryToast();
      onActivate?.();
      if (Array.isArray(data.awarded) && data.awarded.length) window.dispatchEvent(new Event("iu-auth-changed"));
      if (externalWindow) externalWindow.location.href = externalUrl;
    } catch (error) {
      if (externalWindow) externalWindow.close();
      setHint(error.message || "Objev se nepodařilo uložit. Zkus to prosím znovu.");
    } finally {
      setBusy(false);
    }
  }

  return <span className={`iu-secret-symbol ${className}${found ? " is-found" : ""}`}>
    <button type="button" onClick={discover} disabled={busy} aria-label={alt} title="Něco se tu třpytí…">
      {image ? <img src={image} alt="" aria-hidden="true" /> : <span className="iu-secret-symbol-glyph" aria-hidden="true"><SecretGlyph type={glyph} /></span>}
    </button>
    {hint && <span className="iu-secret-symbol-hint" role="status">{busy ? "Ukládám objev…" : hint}</span>}
  </span>;
}
