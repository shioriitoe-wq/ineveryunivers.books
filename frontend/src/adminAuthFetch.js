const originalFetch = window.fetch.bind(window);

// Coalesce identical GET requests across components (including React StrictMode
// remounts) and briefly reuse the small, stable session/access snapshots.
const inFlightGetRequests = new Map();
const shortLivedGetCache = new Map();
let cacheGeneration = 0;
const GET_CACHE_TTL = new Map([
  ["/api/auth/me", 2000],
  ["/api/access-control/public-sections", 2000],
  ["/api/auth/badge-awards/pending", 1000],
  ["/api/notifications/unread-count", 3000],
]);

function getGetCacheTtl(pathname) {
  const exactTtl = GET_CACHE_TTL.get(pathname);
  if (exactTtl) return exactTtl;

  // Catalog data changes only through API mutations. A short authenticated
  // cache avoids refetching the same book structure while moving between its
  // volume, character and chapter screens; every mutation clears this cache.
  if (/^\/api\/books\/\d+$/.test(pathname)) return 4000;
  if (/^\/api\/books\/\d+\/(volumes|parts|chapters)$/.test(pathname)) return 4000;
  if (/^\/api\/books\/\d+\/volumes\/\d+\/characters-page$/.test(pathname)) return 4000;

  return 0;
}

function clearGetCache() {
  cacheGeneration += 1;
  shortLivedGetCache.clear();
  inFlightGetRequests.clear();
}

window.addEventListener("iu-auth-changed", clearGetCache);
window.addEventListener("iu-notifications-changed", clearGetCache);

window.fetch = (input, init = {}) => {
  const requestUrl =
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

  let url;
  try {
    url = new URL(requestUrl, window.location.href);
  } catch {
    return originalFetch(input, init);
  }

  const isBackendApi =
    url.origin === "http://localhost:5000" ||
    url.origin === "https://ineveryunivers-books-api.onrender.com";

  if (!isBackendApi || !url.pathname.startsWith("/api/")) {
    return originalFetch(input, init);
  }

  // Preserve headers supplied on either a Request or the init object.
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  if (init.headers) {
    new Headers(init.headers).forEach((value, name) => headers.set(name, value));
  }

  // Preserve an explicitly supplied Authorization header. The current account
  // system uses userToken; adminToken remains a compatibility fallback.
  if (!headers.has("Authorization")) {
    const userToken = sessionStorage.getItem("userToken");
    const adminToken = sessionStorage.getItem("adminToken");
    const token = userToken || adminToken;
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  const method = String(init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "GET") {
    // Any mutation may change the user, roles, access rules, or pending badges.
    clearGetCache();
    return originalFetch(input, { ...init, headers });
  }

  // Do not share requests with caller-specific cancellation signals.
  const hasAbortSignal = Boolean(init.signal || (input instanceof Request && input.signal));
  if (hasAbortSignal) return originalFetch(input, { ...init, headers });

  const cacheTtl = getGetCacheTtl(url.pathname);
  const authorization = headers.get("Authorization") || "public";
  const requestKey = `${url.href}\n${authorization}`;
  const now = Date.now();

  if (cacheTtl > 0) {
    const cached = shortLivedGetCache.get(requestKey);
    if (cached && cached.expiresAt > now) {
      return Promise.resolve(cached.response.clone());
    }
    if (cached) shortLivedGetCache.delete(requestKey);
  }

  let pending = inFlightGetRequests.get(requestKey);
  if (!pending) {
    const requestGeneration = cacheGeneration;
    const requestPromise = originalFetch(input, { ...init, headers })
      .then((response) => {
        if (response.ok && cacheTtl > 0 && requestGeneration === cacheGeneration) {
          shortLivedGetCache.set(requestKey, {
            response: response.clone(),
            expiresAt: Date.now() + cacheTtl,
          });
        }
        return response;
      })
      .finally(() => {
        if (inFlightGetRequests.get(requestKey) === requestPromise) {
          inFlightGetRequests.delete(requestKey);
        }
      });
    pending = requestPromise;
    inFlightGetRequests.set(requestKey, pending);
  }

  // Each consumer gets its own readable Response body.
  return pending.then((response) => response.clone());
};
