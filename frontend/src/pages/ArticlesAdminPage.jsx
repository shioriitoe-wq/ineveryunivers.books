import { useCallback, useEffect, useMemo, useState } from "react";
import RichTextEditor from "../components/RichTextEditor";
import { uploadEditorImage } from "../services/booksService";
import "./ArticlesAdminPage.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";

const EMPTY = {
  title: "", slug: "", category: "Ze zákulisí", excerpt: "", body_html: "",
  author: "", cover_image: "", cover_class: "", cover_eyebrow: "",
  book_id: null, volume_id: null,
  tags: [], placements: ["zapiski"], status: "draft", published_at: "",
};

const CATEGORIES = ["Ze zákulisí", "Knihy", "Postavy", "Hudba", "Videa", "Komunita", "Oznámení"];
const COVER_STYLES = ["picnic", "book", "music", "video", "community"];

function slugify(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function dateLabel(value) {
  if (!value) return "Bez data";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Bez data" : new Intl.DateTimeFormat("cs-CZ").format(date);
}

function toLocalDateTimeInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default function ArticlesAdminPage() {
  const [articles, setArticles] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [tagInput, setTagInput] = useState("");
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [coverZoom, setCoverZoom] = useState(1);
  const [coverNaturalSize, setCoverNaturalSize] = useState(null);
  const [coverOffset, setCoverOffset] = useState({ x: 0, y: 0 });
  const [coverDragging, setCoverDragging] = useState(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [catalog, setCatalog] = useState({ books: [], covers: [] });
  const [catalogError, setCatalogError] = useState("");
  const [coverSettingsCategory, setCoverSettingsCategory] = useState("Ze zákulisí");
  const [coverSettingsBookId, setCoverSettingsBookId] = useState("");
  const [coverSettingsVolumeId, setCoverSettingsVolumeId] = useState("");
  const [coverSettingsFile, setCoverSettingsFile] = useState(null);
  const [coverSettingsPreview, setCoverSettingsPreview] = useState("");
  const [coverSettingsNaturalSize, setCoverSettingsNaturalSize] = useState(null);
  const [coverSettingsZoom, setCoverSettingsZoom] = useState(1);
  const [coverSettingsOffset, setCoverSettingsOffset] = useState({ x: 0, y: 0 });
  const [coverSettingsDragging, setCoverSettingsDragging] = useState(null);
  const [coverSettingsBusy, setCoverSettingsBusy] = useState(false);

  const token = () => sessionStorage.getItem("userToken");
  const headers = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token() || ""}`,
  });

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/admin/newsletter/articles`, { headers: headers() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Články se nepodařilo načíst.");
      setArticles(Array.isArray(data.articles) ? data.articles : []);
    } catch (e) {
      setError(e.message || "Články se nepodařilo načíst.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadArticles(); }, [loadArticles]);

  const loadCatalog = useCallback(async () => {
    setCatalogError("");
    try {
      const response = await fetch(`${API_BASE}/admin/newsletter/catalog`, { headers: headers() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Knihy a svazky se nepodařilo načíst.");
      setCatalog({ books: Array.isArray(data.books) ? data.books : [], covers: Array.isArray(data.covers) ? data.covers : [] });
    } catch (e) { setCatalogError(e.message || "Knihy a svazky se nepodařilo načíst."); }
  }, []);
  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const selectedBook = catalog.books.find((book) => String(book.id) === String(form.book_id || ""));
  const selectedVolume = selectedBook?.volumes?.find((volume) => String(volume.id) === String(form.volume_id || ""));
  const coverFor = (type, key) => catalog.covers.find((cover) => cover.scope_type === type && String(cover.scope_key) === String(key));
  const defaultCover = form.category === "Knihy"
    ? (coverFor("volume", form.volume_id) || coverFor("book", form.book_id) || coverFor("category", "Knihy"))
    : coverFor("category", form.category);
  const previewCoverImage = form.cover_image || defaultCover?.cover_image || "";
  const previewCoverClass = form.cover_image ? (form.cover_class || "picnic") : (defaultCover?.cover_class || form.cover_class || "picnic");
  const previewCoverEyebrow = form.cover_eyebrow || defaultCover?.cover_eyebrow || form.category;

  const visibleArticles = useMemo(() => {
    if (filter === "all") return articles;
    if (filter === "scheduled") {
      return articles.filter((article) =>
        article.status === "published" &&
        article.published_at &&
        new Date(article.published_at).getTime() > Date.now()
      );
    }
    if (filter === "published") {
      return articles.filter((article) =>
        article.status === "published" &&
        (!article.published_at || new Date(article.published_at).getTime() <= Date.now())
      );
    }
    return articles.filter((article) => article.status === filter);
  }, [articles, filter]);

  function update(field, value) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === "category" && value !== "Knihy") { next.book_id = null; next.volume_id = null; }
      if (field === "book_id") next.volume_id = null;
      return next;
    });
  }

  function startNew() {
    setEditingId(null);
    setForm({ ...EMPTY });
    setTagInput(""); setCoverFile(null); setCoverPreview(""); setCoverZoom(1); setCoverOffset({ x: 0, y: 0 }); setCoverNaturalSize(null);
    setError("");
    setNotice("");
  }

  function editArticle(article) {
    setEditingId(article.id);
    setForm({
      ...EMPTY,
      ...article,
      tags: article.tags || [],
      placements: article.placements || ["zapiski"],
      published_at: toLocalDateTimeInput(article.published_at),
    });
    setTagInput(""); setCoverFile(null); setCoverPreview(article.cover_image || article.resolved_cover_image || ""); setCoverZoom(1); setCoverOffset({ x: 0, y: 0 }); setCoverNaturalSize(null);
    setError("");
    setNotice("");
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  }

  function addTags(raw) {
    const incoming = String(raw || "").split(/[;,\n]+/).map((tag) => tag.trim()).filter(Boolean);
    if (!incoming.length) return;
    update("tags", [...new Set([...(form.tags || []), ...incoming])]);
    setTagInput("");
  }

  function removeTag(tag) { update("tags", (form.tags || []).filter((item) => item !== tag)); }

  function chooseCover(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError("Vyber JPG, PNG nebo WebP obrázek."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const preview = String(reader.result);
      const image = new Image();
      image.onload = () => setCoverNaturalSize({ width: image.naturalWidth, height: image.naturalHeight });
      image.src = preview;
      setCoverFile(file); setCoverPreview(preview); setCoverZoom(1); setCoverOffset({ x: 0, y: 0 });
    };
    reader.readAsDataURL(file);
  }

  async function uploadCroppedCover() {
    if (!coverFile || !coverPreview) return;
    setCoverBusy(true); setError("");
    try {
      const image = new Image();
      image.src = coverPreview;
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const width = 1600, height = 360;
      const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const scale = baseScale * coverZoom;
      const drawWidth = image.naturalWidth * scale, drawHeight = image.naturalHeight * scale;
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d");
      const maxX = Math.max(0, (drawWidth - width) / 2), maxY = Math.max(0, (drawHeight - height) / 2);
      const dx = (width - drawWidth) / 2 + Math.max(-1, Math.min(1, coverOffset.x)) * maxX;
      const dy = (height - drawHeight) / 2 + Math.max(-1, Math.min(1, coverOffset.y)) * maxY;
      context.drawImage(image, dx, dy, drawWidth, drawHeight);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", .9));
      if (!blob) throw new Error("Ořez obrázku se nepodařilo vytvořit.");
      const result = await uploadEditorImage(new File([blob], "article-cover.webp", { type: "image/webp" }));
      update("cover_image", result.url); setCoverPreview(result.url); setCoverFile(null); setCoverNaturalSize(null);
      setNotice("Obálka byla nahrána a oříznuta. Změnu ještě potvrď tlačítkem Uložit článek / Uložit změny.");
    } catch (e) { setError(e.message || "Obálku se nepodařilo nahrát."); }
    finally { setCoverBusy(false); }
  }

  function chooseDefaultCover(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError("Vyber JPG, PNG nebo WebP obrázek."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const preview = String(reader.result);
      const image = new Image();
      image.onload = () => setCoverSettingsNaturalSize({ width: image.naturalWidth, height: image.naturalHeight });
      image.src = preview;
      setCoverSettingsFile(file); setCoverSettingsPreview(preview);
      setCoverSettingsZoom(1); setCoverSettingsOffset({ x: 0, y: 0 });
    };
    reader.readAsDataURL(file);
  }

  async function saveDefaultCover() {
    if (!coverSettingsFile || !coverSettingsPreview) { setError("Nejdřív vyber obrázek výchozí obálky."); return; }
    setCoverSettingsBusy(true); setError(""); setNotice("");
    try {
      const image = new Image(); image.src = coverSettingsPreview;
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const width = 800, height = 500;
      const baseScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const scale = baseScale * coverSettingsZoom;
      const drawWidth = image.naturalWidth * scale, drawHeight = image.naturalHeight * scale;
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const context = canvas.getContext("2d");
      const maxX = Math.max(0, (drawWidth - width) / 2), maxY = Math.max(0, (drawHeight - height) / 2);
      const dx = (width - drawWidth) / 2 + Math.max(-1, Math.min(1, coverSettingsOffset.x)) * maxX;
      const dy = (height - drawHeight) / 2 + Math.max(-1, Math.min(1, coverSettingsOffset.y)) * maxY;
      context.drawImage(image, dx, dy, drawWidth, drawHeight);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", .9));
      if (!blob) throw new Error("Ořez výchozí obálky se nepodařilo vytvořit.");
      const uploaded = await uploadEditorImage(new File([blob], "default-section-cover.webp", { type: "image/webp" }));
      const scope = coverSettingsVolumeId ? "volume" : coverSettingsBookId ? "book" : "category";
      const scopeKey = coverSettingsVolumeId || coverSettingsBookId || coverSettingsCategory;
      const selectedVolumeForSetting = scope === "volume" ? catalog.books.flatMap((book) => book.volumes || []).find((volume) => String(volume.id) === String(coverSettingsVolumeId)) : null;
      const selectedBookForSetting = coverSettingsBookId ? catalog.books.find((book) => String(book.id) === String(coverSettingsBookId)) : null;
      const payload = {
        scope_type: scope, scope_key: String(scopeKey),
        category: coverSettingsCategory,
        cover_image: uploaded.url, cover_class: scope === "category" ? ({"Ze zákulisí":"picnic",Knihy:"book",Hudba:"music",Videa:"video",Postavy:"community",Komunita:"community",Oznámení:"picnic"}[coverSettingsCategory] || "picnic") : "book",
        cover_eyebrow: scope === "category" ? coverSettingsCategory.toUpperCase() : (selectedVolumeForSetting?.title || selectedBookForSetting?.title || ""),
      };
      const response = await fetch(`${API_BASE}/admin/newsletter/covers`, { method: "PUT", headers: headers(), body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Výchozí obálku se nepodařilo uložit.");
      setCoverSettingsFile(null); setCoverSettingsPreview(""); setCoverSettingsNaturalSize(null); setCoverSettingsZoom(1); setCoverSettingsOffset({ x: 0, y: 0 });
      await loadCatalog(); setNotice(data.message || "Výchozí obálka byla oříznuta a uložena.");
    } catch (e) { setError(e.message || "Výchozí obálku se nepodařilo uložit."); }
    finally { setCoverSettingsBusy(false); }
  }

  async function saveArticle(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      ...form,
      tags: (form.tags || []).map((tag) => String(tag).trim()).filter(Boolean),
      slug: form.slug || slugify(form.title),
      published_at: form.published_at ? new Date(form.published_at).toISOString() : null,
    };
    try {
      const endpoint = editingId
        ? `${API_BASE}/admin/newsletter/articles/${editingId}`
        : `${API_BASE}/admin/newsletter/articles`;
      const response = await fetch(endpoint, {
        method: editingId ? "PUT" : "POST",
        headers: headers(),
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Článek se nepodařilo uložit.");
      setNotice(data.message || "Článek byl uložen.");
      await loadArticles();
      if (!editingId && data.id) setEditingId(data.id);
    } catch (e) {
      setError(e.message || "Článek se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveArticle(article) {
    if (!window.confirm(`Opravdu chceš archivovat článek „${article.title}“? Komentáře zůstanou zachované.`)) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_BASE}/admin/newsletter/articles/${article.id}`, {
        method: "DELETE", headers: headers(),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Článek se nepodařilo archivovat.");
      setNotice(data.message || "Článek byl archivován.");
      if (editingId === article.id) startNew();
      await loadArticles();
    } catch (e) {
      setError(e.message || "Článek se nepodařilo archivovat.");
    }
  }

  return (
    <div className="articles-admin">
      <div className="articles-admin-intro">
        <div><span className="articles-admin-kicker">REDAKČNÍ SYSTÉM</span><h2>Zápisky z vesmíru</h2>
          <p>Vytvářej články, ukládej koncepty a publikuj je ve veřejné sekci.</p></div>
        <button type="button" className="articles-admin-new" onClick={startNew}>＋ Nový článek</button>
      </div>

      {(error || notice) && <div className={`articles-admin-message ${error ? "is-error" : "is-success"}`}>{error || notice}</div>}

      <details className="articles-admin-cover-library">
        <summary>✧ Správa výchozích obálek rubrik, knih a svazků</summary>
        <p>Nejprve vyber rubriku. Pokud zvolíš Knihy, můžeš navíc určit konkrétní knihu a případně její svazek. Obálka se uloží pro nejkonkrétnější vybranou úroveň.</p>
        {catalogError && <div className="articles-admin-message is-error">{catalogError}</div>}
        <div className="articles-admin-fields-two">
          <label className="articles-admin-field">Rubrika
            <select value={coverSettingsCategory} onChange={(e) => { setCoverSettingsCategory(e.target.value); setCoverSettingsBookId(""); setCoverSettingsVolumeId(""); setCoverSettingsFile(null); setCoverSettingsPreview(""); setCoverSettingsNaturalSize(null); }}>
              {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          {coverSettingsCategory === "Knihy" && <label className="articles-admin-field">Konkrétní kniha (nepovinné)
            <select value={coverSettingsBookId} onChange={(e) => { setCoverSettingsBookId(e.target.value); setCoverSettingsVolumeId(""); }}>
              <option value="">Výchozí obálka celé rubriky Knihy</option>{catalog.books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}
            </select>
          </label>}
          {coverSettingsCategory === "Knihy" && catalog.books.some((book) => String(book.id) === String(coverSettingsBookId) && book.uses_volumes && book.volumes?.length) && <label className="articles-admin-field">Konkrétní svazek (nepovinné)
            <select value={coverSettingsVolumeId} onChange={(e) => setCoverSettingsVolumeId(e.target.value)}>
              <option value="">Výchozí obálka celé knihy</option>{(catalog.books.find((book) => String(book.id) === String(coverSettingsBookId))?.volumes || []).map((volume) => <option key={volume.id} value={volume.id}>{volume.title}{volume.number ? ` · ${volume.number}` : ""}</option>)}
            </select>
          </label>}
        </div>
        <div className="articles-admin-cover-library-target">
          <strong>Obálka se nastaví pro:</strong> {coverSettingsVolumeId ? `${catalog.books.find((book) => String(book.id) === String(coverSettingsBookId))?.title || "Kniha"} · ${catalog.books.flatMap((book) => book.volumes || []).find((volume) => String(volume.id) === String(coverSettingsVolumeId))?.title || "Svazek"}` : coverSettingsBookId ? (catalog.books.find((book) => String(book.id) === String(coverSettingsBookId))?.title || "Vybranou knihu") : coverSettingsCategory}
        </div>
        {(() => {
          const savedKey = coverSettingsVolumeId || coverSettingsBookId || coverSettingsCategory;
          const savedType = coverSettingsVolumeId ? "volume" : coverSettingsBookId ? "book" : "category";
          const savedCover = catalog.covers.find((cover) => cover.scope_type === savedType && String(cover.scope_key) === String(savedKey));
          return <div className="articles-admin-default-cover-saved">
            <strong>{savedCover?.cover_image ? "Uložená výchozí obálka" : "Pro tuto úroveň zatím není uložena obálka"}</strong>
            {savedCover?.cover_image && <img src={savedCover.cover_image} alt="Uložená výchozí obálka" />}
          </div>;
        })()}
        <div className="articles-admin-cover-library-actions">
          <label className="articles-admin-file-button">Vybrat obrázek z počítače
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => chooseDefaultCover(e.target.files?.[0])} />
          </label>
          <button type="button" disabled={!coverSettingsFile || coverSettingsBusy} onClick={saveDefaultCover}>{coverSettingsBusy ? "Ořezávám a ukládám…" : "Použít ořez a uložit obálku"}</button>
        </div>
        {coverSettingsFile && <div className="articles-admin-cropper articles-admin-default-cropper">
          <p>Uprav výřez pro miniaturu 800 × 500 px (poměr 16:10). V rámečku vidíš přesně tu část obrázku, která se potom zobrazí na webu. Tažením obrázek posouvej a posuvníkem přibližuj.</p>
          <div className="articles-admin-crop-frame articles-admin-default-crop-frame" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setCoverSettingsDragging({ x: e.clientX, y: e.clientY, offset: coverSettingsOffset }); }} onPointerMove={(e) => { if (!coverSettingsDragging || !coverSettingsNaturalSize) return; const rect = e.currentTarget.getBoundingClientRect(); const ratio = coverSettingsNaturalSize.width / coverSettingsNaturalSize.height; const frameRatio = 800 / 500; const overflowX = Math.max(0, (Math.max(1, ratio / frameRatio * coverSettingsZoom) - 1) * rect.width / 2); const overflowY = Math.max(0, (Math.max(1, frameRatio / ratio * coverSettingsZoom) - 1) * rect.height / 2); setCoverSettingsOffset({ x: Math.max(-1, Math.min(1, coverSettingsDragging.offset.x + (e.clientX-coverSettingsDragging.x) / Math.max(1, overflowX))), y: Math.max(-1, Math.min(1, coverSettingsDragging.offset.y + (e.clientY-coverSettingsDragging.y) / Math.max(1, overflowY))) }); }} onPointerUp={() => setCoverSettingsDragging(null)} onPointerCancel={() => setCoverSettingsDragging(null)}>
            {coverSettingsNaturalSize && (() => { const ratio = coverSettingsNaturalSize.width / coverSettingsNaturalSize.height; const frameRatio = 800 / 500; const width = Math.max(100, ratio / frameRatio * 100) * coverSettingsZoom; const height = Math.max(100, frameRatio / ratio * 100) * coverSettingsZoom; const tx = coverSettingsOffset.x * Math.max(0, (width - 100) / width * 50); const ty = coverSettingsOffset.y * Math.max(0, (height - 100) / height * 50); return <img src={coverSettingsPreview} alt="Náhled ořezu výchozí obálky" draggable="false" style={{ width: `${width}%`, height: `${height}%`, transform: `translate(calc(-50% + ${tx}%), calc(-50% + ${ty}%))` }} />; })()}
            <span>VÝŘEZ VÝCHOZÍ OBÁLKY · TAŽENÍM POSOUVEJ OBRÁZEK</span>
          </div>
          <label className="articles-admin-zoom">Přiblížení <input type="range" min="1" max="3" step="0.01" value={coverSettingsZoom} onChange={(e) => setCoverSettingsZoom(Number(e.target.value))} /></label>
        </div>}
        {coverSettingsCategory === "Knihy" && coverSettingsBookId && ["aeil", "vespera"].includes((catalog.books.find((book) => String(book.id) === String(coverSettingsBookId))?.title || "").trim().toLowerCase()) && <small className="articles-admin-cover-hint">Tato kniha má vlastní strukturu. Obálka se nastavuje pro celou knihu, bez výběru svazku.</small>}
      </details>

      <div className="articles-admin-layout">
        <form className="articles-admin-editor" onSubmit={saveArticle}>
          <div className="articles-admin-editor-head">
            <div><span>{editingId ? `ČLÁNEK #${editingId}` : "NOVÝ OBSAH"}</span><h3>{editingId ? "Upravit článek" : "Vytvořit článek"}</h3></div>
            <select value={form.status} onChange={(e) => update("status", e.target.value)} aria-label="Stav článku">
              <option value="draft">Koncept</option><option value="published">Publikovat / naplánovat</option><option value="archived">Archiv</option>
            </select>
          </div>

          <label className="articles-admin-field">Název článku
            <input required maxLength={180} value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Například Novinky z našeho světa" />
          </label>
          <label className="articles-admin-field">URL adresa (slug)
            <input value={form.slug} onChange={(e) => update("slug", e.target.value)} placeholder={slugify(form.title) || "nazev-clanku"} />
          </label>

          <div className="articles-admin-fields-two">
            <label className="articles-admin-field">Rubrika
              <select value={form.category} onChange={(e) => update("category", e.target.value)}>
                {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="articles-admin-field">Autor
              <input value={form.author} onChange={(e) => update("author", e.target.value)} placeholder="InEveryUniverse" />
            </label>
          </div>

          {form.status === "published" && <label className="articles-admin-field">Zveřejnit dne a v čase
            <input
              type="datetime-local"
              value={form.published_at || ""}
              onChange={(e) => update("published_at", e.target.value)}
            />
            <small>Nech prázdné pro okamžité zveřejnění. Při nastavení budoucího času zůstane článek do té doby skrytý.</small>
          </label>}

          {form.category === "Knihy" && <div className="articles-admin-book-link">
            <div className="articles-admin-fields-two">
              <label className="articles-admin-field">Kniha
                <select value={form.book_id || ""} onChange={(e) => update("book_id", e.target.value || null)}>
                  <option value="">Vyber knihu…</option>
                  {catalog.books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}
                </select>
              </label>
              {selectedBook?.uses_volumes && <label className="articles-admin-field">Svazek
                <select value={form.volume_id || ""} onChange={(e) => update("volume_id", e.target.value || null)}>
                  <option value="">Celá kniha / bez konkrétního svazku</option>
                  {(selectedBook.volumes || []).map((volume) => <option key={volume.id} value={volume.id}>{volume.title}{volume.number ? ` · ${volume.number}` : ""}</option>)}
                </select>
              </label>}
            </div>
            {catalogError && <small>{catalogError}</small>}
            {selectedBook && !selectedBook.uses_volumes && <small>{selectedBook.title} je samostatná kniha s vlastní strukturou, proto se výběr svazku nezobrazuje.</small>}
            {selectedBook?.uses_volumes && !selectedBook.volumes?.length && <small>Tato kniha zatím nemá vytvořené svazky.</small>}
          </div>}

          <label className="articles-admin-field">Perex
            <textarea rows={3} maxLength={1200} value={form.excerpt} onChange={(e) => update("excerpt", e.target.value)} placeholder="Krátké představení článku…" />
          </label>

          <div className="articles-admin-cover-tools">
            <div className="articles-admin-fields-two">
              <label className="articles-admin-field">Barevné ladění (použije se bez obrázku)
                <select value={form.cover_class} onChange={(e) => update("cover_class", e.target.value)}>
                  {COVER_STYLES.map((item) => <option key={item} value={item}>{{picnic:"Piknik",book:"Knihy",music:"Hudba",video:"Video",community:"Komunita"}[item]}</option>)}
                </select>
              </label>
              <label className="articles-admin-field">Nápis na obálce
                <input value={form.cover_eyebrow} onChange={(e) => update("cover_eyebrow", e.target.value)} placeholder={form.category.toUpperCase()} />
              </label>
            </div>
            <div className={`articles-admin-cover-preview newsletter-cover-${previewCoverClass}`} style={previewCoverImage ? { backgroundImage: `url("${previewCoverImage}")` } : undefined}>
              <span>{previewCoverEyebrow}</span>
            </div>
            {!form.cover_image && <small className="articles-admin-cover-hint">{defaultCover ? `Používá se výchozí obálka: ${form.volume_id ? selectedVolume?.title : form.book_id ? selectedBook?.title : form.category}.` : "Pro tuto úroveň zatím není nastavena výchozí obálka."} Vlastní obrázek článku má vždy přednost.</small>}
            <div className="articles-admin-cover-actions">
              <label className="articles-admin-file-button">Vybrat obrázek z počítače
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => chooseCover(e.target.files?.[0])} />
              </label>
              {coverFile && <button type="button" onClick={uploadCroppedCover} disabled={coverBusy}>{coverBusy ? "Nahrávám…" : "Použít ořez a nahrát"}</button>}
              {form.cover_image && <button type="button" className="is-secondary" onClick={() => { update("cover_image", ""); setCoverPreview(""); setCoverFile(null); setCoverNaturalSize(null); }}>Odebrat obrázek</button>}
            </div>
            {coverFile && <div className="articles-admin-cropper">
              <p>Uprav výřez obálky – obrázek můžeš posouvat a přiblížit.</p>
              <div className="articles-admin-crop-frame" onPointerDown={(e) => { if (e.target.closest("button")) return; e.currentTarget.setPointerCapture(e.pointerId); setCoverDragging({ x: e.clientX, y: e.clientY, offset: coverOffset }); }} onPointerMove={(e) => { if (!coverDragging || !coverNaturalSize) return; const rect = e.currentTarget.getBoundingClientRect(); const ratio = coverNaturalSize.width / coverNaturalSize.height; const frameRatio = 1600 / 360; const overflowX = Math.max(0, (Math.max(1, ratio / frameRatio * coverZoom) - 1) * rect.width / 2); const overflowY = Math.max(0, (Math.max(1, frameRatio / ratio * coverZoom) - 1) * rect.height / 2); setCoverOffset({ x: Math.max(-1, Math.min(1, coverDragging.offset.x + (e.clientX-coverDragging.x) / Math.max(1, overflowX))), y: Math.max(-1, Math.min(1, coverDragging.offset.y + (e.clientY-coverDragging.y) / Math.max(1, overflowY))) }); }} onPointerUp={() => setCoverDragging(null)} onPointerCancel={() => setCoverDragging(null)}>
                {coverNaturalSize && (() => { const ratio = coverNaturalSize.width / coverNaturalSize.height; const frameRatio = 1600 / 360; const width = Math.max(100, ratio / frameRatio * 100) * coverZoom; const height = Math.max(100, frameRatio / ratio * 100) * coverZoom; const tx = coverOffset.x * Math.max(0, (width - 100) / width * 50); const ty = coverOffset.y * Math.max(0, (height - 100) / height * 50); return <img src={coverPreview} alt="Náhled ořezu obálky" draggable="false" style={{ width: `${width}%`, height: `${height}%`, transform: `translate(calc(-50% + ${tx}%), calc(-50% + ${ty}%))` }} />; })()}
                <span>VÝŘEZ OBÁLKY · TAŽENÍM POSOUVEJ OBRÁZEK</span>
              </div>
              <label className="articles-admin-zoom">Přiblížení <input type="range" min="1" max="3" step="0.01" value={coverZoom} onChange={(e) => setCoverZoom(Number(e.target.value))} /></label>
            </div>}
          </div>

          <div className="articles-admin-field articles-admin-tags-field"><span>Štítky</span>
            <div className="articles-admin-tags">{(form.tags || []).map((tag) => <span key={tag}>{tag}<button type="button" onClick={() => removeTag(tag)} aria-label={`Odebrat štítek ${tag}`}>×</button></span>)}</div>
            <input value={tagInput} onChange={(e) => { const value = e.target.value; if (/[;,\n]/.test(value)) addTags(value); else setTagInput(value); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTags(tagInput); } }} onBlur={() => tagInput.trim() && addTags(tagInput)} placeholder="Napiš štítek a potvrď Enterem nebo čárkou…" />
            <small>Každý štítek se uloží samostatně. Můžeš je oddělit Enterem nebo čárkou.</small>
          </div>

          <fieldset className="articles-admin-placements">
            <legend>Zobrazit v umístění</legend>
            <label><input type="checkbox" checked={(form.placements || []).includes("zapiski")} onChange={(e) => update("placements", e.target.checked ? [...new Set([...form.placements, "zapiski"])] : form.placements.filter((x) => x !== "zapiski"))} /> Zápisky z vesmíru</label>
          </fieldset>

          <div className="articles-admin-body-label"><span>Obsah článku</span><small>Stejný editor jako v knihách</small></div>
          <RichTextEditor value={form.body_html || ""} onChange={(value) => update("body_html", value)} minHeight={420} ariaLabel="Obsah článku" />

          <div className="articles-admin-actions">
            <button type="submit" disabled={saving}>{saving ? "Ukládám…" : editingId ? "Uložit změny" : "Uložit článek"}</button>
            <button type="button" className="is-secondary" onClick={startNew}>Vyčistit formulář</button>
          </div>
        </form>

        <aside className="articles-admin-list">
          <div className="articles-admin-list-head"><div><span>ARCHIV REDAKCE</span><h3>Články</h3></div>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrovat články">
              <option value="all">Všechny</option><option value="published">Publikované</option><option value="scheduled">Naplánované</option><option value="draft">Koncepty</option><option value="archived">Archiv</option>
            </select>
          </div>
          {loading ? <p className="articles-admin-empty">Načítám články…</p> : visibleArticles.length ? visibleArticles.map((article) => (
            <article className={`articles-admin-row ${editingId === article.id ? "is-active" : ""}`} key={article.id}>
              <button type="button" className="articles-admin-row-main" onClick={() => editArticle(article)}>
                <span className={`articles-admin-status status-${article.status}`}>{article.status === "archived" ? "Archiv" : article.status === "draft" ? "Koncept" : article.published_at && new Date(article.published_at).getTime() > Date.now() ? "Naplánováno" : "Publikováno"}</span>
                <strong>{article.title}</strong><small>{article.category} · {article.published_at && new Date(article.published_at).getTime() > Date.now() ? new Date(article.published_at).toLocaleString("cs-CZ", { dateStyle: "short", timeStyle: "short" }) : dateLabel(article.published_at || article.created_at)}</small>
              </button>
              <button type="button" className="articles-admin-archive" onClick={() => archiveArticle(article)} disabled={article.status === "archived"} title="Archivovat">⌑</button>
            </article>
          )) : <p className="articles-admin-empty">Zatím tu nejsou žádné články. Vytvoř první koncept.</p>}
        </aside>
      </div>
    </div>
  );
}
