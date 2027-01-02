import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./VideosPage.css";
import DragonflyLoader from "../components/DragonflyLoader";
import VideoPlayer from "../components/VideoPlayer";
import CommentPanel from "../components/CommentPanel";
import sectionCommentsIcon from "../assets/images/commentsmovies.webp";
import videoCommentsIcon from "../assets/images/commentsmoviesin.webp";
import projectorCameraVideo from "../assets/backgrounds/camera.webm";
import nezacaloBookCover from "../assets/images/nezacalo-to.png";
import vesperaBookCover from "../assets/images/Vespera/vespera.webp";
import aeilBookCover from "../assets/images/AEIL/aeil.webp";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  (window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000"
    : "https://ineveryunivers-books-api.onrender.com")
).replace(/\/$/, "");

function safeVideoRichHtml(html = "") {
  if (typeof window === "undefined") return "";
  const parsed = new DOMParser().parseFromString(`<div>${String(html)}</div>`, "text/html");
  const root = parsed.body.firstElementChild;
  const clean = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || "");
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    const tag = node.tagName;
    if (tag === "IMG") {
      const id = node.getAttribute("data-iu-emoji") || node.getAttribute("src")?.match(/\/emoji\/(\d+)\.webp$/)?.[1];
      if (!id || !/^(4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9])$/.test(id)) return document.createDocumentFragment();
      const image = document.createElement("img");
      image.src = `/emoji/${id}.webp`; image.alt = `:iu_${id}:`; image.className = "iu-comment-inline-emoji"; image.draggable = false;
      return image;
    }
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "VIDEO", "AUDIO"].includes(tag)) return document.createDocumentFragment();
    const inlineTags = new Set(["STRONG", "B", "EM", "I", "U", "SPAN", "A", "BR"]);
    const outputTag = inlineTags.has(tag) ? tag.toLowerCase() : "span";
    const element = document.createElement(outputTag);
    if (tag === "SPAN") {
      const color = node.style.color || "";
      if (/^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i.test(color)) element.style.color = color;
      if (/^(bold|normal|[6-9]00)$/i.test(node.style.fontWeight || "")) element.style.fontWeight = node.style.fontWeight;
      if (/^(italic|oblique|normal)$/i.test(node.style.fontStyle || "")) element.style.fontStyle = node.style.fontStyle;
      // RichTextEditor writes a font stack such as `"Caveat", cursive`.
      // Compare only the first family name, otherwise valid fonts are discarded.
      const fontFamily = (node.style.fontFamily || "").split(",")[0].replace(/[\"']/g, "").trim().toLowerCase();
      const allowedFonts = {
        "caveat": '"Caveat", cursive',
        "biro": `"Biro", "Caveat", cursive`,
        "biro script plus": `"Biro Script Plus", "Biro", "Caveat", cursive`,
        "italianno": '"Italianno", cursive',
        "cormorant garamond": '"Cormorant Garamond", Georgia, serif',
        "bodoni moda": '"Bodoni Moda", Georgia, serif',
        "georgia": 'Georgia, serif',
        "arial": 'Arial, sans-serif',
        "times new roman": '"Times New Roman", serif',
        "courier new": '"Courier New", monospace',
      };
      if (allowedFonts[fontFamily]) element.style.fontFamily = allowedFonts[fontFamily];
    }
    if (tag === "A") {
      const href = node.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href)) { element.href = href; element.target = "_blank"; element.rel = "noopener noreferrer"; }
    }
    Array.from(node.childNodes).forEach((child) => element.appendChild(clean(child)));
    if (["P", "DIV", "H2", "H3", "LI", "BLOCKQUOTE"].includes(tag)) {
      const fragment = document.createDocumentFragment();
      fragment.appendChild(element); fragment.appendChild(document.createElement("br"));
      return fragment;
    }
    return element;
  };
  const fragment = document.createDocumentFragment();
  Array.from(root.childNodes).forEach((node) => fragment.appendChild(clean(node)));
  const holder = document.createElement("div"); holder.appendChild(fragment);
  return holder.innerHTML.replace(/(?:<br>\s*){3,}/g, "<br><br>");
}

function parseTags(tags) {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  if (typeof tags === "string" && tags.trim()) {
    try {
      const parsed = JSON.parse(tags);
      if (Array.isArray(parsed)) return parsed.filter(Boolean);
    } catch {}
    return tags.split(/[;,]/).map((tag) => tag.trim()).filter(Boolean);
  }
  return [];
}

function normalizeLabel(value = "") {
  return String(value).toLocaleLowerCase("cs").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").trim();
}

function getPrimaryBook(video) {
  return video?.books?.[0] || null;
}

function getSoundtrackBookKey(book) {
  return book?.volume_id
    ? `volume:${book.volume_id}`
    : book?.id ? `book:${book.id}` : "";
}

