import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { showSecretDiscoveryToast } from "./secretDiscoveryToast";
import "./EasterEggLayer.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

export default function EasterEggLayer() {
  const location = useLocation();
  useEffect(() => {
    let cancelled = false;
    let observer;
    const mounted = new Map();
    let loadingEggs = false;
    let rerunRequested = false;
    const token = sessionStorage.getItem("userToken");
    if (!token) return undefined;

    const mountEggs = async () => {
      if (loadingEggs) { rerunRequested = true; return; }
      loadingEggs = true;
      try {
        const response = await fetch(`${API_BASE}/easter-eggs/active`, {
          headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
        });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        const path = window.location.pathname;
        (data.eggs || []).forEach((egg) => {
          const config = egg.placement_config || {};
          if (config.page_path === "__embedded__") return;
          if (config.page_path && config.page_path !== path && config.page_path !== "*") return;
          if (mounted.has(egg.egg_key)) {
            if (mounted.get(egg.egg_key)?.isConnected) return;
            mounted.delete(egg.egg_key);
          }
          let target;
          try { target = document.querySelector(config.selector || "body"); } catch { return; }
          if (!target) return;

          const button = document.createElement("button");
          button.type = "button";
          button.className = `iu-easter-egg${config.reveal_on_hover ? " reveal-on-hover" : ""}`;
          button.setAttribute("aria-label", `Tajný objev: ${egg.title}`);
          button.title = egg.description || "Našla jsi tajemství!";
          button.textContent = config.symbol || "✧";
          button.style.setProperty("--egg-size", `${Math.min(120, Math.max(12, Number(config.size) || 28))}px`);
          button.style.setProperty("--egg-opacity", `${Math.min(1, Math.max(0.05, Number(config.opacity ?? 0.22)))}`);
          if (config.image_url) {
            button.textContent = "";
            const img = document.createElement("img");
            img.src = config.image_url;
            img.alt = "";
            button.appendChild(img);
          }
          if (target === document.body) button.classList.add("fixed-placement");
          target.appendChild(button);
          mounted.set(egg.egg_key, button);

          button.addEventListener("click", async () => {
            if (button.dataset.found === "true" || button.disabled) return;
            button.disabled = true;
            try {
              const result = await fetch(`${API_BASE}/badge-events`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ event: "secret_found", subject_key: egg.egg_key, reference_key: egg.egg_key, event_data: { egg_key: egg.egg_key, source: "admin_layer", page_path: path, series_key: egg.series_key, egg_type: egg.egg_type } }),
              });
              const payload = await result.json().catch(() => ({}));
              if (!result.ok) throw new Error(payload.message || "Objev se nepodařilo zaznamenat.");
              button.dataset.found = "true";
              button.classList.add("found");
              showSecretDiscoveryToast();
              if (Array.isArray(payload.awarded) && payload.awarded.length) window.dispatchEvent(new Event("iu-auth-changed"));
              if (egg.action_type === "link" && egg.target_url) {
                const destination = new URL(egg.target_url, window.location.origin);
                if (["http:", "https:"].includes(destination.protocol)) window.location.assign(destination.href);
              } else if (egg.reward_message || egg.action_type === "message") {
                window.alert(egg.reward_message || "Objevila jsi tajemství!");
              }
              button.remove();
            } catch (error) {
              button.disabled = false;
              button.title = error.message;
            }
          });
        });
      } catch {
        // Hidden discoveries must never interrupt normal page rendering.
      } finally {
        loadingEggs = false;
        if (rerunRequested && !cancelled) {
          rerunRequested = false;
          queueMicrotask(mountEggs);
        }
      }
    };

    mountEggs();
    observer = new MutationObserver(() => mountEggs());
    observer.observe(document.documentElement, { childList: true, subtree: true });
    return () => {
      cancelled = true;
      observer?.disconnect();
      mounted.forEach((element) => element.remove());
      mounted.clear();
    };
  }, [location.pathname]);
  return null;
}
