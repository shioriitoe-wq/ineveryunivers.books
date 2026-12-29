import { useEffect, useMemo, useState } from "react";
import "./CommunityProfileEditor.css";
import DragonflyLoader from "./DragonflyLoader";
import RichTextEditor from "./RichTextEditor";
import { resolveCharacterAsset } from "../utils/characterAssetPaths";

const sections = [
  ["profile", "O mně"],
  ["favorites", "Oblíbené"],
  ["playlists", "Hudební stopy"],
  ["films", "Filmotéka"],
  ["privacy", "Soukromí"],
];
const favoriteGroups = [
  ["books", "Knihy a svazky", "book"],
  ["characters", "Postavy", "character"],
  ["tracks", "Písničky", "track"],
  ["videos", "Videa", "video"],
  ["quotes", "Citáty", "quote"],
];
const defaults = {
  bio: "", profile_motto: "", profile_visibility: "members", allow_messages_from: "members",
  show_bio: true, show_motto: true, show_favorites: true, show_playlists: true,
  show_activity: false, show_badges: true, show_join_date: true, favorites: [],
};

export default function CommunityProfileEditor({ request }) {
  const [section, setSection] = useState(["profile","favorites","playlists","films","privacy"].includes(new URLSearchParams(window.location.search).get("profileSection")) ? new URLSearchParams(window.location.search).get("profileSection") : "profile");
  const [profile, setProfile] = useState(defaults);
  const [catalog, setCatalog] = useState({ books: [], characters: [], tracks: [], videos: [], quotes: [] });
  const [playlists, setPlaylists] = useState([]);
  const [videoCollections, setVideoCollections] = useState([]);
  const [collectionTitle, setCollectionTitle] = useState("");
  const [collectionDescription, setCollectionDescription] = useState("");
  const [collectionCover, setCollectionCover] = useState("");
  const [collectionVisibility, setCollectionVisibility] = useState("private");
  const [collectionVideos, setCollectionVideos] = useState([]);
  const [editingCollectionId, setEditingCollectionId] = useState(null);
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [playlistDescription, setPlaylistDescription] = useState("");
  const [playlistVisibility, setPlaylistVisibility] = useState("private");
  const [playlistCover, setPlaylistCover] = useState("");
  const [coverUploading, setCoverUploading] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState(null);
  const [playlistTracks, setPlaylistTracks] = useState([]);
  const [favoriteType, setFavoriteType] = useState("books");
  const [quoteBookFilter, setQuoteBookFilter] = useState("all");
  const [quoteVolumeFilter, setQuoteVolumeFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const [profileData, catalogData, playlistData, collectionData] = await Promise.all([
        request("/auth/profile/community"), request("/auth/profile/catalog"), request("/auth/profile/playlists"), request("/auth/profile/video-collections"),
      ]);
      setProfile({ ...defaults, ...(profileData.profile || {}) });
      setCatalog(catalogData.catalog || defaults);
      setPlaylists(playlistData.playlists || []);
      setVideoCollections(collectionData.collections || []);
    } catch (err) { setError(err.message || "Profilové údaje se nepodařilo načíst."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const selectedSet = useMemo(() => new Set((profile.favorites || []).map((item) => `${item.type}:${item.id}`)), [profile.favorites]);
  const currentItems = catalog[favoriteType] || [];
  const quoteBooks = useMemo(() => {
    const seen = new Map();
    (catalog.quotes || []).forEach((quote) => {
      if (quote.book_id != null && quote.book_title) seen.set(String(quote.book_id), quote.book_title);
    });
    return [...seen.entries()].map(([id, title]) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title, "cs"));
  }, [catalog.quotes]);
  const quoteVolumes = useMemo(() => {
    const seen = new Map();
    (catalog.quotes || []).forEach((quote) => {
      if (quote.volume_id != null && quote.volume_title && (quoteBookFilter === "all" || String(quote.book_id) === quoteBookFilter)) {
        seen.set(String(quote.volume_id), quote.volume_title);
      }
    });
    return [...seen.entries()].map(([id, title]) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title, "cs"));
  }, [catalog.quotes, quoteBookFilter]);
  const visibleItems = favoriteType === "quotes" ? currentItems.filter((quote) =>
    (quoteBookFilter === "all" || String(quote.book_id) === quoteBookFilter) &&
    (quoteVolumeFilter === "all" || String(quote.volume_id) === quoteVolumeFilter)
  ) : currentItems;
  function toggleFavorite(item) {
    const key = `${item.type}:${item.id}`;
    setProfile((current) => ({ ...current, favorites: selectedSet.has(key)
      ? current.favorites.filter((entry) => `${entry.type}:${entry.id}` !== key)
      : [...current.favorites, { type: item.type, id: item.id }] }));
  }
  async function saveProfile(event) {
    event?.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      await request("/auth/profile/community", { method: "PUT", body: JSON.stringify(profile) });
      setNotice("Nastavení veřejného profilu bylo uloženo.");
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  async function uploadCoverFile(file, target) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Vyber obrázek JPG, PNG nebo WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Obrázek může mít nejvýše 5 MB.");
      return;
    }
    setCoverUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("cover", file);
      const data = await request("/auth/profile/media/cover", { method: "POST", body: form });
      if (target === "playlist") setPlaylistCover(data.url);
      else setCollectionCover(data.url);
      setNotice("Obrázek byl nahrán.");
    } catch (err) {
      setError(err.message || "Obrázek se nepodařilo nahrát.");
    } finally {
      setCoverUploading(false);
    }
  }

  async function savePlaylist(event) {
    event.preventDefault(); setError(""); setNotice("");
    const payload = { title: playlistTitle, description: playlistDescription, cover_url: playlistCover, visibility: playlistVisibility, track_ids: playlistTracks };
    try {
      const data = await request(editingPlaylistId ? `/auth/profile/playlists/${editingPlaylistId}` : "/auth/profile/playlists", {
        method: editingPlaylistId ? "PUT" : "POST", body: JSON.stringify(payload),
      });
      setPlaylists((current) => editingPlaylistId ? current.map((item) => item.id === editingPlaylistId ? data.playlist : item) : [...current, data.playlist]);
      resetPlaylistForm();
      setNotice(editingPlaylistId ? "Playlist byl upraven." : "Playlist byl vytvořen.");
    } catch (err) { setError(err.message); }
  }
  function resetPlaylistForm() {
    setEditingPlaylistId(null); setPlaylistTitle(""); setPlaylistDescription(""); setPlaylistCover("");
    setPlaylistTracks([]); setPlaylistVisibility("private");
  }
  function editPlaylist(playlist) {
    setEditingPlaylistId(playlist.id); setPlaylistTitle(playlist.title); setPlaylistDescription(playlist.description || "");
    setPlaylistCover(playlist.cover_url || ""); setPlaylistVisibility(playlist.visibility);
    setPlaylistTracks((playlist.tracks || []).map((track) => track.id));
  }
  async function removePlaylist(id) {
    if (!window.confirm("Opravdu chceš tento playlist odstranit?")) return;
    try { await request(`/auth/profile/playlists/${id}`, { method: "DELETE" }); setPlaylists((items) => items.filter((item) => item.id !== id)); }
    catch (err) { setError(err.message); }
  }
  function toggleTrack(id) { setPlaylistTracks((items) => items.includes(id) ? items.filter((value) => value !== id) : [...items, id]); }
  function resetCollectionForm() { setEditingCollectionId(null); setCollectionTitle(""); setCollectionDescription(""); setCollectionCover(""); setCollectionVisibility("private"); setCollectionVideos([]); }
  function editCollection(collection) { setEditingCollectionId(collection.id); setCollectionTitle(collection.title); setCollectionDescription(collection.description || ""); setCollectionCover(collection.cover_url || ""); setCollectionVisibility(collection.visibility); setCollectionVideos((collection.videos || []).map((video) => video.id)); }
  function toggleCollectionVideo(id) { setCollectionVideos((items) => items.includes(id) ? items.filter((value) => value !== id) : [...items, id]); }
  async function saveCollection(event) {
    event.preventDefault(); setError(""); setNotice("");
    const payload = { title: collectionTitle, description: collectionDescription, cover_url: collectionCover, visibility: collectionVisibility, video_ids: collectionVideos };
    try {
      const data = await request(editingCollectionId ? `/auth/profile/video-collections/${editingCollectionId}` : "/auth/profile/video-collections", { method: editingCollectionId ? "PUT" : "POST", body: JSON.stringify(payload) });
      setVideoCollections((items) => editingCollectionId ? items.map((item) => item.id === editingCollectionId ? data.collection : item) : [...items, data.collection]);
      resetCollectionForm(); setNotice(editingCollectionId ? "Filmová sbírka byla upravena." : "Filmová sbírka byla vytvořena.");
    } catch (err) { setError(err.message); }
  }
  async function removeCollection(id) {
    if (!window.confirm("Opravdu chceš tuto filmovou sbírku odstranit?")) return;
    try { await request(`/auth/profile/video-collections/${id}`, { method: "DELETE" }); setVideoCollections((items) => items.filter((item) => item.id !== id)); }
    catch (err) { setError(err.message); }
  }

  if (loading) return <div className="iu-community-editor-loading"><DragonflyLoader size={58} /></div>;
  return <section className="iu-community-editor">
    <div className="iu-community-editor-heading"><div><span className="iu-community-editor-kicker">VEŘEJNÁ PREZENTACE</span><h2>Co o tobě uvidí ostatní</h2><p>Vyber si obsah, který chceš sdílet v komunitě.</p></div></div>
    <div className="iu-community-editor-tabs" role="tablist" aria-label="Nastavení veřejného profilu">
      {sections.map(([id, label]) => <button type="button" key={id} role="tab" aria-selected={section === id} className={section === id ? "active" : ""} onClick={() => setSection(id)}>{label}</button>)}
    </div>
    {error && <p className="iu-account-error">{error}</p>}{notice && <p className="iu-account-success">{notice}</p>}

    {section === "profile" && <form className="iu-community-editor-form" onSubmit={saveProfile}>
      <label>Krátké představení</label>
      <RichTextEditor value={profile.bio} onChange={(bio) => setProfile((current) => ({ ...current, bio }))} placeholder="Představ se ostatním členům…" minHeight={150} className="iu-community-profile-rich-editor" ariaLabel="Krátké představení" />
      <label>Vlastní citát nebo motto</label>
      <RichTextEditor value={profile.profile_motto} onChange={(profile_motto) => setProfile((current) => ({ ...current, profile_motto }))} placeholder="Věta, která tě vystihuje…" minHeight={110} className="iu-community-profile-rich-editor iu-community-profile-rich-editor--motto" ariaLabel="Vlastní citát nebo motto" />
      <p className="iu-community-editor-hint">Tvoje motto se na veřejném profilu zobrazí v uvozovkách písmem Biro.</p>
      <button className="iu-account-primary" disabled={saving}>{saving ? "Ukládám…" : "Uložit představení"}</button>
    </form>}

    {section === "favorites" && <div className="iu-community-favorites">
      <p>Vyber položky přímo z obsahu InEveryUniverse. Kliknutím je přidáš nebo odebereš.</p>
      <div className="iu-community-type-tabs">{favoriteGroups.map(([key, label]) => <button type="button" key={key} className={favoriteType === key ? "active" : ""} onClick={() => setFavoriteType(key)}>{label} <small>{(catalog[key] || []).length}</small></button>)}</div>
      {favoriteType === "quotes" && <div className="iu-community-quote-filters">
        <label><span>Kniha</span><select value={quoteBookFilter} onChange={(e) => { setQuoteBookFilter(e.target.value); setQuoteVolumeFilter("all"); }}><option value="all">Všechny knihy</option>{quoteBooks.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}</select></label>
        <label><span>Svazek</span><select value={quoteVolumeFilter} onChange={(e) => setQuoteVolumeFilter(e.target.value)}><option value="all">Všechny svazky</option>{quoteVolumes.map((volume) => <option key={volume.id} value={volume.id}>{volume.title}</option>)}</select></label>
      </div>}
      <div className="iu-community-catalog-list">{visibleItems.length ? visibleItems.map((item) => <label key={`${item.type}:${item.id}`} className={selectedSet.has(`${item.type}:${item.id}`) ? "selected" : ""}><input type="checkbox" checked={selectedSet.has(`${item.type}:${item.id}`)} onChange={() => toggleFavorite(item)} /><span className="iu-community-catalog-thumb">{item.image_url ? <img src={item.type === "character" ? resolveCharacterAsset(item.image_url, null, item.book_id) : item.image_url} alt="" loading="lazy" /> : <span>{item.type === "volume" ? "▤" : item.type === "character" ? "✧" : item.type === "track" ? "♫" : item.type === "video" ? "▣" : item.type === "quote" ? "❝" : "▤"}</span>}</span><span className="iu-community-catalog-copy"><strong>{item.label}{item.type === "volume" ? " · svazek" : ""}</strong>{item.parent && <small>{item.parent}</small>}</span></label>) : <div className="iu-empty-state">V této kategorii zatím nejsou dostupné položky.</div>}</div>
      <p className="iu-community-editor-hint">Vybráno položek: {profile.favorites.length} / 50</p>
      <button className="iu-account-primary" type="button" onClick={saveProfile} disabled={saving}>{saving ? "Ukládám…" : "Uložit oblíbené"}</button>
    </div>}

    {section === "playlists" && <div className="iu-community-playlists">
      <div className="iu-community-existing-playlists"><h3>Tvoje playlisty</h3>{playlists.length ? playlists.map((playlist) => <article key={playlist.id}><div><strong>{playlist.title}</strong><small>{playlist.track_count} skladeb · {playlist.visibility === "public" ? "Veřejný" : "Soukromý"}</small></div><div className="iu-community-playlist-actions"><button type="button" onClick={() => editPlaylist(playlist)}>Upravit</button><button type="button" onClick={() => removePlaylist(playlist.id)}>Odstranit</button></div></article>) : <p className="iu-empty-state">Zatím nemáš vytvořený žádný playlist.</p>}</div>
      <form className="iu-community-editor-form" onSubmit={savePlaylist}><h3>{editingPlaylistId ? "Upravit playlist" : "Vytvořit playlist"}</h3><label>Název playlistu<input value={playlistTitle} onChange={(e) => setPlaylistTitle(e.target.value)} maxLength={80} required placeholder="Například Songs for Vespera" /></label><label>Popis<textarea value={playlistDescription} onChange={(e) => setPlaylistDescription(e.target.value)} maxLength={500} placeholder="Jakou náladu playlist zachycuje?" /></label><label>Adresa obrázku playlistu<input value={playlistCover} onChange={(e) => setPlaylistCover(e.target.value)} maxLength={2048} placeholder="https://…" /></label><label>Nebo nahrát obrázek z počítače<input type="file" accept="image/jpeg,image/png,image/webp" disabled={coverUploading} onChange={(e) => uploadCoverFile(e.target.files?.[0], "playlist")} />{coverUploading && <small>Nahrávám obrázek…</small>}</label>{playlistCover && <img className="iu-community-cover-preview" src={playlistCover} alt="Náhled obálky playlistu" />}<label>Viditelnost<select value={playlistVisibility} onChange={(e) => setPlaylistVisibility(e.target.value)}><option value="private">Soukromý</option><option value="public">Veřejný – zobrazí se ostatním</option></select></label><div className="iu-community-track-picker"><strong>Vyber skladby ze soundtracku</strong>{(catalog.tracks || []).map((track) => <label key={track.id}><input type="checkbox" checked={playlistTracks.includes(track.id)} onChange={() => toggleTrack(track.id)} /><span>{track.label}{track.parent && <small>{track.parent}</small>}</span></label>)}</div><div className="iu-community-playlist-form-actions"><button className="iu-account-primary" disabled={!playlistTitle.trim()}>{editingPlaylistId ? "Uložit změny" : "Vytvořit playlist"} ({playlistTracks.length})</button>{editingPlaylistId && <button type="button" onClick={resetPlaylistForm}>Zrušit úpravy</button>}</div></form>
    </div>}

    {section === "films" && <div className="iu-community-playlists">
      <div className="iu-community-existing-playlists"><h3>Tvoje filmové sbírky</h3>{videoCollections.length ? videoCollections.map((collection) => <article key={collection.id}><div><strong>{collection.title}</strong><small>{collection.video_count} videí · {collection.visibility === "public" ? "Veřejná" : "Soukromá"}</small></div><div className="iu-community-playlist-actions"><button type="button" onClick={() => editCollection(collection)}>Upravit</button><button type="button" onClick={() => removeCollection(collection.id)}>Odstranit</button></div></article>) : <p className="iu-empty-state">Zatím nemáš vytvořenou žádnou filmovou sbírku.</p>}</div>
      <form className="iu-community-editor-form" onSubmit={saveCollection}><h3>{editingCollectionId ? "Upravit filmovou sbírku" : "Vytvořit filmovou sbírku"}</h3><label>Název sbírky<input value={collectionTitle} onChange={(e) => setCollectionTitle(e.target.value)} maxLength={80} required placeholder="Například Filmy na večer" /></label><label>Popis<textarea value={collectionDescription} onChange={(e) => setCollectionDescription(e.target.value)} maxLength={500} placeholder="Jaké příběhy sbírka spojuje?" /></label><label>Adresa obrázku nebo plakátu<input value={collectionCover} onChange={(e) => setCollectionCover(e.target.value)} maxLength={2048} placeholder="https://…" /></label><label>Nebo nahrát obrázek z počítače<input type="file" accept="image/jpeg,image/png,image/webp" disabled={coverUploading} onChange={(e) => uploadCoverFile(e.target.files?.[0], "collection")} />{coverUploading && <small>Nahrávám obrázek…</small>}</label>{collectionCover && <img className="iu-community-cover-preview" src={collectionCover} alt="Náhled obálky sbírky" />}<label>Viditelnost<select value={collectionVisibility} onChange={(e) => setCollectionVisibility(e.target.value)}><option value="private">Soukromá</option><option value="public">Veřejná – zobrazí se ostatním</option></select></label><div className="iu-community-track-picker"><strong>Vyber videa z Filmotéky</strong>{(catalog.videos || []).map((video) => <label key={video.id}><input type="checkbox" checked={collectionVideos.includes(video.id)} onChange={() => toggleCollectionVideo(video.id)} /><span>{video.label}{video.parent && <small>{video.parent}</small>}</span></label>)}</div><div className="iu-community-playlist-form-actions"><button className="iu-account-primary" disabled={!collectionTitle.trim()}>{editingCollectionId ? "Uložit změny" : "Vytvořit sbírku"} ({collectionVideos.length})</button>{editingCollectionId && <button type="button" onClick={resetCollectionForm}>Zrušit úpravy</button>}</div></form>
    </div>}

    {section === "privacy" && <div className="iu-community-privacy"><label>Viditelnost profilu<select value={profile.profile_visibility} onChange={(e) => setProfile({ ...profile, profile_visibility: e.target.value })}><option value="public">Veřejný profil</option><option value="members">Pouze přihlášení členové</option><option value="private">Soukromý profil</option></select></label><label>Soukromé zprávy<select value={profile.allow_messages_from} onChange={(e) => setProfile({ ...profile, allow_messages_from: e.target.value })}><option value="everyone">Od všech</option><option value="members">Od členů</option><option value="none">Nikdo</option></select></label><div className="iu-community-visibility-list">{[["show_bio","Představení"],["show_motto","Citát / motto"],["show_favorites","Oblíbené položky"],["show_playlists","Hudební stopy, playlisty a Filmotéka"],["show_badges","Odznaky"],["show_activity","Aktivita"],["show_join_date","Datum členství"]].map(([key,label]) => <label key={key}><span>{label}</span><input type="checkbox" checked={Boolean(profile[key])} onChange={(e) => setProfile({ ...profile, [key]: e.target.checked })} /></label>)}</div><button className="iu-account-primary" type="button" onClick={saveProfile} disabled={saving}>{saving ? "Ukládám…" : "Uložit soukromí"}</button></div>}
  </section>;
}
