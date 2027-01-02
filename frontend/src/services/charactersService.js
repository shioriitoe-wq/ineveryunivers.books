const API =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";


/* =========================================================
   OBECNÝ REQUEST
   ========================================================= */

const inFlightGetRequests = new Map();

async function request(
  url,
  options = {},
  errorMessage = "Nastala chyba."
) {
  const method = String(options.method || "GET").toUpperCase();
  const requestKey = method === "GET" ? url : null;

  if (requestKey && inFlightGetRequests.has(requestKey)) {
    return inFlightGetRequests.get(requestKey);
  }

  const executeRequest = async () => {
    const response = await fetch(url, options);

    if (!response.ok) {
      let message = errorMessage;

      try {
        const data = await response.json();
        message = data.message || message;
      } catch {
        // Použijeme výchozí chybovou zprávu.
      }

      throw new Error(message);
    }

    return response.json();
  };

  if (!requestKey) {
    return executeRequest();
  }

  const pendingRequest = executeRequest();
  inFlightGetRequests.set(requestKey, pendingRequest);

  try {
    return await pendingRequest;
  } finally {
    if (inFlightGetRequests.get(requestKey) === pendingRequest) {
      inFlightGetRequests.delete(requestKey);
    }
  }
}


/* =========================================================
   POSTAVY KNIHY
   ========================================================= */

export function getCharacters(bookId) {

  if (
    bookId === undefined ||
    bookId === null ||
    bookId === ""
  ) {
    return Promise.reject(
      new Error(
        "Nelze načíst postavy: chybí ID knihy."
      )
    );
  }

  return request(
    `${API}/books/${bookId}/characters`,
    {},
    "Nepodařilo se načíst postavy."
  );
}


/* =========================================================
   DATA STRÁNKY POSTAV PRO KONKRÉTNÍ DÍL
   ========================================================= */

export function getCharactersPage(bookId, volumeId) {
  if (!bookId || !volumeId) {
    return Promise.reject(
      new Error("Nelze načíst postavy: chybí ID knihy nebo dílu.")
    );
  }

  return request(
    `${API}/books/${bookId}/volumes/${volumeId}/characters-page`,
    {},
    "Nepodařilo se načíst stránku postav."
  );
}


/* =========================================================
   DETAIL POSTAVY
   ========================================================= */

export function getCharacter(
  bookId,
  characterId
) {

  if (
    bookId === undefined ||
    bookId === null ||
    bookId === ""
  ) {
    return Promise.reject(
      new Error(
        "Nelze načíst postavu: chybí ID knihy."
      )
    );
  }

  if (
    characterId === undefined ||
    characterId === null ||
    characterId === ""
  ) {
    return Promise.reject(
      new Error(
        "Nelze načíst postavu: chybí ID postavy."
      )
    );
  }

  return request(
    `${API}/books/${bookId}/characters/${characterId}`,
    {},
    "Nepodařilo se načíst postavu."
  );
}


/* =========================================================
   VYTVOŘIT POSTAVU
   ========================================================= */

export function addCharacter(
  bookId,
  character
) {

  return request(
    `${API}/books/${bookId}/characters`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify(character),
    },

    "Nepodařilo se přidat postavu."
  );
}


/* =========================================================
   ÚPRAVA POSTAVY
   ========================================================= */

export function updateCharacter(
  bookId,
  characterId,
  character
) {

  return request(
    `${API}/books/${bookId}/characters/${characterId}`,
    {
      method: "PUT",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify(character),
    },

    "Nepodařilo se upravit postavu."
  );
}


/* =========================================================
   SMAZAT POSTAVU
   ========================================================= */

export function deleteCharacter(
  bookId,
  characterId
) {

  return request(
    `${API}/books/${bookId}/characters/${characterId}`,
    {
      method: "DELETE",
    },

    "Nepodařilo se smazat postavu."
  );
}

/* =========================================================
   NAHRÁNÍ OBRÁZKU POSTAVY Z POČÍTAČE
   ========================================================= */

export async function uploadCharacterImage(file) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API}/characters/upload-image`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let message = "Nepodařilo se nahrát obrázek postavy.";
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {
      // Použijeme výchozí chybovou zprávu.
    }
    throw new Error(message);
  }

  return response.json();
}
