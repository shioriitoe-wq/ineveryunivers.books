import { useEffect, useState } from "react";

const API_BASE =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";

/** Checks the signed-in account against the backend; never trusts a local role flag. */
export default function useAdminStatus() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function check() {
      const token = sessionStorage.getItem("userToken");
      if (!token) {
        if (!cancelled) { setIsAdmin(false); setChecked(true); }
        return;
      }
      try {
        const response = await fetch(`${API_BASE}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = response.ok ? await response.json() : null;
        const roles = data?.user?.roles || [];
        if (!cancelled) setIsAdmin(roles.includes("owner") || roles.includes("admin"));
      } catch {
        if (!cancelled) setIsAdmin(false);
      } finally {
        if (!cancelled) setChecked(true);
      }
    }
    check();
    return () => { cancelled = true; };
  }, []);

  return { isAdmin, checked };
}
