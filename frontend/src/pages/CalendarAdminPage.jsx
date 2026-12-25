import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./CalendarAdminPage.css";
import RichTextEditor from "../components/RichTextEditor";
import { uploadEditorImage } from "../services/booksService";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

const EMPTY = {
  title: "", event_date: new Date().toISOString().slice(0, 10), event_time: "", category_id: "",
  image_url: "", body_html: "", video_url: "", audio_url: "",
  link_url: "", comments_enabled: true, status: "draft",
};

function eventDate(value) {
  if (!value) return "Bez data";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? "Bez data" : new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium" }).format(date);
}

function bodyText(html) {
  return String(html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]*>/g, "").trim();
}

export default function CalendarAdminPage() {
  const [events, setEvents] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [categoryName, setCategoryName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [imageFile, setImageFile] = useState(null);
  const [cropSource, setCropSource] = useState("");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [cropPreviewUrl, setCropPreviewUrl] = useState("");
  const cropCanvasRef = useRef(null);
  const cropImageRef = useRef(null);
  const [videoFile, setVideoFile] = useState(null);
  const [audioFile, setAudioFile] = useState(null);

  const token = () => sessionStorage.getItem("userToken");
  const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${token() || ""}` });

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...headers(), ...(options.headers || {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Požadavek se nepodařilo dokončit.");
    return data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [eventData, categoryData] = await Promise.all([
        api("/admin/calendar/events"),
        api("/admin/calendar/categories"),
      ]);
      setEvents(eventData.events || []);
      setCategories(categoryData.categories || []);
    } catch (e) { setError(e.message || "Kalendář se nepodařilo načíst."); }
    finally { setLoading(false); }
  }, [api]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!cropSource) return undefined;
    const image = new Image();
    cropImageRef.current = image;
    image.onload = () => {
      const canvas = cropCanvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      const frameWidth = canvas.width;
      const frameHeight = canvas.height;
      const scale = Math.max(frameWidth / image.naturalWidth, frameHeight / image.naturalHeight) * cropZoom;
      const scaledWidth = image.naturalWidth * scale;
      const scaledHeight = image.naturalHeight * scale;
      const sx = ((scaledWidth - frameWidth) * cropX / 100) / scale;
      const sy = ((scaledHeight - frameHeight) * cropY / 100) / scale;
      const sw = frameWidth / scale;
      const sh = frameHeight / scale;
      context.clearRect(0, 0, frameWidth, frameHeight);
      context.drawImage(image, sx, sy, sw, sh, 0, 0, frameWidth, frameHeight);
    };
    image.src = cropSource;
    return () => { image.onload = null; };
  }, [cropSource, cropZoom, cropX, cropY]);

  useEffect(() => () => {
    if (cropSource) URL.revokeObjectURL(cropSource);
    if (cropPreviewUrl) URL.revokeObjectURL(cropPreviewUrl);
  }, [cropSource, cropPreviewUrl]);

  const visibleEvents = useMemo(() => filter === "all" ? events : events.filter((event) => event.status === filter), [events, filter]);

  function update(field, value) { setForm((current) => ({ ...current, [field]: value })); }

  function resetForm() {
    setEditingId(null); setForm({ ...EMPTY }); setImageFile(null); setCropSource(""); setCropPreviewUrl(""); setVideoFile(null); setAudioFile(null);
    setError(""); setNotice("");
  }

  function editEvent(event) {
    setEditingId(event.id);
    setForm({
      ...EMPTY, ...event, event_date: String(event.event_date || "").slice(0, 10), event_time: String(event.event_time || "").slice(0, 5),
      category_id: event.category_id || "", body_html: event.body_html || "",
    });
    setImageFile(null); setCropSource(""); setCropPreviewUrl(""); setVideoFile(null); setAudioFile(null); setError(""); setNotice("");
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  async function uploadAsset(file, kind) {
    if (!file) return "";
    if (kind === "image") {
      const uploaded = await uploadEditorImage(file);
      if (!uploaded?.url) throw new Error("Server nevrátil adresu nahraného obrázku.");
      return uploaded.url;
    }
    if (kind === "audio" || kind === "video") {
      const payload = new FormData();
      payload.append("file", file);
      payload.append("type", kind === "audio" ? "calendar_audio" : "calendar_video");
      const response = await fetch(`${API_BASE}/admin/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token() || ""}` },
        body: payload,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.url) {
        throw new Error(result.message || `Nahrání ${kind === "audio" ? "hudby" : "videa"} ${file.name} selhalo.`);
      }
      return result.url;
    }
    const prep = await api("/admin/calendar/upload-url", {
      method: "POST",
      body: JSON.stringify({ kind, filename: file.name, mime_type: file.type, size: file.size }),
    });
    const uploaded = await fetch(prep.upload_url, {
      method: "PUT",
      headers: { "Content-Type": prep.mime_type, "x-upsert": "false" },
      body: file,
    });
    if (!uploaded.ok) throw new Error(`Nahrání souboru ${file.name} selhalo.`);
    return prep.public_url;
  }

  async function saveEvent(event) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    try {
      let image_url = form.image_url;
      let video_url = form.video_url;
      let audio_url = form.audio_url;
      if (imageFile) { setUploading("obrázku"); image_url = await uploadAsset(imageFile, "image"); }
      if (videoFile) { setUploading("videa"); video_url = await uploadAsset(videoFile, "video"); }
      if (audioFile) { setUploading("hudby"); audio_url = await uploadAsset(audioFile, "audio"); }
      setUploading("");
      const payload = { ...form, image_url, video_url, audio_url, category_id: form.category_id || null };
      const path = editingId ? `/admin/calendar/events/${editingId}` : "/admin/calendar/events";
      await api(path, { method: editingId ? "PUT" : "POST", body: JSON.stringify(payload) });
      setNotice(editingId ? "Událost byla uložena." : "Událost byla vytvořena.");
      resetForm();
      await load();
    } catch (e) { setError(e.message || "Událost se nepodařilo uložit."); }
    finally { setSaving(false); setUploading(""); }
  }

  async function archiveEvent(event) {
    if (!window.confirm(`Opravdu chceš archivovat událost „${event.title}“?`)) return;
    try {
      await api(`/admin/calendar/events/${event.id}`, { method: "DELETE" });
      setNotice("Událost byla archivována.");
      if (editingId === event.id) resetForm();
      await load();
    } catch (e) { setError(e.message); }
  }

  async function addCategory(e) {
    e.preventDefault();
    if (!categoryName.trim()) return;
    try {
      await api("/admin/calendar/categories", { method: "POST", body: JSON.stringify({ name: categoryName }) });
      setCategoryName(""); setNotice("Kategorie byla přidána."); await load();
    } catch (e) { setError(e.message); }
  }

  async function removeCategory(category) {
    if (!window.confirm(`Odstranit kategorii „${category.name}“?`)) return;
    try {
      await api(`/admin/calendar/categories/${category.id}`, { method: "DELETE" });
      if (String(form.category_id) === String(category.id)) update("category_id", "");
      setNotice("Kategorie byla odstraněna."); await load();
    } catch (e) { setError(e.message); }
  }

  return (
    <div className="calendar-admin">
      <div className="calendar-admin-intro">
        <div><span className="calendar-admin-kicker">KOMUNITNÍ KALENDÁŘ</span><h2>Správa událostí</h2><p>Vytvářej události, které se zobrazí v jednotlivých dnech kalendáře.</p></div>
        <button type="button" className="calendar-admin-primary" onClick={resetForm}>＋ Nová událost</button>
      </div>

      {error && <div className="calendar-admin-message is-error">{error}</div>}
      {notice && <div className="calendar-admin-message is-success">{notice}</div>}

      <div className="calendar-admin-layout">
        <section className="calendar-admin-editor">
          <div className="calendar-admin-panel-head"><div><span>{editingId ? "UPRAVIT UDÁLOST" : "NOVÁ UDÁLOST"}</span><h3>{editingId ? "Úprava události" : "Vytvořit událost"}</h3></div>{editingId && <button type="button" className="calendar-admin-text-button" onClick={resetForm}>Zrušit úpravy</button>}</div>
          <form onSubmit={saveEvent}>
            <div className="calendar-admin-two">
              <label className="calendar-admin-field">Název události<input required maxLength={180} value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Například Nová kapitola AEIL"/></label>
              <label className="calendar-admin-field">Datum události<input required type="date" value={form.event_date} onChange={(e) => update("event_date", e.target.value)}/></label>
            </div>
            <label className="calendar-admin-field">Čas události<input type="time" value={form.event_time || ""} onChange={(e) => update("event_time", e.target.value)} /></label>
            <label className="calendar-admin-field">Kategorie
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {(() => {
                  const selectedCategory = categories.find((category) => String(category.id) === String(form.category_id));
                  return selectedCategory?.icon ? <img src={selectedCategory.icon} alt="" style={{ width: 36, height: 36, objectFit: "contain", flex: "0 0 36px" }} /> : null;
                })()}
                <select style={{ flex: 1 }} value={form.category_id} onChange={(e) => update("category_id", e.target.value)}>
                  <option value="">Bez kategorie</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </span>
            </label>
            <div className="calendar-admin-field">
              <span className="calendar-admin-field-label">Text události</span>
              <RichTextEditor value={form.body_html || ""} onChange={(value) => update("body_html", value)} minHeight={360} ariaLabel="Text události"/>
            </div>

            <div className="calendar-admin-media-block">
              <h4>Obrázek události</h4>
              <label className="calendar-admin-file">Vybrat obrázek<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setError("Vyber JPG, PNG, WebP nebo GIF."); e.target.value = ""; return; }
                if (file.size > 8 * 1024 * 1024) { setError("Obrázek může mít maximálně 8 MB."); e.target.value = ""; return; }
                setError(""); setCropSource(URL.createObjectURL(file)); setCropZoom(1); setCropX(50); setCropY(50); setCropPreviewUrl("");
              }}/></label>
              {(cropPreviewUrl || form.image_url) && <div className="calendar-admin-image-preview"><span>NÁHLED JAKO NA WEBU</span><img src={cropPreviewUrl || form.image_url} alt="Náhled obrázku události"/><button type="button" onClick={() => { setImageFile(null); setCropPreviewUrl(""); update("image_url", ""); }}>Odebrat obrázek</button></div>}
              {imageFile && <small>Vybráno: {imageFile.name}</small>}
              {cropSource && <div className="calendar-admin-crop"><div className="calendar-admin-crop-head"><strong>Oříznutí obrázku</strong><button type="button" className="calendar-admin-text-button" onClick={() => setCropSource("")}>Zrušit</button></div><div className="calendar-admin-crop-preview"><canvas ref={cropCanvasRef} width="1600" height="900" aria-label="Náhled oříznutého obrázku"/></div><label>Přiblížení<input type="range" min="1" max="3" step="0.01" value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))}/></label><label>Vodorovná poloha<input type="range" min="0" max="100" value={cropX} onChange={(e) => setCropX(Number(e.target.value))}/></label><label>Svislá poloha<input type="range" min="0" max="100" value={cropY} onChange={(e) => setCropY(Number(e.target.value))}/></label><button type="button" className="calendar-admin-primary" onClick={() => {
                const canvas = cropCanvasRef.current;
                if (!canvas) return;
                canvas.toBlob((blob) => {
                  if (!blob) { setError("Oříznutý obrázek se nepodařilo připravit."); return; }
                  const file = new File([blob], `calendar-${Date.now()}.jpg`, { type: "image/jpeg" });
                  setImageFile(file); setCropPreviewUrl(URL.createObjectURL(blob)); setCropSource("");
                }, "image/jpeg", 0.92);
              }}>Použít oříznutí</button></div>}
            </div>

            <div className="calendar-admin-two">
              <label className="calendar-admin-field">Video – URL nebo soubor<input value={form.video_url} onChange={(e) => update("video_url", e.target.value)} placeholder="https://…"/></label>
              <label className="calendar-admin-field">Nahrát video<input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" onChange={(e) => setVideoFile(e.target.files?.[0] || null)}/>{videoFile && <small>{videoFile.name}</small>}</label>
            </div>
            <div className="calendar-admin-two">
              <label className="calendar-admin-field">Hudba – URL nebo soubor<input value={form.audio_url} onChange={(e) => update("audio_url", e.target.value)} placeholder="https://…"/></label>
              <label className="calendar-admin-field">Nahrát hudbu<input type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,.mp3,.wav,.ogg,.m4a,.aac" onChange={(e) => setAudioFile(e.target.files?.[0] || null)}/>{audioFile && <small>{audioFile.name}</small>}</label>
            </div>
            <label className="calendar-admin-field">Odkaz na část webu<input value={form.link_url} onChange={(e) => update("link_url", e.target.value)} placeholder="/books/… nebo https://…"/></label>
            <div className="calendar-admin-options">
              <label><input type="checkbox" checked={form.comments_enabled} onChange={(e) => update("comments_enabled", e.target.checked)}/> Povolit komentáře</label>
              <label className="calendar-admin-field">Stav<select value={form.status} onChange={(e) => update("status", e.target.value)}><option value="draft">Koncept – nezobrazovat</option><option value="published">Zveřejnit</option></select></label>
            </div>
            <div className="calendar-admin-actions"><button className="calendar-admin-primary" type="submit" disabled={saving}>{saving ? (uploading ? `Nahrávám ${uploading}…` : "Ukládám…") : editingId ? "Uložit změny" : "Vytvořit událost"}</button><button type="button" className="calendar-admin-secondary" onClick={resetForm}>Vymazat formulář</button></div>
          </form>
        </section>

        <aside className="calendar-admin-side">
          <section className="calendar-admin-list">
            <div className="calendar-admin-panel-head"><div><span>PŘEHLED</span><h3>Události</h3></div><select aria-label="Filtrovat události" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Všechny</option><option value="published">Zveřejněné</option><option value="draft">Koncepty</option><option value="archived">Archivované</option></select></div>
            {loading ? <p className="calendar-admin-muted">Načítám události…</p> : visibleEvents.length === 0 ? <p className="calendar-admin-muted">Zatím tu nejsou žádné události.</p> : visibleEvents.map((event) => <div className={`calendar-admin-event ${editingId === event.id ? "is-active" : ""}`} key={event.id}><button type="button" className="calendar-admin-event-main" onClick={() => editEvent(event)}><span className="calendar-admin-event-icon">{event.category_icon ? <img src={event.category_icon} alt="" style={{ width: 34, height: 34, objectFit: "contain", display: "block" }} /> : "✨"}</span><span><strong>{event.title}</strong><small>{eventDate(event.event_date)}{event.event_time ? ` · ${String(event.event_time).slice(0, 5)}` : ""} · {event.category_name || "Bez kategorie"}</small></span><em>{event.status === "published" ? "Zveřejněno" : event.status === "archived" ? "Archiv" : "Koncept"}</em></button><button type="button" className="calendar-admin-archive" title="Archivovat událost" onClick={() => archiveEvent(event)}>×</button></div>)}
          </section>

          <section className="calendar-admin-list calendar-admin-categories">
            <div className="calendar-admin-panel-head"><div><span>ČLENĚNÍ</span><h3>Kategorie</h3></div></div>
            <form className="calendar-admin-category-add" onSubmit={addCategory}><input value={categoryName} onChange={(e) => setCategoryName(e.target.value)} maxLength={80} placeholder="Nová kategorie"/><button type="submit" disabled={!categoryName.trim()}>＋</button></form>
            {categories.map((category) => <div className="calendar-admin-category" key={category.id}><span style={{ display: "flex", alignItems: "center", gap: 10 }}>{category.icon && <img src={category.icon} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} />}{category.name}</span><button type="button" onClick={() => removeCategory(category)} title={`Odstranit ${category.name}`}>×</button></div>)}
          </section>
        </aside>
      </div>
    </div>
  );
}
