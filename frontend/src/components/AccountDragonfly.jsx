
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import dragonflyImage from "../assets/images/dragonfly-account.png";
import "./AccountDragonfly.css";
import { createPortal } from "react-dom";

const API_BASE =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";

export default function AccountDragonfly() {
  const [signedIn, setSignedIn] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isAdminArea =
    location.pathname === "/sprahnikone141614" || location.pathname.startsWith("/sprahnikone141614/") || location.pathname === "/admin" || location.pathname.startsWith("/admin/");
  const isAccountArea =
    location.pathname === "/account" || location.pathname.startsWith("/account/");

  // Uchová poslední veřejnou stránku, odkud se uživatel může vrátit do účtu.
  // Ukládá se i query string a hash, aby návrat vedl na přesně stejné místo.
  useEffect(() => {
    if (isAdminArea || isAccountArea) return;

    const currentLocation = `${location.pathname}${location.search}${location.hash}`;
    if (currentLocation && currentLocation !== "/account") {
      sessionStorage.setItem("iuLastPublicLocation", currentLocation);
    }
  }, [location.pathname, location.search, location.hash, isAdminArea, isAccountArea]);

  const openAccount = () => {
    const currentLocation = `${location.pathname}${location.search}${location.hash}`;
    if (!isAdminArea && !isAccountArea) {
      sessionStorage.setItem("iuAccountReturnTo", currentLocation);
      sessionStorage.setItem("iuLastPublicLocation", currentLocation);
    }

    navigate("/account", {
      state: { returnTo: currentLocation },
    });
  };

  const refreshUnread = useCallback(async () => {
    const token = sessionStorage.getItem("userToken");
    if (!token) {
      setSignedIn(false);
      setHasUnread(false);
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      // The unread-count endpoint validates the session server-side, so a
      // separate /auth/me request is unnecessary for this decorative control.
      if (response.status === 401) {
        sessionStorage.removeItem("userToken");
        setSignedIn(false);
        setHasUnread(false);
        return;
      }
      if (!response.ok) return;

      const data = await response.json();
      setSignedIn(true);
      setHasUnread(Number(data.unread_count || 0) > 0);
    } catch {
      // A temporary network error must not sign the user out locally.
    }
  }, []);

  const syncAuthState = useCallback(() => {
    const hasToken = Boolean(sessionStorage.getItem("userToken"));
    setSignedIn(hasToken);
    if (hasToken) {
      refreshUnread();
    } else {
      setHasUnread(false);
    }
  }, [refreshUnread]);

  useEffect(() => {
    if (isAdminArea || isAccountArea) {
      setSignedIn(false);
      setHasUnread(false);
      return undefined;
    }

    // The presence of a token is enough to render the account shortcut.
    // The unread endpoint validates it; the account page performs its own
    // full profile/session check before showing protected account data.
    syncAuthState();

    const onNotificationsChanged = () => refreshUnread();
    window.addEventListener("iu-auth-changed", syncAuthState);
    window.addEventListener("storage", syncAuthState);
    window.addEventListener("iu-notifications-changed", onNotificationsChanged);
    const interval = window.setInterval(refreshUnread, 60000);

    return () => {
      window.removeEventListener("iu-auth-changed", syncAuthState);
      window.removeEventListener("storage", syncAuthState);
      window.removeEventListener("iu-notifications-changed", onNotificationsChanged);
      window.clearInterval(interval);
    };
  }, [refreshUnread, syncAuthState, isAdminArea, isAccountArea]);

  // Účetní vážka patří do veřejné části webu, ne do administrace ani osobního prostoru.
  if (isAdminArea || isAccountArea) return null;

  return createPortal(
  <button
    type="button"
    className={`iu-dragonfly-entry${signedIn ? " is-signed-in" : ""}${hasUnread ? " has-unread" : ""}`}
    onClick={openAccount}
    aria-label={signedIn ? "Otevřít profil" : "Přihlásit se"}
    title={signedIn ? "Můj profil" : "Přihlášení"}
  >
    <span className="iu-dragonfly-ring">
      <img src={dragonflyImage} alt="" />
      {hasUnread && <span className="iu-dragonfly-notification-dot" aria-label="Nová upozornění" />}
    </span>
  </button>,
  document.body
);
}
