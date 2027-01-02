const API_BASE = (import.meta.env.VITE_API_URL || (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://localhost:5000" : "https://ineveryunivers-books-api.onrender.com")).replace(/\/$/, "").replace(/\/api$/, "");
const REPORT_URL = `${API_BASE}/api/monitoring/client-error`;
let lastReportAt = 0;
const recent = new Map();

function report(payload) {
  const now = Date.now();
  const key = `${payload.type}|${payload.message}|${payload.path}`;
  if (now - (recent.get(key) || 0) < 60_000) return;
  if (now - lastReportAt < 2_000) return;
  recent.set(key, now);
  lastReportAt = now;

  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(REPORT_URL, new Blob([body], { type: "application/json" }));
    } else {
      fetch(REPORT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
        mode: "cors",
      }).catch(() => {});
    }
  } catch {
    // Monitoring must never interfere with the actual page.
  }
}

window.addEventListener("error", (event) => {
  // Resource load failures are noisy and often recoverable; capture only script/runtime errors.
  if (!event.error && !event.message) return;
  report({
    type: "FrontendRuntimeError",
    message: event.message || event.error?.message || "Uncaught browser runtime error",
    path: window.location.pathname,
    filename: event.filename || "",
    line: event.lineno || null,
    column: event.colno || null,
  });
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message = reason?.message || (typeof reason === "string" ? reason : "Unhandled promise rejection");
  report({
    type: "UnhandledPromiseRejection",
    message: String(message).slice(0, 1500),
    path: window.location.pathname,
  });
});
