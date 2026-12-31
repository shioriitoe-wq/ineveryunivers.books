import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import dragonflyAccount from "../assets/images/dragonfly-account.png";
import badgeGameDecor from "../assets/images/game.webm";
import communityBackground from "./community-background.png";
import hallOfFameCup from "./pohar.webp";
import { useMusicPlayer } from "../context/MusicPlayerContext";
import "./CommunityPage.css";
import "./CommunityFansPage.css";
import DragonflyLoader from "../components/DragonflyLoader";
import { resolveCharacterAsset } from "../utils/characterAssetPaths";
import { sanitizeRichText } from "../utils/sanitizeRichText";

import SecretSymbol from "../components/SecretSymbol";
import VideoPlayer from "../components/VideoPlayer";
const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api" : "https://ineveryunivers-books-api.onrender.com/api";
const membershipLabels = { owner: "Vlastník", admin: "Administrátor", moderator: "Moderátor", beta_tester: "Beta tester", member: "Člen" };
const favoriteLabels = { book: "Knihy a svazky", character: "Postavy", track: "Písničky", video: "Videa", quote: "Citáty" };
const favoriteRoutes = { character: "/books", track: "/soundtracks", video: "/videos", quote: "/books" };

const bookRoutesById = {
  1: "/books/nezacalo",
  2: "/books/aeil",
  3: "/books/vespera",
};

const bookRoutesByTitle = [
  { match: /vespera/i, path: "/books/vespera" },
  { match: /aeil/i, path: "/books/aeil" },
  { match: /(?:\(ne\))?\s*za[cč]alo/i, path: "/books/nezacalo" },
];

function parentBookHref(item) {
  // Pokud API dodá přímo cílovou URL svazku, má přednost.
  const explicitVolumeRoute =
    item.volume_route || item.parent_volume_route || item.volume_href || item.parent_volume_href;
  if (explicitVolumeRoute) return explicitVolumeRoute;

  // Zachováme také případnou přímou URL knihy.
  const explicitBookRoute = item.book_route || item.parent_route || item.book_href;
  if (explicitBookRoute) return explicitBookRoute;

  const bookId = Number(item.book_id ?? item.parent_book_id);
  const title = String(item.book_title || item.parent || item.parent_title || "");
  const matchedBook = bookRoutesByTitle.find((entry) => entry.match.test(title));
  const bookPath = bookRoutesById[bookId] || matchedBook?.path || null;

  // (Ne)začalo to létem má samostatné URL pro svazky 2–5.
  // Ostatní knihy bez známé trasy svazku bezpečně vedeme na jejich knihu.
  const volumeNumber = Number(
    item.volume_number ??
    item.parent_volume_number ??
    item.volume?.number ??
    item.volume?.volume_number
  );
  if (bookId === 1 && Number.isInteger(volumeNumber) && volumeNumber >= 2 && volumeNumber <= 5) {
    return `/books/nezacalo/volume/${volumeNumber}`;
  }

  return bookPath;
}

function parentBookLabel(item) {
  const volumeTitle =
    item.volume_title || item.parent_volume_title || item.volume?.title || item.volume_name;
  if (volumeTitle) return volumeTitle;

  const bookTitle =
    item.book_title || item.parent_title || item.parent ||
    ({ 1: "(Ne)začalo to létem", 2: "AEIL", 3: "Vespera" }[Number(item.book_id ?? item.parent_book_id)]);

  const volumeNumber = Number(
    item.volume_number ??
    item.parent_volume_number ??
    item.volume?.number ??
    item.volume?.volume_number
  );
  if (Number(item.book_id ?? item.parent_book_id) === 1 &&
      Number.isInteger(volumeNumber) && volumeNumber >= 2 && volumeNumber <= 5) {
    return `Svazek ${volumeNumber} · ${bookTitle || "(Ne)začalo to létem"}`;
  }
  return bookTitle || "";
}

