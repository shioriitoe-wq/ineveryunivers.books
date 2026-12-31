import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { isSecretAvailable } from "./secretTime";
import useAdminStatus from "./useAdminStatus";
import { showSecretDiscoveryToast } from "./secretDiscoveryToast";
import "./TimedSecretLink.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api" : "https://ineveryunivers-books-api.onrender.com/api";

export default function TimedSecretLink({ eggKey, to, image, alt, className = "", startMinute, endMinute }) {
  const [available, setAvailable] = useState(() => isSecretAvailable(startMinute, endMinute));
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const { isAdmin } = useAdminStatus();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const update = () => setAvailable(isSecretAvailable(startMinute, endMinute));
    update();
    const timer = window.setInterval(update, 15000);
    return () => window.clearInterval(timer);
  }, [startMinute, endMinute]);

  if (!available && !isAdmin) return null;
  const preview = !available && isAdmin;

  async function handleClick(event) {
    event.preventDefault();
    if (busy) return;
    const token = sessionStorage.getItem("userToken");
    if (!token || preview || !eggKey) {
      navigate(to);
      return;
    }
    setBusy(true);
    setHint("");
    try {
      const response = await fetch(`${API_BASE}/badge-events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ event: "secret_found", subject_key: eggKey, reference_key: eggKey, event_data: { egg_key: eggKey, source: "timed_symbol", page_path: location.pathname } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Objev se nepodařilo uložit. Zkus to prosím znovu.");
      showSecretDiscoveryToast();
      if (Array.isArray(data.awarded) && data.awarded.length) window.dispatchEvent(new Event("iu-auth-changed"));
      navigate(to);
    } catch (error) {
      setHint(error.message || "Objev se nepodařilo uložit.");
    } finally {
      setBusy(false);
    }
  }

  return <span className="timed-secret-link-wrap">
    <Link to={to} onClick={handleClick} aria-disabled={busy} className={`timed-secret-link ${className}${preview ? " timed-secret-link--preview" : ""}`} aria-label={preview ? `${alt} – administrátorský náhled` : alt} title={preview ? `${alt} – administrátorský náhled` : alt}>
      <img src={image} alt="" aria-hidden="true" />
    </Link>
    {hint && <span className="iu-secret-symbol-hint" role="status">{hint}</span>}
  </span>;
}
