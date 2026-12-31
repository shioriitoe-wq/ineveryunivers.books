import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "./HallOfFamePage.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("cs-CZ", {
    day: "2-digit", month: "2-digit", year: "numeric",
    timeZone: "Europe/Prague",
  });
}

export default function HallOfFamePage() {
  const [awardees, setAwardees] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/hall-of-fame`)
      .then(response => {
        if (!response.ok) throw new Error("Nástěnku se nepodařilo načíst.");
        return response.json();
      })
      .then(data => { if (active) setAwardees(Array.isArray(data.entries) ? data.entries : []); })
      .catch(() => { if (active) setAwardees([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main className="hall-of-fame-page">
      <Link to="/community" className="hall-of-fame-back"><span aria-hidden="true">‹</span> ZPĚT NA KOMUNITU</Link>
      <section className="hall-of-fame-content">
        <div className="hall-of-fame-list" aria-live="polite">
          {loading ? (
            <div className="hall-of-fame-empty"><p>Vesmírné signály právě dorazí…</p></div>
          ) : awardees.length ? awardees.map((award) => (
            <Link
              to={`/community/fans?userId=${encodeURIComponent(award.user_id)}&section=badges`}
              className="hall-of-fame-card"
              key={award.id}
              aria-label={`Otevřít odznaky uživatele ${award.display_name}`}
            >
              <div className="hall-of-fame-avatar-wrap">
                {award.avatar_url ? (
                  <img src={award.avatar_url} alt="" className="hall-of-fame-avatar" />
                ) : (
                  <div className="hall-of-fame-avatar hall-of-fame-avatar-placeholder">
                    {(award.display_name || "?").trim().slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="hall-of-fame-details">
                <h2>{award.display_name}</h2>
                <p className="hall-of-fame-category">Dokončená rubrika: {award.category_title}</p>
                <time> Získáno: {formatDate(award.completed_at)}</time>
              </div>
            </Link>
          )) : (
            <div className="hall-of-fame-empty">
              <span aria-hidden="true">✧</span>
              <p>Vesmírné signály putují tak dlouho… první ocenění tu zazáří, až dorazí.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
