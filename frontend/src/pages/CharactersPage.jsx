import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import BackButton from "../components/BackButton";
import BookAccessGate from "../components/BookAccessGate";
import { getCharactersPage } from "../services/charactersService";
import { resolveCharacterAsset } from "../utils/characterAssetPaths";

import characterFrame from "../assets/frames/frame-blue-orange.png";
import libraryLogo from "../assets/images/library-logo.png";

import "./CharactersPage.css";
import DragonflyLoader from "../components/DragonflyLoader";

function CharactersPageContent() {
  const { bookId, volumeId } = useParams();

  const [pageData, setPageData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadCharacters() {
      setLoading(true);
      setError("");

      try {
        const data = await getCharactersPage(bookId, volumeId);

        if (cancelled) return;

        setPageData(data && typeof data === "object" ? data : null);
      } catch (err) {
        if (cancelled) return;

        console.error("CharactersPage – načítání postav:", err);
        setError(err?.message || "Nepodařilo se načíst postavy.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadCharacters();

    return () => {
      cancelled = true;
    };
  }, [bookId, volumeId]);

  if (loading) {
    return (
      <main className="characters-page">
        <div className="characters-background" aria-hidden="true" />
        <DragonflyLoader variant="fullscreen" size={92} />
      </main>
    );
  }

  if (error) {
    return (
      <main className="characters-page">
        <div className="characters-background" aria-hidden="true" />
        <div className="characters-page-back">
          <BackButton to={-1} />
        </div>
        <div className="characters-page-state characters-page-error">
          {error}
        </div>
      </main>
    );
  }

  const book = pageData?.book;
  const volume = pageData?.volume;
  const characters = Array.isArray(pageData?.characters)
    ? pageData.characters
    : [];

  return (
    <main className="characters-page">
      <div className="characters-background" aria-hidden="true" />

      <div className="characters-page-back">
        <BackButton to={-1} />
      </div>

      <div className="characters-page-logo" aria-hidden="true">
        <img src={libraryLogo} alt="" />
      </div>

      <div className="characters-content">
        <header className="characters-header">
          <h1>{volume?.title || volume?.name || book?.title || "Postavy"}</h1>
        </header>

        {characters.length === 0 ? (
          <div className="characters-empty">
            Zatím zde nejsou žádné postavy.
          </div>
        ) : (
          <section className="characters-grid" aria-label="Postavy">
            {characters.map((character) => {
              const imageUrl = character.main_image
                ? resolveCharacterAsset(character.main_image, null, bookId)
                : "";

              return (
                <Link
                  key={character.id}
                  to={`/project/${bookId}/characters/${character.id}`}
                  className="character-card"
                >
                  <div className="character-card-circle">
                    <div className="character-card-photo">
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={character.name || "Postava"}
                          loading="lazy"
                          draggable="false"
                        />
                      ) : (
                        <div className="character-card-no-image">
                          {character.name || "Postava"}
                        </div>
                      )}
                    </div>

                    <img
                      src={characterFrame}
                      alt=""
                      className="character-card-frame"
                      draggable="false"
                    />
                  </div>

                  <div className="character-card-info">
                    <h2>{character.name}</h2>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}

export default function CharactersPage() {
  const { bookId, volumeId } = useParams();

  return (
    <BookAccessGate bookId={bookId} volumeId={volumeId}>
      <CharactersPageContent />
    </BookAccessGate>
  );
}