function favoriteHref(item) {
  if (item.route_path || item.href) return item.route_path || item.href;

  if (item.type === "book") {
    return bookRoutesById[Number(item.book_id ?? item.id)] || "/books";
  }

  if (item.type === "volume") {
    const bookId = Number(item.book_id ?? item.parent_book_id ?? 1);
    const volumeNumber = Number(item.number ?? item.volume_number ?? item.id);
    if (bookId === 1 && volumeNumber >= 2 && volumeNumber <= 5) {
      return `/books/nezacalo/volume/${volumeNumber}`;
    }
    return bookRoutesById[bookId] || "/books";
  }

  if (item.type === "quote") {
    // Quote text is public; the book landing page applies the normal lock UI.
    const bookId = Number(item.book_id ?? item.parent_book_id);
    return bookRoutesById[bookId] || "/books";
  }

  if (item.type === "character") {
    const bookId = Number(item.book_id ?? item.parent_book_id);
    const characterId = Number(item.id);
    if (Number.isInteger(characterId) && characterId > 0) {
      // Vespera má vlastní detailní routu; ostatní knihy používají společný detail postavy.
      if (bookId === 3) return `/books/vespera/characters/${characterId}`;
      if (Number.isInteger(bookId) && bookId > 0) {
        return `/project/${bookId}/characters/${characterId}`;
      }
    }
    return bookRoutesById[bookId] || "/books";
  }

  return favoriteRoutes[item.type] || "/books";
}

