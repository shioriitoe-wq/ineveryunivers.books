import { useEffect, useState } from "react";
import { getBook, getVolumes } from "../services/booksService";
import DragonflyLoader from "./DragonflyLoader";

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6.5 10V7.5a5.5 5.5 0 0 1 11 0V10" />
      <rect x="4.5" y="10" width="15" height="11" rx="2" />
      <path d="M12 14v3" />
      <circle cx="12" cy="14" r=".7" />
    </svg>
  );
}

/**
 * Client-side gate for static book/volume pages.
 * The backend must still enforce access on protected API endpoints.
 */
export default function BookAccessGate({ bookId, volumeId = null, children }) {
  const [state, setState] = useState({
    loading: true,
    locked: false,
    message: "",
  });

  useEffect(() => {
    let active = true;

    async function verify() {
      try {
        const [book, volumes] = await Promise.all([
          getBook(bookId),
          volumeId !== null ? getVolumes(bookId) : Promise.resolve(null),
        ]);
        const bookStatus = book?.access_status || book?.access?.status;

        if (bookStatus === "hidden") {
          if (active) setState({ loading: false, locked: false, message: "Tento obsah není dostupný." });
          return;
        }

        if (bookStatus === "locked") {
          if (active) setState({ loading: false, locked: true, message: book?.locked_message || "Tenhle ještě nenastal." });
          return;
        }

        if (volumeId !== null) {
          const volume = Array.isArray(volumes)
            ? volumes.find((item) => Number(item.id) === Number(volumeId))
            : null;

          if (!volume || volume.access_status === "hidden") {
            if (active) setState({ loading: false, locked: false, message: "Tento svazek není dostupný." });
            return;
          }

          if (volume.access_status === "locked" || volume.locked === true) {
            if (active) {
              setState({
                loading: false,
                locked: true,
                message: volume.locked_message || volume.access_message || "Tenhle ještě nenastal.",
              });
            }
            return;
          }
        }

        if (active) setState({ loading: false, locked: false, message: "" });
      } catch (error) {
        if (active) {
          setState({
            loading: false,
            locked: false,
            message: error?.message || "K tomuto obsahu nemáš přístup.",
          });
        }
      }
    }

    verify();
    return () => { active = false; };
  }, [bookId, volumeId]);

  const screenStyle = {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    boxSizing: "border-box",
    padding: "32px",
    background: "#071326",
    color: "#e8d8b6",
    textAlign: "center",
    fontFamily: "inherit",
  };

  if (state.loading) {
    return (
      <main style={screenStyle}>
        <DragonflyLoader variant="fullscreen" />
      </main>
    );
  }

  if (state.locked) {
    return (
      <main style={screenStyle}>
        <section style={{
          width: "min(560px, 100%)",
          padding: "38px 30px",
          border: "1px solid #8e7447",
          borderRadius: "16px",
          background: "transparent",
          boxSizing: "border-box",
        }}>
          <span style={{
            width: "58px", height: "58px", margin: "0 auto 18px",
            display: "grid", placeItems: "center", border: "1px solid currentColor",
            borderRadius: "50%", color: "#e8d8b6",
          }}>
            <LockIcon />
          </span>
          <h1 style={{ margin: "0 0 10px", fontWeight: 500 }}>Každý příběh má svůj čas.</h1>
          <p style={{ margin: 0 }}>{state.message}</p>
        </section>
      </main>
    );
  }

  if (state.message) {
    return (
      <main style={screenStyle}>
        <section style={{ maxWidth: "560px" }}>
          <h1>Tento obsah není dostupný</h1>
          <p>{state.message}</p>
        </section>
      </main>
    );
  }

  return children;
}
