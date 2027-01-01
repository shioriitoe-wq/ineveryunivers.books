import { useEffect, useState } from "react";

const API_BASE =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD
        ? "https://ineveryunivers-books-api.onrender.com/api"
        : "http://localhost:5000/api");

const VISITOR_STORAGE_KEY = "iu-visitor-counter-id";

function getVisitorId() {
    try {
        let visitorId = window.localStorage.getItem(VISITOR_STORAGE_KEY);
        if (!visitorId) {
            visitorId = window.crypto?.randomUUID?.();
            if (!visitorId) {
                visitorId = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
                    const random = Math.random() * 16 | 0;
                    return (char === "x" ? random : (random & 0x3 | 0x8)).toString(16);
                });
            }
            window.localStorage.setItem(VISITOR_STORAGE_KEY, visitorId);
        }
        return visitorId;
    } catch {
        // If persistent browser storage is blocked, keep a session-only ID.
        try {
            let visitorId = window.sessionStorage.getItem(VISITOR_STORAGE_KEY);
            if (!visitorId) {
                visitorId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
                window.sessionStorage.setItem(VISITOR_STORAGE_KEY, visitorId);
            }
            return visitorId;
        } catch {
            return null;
        }
    }
}

function DragonflyMark() {
    return (
        <svg
            className="visitor-counter__dragonfly"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
        >
            <g className="visitor-counter__dragonfly-wings" stroke="currentColor" strokeWidth=".8" strokeLinecap="round">
                <path d="M11.5 9.5C8 3.5 3.2 3.2 2.4 4.1c-.7 1 2.2 5.2 8.7 6.2" />
                <path d="M12.5 9.5c3.5-6 8.3-6.3 9.1-5.4.7 1-2.2 5.2-8.7 6.2" />
                <path d="M11.5 11c-4.1-2.5-7.5-1.3-7.8-.3-.3 1.1 3.2 3.3 8.2 1.8" />
                <path d="M12.5 11c4.1-2.5 7.5-1.3 7.8-.3.3 1.1-3.2 3.3-8.2 1.8" />
            </g>
            <path d="M12 8.8c-.7 2.3-.6 5.3.2 8.2m-.1-5.3 3.3-2.1m-3.3 3.5-2.7-1.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
            <circle cx="12.1" cy="8.5" r="1" fill="currentColor" />
        </svg>
    );
}

function VisitorCounter() {
    const [total, setTotal] = useState(null);

    useEffect(() => {
        let cancelled = false;
        const visitorId = getVisitorId();
        if (!visitorId) return undefined;

        fetch(`${API_BASE}/visitors/track`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ visitor_id: visitorId }),
        })
            .then((response) => {
                if (!response.ok) throw new Error("Počet návštěvníků se nepodařilo načíst.");
                return response.json();
            })
            .then((data) => {
                if (!cancelled && Number.isFinite(Number(data.total))) {
                    setTotal(Number(data.total));
                }
            })
            .catch(() => {
                // The homepage remains fully usable if the counter API is temporarily unavailable.
            });

        return () => { cancelled = true; };
    }, []);

    return (
        <div
            className="visitor-counter"
            aria-label={total === null
                ? "Počet letících vážek se načítá"
                : `${total.toLocaleString("cs-CZ")} letících vážek`}
        >
            <span className="visitor-counter__number">
                {total === null ? "—" : total.toLocaleString("cs-CZ")}
            </span>
            <span className="visitor-counter__label">letících vážek</span>
            <DragonflyMark />
        </div>
    );
}

export default VisitorCounter;