function favoriteTitleClass(item) {
  if (item.type === "book" && /vespera/i.test(String(item.label || ""))) {
    return "favorite-title-vespera";
  }
  return `favorite-title-${item.type}`;
}
function roleLabel(member) { return membershipLabels[member.membership] || "Člen"; }
function initials(member) { return (member.display_name || member.username || "U").slice(0, 1).toLocaleUpperCase("cs"); }
function memberPalette(member) {
  const value = String(member.id ?? member.username ?? member.display_name ?? "member");
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return `palette-${hash % 6}`;
}
function formatTime(value = 0) { const s = Math.max(0, Math.floor(Number(value) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }

export default function CommunityFansPage() {
  const [searchParams] = useSearchParams();
  const requestedUserId = searchParams.get("userId");
  const requestedSection = searchParams.get("section");
  const [members, setMembers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [profile, setProfile] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [expandedSection, setExpandedSection] = useState(null);
  const [openBadgeCategories, setOpenBadgeCategories] = useState({});
  const [expandedFavoriteType, setExpandedFavoriteType] = useState("book");
  const [expandedPlaylistId, setExpandedPlaylistId] = useState(null);
  const [expandedFilmId, setExpandedFilmId] = useState(null);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [brainVideoOpen, setBrainVideoOpen] = useState(false);
  const { playTrack, currentTrack, isPlaying, togglePlay } = useMusicPlayer();

  useEffect(() => {
    if (!brainVideoOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setBrainVideoOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [brainVideoOpen]);

  async function loadMembers(reset = false) {
    const nextOffset = reset ? 0 : offset;
    setLoading(true); setError("");
    try {
      const token = sessionStorage.getItem("userToken");
      const params = new URLSearchParams({ q: query, filter, limit: "24", offset: String(nextOffset) });
      const response = await fetch(`${API_BASE}/community/directory?${params}`, { headers: { Authorization: `Bearer ${token || ""}` } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Seznam členů se nepodařilo načíst.");
      const fetchedMembers = data.members || [];
      setMembers((current) => {
        if (!reset) return [...current, ...fetchedMembers];

        // Zachováme profil otevřený přes odkaz z komentáře i tehdy,
        // když není mezi prvními 24 členy načteného seznamu.
        const requestedMember = requestedUserId
          ? current.find((item) => String(item.id) === String(requestedUserId))
          : null;
        if (requestedMember && !fetchedMembers.some((item) => String(item.id) === String(requestedMember.id))) {
          return [requestedMember, ...fetchedMembers];
        }
        return fetchedMembers;
      });
      setHasMore(fetchedMembers.length === 24);
      setOffset(nextOffset + (data.members || []).length);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  useEffect(() => { const timer = window.setTimeout(() => loadMembers(true), 250); return () => window.clearTimeout(timer); }, [query, filter]);

  useEffect(() => {
    if (!requestedUserId) return undefined;

    let cancelled = false;
    // Otevřeme kartu hned podle ID v URL. ID z query stringu je text,
    // zatímco ID z API může být číslo – při vykreslení proto porovnáváme String().
    setSelectedId(String(requestedUserId));
    setProfile(null);
    setProfileLoading(true);
    setError("");
    setExpandedSection(null);
    setExpandedFavoriteType("book");
    setExpandedPlaylistId(null);
    setExpandedFilmId(null);

    async function openRequestedProfile() {
      try {
        const token = sessionStorage.getItem("userToken");
        const response = await fetch(`${API_BASE}/community/directory/${encodeURIComponent(requestedUserId)}`, {
          headers: { Authorization: `Bearer ${token || ""}` },
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Profil se nepodařilo načíst.");
        if (cancelled) return;

        // Podpora různých obalů odpovědi API; některé endpointy vracejí user,
        // jiné member/profile nebo přímo objekt uživatele.
        const member = data.user || data.member || data.profile || data.data?.user || data.data?.member || data.data?.profile || data.data;
        if (!member || typeof member !== "object") {
          throw new Error("API nevrátilo údaje požadovaného profilu.");
        }

        const normalizedMember = { ...member, id: member.id ?? requestedUserId };
        setMembers((current) => current.some((item) => String(item.id) === String(normalizedMember.id))
          ? current.map((item) => String(item.id) === String(normalizedMember.id) ? { ...item, ...normalizedMember } : item)
          : [normalizedMember, ...current]);
        setSelectedId(String(normalizedMember.id));
        setProfile(normalizedMember);
        setExpandedSection(requestedSection === "badges" ? "badges" : null);
      } catch (err) {
        if (!cancelled) setError(err.message || "Profil se nepodařilo načíst.");
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    }

    openRequestedProfile();
    return () => { cancelled = true; };
  }, [requestedUserId, requestedSection]);

  async function openProfile(member) {
    if (String(selectedId) === String(member.id)) { setSelectedId(null); setProfile(null); return; }
    setSelectedId(member.id); setProfile(null); setProfileLoading(true); setExpandedSection(null); setExpandedFavoriteType("book"); setExpandedPlaylistId(null); setExpandedFilmId(null); setError("");
    try {
      const token = sessionStorage.getItem("userToken");
      const response = await fetch(`${API_BASE}/community/directory/${member.id}`, { headers: { Authorization: `Bearer ${token || ""}` } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Profil se nepodařilo načíst.");
      setProfile(data.user);
    } catch (err) { setError(err.message); }
    finally { setProfileLoading(false); }
  }

  function startPlaylist(playlist, track = playlist.tracks?.[0]) {
    if (!track || !playlist.tracks?.length) return;
    playTrack(track, playlist.tracks);
  }

  return <main className="community-page-v2 community-fans-page">
    <SecretSymbol eggKey="users_brain" image="/odznaky/Interakce/seznamuzivatelu.webp" alt="Mozek mezi členy komunity" className="iu-secret-symbol-brain" onActivate={() => setBrainVideoOpen(true)} />

    <img className="community-fans-page-background" src={communityBackground} alt="" aria-hidden="true" />
    <div className="community-fans-ambient" aria-hidden="true"><i/><i/><i/><i/><i/><i/></div>
    <header className="community-v2-topbar community-fans-topbar"><Link to="/community" className="community-v2-back"><span>‹</span> ZPĚT NA KOMUNITU</Link><Link to="/community/sin-slavy" className="community-fans-hall-link"><span>Síň slávy</span><img src={hallOfFameCup} alt="" /></Link></header>
    <div className="community-fans-heading"><div className="community-v2-title">FANS</div><p>...in every universe</p><span className="community-fans-dragonfly" aria-hidden="true"><img src={dragonflyAccount} alt="" /></span></div>
    <section className="community-fans-main">
      <div className="community-fans-tools"><div className="community-fans-filters">{[["all","Všichni fanoušci"],["new","Noví členové"],["active","Naposledy aktivní"],["beta","Beta testeři"],["authors","Správci webu"]].map(([key,label]) => <button key={key} className={filter === key ? "active" : ""} onClick={() => setFilter(key)}>{label}</button>)}</div><label className="community-fans-search"><span>⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Hledat uživatele…" /></label></div>
      {error && <p className="community-fans-error">{error}</p>}
      {loading && !members.length ? <div className="community-fans-loading"><DragonflyLoader size={58} /></div> : <div className="community-fans-grid">
        {members.map((member) => <div className="community-fans-member-wrap" key={member.id}>
          <button type="button" className={`community-fans-member ${String(selectedId) === String(member.id) ? "selected" : ""}`} onClick={() => openProfile(member)} aria-expanded={String(selectedId) === String(member.id)}>
            <span className={`community-fans-avatar ${member.avatar_url ? "has-avatar" : "no-avatar"} ${memberPalette(member)}`}>{member.avatar_url ? <img src={member.avatar_url} alt="" loading="lazy" /> : <><span className="community-fans-avatar-initial">{initials(member)}</span><img className="community-fans-avatar-dragonfly" src={dragonflyAccount} alt="" aria-hidden="true" /></>}</span>
            <strong>{member.display_name || member.username}</strong><small>{roleLabel(member)}</small>
          </button>
          {String(selectedId) === String(member.id) && <section className="community-fans-expanded">
            <button className="community-fans-close" onClick={() => { setSelectedId(null); setProfile(null); }} aria-label="Zavřít profil">×</button>
            {profileLoading ? <div className="community-fans-loading"><DragonflyLoader size={58} /></div> : error ? <p className="community-fans-error">{error}</p> : profile && <>
              <div className="community-fans-profile-intro"><div className="community-fans-profile-avatar">{profile.avatar_url ? <img src={profile.avatar_url} alt=""/> : initials(member)}</div><div><h2>{profile.display_name}</h2><span>{roleLabel(member)}</span>{profile.bio && <div className="community-fans-profile-bio" dangerouslySetInnerHTML={{ __html: sanitizeRichText(profile.bio) }} />}{profile.created_at && <small>Členem od {new Date(profile.created_at).toLocaleDateString("cs-CZ")}</small>}</div><div className="community-fans-profile-actions">{!member.is_self && <Link to={`/account?tab=messages&messageTo=${member.id}`}>Napsat zprávu</Link>}</div></div>
              <div className="community-fans-profile-content">
                <div className="community-fans-profile-categories">
                  <button className={expandedSection === "playlists" ? "active" : ""} onClick={() => setExpandedSection(expandedSection === "playlists" ? null : "playlists")}><span className="community-fans-category-icon" aria-hidden="true">♫</span><strong>Ticho? Neznám.</strong><small>{profile.playlists?.length || 0} playlistů</small></button>
                  <button className={expandedSection === "films" ? "active" : ""} onClick={() => setExpandedSection(expandedSection === "films" ? null : "films")}><span className="community-fans-category-icon community-fans-clapper-icon" aria-hidden="true"></span><strong>Co dneska dávají?</strong><small>{profile.video_collections?.length || 0} sbírek</small></button>
                  <button className={expandedSection === "favorites" ? "active" : ""} onClick={() => setExpandedSection(expandedSection === "favorites" ? null : "favorites")}><span className="community-fans-category-icon" aria-hidden="true">♡</span><strong>Moje malé úchylky</strong><small>{profile.favorites?.length || 0} položek</small></button>
                  {(profile.show_badges !== false || member.is_self) && <button className={expandedSection === "badges" ? "active" : ""} onClick={() => setExpandedSection(expandedSection === "badges" ? null : "badges")}><span className="community-fans-category-icon" aria-hidden="true">✧</span><strong>Sbírka důkazů</strong><small>{profile.badges?.length || 0}</small></button>}
                  {profile.show_activity && <button className={expandedSection === "activity" ? "active" : ""} onClick={() => setExpandedSection(expandedSection === "activity" ? null : "activity")}><span className="community-fans-category-icon" aria-hidden="true">☼</span><strong>Historie mých (zlo)činů</strong><small>{profile.activity?.length || 0}</small></button>}
                </div>
                {expandedSection === "favorites" && <section className="community-fans-accordion"><div className="community-fans-favorite-tabs">{Object.entries(favoriteLabels).map(([type,label]) => <button key={type} className={expandedFavoriteType === type ? "active" : ""} onClick={() => setExpandedFavoriteType(type)}>{label} ({profile.favorites.filter((item) => item.type === type).length})</button>)}</div><div className={`community-fans-favorite-grid favorite-${expandedFavoriteType}`}>{profile.favorites.filter((item) => item.type === expandedFavoriteType || (expandedFavoriteType === "book" && item.type === "volume")).map((item) => {
                  const parentHref = (item.type === "track" || item.type === "video") ? parentBookHref(item) : null;
                  const parentLabel = parentBookLabel(item);
                  const quoteParentParts = String(item.parent || "").split(/\s*[·•|]\s*/).filter(Boolean);
                  const quoteBookTitle = item.book_title || item.parent_title || quoteParentParts[0] || "";
                  const quoteAuthor = item.author || item.book_author || item.author_name || quoteParentParts.slice(1).join(" · ");
                  return <article className={`community-fans-favorite-card favorite-card-${item.type}`} key={`${item.type}-${item.id}`}>
                    {item.type === "quote" ? <Link className="community-fans-favorite-main" to={favoriteHref(item)}><div className="community-fans-quote-paper"><span>„{item.label}“</span><small className="community-fans-quote-meta">{quoteBookTitle && <b>{quoteBookTitle}</b>}{quoteAuthor && <i>{quoteAuthor}</i>}</small></div></Link> : <>
                      <Link className="community-fans-favorite-main" to={favoriteHref(item)}>
                        <div className="community-fans-favorite-image">{item.image_url ? <img src={item.type === "character" ? resolveCharacterAsset(item.image_url, null, item.book_id) : item.image_url} alt="" loading="lazy"/> : <span>{item.type === "book" ? "▤" : item.type === "track" ? "♫" : item.type === "video" ? "▻" : "✧"}</span>}</div>
                        <strong className={favoriteTitleClass(item)}>{item.label}</strong>
                      </Link>
                      {(item.type === "track" || item.type === "video") && parentLabel && (
                        parentHref
                          ? <Link className="community-fans-parent-book-link" to={parentHref}>{parentLabel}</Link>
                          : <span className="community-fans-parent-book-link is-unlinked">{parentLabel}</span>
                      )}
                      {item.type !== "track" && item.type !== "video" && item.parent && <small>{item.parent}</small>}
                    </>}
                  </article>;
                })}</div>{!profile.favorites.some((item) => item.type === expandedFavoriteType || (expandedFavoriteType === "book" && item.type === "volume")) && <p className="community-fans-no-items">Zatím zde nejsou žádné oblíbené položky.</p>}</section>}
                {expandedSection === "playlists" && (
                  <section className="community-fans-accordion community-fans-playlists-accordion">
                    {profile.playlists?.length ? (
                      <div className="community-fans-playlist-grid">
                        {profile.playlists.map((playlist, playlistIndex) => (
                          <article
                            key={playlist.id}
                            className={`community-fans-playlist-card community-fans-playlist-palette-${playlistIndex % 6} ${expandedPlaylistId === playlist.id ? "is-open" : ""}`}
                          >
                            <button
                              type="button"
                              className="community-fans-playlist-head"
                              onClick={() => setExpandedPlaylistId(expandedPlaylistId === playlist.id ? null : playlist.id)}
                              aria-expanded={expandedPlaylistId === playlist.id}
                            >
                              <span className="community-fans-playlist-note" aria-hidden="true">♫</span>
                              <span className="community-fans-playlist-info">
                                <strong>{playlist.title}</strong>
                                <small>{playlist.track_count} skladeb · {playlist.visibility === "public" ? "Veřejný" : "Soukromý"}</small>
                                <em>{expandedPlaylistId === playlist.id ? "Sbalit seznam" : "Zobrazit skladby"}</em>
                              </span>
                              <span className="community-fans-playlist-chevron">{expandedPlaylistId === playlist.id ? "⌃" : "⌄"}</span>
                            </button>
                            {expandedPlaylistId === playlist.id && (
                              <div className="community-fans-track-list">
                                {(playlist.tracks || []).map((track, index) => (
                                  <div
                                    className={`community-fans-track-row ${String(currentTrack?.id) === String(track.id) ? "is-current" : ""}`}
                                    key={track.id}
                                  >
                                    <span className="community-fans-track-number">
                                      {String(currentTrack?.id) === String(track.id) && isPlaying ? "♫" : String(index + 1).padStart(2, "0")}
                                    </span>
                                    <span className="community-fans-track-copy">
                                      <strong>{track.title}</strong>
                                      <small>{track.artist || "InEveryUniverse"}</small>
                                      {parentBookLabel(track) && (
                                        parentBookHref(track)
                                          ? <Link className="community-fans-parent-book-link" to={parentBookHref(track)}>{parentBookLabel(track)}</Link>
                                          : <span className="community-fans-parent-book-link is-unlinked">{parentBookLabel(track)}</span>
                                      )}
                                    </span>
                                    <time>{formatTime(track.duration_seconds)}</time>
                                    <button
                                      type="button"
                                      onClick={() => String(currentTrack?.id) === String(track.id) ? togglePlay() : startPlaylist(playlist, track)}
                                      aria-label={String(currentTrack?.id) === String(track.id) && isPlaying ? "Pozastavit skladbu" : "Přehrát skladbu"}
                                    >
                                      {String(currentTrack?.id) === String(track.id) && isPlaying ? "Ⅱ" : "▶"}
                                    </button>
                                  </div>
                                ))}
                                {!playlist.tracks?.length && (
                                  <p className="community-fans-no-items">Tento playlist zatím neobsahuje skladby.</p>
                                )}
                                <button type="button" className="community-fans-play-all" onClick={() => startPlaylist(playlist)}>
                                  ▶ Přehrát celý playlist
                                </button>
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="community-fans-no-items">Zatím nejsou zveřejněné žádné playlisty.</p>
                    )}
                  </section>
                )}
                {expandedSection === "films" && (
                  <section className="community-fans-accordion community-fans-films-accordion">
                    {profile.video_collections?.length ? (
                      <div className="community-fans-film-grid">
                        {profile.video_collections.map((collection, collectionIndex) => (
                          <article
                            key={collection.id}
                            className={`community-fans-film-card community-fans-film-palette-${collectionIndex % 6} ${expandedFilmId === collection.id ? "is-open" : ""}`}
                          >
                            <button
                              type="button"
                              className="community-fans-film-head"
                              onClick={() => setExpandedFilmId(expandedFilmId === collection.id ? null : collection.id)}
                              aria-expanded={expandedFilmId === collection.id}
                            >
                              <span className="community-fans-film-note community-fans-clapper-icon" aria-hidden="true"></span>
                              <span className="community-fans-film-info">
                                <strong>{collection.title}</strong>
                                <small>{collection.video_count} filmů · {collection.visibility === "public" ? "Veřejná" : "Soukromá"}</small>
                                <em>{expandedFilmId === collection.id ? "Sbalit sbírku" : "Zobrazit filmy"}</em>
                              </span>
                              <span className="community-fans-film-chevron">{expandedFilmId === collection.id ? "⌃" : "⌄"}</span>
                            </button>
                            {expandedFilmId === collection.id && (
                              <div className="community-fans-film-items">
                                {(collection.videos || []).map((video) => (
                                  <div className="community-fans-film-item" key={video.id}>
                                    <Link className="community-fans-film-video-link" to={`/videos?videoId=${video.id}`}>
                                      {video.poster_url ? <img src={video.poster_url} alt="" loading="lazy"/> : <span className="community-fans-film-poster-fallback" aria-hidden="true"></span>}
                                      <span className="community-fans-film-item-copy">
                                        <strong>{video.title}</strong>
                                        <small>{formatTime(video.duration_seconds)}</small>
                                      </span>
                                    </Link>
                                    {parentBookLabel(video) && (
                                      parentBookHref(video)
                                        ? <Link className="community-fans-parent-book-link" to={parentBookHref(video)}>{parentBookLabel(video)}</Link>
                                        : <span className="community-fans-parent-book-link is-unlinked">{parentBookLabel(video)}</span>
                                    )}
                                  </div>
                                ))}
                                {!collection.videos?.length && <p className="community-fans-no-items">Tato sbírka zatím neobsahuje žádné filmy.</p>}
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="community-fans-no-items">Zatím nejsou zveřejněné žádné filmové sbírky.</p>
                    )}
                  </section>
                )}
                {expandedSection === "badges" && <section className="community-fans-accordion community-fans-badge-collection">
                  <div className="community-fans-badge-intro">
                    <div className="community-fans-badge-intro-title">ACHIEVEMENTS UNLOCKED!</div>
                    <p>Vítej ve hře, kde se odměňuje zvědavost, posedlost příběhy i podezřele dlouhý čas strávený na webu. Plň úkoly, objevuj tajemství a sbírej odznaky. Některé získáš snadno. Jiné tě pořádně potrápí. A o některých raději ani nevíš.</p>
                    <video className="community-fans-badge-game-decor" src={badgeGameDecor} aria-hidden="true" autoPlay loop muted playsInline preload="metadata"/>
                    <p className="community-fans-badge-intro-cta">Tak co, jdeš do toho?</p>
                  </div>
                  {profile.badge_categories?.length ? (
                    <div className="community-fans-badge-categories">
                      {profile.badge_categories.map((category, categoryIndex) => {
                        const badges = Array.isArray(category.badges) ? category.badges : [];
                        const total = badges.length;
                        const earned = badges.filter((badge) => badge.earned === true || badge.earned === 1 || badge.earned === "1" || String(badge.earned).toLowerCase() === "true").length;
                        const progress = total ? Math.round((earned / total) * 100) : 0;
                        const categoryImage = category.category_key;
                        const isOpen = Boolean(openBadgeCategories[category.category_key]);
                        const toggleCategory = () => setOpenBadgeCategories((current) => ({ ...current, [category.category_key]: !current[category.category_key] }));
                        return (
                          <section className={`community-fans-badge-category iu-badge-category-${categoryIndex % 7} community-fans-badge-key-${category.category_key} ${isOpen ? "is-open" : "is-closed"}`} key={category.category_key}>
                            <button type="button" className="community-fans-badge-category-toggle" onClick={toggleCategory} aria-expanded={isOpen} aria-label={`${isOpen ? "Sbalit" : "Rozbalit"} kategorii ${category.title}`}>
                              <img src={`/odznaky/${categoryImage}.webp`} alt={category.title} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; const fallback = event.currentTarget.nextElementSibling; if (fallback) fallback.style.display = "block"; }} />
                              <span className="community-fans-badge-category-fallback">{category.title}</span>
                              <span className={`community-fans-badge-chevron ${isOpen ? "is-open" : ""}`} aria-hidden="true">⌄</span>
                            </button>
                            {isOpen && <>
                              <p className="community-fans-badge-category-description">{([
                                "Čti, dočítej a říkej si, že už opravdu jen jednu kapitolu. Všichni víme, jak to dopadne.",
                                "Komentuj, piš zprávy a seznamuj se. Sociální život se totiž neodehraje sám.",
                                "Prozkoumávej web, hledej skrytá zákoutí a nenech žádný pixel bez povšimnutí.",
                                "Zapni soundtrack, poslouchej, objevuj a opakuj. Některé písničky prostě nejdou vypnout.",
                                "Videa, trailery a zákulisí. Gauč připraven? Tak můžeš začít.",
                                "Tvoje nápady, tvoje teorie, tvoje chvíle zazářit. Mikrofon je tvůj.",
                                "Tajné úkoly, podivné náhody a achievementy, které se neodemknou jen tak. Hodně štěstí."
                              ])[categoryIndex] || ""}</p>
                              <div className="community-fans-badge-progress" aria-label={`${earned} z ${total} odznaků získáno`}>
                                <div className="community-fans-badge-progress-track"><span style={{ width: `${progress}%` }} /></div>
                                <img className="community-fans-badge-progress-star" src="/odznaky/star.webp" alt="" aria-hidden="true" style={{ left: `${progress}%` }} />
                              </div>
                              <p className="community-fans-badge-count">{earned} / {total} odznaků</p>
                              {badges.length ? (
                                <div className="community-fans-badge-grid">
                                  {badges.map((badge) => {
                                    const isEarned = badge.earned === true || badge.earned === 1 || badge.earned === "1" || String(badge.earned).toLowerCase() === "true";
                                    const isSecret = Boolean(badge.is_hidden) && !isEarned;
                                    const badgeFolder = `/odznaky/${categoryIndex + 1}`;
                                    const badgeKey = String(badge.badge_key || "").trim();
                                    const badgeId = badge.id != null ? String(badge.id) : "";
                                    const imageCandidates = [
                                      badge.image_url,
                                      badge.image,
                                      badge.icon_url,
                                      ...[badgeKey, badgeId].filter(Boolean).flatMap((name) => [
                                        `${badgeFolder}/${name}.webp`,
                                        `${badgeFolder}/${name}.png`,
                                        `${badgeFolder}/${name}.jpg`,
                                        `/odznaky/${name}.webp`,
                                        `/odznaky/${name}.png`,
                                        `/odznaky/${name}.jpg`
                                      ])
                                    ].filter((value, index, values) => typeof value === "string" && value.trim() && values.indexOf(value) === index);
                                    return (
                                      <article className={`community-fans-badge-item ${isEarned ? "is-earned" : "is-locked"} ${isSecret ? "is-secret" : ""}`} key={badge.badge_key}>
                                        <div className="community-fans-badge-art">
                                          <img
                                            src={imageCandidates[0]}
                                            data-candidates={JSON.stringify(imageCandidates)}
                                            data-candidate-index="0"
                                            alt={isSecret ? "Tajný odznak" : badge.title || "Odznak"}
                                            loading="lazy"
                                            onError={(event) => {
                                              const image = event.currentTarget;
                                              const candidates = JSON.parse(image.dataset.candidates || "[]");
                                              const next = Number(image.dataset.candidateIndex || 0) + 1;
                                              if (next < candidates.length) {
                                                image.dataset.candidateIndex = String(next);
                                                image.src = candidates[next];
                                              } else {
                                                image.style.display = "none";
                                                const fallback = image.nextElementSibling;
                                                if (fallback) fallback.style.display = "grid";
                                              }
                                            }}
                                          />
                                          <span className="community-fans-badge-image-fallback" aria-hidden="true">✧</span>
                                        </div>
                                        {!isSecret && <>
                                          {category.category_key !== "omylem-legendarni" && (
                                            <p className="community-fans-badge-condition">{badge.conditions || "Podmínka získání bude doplněna."}</p>
                                          )}
                                          <p className={`community-fans-badge-comment ${badge.description ? "" : "is-empty"}`}>{badge.description || "\u00a0"}</p>
                                          <small>{isEarned ? `Získáno ${badge.awarded_at ? new Date(badge.awarded_at).toLocaleDateString("cs-CZ") : ""}` : "Zatím nezískáno"}</small>
                                        </>}
                                      </article>
                                    );
                                  })}
                                </div>
                              ) : <p className="community-fans-no-items">Tato kategorie zatím nemá žádné odznaky.</p>}
                            </>}
                          </section>
                        );
                      })}
                    </div>
                  ) : <p className="community-fans-no-items">Zatím tu nejsou žádné veřejné odznaky.</p>}
                </section>}
                {expandedSection === "activity" && <section className="community-fans-accordion community-fans-activity-accordion"><h3>Historie mých (zlo)činů</h3>{profile.activity?.length ? <div className="community-fans-activity">{profile.activity.map((item) => <article key={item.id}><span>{new Date(item.created_at).toLocaleDateString("cs-CZ")}</span><p>{item.description}</p></article>)}</div> : <p className="community-fans-no-items">Zatím tu není žádná sdílená aktivita.</p>}</section>}
                {(profile.motto || profile.profile_motto) && <blockquote className="community-fans-motto" dangerouslySetInnerHTML={{ __html: sanitizeRichText(profile.motto || profile.profile_motto) }} />}
              </div>
            </>}
          </section>}
        </div>)}
      </div>}
      {!loading && !members.length && <p className="community-fans-empty">Nenašli jsme žádné členy odpovídající hledání.</p>}
      {hasMore && members.length > 0 && <button className="community-fans-more" onClick={() => loadMembers(false)} disabled={loading}>{loading ? "Načítám…" : "Načíst další členy"}</button>}
    </section>
    {brainVideoOpen && createPortal(
      <div className="community-brain-video-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBrainVideoOpen(false); }}>
        <section className="community-brain-video-modal" role="dialog" aria-modal="true" aria-label="Tajné video mozkových buněk">
          <button type="button" className="community-brain-video-close" onClick={() => setBrainVideoOpen(false)} aria-label="Zavřít video">×</button>
          <div className="community-brain-video-heading">
            <span>TAJNÝ OBJEV</span>
            <h2>Signál z mozkových buněk</h2>
          </div>
          <VideoPlayer src="/odznaky/Interakce/buňky.mp4" title="Mozkové buňky" />
        </section>
      </div>,
      document.body
    )}
  </main>;
}
