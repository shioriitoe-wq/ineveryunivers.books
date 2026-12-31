import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

const API_BASE = (import.meta.env.VITE_API_URL || (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://localhost:5000" : "https://ineveryunivers-books-api.onrender.com")).replace(/\/$/, "");
const SECTION_ROOTS = [
  { key: "books", root: "/books" },
  { key: "videos", root: "/videos" },
  { key: "music", root: "/soundtracks" },
  { key: "community", root: "/community" },
];

export default function BadgeVisitTracker() {
  const location = useLocation();
  const lastSent = useRef("");
  useEffect(() => {
    const token = sessionStorage.getItem("userToken");
    if (!token) return;
    const path = `${location.pathname || "/"}`.replace(/\/+$/, "") || "/";
    if (path === "/" || path.startsWith("/account") || path.startsWith("/sprahnikone") || path.startsWith("/admin") || path === "/moderation") return;
    if (lastSent.current === path) return;
    lastSent.current = path;
    const section = SECTION_ROOTS.find((item) => path === item.root || path.startsWith(`${item.root}/`));
    if (!section) return;
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    const send = (event, subject) => fetch(`${API_BASE}/api/badge-events`, { method: "POST", headers, body: JSON.stringify({ event, subject_key: subject, reference_key: `visit:${event}:${subject}`, event_data: { path } }) }).catch(() => {});
    // Visiting any page inside a section counts that section once per account.
    send("section_visit", section.key);
    if (path !== section.root) send("page_visit", path);
  }, [location.pathname]);
  return null;
}