function getBookHref(book) {
  const label = normalizeLabel(`${book?.title || ""} ${book?.parentTitle || ""}`);
  if (label.includes("aeil")) return "/books/aeil";
  if (label.includes("vespera")) return "/books/vespera";
  if (label.includes("nezacalo")) return "/books/nezacalo";
  return "/books";
}

function getBookCover(book, parentBook = null) {
  const candidates = [
    book?.volume_cover_url, book?.volumeCoverUrl,
    book?.cover_url, book?.coverUrl,
    book?.cover_image_url, book?.coverImageUrl,
    book?.cover_image, book?.coverImage,
    book?.cover_path, book?.coverPath,
    book?.cover_image_path, book?.coverImagePath,
    book?.cover_file, book?.coverFile,
    book?.volume_cover, book?.volumeCover,
    book?.image_url, book?.imageUrl,
    book?.image_path, book?.imagePath,
    book?.front_cover_url, book?.frontCoverUrl,
    book?.cover, book?.image,
    parentBook?.cover_url, parentBook?.coverUrl,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (candidate && typeof candidate === "object") {
      const nested = candidate.url || candidate.src || candidate.path || candidate.public_url || candidate.image_url || candidate.file_url;
      if (typeof nested === "string" && nested.trim()) return nested.trim();
    }
  }

  // Stejné lokální náhradní obálky jako na stránce Hudby.
  const title = normalizeLabel(`${parentBook?.title || book?.parentTitle || ""} ${book?.title || ""}`);
  if (title.includes("aeil")) return aeilBookCover;
  if (title.includes("vespera")) return vesperaBookCover;
  if (title.includes("nezacalo") || title.includes("ne zacalo")) return nezacaloBookCover;
  return "";
}

