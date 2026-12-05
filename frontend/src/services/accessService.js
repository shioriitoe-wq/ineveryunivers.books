const API =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";

/**
 * Read the four fixed public section decisions from the central access catalog.
 * The server omits hidden sections and never accepts arbitrary resource keys.
 */
export async function getPublicSectionAccess() {
  const response = await fetch(`${API}/access-control/public-sections`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "Nepodařilo se ověřit přístup k sekcím.");
  }
  return data.sections && typeof data.sections === "object" ? data.sections : {};
}


/** Read only the public panel decisions for a supported book page. */
export async function getPublicBookPanelAccess(bookId) {
  if (![1, 2, 3].includes(Number(bookId))) return {};
  const response = await fetch(`${API}/access-control/public-panels/${Number(bookId)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "Nepodařilo se ověřit přístup k panelům.");
  }
  return data.panels && typeof data.panels === "object" ? data.panels : {};
}