function getVideoDate(video) {
  const value = video?.published_at || video?.publishedAt ||
    video?.release_date || video?.releaseDate || video?.published_date ||
    video?.created_at || video?.createdAt || video?.created_on ||
    video?.uploaded_at || video?.upload_date ||
    video?.date || video?.updated_at || video?.updatedAt;
  const timestamp = value ? new Date(value).getTime() : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function formatVideoDate(video) {
  const timestamp = getVideoDate(video);
  return timestamp
    ? new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" }).format(timestamp)
    : "Datum neuvedeno";
}

function getVideoPoster(video) {
  return video?.cover_url || video?.poster_url || video?.thumbnail_url ||
    video?.thumbnail || video?.cover || "";
}

function getVideoCoverStyle(video) {
  return {
    "--video-cover-position": `${Number(video?.cover_position_x ?? 50)}% ${Number(video?.cover_position_y ?? 50)}%`,
    "--video-cover-scale": Number(video?.cover_scale ?? 1),
  };
}

function VideoTag({ tag, active, onClick }) {
  return (
    <button
      type="button"
      className={`videos-tag ${active ? "is-active" : ""}`}
      onClick={onClick}
    >
      {tag}
    </button>
  );
}

export default function VideosPage() {
  const [videos, setVideos] = useState([]);
  const [bookCatalog, setBookCatalog] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState("all");
  const [bookFilter, setBookFilter] = useState("");
  const [activeTag, setActiveTag] = useState(null);
  const [showAllArchive, setShowAllArchive] = useState(false);
  const [videoSort, setVideoSort] = useState("date");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadNotice, setDownloadNotice] = useState("");
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const projectorCameraRef = useRef(null);
  const [projectorActive, setProjectorActive] = useState(true);
  const [cameraSecretNotice, setCameraSecretNotice] = useState("");
  const [libraryLoopCopies, setLibraryLoopCopies] = useState(2);
  const cameraSecretRecorded = useRef(false);

  const recordCameraSecret = async () => {
    if (cameraSecretRecorded.current) return;
    const token = sessionStorage.getItem("userToken");
    if (!token) {
      setCameraSecretNotice("Kamera je vypnutá. Pro zaznamenání tajného symbolu se nejprve přihlas.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/api/badge-events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          event: "secret_found",
          subject_key: "film_camera",
          reference_key: "film_camera",
          event_data: {
            egg_key: "film_camera",
            source: "camera_first_shutdown",
            page_path: "/videos"
          }
        })
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(detail || `Server vrátil chybu ${response.status}.`);
      }

      cameraSecretRecorded.current = true;
      window.dispatchEvent(new Event("iu-auth-changed"));
      setCameraSecretNotice("Tajný symbol objeven! Poprvé jsi vypnula filmovou kameru.");
    } catch (error) {
      setCameraSecretNotice(`Kamera je vypnutá, ale objev se nepodařilo uložit. ${error.message || "Zkus to prosím znovu."}`);
    }
  };

  const toggleProjectorCamera = () => {
    const cameraVideo = projectorCameraRef.current;
    if (!cameraVideo) return;

    if (cameraVideo.paused) {
      setCameraSecretNotice("");
      cameraVideo.play().catch(() => {
        setProjectorActive(false);
        setCameraSecretNotice("Kameru se nepodařilo znovu spustit.");
      });
    } else {
      cameraVideo.pause();
      if (!cameraSecretRecorded.current) void recordCameraSecret();
    }
  };

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/videos`)
      .then((response) => {
        if (!response.ok) throw new Error("Videa se nepodařilo načíst.");
        return response.json();
      })
      .then((data) => {
        if (active) {
          const list = Array.isArray(data) ? data : [];
          setVideos(list);
          const requestedId = Number(new URLSearchParams(window.location.search).get("videoId"));
          setSelectedId(list.some((video) => Number(video.id) === requestedId) ? requestedId : (list[0]?.id ?? null));
        }
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  // Stejný zdroj knih a svazků jako v Hudbě – neomezujeme se na knihy,
  // které už mají přiřazené video.
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/books`)
      .then((response) => {
        if (!response.ok) throw new Error("Katalog knih se nepodařilo načíst.");
        return response.json();
      })
      .then(async (data) => {
        const catalog = Array.isArray(data) ? data : [];
        const expanded = await Promise.all(catalog.map(async (book) => {
          if (!book.uses_volumes && !book.uses_parts) return { ...book, volumes: [] };
          try {
            const response = await fetch(`${API_BASE}/api/books/${book.id}/volumes`);
            if (!response.ok) return { ...book, volumes: [] };
            const volumes = await response.json();
            return { ...book, volumes: Array.isArray(volumes) ? volumes : [] };
          } catch {
            return { ...book, volumes: [] };
          }
        }));
        if (active) setBookCatalog(expanded);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const visibleVideos = useMemo(() => {
    let result = videos;
    if (mode === "books" && bookFilter) {
      result = result.filter((video) => video.books?.some((book) =>
        String(book.id) === String(bookFilter.bookId) &&
        (bookFilter.volumeId == null || String(book.volume_id) === String(bookFilter.volumeId))
      ));
    } else if (mode === "books") {
      result = result.filter((video) => video.books?.length);
    }
    if (activeTag) {
      result = result.filter((video) => {
        const tags = parseTags(activeTag.type === "genre" ? video.genre_tags : video.mood_tags);
        return tags.some((tag) => normalizeLabel(tag) === normalizeLabel(activeTag.label));
      });
    }
    return result;
  }, [videos, mode, bookFilter, activeTag]);

  const sortedArchiveVideos = useMemo(() => {
    const result = [...videos];
    if (videoSort === "title") {
      result.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "cs", { sensitivity: "base" }));
    } else if (videoSort === "book") {
      result.sort((a, b) => {
        const aBook = String(a.books?.[0]?.parentTitle || a.books?.[0]?.title || "");
        const bBook = String(b.books?.[0]?.parentTitle || b.books?.[0]?.title || "");
        return aBook.localeCompare(bBook, "cs", { sensitivity: "base" }) ||
          String(a.title || "").localeCompare(String(b.title || ""), "cs", { sensitivity: "base" });
      });
    } else {
      result.sort((a, b) => getVideoDate(b) - getVideoDate(a));
    }
    return result;
  }, [videos, videoSort]);

  const selectedVideo = useMemo(
    () => visibleVideos.find((video) => String(video.id) === String(selectedId)) || visibleVideos[0] || null,
    [visibleVideos, selectedId]
  );

  // Automatické posouvání skutečného seznamu. Smyčka se měří i po načtení
  // obrázků a změně rozměrů, aby scrollTop nikdy nenarazil na konec obsahu.
  useEffect(() => {
    const list = document.querySelector(".videos-cinema-page .videos-library-list");
    if (!list) return undefined;

    const desktop = window.matchMedia("(min-width: 951px)");
    // Automatický pohyb je záměrnou součástí Filmotéky, proto jej nevypínáme
    // podle systémového prefers-reduced-motion. Uživatel jej může ovládat ručně.
    if (!desktop.matches || visibleVideos.length === 0) return undefined;

    const track = list.querySelector(".videos-library-track");
    const firstGroup = track?.querySelector(".videos-library-loop-group");
    if (!track || !firstGroup) return undefined;

    const measure = () => {
      const groupHeight = firstGroup.getBoundingClientRect().height;
      const viewportHeight = list.clientHeight;
      if (groupHeight <= 0 || viewportHeight <= 0) return null;
      // Dvě celé skupiny navíc zajistí rezervu i při pozdějším načtení obrázků.
      const copies = Math.max(3, Math.ceil(viewportHeight / groupHeight) + 2);
      return { groupHeight, copies };
    };

    const initial = measure();
    if (!initial) return undefined;
    if (libraryLoopCopies !== initial.copies) {
      setLibraryLoopCopies(initial.copies);
      return undefined;
    }

    let frameId = 0;
    let previousTime = 0;
    let resumeTimer = 0;
    let loopHeight = initial.groupHeight;
    let isPaused = false;
    let resizeObserver;
    const speed = 22; // px za sekundu

    const ensureLoop = () => {
      const dimensions = measure();
      if (!dimensions) return;
      loopHeight = dimensions.groupHeight;
      if (dimensions.copies > libraryLoopCopies) {
        setLibraryLoopCopies(dimensions.copies);
      }
      // Pokud se výška skupiny změnila po načtení plakátů, srovnáme pozici
      // vůči nové délce smyčky bez skoku na konec scrollovací oblasti.
      if (loopHeight > 0 && list.scrollTop >= loopHeight) {
        list.scrollTop = list.scrollTop % loopHeight;
      }
    };

    const pauseTemporarily = () => {
      isPaused = true;
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        isPaused = false;
        previousTime = 0;
      }, 1100);
    };

    const animate = (time) => {
      if (document.visibilityState === "visible" && !isPaused) {
        // Průběžně kontrolujeme skutečnou výšku, protože plakáty mohou doběhnout
        // až po prvním vykreslení stránky.
        const measuredHeight = firstGroup.getBoundingClientRect().height;
        if (measuredHeight > 0) loopHeight = measuredHeight;

        if (previousTime && loopHeight > 0) {
          const delta = Math.min(50, time - previousTime);
          const maxScroll = list.scrollHeight - list.clientHeight;
          if (maxScroll > loopHeight - 1) {
            const next = list.scrollTop + (delta / 1000) * speed;
            list.scrollTop = next >= loopHeight ? next % loopHeight : next;
          } else {
            // Pojistka pro případ, že prohlížeč ještě nedopočítal výšku
            // některého obrázku v duplikovaných skupinách.
            ensureLoop();
          }
        }
      }
      previousTime = time;
      frameId = window.requestAnimationFrame(animate);
    };

    const onVisibilityChange = () => { previousTime = 0; };
    const onResize = () => { ensureLoop(); previousTime = 0; };

    list.addEventListener("wheel", pauseTemporarily, { passive: true });
    list.addEventListener("touchstart", pauseTemporarily, { passive: true });
    list.addEventListener("pointerdown", pauseTemporarily);
    list.addEventListener("keydown", pauseTemporarily);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => ensureLoop());
      resizeObserver.observe(list);
      resizeObserver.observe(track);
      resizeObserver.observe(firstGroup);
    }

    frameId = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(resumeTimer);
      resizeObserver?.disconnect();
      list.removeEventListener("wheel", pauseTemporarily);
      list.removeEventListener("touchstart", pauseTemporarily);
      list.removeEventListener("pointerdown", pauseTemporarily);
      list.removeEventListener("keydown", pauseTemporarily);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [visibleVideos, libraryLoopCopies]);

  useEffect(() => {
    if (selectedVideo && String(selectedVideo.id) !== String(selectedId)) {
      setSelectedId(selectedVideo.id);
    }
  }, [selectedVideo, selectedId]);

  const primaryBook = getPrimaryBook(selectedVideo);

  useEffect(() => {
    setDetailsExpanded(false);
  }, [selectedVideo?.id]);
  const soundtrackKey = getSoundtrackBookKey(primaryBook);
  const characterHref = primaryBook
    ? normalizeLabel(primaryBook.title).includes("aeil")
      ? "/books/aeil/characters"
      : normalizeLabel(primaryBook.title).includes("vespera")
        ? "/books/vespera/characters"
        : "/books"
    : "/books";

  async function downloadVideo(video) {
    setDownloadNotice("");
    try {
      const token = sessionStorage.getItem("userToken");
      const response = await fetch(`${API_BASE}/api/media/videos/${video.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setDownloadNotice(data.message || "Stažení tohoto videa není dostupné.");
        return;
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `${String(video.title || "video").replace(/[^a-z0-9-_ ]/gi, "").trim().replace(/\s+/g, "-")}.mp4`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setDownloadNotice("Video se nepodařilo stáhnout. Zkus to prosím znovu.");
    }
  }

  function surpriseMe() {
    if (!visibleVideos.length) return;
    const choices = visibleVideos.filter((video) => String(video.id) !== String(selectedVideo?.id));
    const pool = choices.length ? choices : visibleVideos;
    setSelectedId(pool[Math.floor(Math.random() * pool.length)].id);
  }

  function showAll() {
    setMode("all");
    setBookFilter("");
    setActiveTag(null);
    setShowAllArchive((current) => !current);
  }

  // Katalog knih se skládá z hlavních knih a jejich svazků stejně jako v Hudbě.
  const bookCards = useMemo(() => {
    const cards = [];
    bookCatalog.forEach((book, bookIndex) => {
      const parentTitle = String(book.title || "").trim();
      if (book.volumes?.length) {
        book.volumes.forEach((volume, volumeIndex) => {
          cards.push({
            key: `volume:${volume.id}`,
            bookId: book.id,
            volumeId: volume.id,
            title: volume.title || `${parentTitle} – ${volume.number ? `SVAZEK ${volume.number}` : "SVÁZEK"}`,
            parentTitle,
            cover: getBookCover(volume, book),
            order: bookIndex * 1000 + volumeIndex
          });
        });
      } else {
        cards.push({
          key: `book:${book.id}`,
          bookId: book.id,
          volumeId: null,
          title: parentTitle,
          parentTitle: "",
          cover: getBookCover(book, null),
          order: bookIndex * 1000
        });
      }
    });
    return cards;
  }, [bookCatalog]);

  const genreTags = parseTags(selectedVideo?.genre_tags);
  const moodTags = parseTags(selectedVideo?.mood_tags);
  const tagResults = activeTag ? visibleVideos : [];

  return (
    <main className={`videos-cinema-page ${projectorActive ? "is-projector-active" : "is-projector-paused"}`}>
      <div className="videos-cinema-glow videos-cinema-glow-one" aria-hidden="true" />
      <div className="videos-cinema-glow videos-cinema-glow-two" aria-hidden="true" />
      <div className="videos-cinema-grain" aria-hidden="true" />
      <div className="videos-cinema-sparkles" aria-hidden="true">
        {Array.from({ length: 38 }, (_, i) => (
          <i key={i} style={{
            "--sparkle-x": `${(i * 29 + 11) % 100}%`,
            "--sparkle-y": `${(i * 41 + 5) % 100}%`,
            "--sparkle-delay": `${(i % 17) * -0.8}s`,
            "--sparkle-duration": `${7 + (i % 8)}s`
          }} />
        ))}
      </div>

      <div className="videos-projector-beam" aria-hidden="true" />
      <div className="videos-projector-dust" aria-hidden="true">
        {Array.from({ length: 72 }, (_, i) => (
          <i key={i} style={{
            "--dust-x": `${(i * 29 + 7) % 100}%`,
            "--dust-y": `${(i * 17 + 11) % 100}%`,
            "--dust-delay": `${(i % 19) * -0.53}s`,
            "--dust-duration": `${7 + (i % 9)}s`,
            "--dust-size": `${1.4 + (i % 4) * 0.65}px`
          }} />
        ))}
      </div>

      <video
        ref={projectorCameraRef}
        className="videos-projector-camera"
        src={projectorCameraVideo}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        onClick={toggleProjectorCamera}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggleProjectorCamera();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Vypnout nebo znovu zapnout filmovou kameru"
        title="Kliknutím vypneš nebo znovu zapneš kameru"
        onPlay={() => setProjectorActive(true)}
        onPause={() => setProjectorActive(false)}
      />
      {cameraSecretNotice && (
        <div
          className="videos-camera-secret-notice"
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            zIndex: 100,
            left: "50%",
            bottom: "clamp(28px, 8vh, 90px)",
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            gap: "14px",
            maxWidth: "min(90vw, 680px)",
            padding: "13px 20px",
            border: "1px solid rgba(232, 195, 126, .75)",
            borderRadius: "999px",
            background: "rgba(28, 15, 31, .94)",
            color: "#f4dfb6",
            boxShadow: "0 0 24px rgba(232, 177, 91, .3)",
            fontFamily: "inherit",
            fontSize: "14px"
          }}
        >
          <span>{cameraSecretNotice}</span>
          <button type="button" onClick={() => setCameraSecretNotice("")} aria-label="Zavřít oznámení" style={{ border: 0, background: "transparent", color: "inherit", fontSize: "20px", cursor: "pointer" }}>×</button>
        </div>
      )}

      <header className="videos-stage-header">
        <Link to="/books" className="videos-back"><span>‹</span> ZPĚT</Link>
        <div className="videos-title-block">
          <h1>FILMOTÉKA</h1>
        </div>
        <div className="videos-header-comments">
          <CommentPanel
            key="filmoteka-section-comments"
            targetType="videos_home"
            targetId={1}
            title="Celá Filmotéka"
            theme="theme-filmoteka"
            triggerClassName="videos-section-comments-trigger"
            drawerClassName="videos-comments-drawer"
            triggerContent={<img src={sectionCommentsIcon} alt="" />}
          />
        </div>
      </header>

      <div className={`videos-projection-canvas ${mode === "books" ? "is-book-mode" : ""} ${mode === "all" && showAllArchive ? "is-archive-mode" : ""}`} >
      <nav className="videos-main-nav" aria-label="Navigace filmotékou">
        <button type="button" className={mode === "all" && !activeTag ? "is-active" : ""} onClick={showAll}>VŠECHNO</button>
        <button type="button" className={mode === "books" ? "is-active" : ""} aria-expanded={mode === "books"} onClick={() => { if (mode === "books") { setMode("all"); setBookFilter(""); setActiveTag(null); setShowAllArchive(false); } else { setMode("books"); setBookFilter(""); setActiveTag(null); setShowAllArchive(false); } }}>KNIHY</button>
        <button type="button" onClick={surpriseMe}>PŘEKVAP MĚ <span>⤨</span></button>
      </nav>

      {mode === "all" && showAllArchive && !loading && !error && (
        <section className="videos-all-archive" aria-label="Všechna videa">
          <div className="videos-all-archive-heading">
            <div>
              <span className="videos-eyebrow">FILMOVÝ ARCHIV</span>
              <h2>Všechna videa</h2>
              <p>{sortedArchiveVideos.length} {sortedArchiveVideos.length === 1 ? "video" : sortedArchiveVideos.length >= 2 && sortedArchiveVideos.length <= 4 ? "videa" : "videí"}</p>
            </div>
            <label className="videos-archive-sort">
              <span>ŘADIT PODLE</span>
              <select value={videoSort} onChange={(event) => setVideoSort(event.target.value)}>
                <option value="date">Nejnovější</option>
                <option value="title">Abecedy</option>
                <option value="book">Knihy</option>
              </select>
            </label>
          </div>
          {sortedArchiveVideos.length ? (
            <div className="videos-all-archive-grid">
              {sortedArchiveVideos.map((video) => (
                <button
                  type="button"
                  key={video.id}
                  className={`videos-all-archive-card ${String(selectedId) === String(video.id) ? "is-active" : ""}`}
                  onClick={() => {
                    setSelectedId(video.id);
                    setShowAllArchive(false);
                  }}
                >
                  <span className="videos-all-archive-poster">
                    {getVideoPoster(video)
                      ? <img src={getVideoPoster(video)} alt="" loading="lazy" style={getVideoCoverStyle(video)} />
                      : <span aria-hidden="true">✦</span>}
                  </span>
                  <span className="videos-all-archive-card-copy">
                    <strong>{video.title}</strong>
                    <small>{video.books?.[0]?.volume_title || video.books?.[0]?.title || "INEVERYUNIVERS"}</small>
                    <time>{formatVideoDate(video)}</time>
                  </span>
                </button>
              ))}
            </div>
          ) : <p className="videos-meta-empty">Zatím tu nejsou žádná videa.</p>}
        </section>
      )}

      {mode === "books" && (
        <section className="videos-book-shelf" aria-label="Knihovna knih a svazků">
          <button type="button" className={`videos-book-cover videos-book-cover-all ${!bookFilter ? "is-active" : ""}`}
            onClick={() => { setBookFilter(""); setActiveTag(null); }}>
            <span className="videos-book-cover-art">✦</span>
            <b>VŠECHNY KNIHY</b><small>CELÁ FILMOTÉKA</small>
          </button>
          {bookCards.map((book, index) => (
            <button type="button" key={book.key}
              className={`videos-book-cover ${bookFilter?.bookId === book.bookId && bookFilter?.volumeId === book.volumeId ? "is-active" : ""}`}
              onClick={() => { setBookFilter({ bookId: book.bookId, volumeId: book.volumeId }); setActiveTag(null); }}>
              {book.cover ? <img src={book.cover} alt="" loading="lazy" /> : <span className="videos-book-cover-art">✦</span>}
              <b>{book.title}</b>
              {book.parentTitle && <small>{book.parentTitle}</small>}
              {book.volumeId != null && <small className="videos-book-volume-badge">SAMOSTATNÝ SVAZEK</small>}
              <small>{videos.filter((video) => video.books?.some((item) =>
                String(item.id) === String(book.bookId) &&
                (book.volumeId == null || String(item.volume_id) === String(book.volumeId))
              )).length} VIDEÍ</small>
            </button>
          ))}
        </section>
      )}

      {loading ? <div className="videos-state"><DragonflyLoader size={58} /></div> :
       error ? <p className="videos-state videos-state-error">{error}</p> :
       !visibleVideos.length ? <p className="videos-state">V této části zatím nejsou žádná odpovídající zveřejněná videa.</p> : (
        <div className="videos-cinema-layout">
          <aside className="videos-film-library" aria-label="Filmotéka – seznam videí">
            <div className="videos-library-heading">
              <span className="videos-library-rule" />
              <div><p>VÝBĚR FILMŮ</p></div>
              <span className="videos-library-count">{String(visibleVideos.length).padStart(2, "0")}</span>
            </div>
            <div
              className="videos-library-list"
              aria-label="Plakáty videí – automaticky se posouvající seznam"
              style={{ "--library-loop-duration": `${Math.max(18, visibleVideos.length * 6)}s` }}
            >
              <div className="videos-library-track">
              {Array.from({ length: libraryLoopCopies }, (_, copyIndex) => (
                <div
                  className="videos-library-loop-group"
                  key={`library-loop-${copyIndex}`}
                  aria-hidden={copyIndex > 0 ? "true" : undefined}
                >
                  {visibleVideos.map((video) => (
                    <button
                      type="button"
                      key={`${copyIndex}-${video.id}`}
                      className={`videos-library-item ${String(selectedVideo?.id) === String(video.id) ? "active" : ""}`}
                      onClick={() => setSelectedId(video.id)}
                      aria-current={copyIndex === 0 && String(selectedVideo?.id) === String(video.id) ? "true" : undefined}
                      tabIndex={copyIndex === 1 ? -1 : 0}
                    >
                      <span className="videos-library-poster">
                        {getVideoPoster(video) ? (
                          <img src={getVideoPoster(video)} alt={`Obal videa ${video.title}`} loading="eager" decoding="async" style={getVideoCoverStyle(video)} />
                        ) : (
                          <span className="videos-library-poster-placeholder">✦</span>
                        )}
                      </span>
                      <span className="videos-library-item-copy">
                        <strong>{video.title}</strong>
                        <small>{video.books?.[0]?.volume_title || video.books?.[0]?.title || "INEVERYUNIVERS"}</small>
                      </span>
                    </button>
                  ))}
                </div>
              ))}
              </div>
            </div>
            <div className="videos-library-footer">VYBER SI FILM</div>
          </aside>

          <section className="videos-screen-column" aria-label="Přehrávač videa">
            {selectedVideo && (
              <article className="videos-featured-card" key={selectedVideo.id}>
                <div className="videos-screen-frame">
                  <div className="videos-screen-light" aria-hidden="true" />
                  <VideoPlayer
                    key={selectedVideo.id}
                    src={selectedVideo.public_url}
                    title={selectedVideo.title}
                    onPlay={() => {
                      const badgeToken = sessionStorage.getItem("userToken");
                      if (!badgeToken) return;
                      fetch(`${API_BASE}/api/badge-events`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", Authorization: `Bearer ${badgeToken}` },
                        body: JSON.stringify({ event: "video_play", subject_key: String(selectedVideo.id), reference_key: `video-play:${selectedVideo.id}`, event_data: { video_id: selectedVideo.id } }),
                      }).catch(() => {});
                    }}
                  />
                </div>

                <div className="videos-featured-content">
                  <div className="videos-featured-summary-wrap">
                  <button
                    type="button"
                    className="videos-featured-summary"
                    aria-expanded={detailsExpanded}
                    aria-controls={`video-details-${selectedVideo.id}`}
                    onClick={() => setDetailsExpanded((value) => !value)}
                  >
                    <span className="videos-video-heading">
                      <span className="videos-eyebrow">PRÁVĚ PROMÍTÁME</span>
                      <span className={`videos-details-chevron ${detailsExpanded ? "is-open" : ""}`} aria-hidden="true">⌄</span>
                    </span>
                    <strong>{selectedVideo.title}</strong>
                    {selectedVideo.description && <span className="videos-description videos-rich-text" dangerouslySetInnerHTML={{ __html: safeVideoRichHtml(selectedVideo.description) }} />}
                  </button>
                  <div className="videos-video-comments">
                    <CommentPanel
                      key={`filmoteka-video-comments-${selectedVideo.id}`}
                      targetType="video"
                      targetId={selectedVideo.id}
                      title={selectedVideo.title}
                      theme="theme-filmoteka"
                      triggerClassName="videos-video-comments-trigger"
                      drawerClassName="videos-comments-drawer"
                      triggerContent={<img src={videoCommentsIcon} alt="" />}
                    />
                  </div>
                  </div>

                  <div id={`video-details-${selectedVideo.id}`} className={`videos-featured-details ${detailsExpanded ? "is-expanded" : ""}`} hidden={!detailsExpanded}>
                  {selectedVideo.allow_download && <div className="videos-download-area"><button type="button" onClick={() => downloadVideo(selectedVideo)}>↓ STÁHNOUT VIDEO</button>{downloadNotice && <p role="status">{downloadNotice.includes("Přihlas se ke svému účtu.") && <svg className="download-notice-lock" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="3" y="7" width="10" height="8" rx="1.5" /><path d="M5.5 7V4.8a2.5 2.5 0 0 1 5 0V7" /></svg>}{downloadNotice}</p>}</div>}

                  <div className="videos-meta-grid">
                    <section className="videos-meta-section">
                      <h3>KNIHA / SVAZEK</h3>
                      {selectedVideo.books?.length ? <ul>{selectedVideo.books.map((book) => (
                        <li key={`${book.id}-${book.volume_id || "all"}`}>
                          <Link to={getBookHref(book)}>{book.title}</Link>
                          {book.volume_title && <small className="videos-volume-label">{book.volume_title}</small>}
                        </li>
                      ))}</ul> : <p className="videos-meta-empty">—</p>}
                    </section>
                    <section className="videos-meta-section">
                      <h3>POSTAVY</h3>
                      {selectedVideo.characters?.length ? <ul>{selectedVideo.characters.map((character) => (
                        <li key={character.id}>
                          <Link to={`/project/${character.book_id || primaryBook?.id || 2}/characters/${character.id}`}>
                            {character.name}
                          </Link>
                        </li>
                      ))}</ul> : <p className="videos-meta-empty">—</p>}
                    </section>
                    <section className="videos-meta-section">
                      <h3>TYP VIDEA</h3>
                      <div className="videos-tag-list">
                        {genreTags.length ? genreTags.map((tag) => (
                          <VideoTag key={tag} tag={tag} active={activeTag?.type === "genre" && normalizeLabel(activeTag.label) === normalizeLabel(tag)}
                            onClick={() => setActiveTag({ type: "genre", label: tag })} />
                        )) : <span className="videos-meta-empty">—</span>}
                      </div>
                    </section>
                    <section className="videos-meta-section">
                      <h3>NÁLADA</h3>
                      <div className="videos-tag-list">
                        {moodTags.length ? moodTags.map((tag) => (
                          <VideoTag key={tag} tag={tag} active={activeTag?.type === "mood" && normalizeLabel(activeTag.label) === normalizeLabel(tag)}
                            onClick={() => setActiveTag({ type: "mood", label: tag })} />
                        )) : <span className="videos-meta-empty">—</span>}
                      </div>
                    </section>
                  </div>

                  {activeTag && (
                    <section className="videos-tag-results">
                      <div className="videos-tag-results-heading">
                        <div><span className="videos-eyebrow">VÝBĚR PODLE ŠTÍTKU</span>
                          <h3>{activeTag.type === "genre" ? "Žánr" : "Nálada"}: {activeTag.label}</h3></div>
                        <button type="button" onClick={() => setActiveTag(null)}>ZRUŠIT FILTR ×</button>
                      </div>
                      {tagResults.length ? (
                        <div className="videos-tag-result-list">
                          {tagResults.map((video) => (
                            <button type="button" key={video.id}
                              className={String(selectedVideo.id) === String(video.id) ? "active" : ""}
                              onClick={() => setSelectedId(video.id)}>
                              <span className="videos-tag-result-thumb">
                                {getVideoPoster(video) ? <img src={getVideoPoster(video)} alt="" loading="lazy" style={getVideoCoverStyle(video)} /> : "▶"}
                              </span>
                              <span><b>{video.title}</b><small>{video.books?.[0]?.title || "INEVERYUNIVERS"}</small></span>
                            </button>
                          ))}
                        </div>
                      ) : <p className="videos-meta-empty">Žádná další videa s tímto štítkem.</p>}
                    </section>
                  )}

                  <nav className="videos-universe-links" aria-label="Odkazy ke knize">
                    <Link to={primaryBook ? `/soundtracks/books?book=${encodeURIComponent(soundtrackKey)}` : "/soundtracks"}>
                      <span>♫</span><b>HUDBA</b><small>SOUNDTRACK KNIHY</small>
                    </Link>
                    <Link to={characterHref}><span>♙</span><b>POSTAVY</b><small>{primaryBook ? "POSTAVY KNIHY" : "SVĚT KNIH"}</small></Link>
                    <Link to={primaryBook ? getBookHref(primaryBook) : "/books"}><span>▤</span><b>KNIHA</b><small>OTEVŘÍT KNIHU</small></Link>
                    <Link to="/community"><span>✧</span><b>KOMUNITA</b><small>PŘIDEJ SE K NÁM</small></Link>
                  </nav>
                  </div>

                  {selectedVideo?.author_comment?.trim() && (
                    <section className="videos-author-comment" aria-label="Poznámka autorky">
                      <div className="videos-comment-mark" aria-hidden="true">“</div>
                      <div><h3>POZNÁMKA AUTORKY</h3><div className="videos-author-rich-text videos-rich-text" dangerouslySetInnerHTML={{ __html: safeVideoRichHtml(selectedVideo.author_comment) }} /></div>
                    </section>
                  )}
                </div>
              </article>
            )}
          </section>
        </div>
      )}

      <footer className="videos-cinema-footer">
        INEVERYUNIVERS.BOOKS <span>·</span> PŘÍBĚHY V POHYBU
      </footer>
      </div>
    </main>
  );
}
