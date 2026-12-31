import { useCallback, useEffect, useState } from "react";
import DragonflyLoader from "../components/DragonflyLoader";
import "./BadgesAdminPage.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";
const EMPTY_BADGE = { badge_key: "", title: "", description: "", conditions: "", icon: "", image_url: "", category_id: "", rarity: "common", is_hidden: false, is_active: true, max_awards: "", starts_at: "", ends_at: "", condition_config: "{}" };
const EMPTY_CATEGORY = { category_key: "", title: "", description: "", sort_order: 0, is_completed: false };
const EMPTY_EGG = { egg_key: "", title: "", description: "", series_key: "obecne", egg_type: "secret", placement: "", placement_config: { page_path: "/", selector: "body", symbol: "✧", size: 28, opacity: 0.22, reveal_on_hover: true }, action_type: "reward", target_url: "", reward_message: "", badge_key: "", is_active: true };
const RARITIES = [{ value: "common", label: "Běžný" }, { value: "rare", label: "Vzácný" }, { value: "epic", label: "Epický" }, { value: "legendary", label: "Legendární" }];

const AUTOMATION_EVENTS = [
  ["poll_vote","Hlasování v anketě"],
  ["gallery_image_click","Kliknutí na obrázek v galerii"],
  ["community_activity","Komunitní aktivita"],
  ["comment_created","Napsání komentáře"],
  ["calendar_reminder_set","Nastavení připomínky v kalendáři"],
  ["section_visit","Návštěva hlavní sekce"],
  ["page_visit","Návštěva podstránky"],
  ["secret_found","Objevení skrytého prvku"],
  ["private_message","Odeslání soukromé zprávy"],
  ["lyrics_opened","Otevření textu písně"],
  ["theory_confirmed","Potvrzení teorie"],
  ["chapter_read","Přečtení kapitoly"],
  ["soundtrack_play","Přehrání skladby"],
  ["trailer_play","Přehrání traileru"],
  ["video_play","Přehrání videa"],
  ["behind_scenes_play","Přehrání zákulisního videa"],
  ["login","Přihlášení na web"],
  ["registration","Registrace účtu"],
  ["soundtrack_download","Stažení skladby"],
  ["video_download","Stažení videa"],
  ["special_event_joined","Účast na speciální akci"],
  ["creative_challenge_joined","Účast v tvůrčí výzvě"],
  ["questionnaire_completed","Vyplnění dotazníku"],
  ["video_collection_created","Vytvoření filmotéky / filmové sbírky"],
  ["playlist_created","Vytvoření playlistu"],
  ["theory_created","Vytvoření teorie"],
  ["character_defended","Zastání se postavy"],
  ["reaction_received","Získání reakce"],
  ["profile_updated","Změna veřejného profilu"],
  ["character_view","Zobrazení postavy"],
  ["community_chat_message","Zpráva v komunitním chatu"],
  ["post_created","Zveřejnění příspěvku"]
].map(([value,label])=>({value,label}));
const METRICS = [{value:"count",label:"Počet aktivit"},{value:"distinct_subjects",label:"Počet různých položek"},{value:"distinct_days",label:"Počet různých dní"},{value:"max_distinct_subjects_per_day",label:"Nejvíc různých položek za jeden den"}];
const newCondition = () => ({event:"chapter_read",metric:"count",threshold:1,filters:{},time:{},subject_key:"",distinct_field:""});
function normalizeRules(config) {
  if (config?.version === 2 && Array.isArray(config.conditions)) return {logic:config.logic==="any"?"any":"all",conditions:config.conditions.map(c=>({...newCondition(),...c,filters:c.filters||{},time:c.time||{},subject_key:c.subject_key||"",distinct_field:c.distinct_field||""}))};
  if (config?.event) return {logic:"all",conditions:[{...newCondition(),event:config.event,threshold:Number(config.threshold||1),metric:config.distinct?"distinct_subjects":"count"}]};
  return {logic:"all",conditions:[]};
}
function parseConditionConfig(value) {
  if (value && typeof value === "object") return value;
  if (typeof value === "string") {
    try { return JSON.parse(value || "{}") || {}; } catch { return {}; }
  }
  return {};
}


export default function BadgesAdminPage() {
  const [categories, setCategories] = useState([]);
  const [badges, setBadges] = useState([]);
  const [badgeDraft, setBadgeDraft] = useState(EMPTY_BADGE);
  const [categoryDraft, setCategoryDraft] = useState(EMPTY_CATEGORY);
  const [editingBadge, setEditingBadge] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [view, setView] = useState("badges");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openCategoryId, setOpenCategoryId] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [ruleDraft, setRuleDraft] = useState({ logic: "all", conditions: [] });
  const [eggs, setEggs] = useState([]);
  const [eggDraft, setEggDraft] = useState(EMPTY_EGG);
  const [editingEgg, setEditingEgg] = useState(null);

  const request = useCallback(async (path, options = {}) => {
    const token = sessionStorage.getItem("userToken");
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${token}`, ...options.headers } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Požadavek se nezdařil.");
    return data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [categoryData, badgeData, eggData] = await Promise.all([request("/admin/badge-categories"), request("/admin/badges"), request("/admin/easter-eggs")]);
      setCategories(categoryData.categories || []); setBadges(badgeData.badges || []); setEggs(eggData.eggs || []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [request]);
  useEffect(() => { load(); }, [load]);

  function editBadge(badge) {
    setEditingBadge(badge.badge_key);
    const config = parseConditionConfig(badge.condition_config);
    setBadgeDraft({
      ...EMPTY_BADGE,
      ...badge,
      category_id: badge.category_id ?? "",
      max_awards: badge.max_awards ?? "",
      starts_at: badge.starts_at ? badge.starts_at.slice(0, 16) : "",
      ends_at: badge.ends_at ? badge.ends_at.slice(0, 16) : "",
      condition_config: JSON.stringify(config, null, 2)
    });
    // The rule builder is driven by ruleDraft, not by badgeDraft.condition_config.
    // Hydrate it whenever an existing badge is opened for editing.
    setRuleDraft(normalizeRules(config));
    setView("badges");
  }
  function newBadge() { setEditingBadge(null); setBadgeDraft(EMPTY_BADGE); setRuleDraft({ logic: "all", conditions: [] }); }
  async function uploadBadgeImage(file) {
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    setImageUploading(true); setError(""); setNotice("");
    try {
      const token = sessionStorage.getItem("userToken");
      const response = await fetch(`${API_BASE}/admin/badges/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Obrázek se nepodařilo nahrát.");
      setBadgeDraft(current => ({ ...current, image_url: data.image_url, icon: "" }));
      setNotice("Obrázek odznaku byl nahrán.");
    } catch (e) { setError(e.message); }
    finally { setImageUploading(false); }
  }
  async function saveBadge(event) {
    event.preventDefault(); setError(""); setNotice("");
    if (!badgeDraft.image_url) { setError("Nejdřív nahraj obrázek odznaku z počítače."); return; }
    setBusy(true);
    const condition_config = ruleDraft.conditions.length ? {
      version: 2,
      logic: ruleDraft.logic,
      conditions: ruleDraft.conditions.map(condition => ({
        event: condition.event,
        metric: condition.metric || "count",
        threshold: Math.max(1, Number.parseInt(condition.threshold, 10) || 1),
        ...(condition.subject_key ? { subject_key: condition.subject_key } : {}),
        ...(condition.distinct_field ? { distinct_field: condition.distinct_field } : {}),
        ...(Object.keys(condition.filters || {}).length ? { filters: condition.filters } : {}),
        ...(Object.keys(condition.time || {}).length ? { time: condition.time } : {})
      }))
    } : {};
    try {
      const payload = { ...badgeDraft, icon: "", condition_config, category_id: badgeDraft.category_id || null, max_awards: badgeDraft.max_awards || null, starts_at: badgeDraft.starts_at || null, ends_at: badgeDraft.ends_at || null };
      await request(editingBadge ? `/admin/badges/${encodeURIComponent(editingBadge)}` : "/admin/badges", { method: editingBadge ? "PUT" : "POST", body: JSON.stringify(payload) });
      setNotice(editingBadge ? "Odznak byl uložen." : "Odznak byl vytvořen."); newBadge(); await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function editCategory(category) { setEditingCategory(category.id); setCategoryDraft({ category_key: category.category_key, title: category.title, description: category.description || "", sort_order: category.sort_order ?? 0, is_completed: !!category.is_completed }); }
  async function saveCategory(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await request(editingCategory ? `/admin/badge-categories/${editingCategory}` : "/admin/badge-categories", { method: editingCategory ? "PUT" : "POST", body: JSON.stringify(categoryDraft) });
      setNotice(editingCategory ? "Kategorie byla uložena." : "Kategorie byla vytvořena."); setEditingCategory(null); setCategoryDraft(EMPTY_CATEGORY); await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  function editEgg(egg) {
    setEditingEgg(egg.egg_key);
    setEggDraft({ ...EMPTY_EGG, ...egg, placement_config: { ...EMPTY_EGG.placement_config, ...(egg.placement_config || {}) }, badge_key: egg.badge_key || "" });
  }
  function newEgg() { setEditingEgg(null); setEggDraft(EMPTY_EGG); }
  async function saveEgg(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const payload = { ...eggDraft, placement_config: { ...eggDraft.placement_config, size: Number(eggDraft.placement_config?.size || 28), opacity: Number(eggDraft.placement_config?.opacity ?? 0.22) }, badge_key: eggDraft.badge_key || null };
      const result = await request("/admin/easter-eggs", { method: "POST", body: JSON.stringify(payload) });
      setNotice(result.message || "Tajný objev byl uložen."); newEgg(); await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function deactivateEgg(egg) {
    if (!window.confirm(`Deaktivovat tajný objev „${egg.title}“?`)) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/admin/easter-eggs/${encodeURIComponent(egg.egg_key)}`, { method: "DELETE" }); setNotice(result.message); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function deactivateBadge(badge) {
    if (!window.confirm(`Deaktivovat odznak „${badge.title}“? Historie získání zůstane zachována.`)) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/admin/badges/${encodeURIComponent(badge.badge_key)}`, { method: "PATCH" }); setNotice(result.message); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function permanentlyDeleteBadge(badge) {
    if (!window.confirm(`Opravdu TRVALE smazat odznak „${badge.title}“?

Odznak zmizí z katalogu a bude odebrán všem uživatelům, kteří ho získali. Tuto akci nelze vrátit.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request(`/admin/badges/${encodeURIComponent(badge.badge_key)}`, { method: "DELETE" });
      if (editingBadge === badge.badge_key) newBadge();
      setNotice(result.message); await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function deleteCategory(category) {
    if (!window.confirm(`Opravdu odstranit kategorii „${category.title}“?`)) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await request(`/admin/badge-categories/${category.id}`, { method: "DELETE" }); setNotice(result.message); await load(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (loading) return <div className="badges-admin-loading"><DragonflyLoader size={48}/></div>;
  return <div className="badges-admin">
    <div className="badges-admin-intro"><div><span className="badges-admin-kicker">SBÍRKA OCENĚNÍ</span><h2>Správa odznaků</h2><p>Spravuj kategorie, obrázky a nastavení katalogu. Získané odznaky uživatelů zůstávají zachované.</p></div><div className="badges-admin-count"><strong>{badges.length}</strong><span>odznaků v katalogu</span></div></div>
    <div className="badges-admin-tabs"><button className={view === "badges" ? "active" : ""} onClick={() => setView("badges")}>Odznaky ({badges.length})</button><button className={view === "categories" ? "active" : ""} onClick={() => setView("categories")}>Kategorie ({categories.length})</button><button className={view === "eggs" ? "active" : ""} onClick={() => setView("eggs")}>Tajné objevy ({eggs.length})</button></div>
    {error && <div className="badges-admin-alert error">{error}</div>}{notice && <div className="badges-admin-alert success">{notice}</div>}
    {view === "eggs" ? <div className="badges-admin-layout">
      <section className="badges-admin-list"><div className="badges-admin-section-head"><div><h3>Skryté prvky na webu</h3><p>Spravuj vážky, symboly, tajné odkazy a jejich odměny.</p></div><button className="badges-admin-primary" onClick={newEgg}>＋ Nový objev</button></div>
        {eggs.length ? <div className="badges-admin-items">{eggs.map(egg => <article className={`badges-admin-item ${!egg.is_active ? "inactive" : ""}`} key={egg.egg_key}><div className="badges-admin-thumb">{egg.placement_config?.image_url ? <img src={egg.placement_config.image_url} alt=""/> : <span>{egg.placement_config?.symbol || "✧"}</span>}</div><div className="badges-admin-item-copy"><strong>{egg.title}</strong><small>{egg.egg_key} · {egg.series_key} · {egg.placement_config?.page_path || egg.placement || "/"}</small><p>{egg.description}{egg.badge_key ? ` · Odznak: ${badges.find(b => b.badge_key === egg.badge_key)?.title || egg.badge_key}` : " · Bez přímého odznaku"}</p></div><div className="badges-admin-item-actions"><button onClick={() => editEgg(egg)}>Upravit</button>{egg.is_active && <button className="danger" disabled={busy} onClick={() => deactivateEgg(egg)}>Deaktivovat</button>}</div></article>)}</div> : <p className="badges-admin-empty">Zatím tu nejsou žádné tajné objevy.</p>}
      </section>
      <form className="badges-admin-form" onSubmit={saveEgg}><div className="badges-admin-section-head"><div><h3>{editingEgg ? "Upravit objev" : "Nový tajný objev"}</h3><p>Nastav umístění, vzhled i odměnu.</p></div>{editingEgg && <button type="button" className="badges-admin-text-button" onClick={newEgg}>Zrušit úpravy</button>}</div>
        <label>Interní klíč<input required maxLength="100" value={eggDraft.egg_key} disabled={!!editingEgg} onChange={e=>setEggDraft(v=>({...v,egg_key:e.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g,"-")}))} placeholder="skryta-vazka-01"/></label>
        <label>Název<input required maxLength="120" value={eggDraft.title} onChange={e=>setEggDraft(v=>({...v,title:e.target.value}))} placeholder="Skrytá vážka"/></label>
        <label>Popis<textarea rows="2" value={eggDraft.description} onChange={e=>setEggDraft(v=>({...v,description:e.target.value}))}/></label>
        <label>Série / kolekce<input value={eggDraft.series_key} onChange={e=>setEggDraft(v=>({...v,series_key:e.target.value}))} placeholder="vazci"/><small>Stejný klíč série může spojovat více objevů do jedné sbírky.</small></label>
        <div className="badges-admin-two"><label>Stránka<input value={eggDraft.placement_config?.page_path || ""} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,page_path:e.target.value}}))} placeholder="/books/aeil"/></label><label>CSS selektor cílového místa<input value={eggDraft.placement_config?.selector || "body"} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,selector:e.target.value}}))} placeholder=".site-header"/><small>Prvek se vloží dovnitř nalezeného elementu.</small></label></div>
        <label>Obrázek prvku (nepovinné)<input value={eggDraft.placement_config?.image_url || ""} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,image_url:e.target.value}}))} placeholder="https://…"/><small>Pokud vyplníš obrázek, zobrazí se místo symbolu.</small></label>
        <div className="badges-admin-two"><label>Symbol<input value={eggDraft.placement_config?.symbol || ""} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,symbol:e.target.value}}))} placeholder="✧"/></label><label>Velikost (px)<input type="number" min="12" max="120" value={eggDraft.placement_config?.size ?? 28} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,size:e.target.value}}))}/></label></div>
        <label>Průhlednost <strong>{Math.round(Number(eggDraft.placement_config?.opacity ?? .22)*100)} %</strong><input type="range" min="0.05" max="1" step="0.05" value={eggDraft.placement_config?.opacity ?? .22} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,opacity:Number(e.target.value)}}))}/></label>
        <label className="badges-admin-check"><input type="checkbox" checked={!!eggDraft.placement_config?.reveal_on_hover} onChange={e=>setEggDraft(v=>({...v,placement_config:{...v.placement_config,reveal_on_hover:e.target.checked}}))}/> Zvýraznit při najetí myší</label>
        <label>Akce po objevení<select value={eggDraft.action_type} onChange={e=>setEggDraft(v=>({...v,action_type:e.target.value}))}><option value="reward">Získat odznak / odměnu</option><option value="message">Zobrazit tajnou zprávu</option><option value="link">Otevřít odkaz</option></select></label>
        <label>Přiřazený odznak<select value={eggDraft.badge_key || ""} onChange={e=>setEggDraft(v=>({...v,badge_key:e.target.value}))}><option value="">Bez přímého odznaku</option>{badges.filter(b=>b.is_active).map(b=><option key={b.badge_key} value={b.badge_key}>{b.title}</option>)}</select><small>Vybraný odznak se udělí při prvním objevení prvku.</small></label>
        {eggDraft.action_type === "link" && <label>Cílový odkaz<input value={eggDraft.target_url || ""} onChange={e=>setEggDraft(v=>({...v,target_url:e.target.value}))} placeholder="/community/hvezdny-sum"/></label>}
        {(eggDraft.action_type === "message" || eggDraft.action_type === "reward") && <label>Zpráva po objevení<textarea rows="2" value={eggDraft.reward_message || ""} onChange={e=>setEggDraft(v=>({...v,reward_message:e.target.value}))} placeholder="Našla jsi malé tajemství vesmíru…"/></label>}
        <label className="badges-admin-check"><input type="checkbox" checked={!!eggDraft.is_active} onChange={e=>setEggDraft(v=>({...v,is_active:e.target.checked}))}/> Aktivní objev</label>
        <button className="badges-admin-primary submit" disabled={busy}>{busy ? "Ukládám…" : editingEgg ? "Uložit změny" : "Vytvořit tajný objev"}</button>
      </form>
    </div> : view === "badges" ? <div className="badges-admin-layout">
      <section className="badges-admin-list"><div className="badges-admin-section-head"><div><h3>Katalog odznaků</h3><p>Vyber odznak pro úpravu nebo vytvoř nový.</p></div><button className="badges-admin-primary" onClick={newBadge}>＋ Nový odznak</button></div>
        {badges.length ? <div className="badges-admin-category-groups">{[...categories.map(category => ({ ...category, groupKey: String(category.id) })), { id: null, groupKey: "uncategorized", title: "Bez kategorie" }].map(category => {
          const categoryBadges = badges.filter(badge => category.id == null ? !badge.category_id : Number(badge.category_id) === Number(category.id));
          if (!categoryBadges.length) return null;
          const expanded = openCategoryId === category.groupKey;
          return <section className="badges-admin-accordion" key={category.groupKey}>
            <button type="button" className={`badges-admin-accordion-trigger ${expanded ? "open" : ""}`} onClick={() => setOpenCategoryId(expanded ? null : category.groupKey)} aria-expanded={expanded}>
              <span><strong>{category.title}</strong><small>{categoryBadges.length} odznaků · {categoryBadges.filter(b => b.is_active).length} aktivních</small></span><span className="badges-admin-accordion-chevron">{expanded ? "−" : "+"}</span>
            </button>
            {expanded && <div className="badges-admin-items">{categoryBadges.map(badge => <article className={`badges-admin-item ${!badge.is_active ? "inactive" : ""}`} key={badge.badge_key}><div className="badges-admin-thumb">{badge.image_url ? <img src={badge.image_url} alt=""/> : <span>Bez obrázku</span>}</div><div className="badges-admin-item-copy"><strong>{badge.title}</strong><small>{RARITIES.find(r => r.value === badge.rarity)?.label || badge.rarity}{badge.is_hidden ? " · Tajný" : ""}{!badge.is_active ? " · Deaktivovaný" : ""}</small><p>{badge.description}</p></div><div className="badges-admin-item-actions"><button onClick={() => editBadge(badge)}>Upravit</button>{badge.is_active && <button className="danger" disabled={busy} onClick={() => deactivateBadge(badge)}>Deaktivovat</button>}<button className="danger" disabled={busy} onClick={() => permanentlyDeleteBadge(badge)}>Smazat</button></div></article>)}</div>}
          </section>;
        })}</div> : <p className="badges-admin-empty">Katalog zatím neobsahuje žádné odznaky.</p>}
      </section>
      <form className="badges-admin-form" onSubmit={saveBadge}><div className="badges-admin-section-head"><div><h3>{editingBadge ? "Upravit odznak" : "Nový odznak"}</h3><p>Základní údaje a pravidla dostupnosti.</p></div>{editingBadge && <button type="button" className="badges-admin-text-button" onClick={newBadge}>Zrušit úpravy</button>}</div>
        <label>Interní klíč<input required maxLength="100" value={badgeDraft.badge_key} disabled={!!editingBadge} onChange={e => setBadgeDraft({ ...badgeDraft, badge_key: e.target.value })} placeholder="napr-prvni-komentar"/></label>
        <label>Název odznaku<input required maxLength="120" value={badgeDraft.title} onChange={e => setBadgeDraft({ ...badgeDraft, title: e.target.value })} placeholder="Název odznaku"/></label>
        <label>Komentář<textarea rows="3" value={badgeDraft.description} onChange={e => setBadgeDraft({ ...badgeDraft, description: e.target.value })}/><small>Tento text se zobrazuje u odznaku kurzivou.</small></label>
        <label>Podmínky získání<textarea rows="4" value={badgeDraft.conditions || ""} onChange={e => setBadgeDraft({ ...badgeDraft, conditions: e.target.value })} placeholder="Co musí uživatel splnit, aby odznak získal?"/><small>Text pro správu odznaku; skutečné automatické udělování nastavíš níže.</small></label>
        <label>Kategorie<select value={badgeDraft.category_id} onChange={e => setBadgeDraft({ ...badgeDraft, category_id: e.target.value })}><option value="">Bez kategorie</option>{categories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
        <label>Vzácnost<select value={badgeDraft.rarity} onChange={e => setBadgeDraft({ ...badgeDraft, rarity: e.target.value })}>{RARITIES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
        <label>Obrázek odznaku<input type="file" accept="image/png,image/jpeg,image/webp" disabled={imageUploading || busy} onChange={e => { uploadBadgeImage(e.target.files?.[0]); e.target.value = ""; }}/><small>{imageUploading ? "Nahrávám obrázek…" : "Vyber obrázek z počítače (PNG, JPG nebo WEBP, max. 5 MB)."}</small></label>
        {badgeDraft.image_url && <div className="badges-admin-image-preview"><img src={badgeDraft.image_url} alt="Náhled odznaku"/><button type="button" className="badges-admin-text-button" onClick={() => setBadgeDraft({ ...badgeDraft, image_url: "" })}>Odebrat obrázek</button></div>}
        <label>Maximální počet držitelů<input type="number" min="1" value={badgeDraft.max_awards} onChange={e => setBadgeDraft({ ...badgeDraft, max_awards: e.target.value })} placeholder="Bez limitu"/></label>
        <div className="badges-admin-two"><label>Dostupné od<input type="datetime-local" value={badgeDraft.starts_at} onChange={e => setBadgeDraft({ ...badgeDraft, starts_at: e.target.value })}/></label><label>Dostupné do<input type="datetime-local" value={badgeDraft.ends_at} onChange={e => setBadgeDraft({ ...badgeDraft, ends_at: e.target.value })}/></label></div>
        <label className="badges-admin-check"><input type="checkbox" checked={!!badgeDraft.is_hidden} onChange={e => setBadgeDraft({ ...badgeDraft, is_hidden: e.target.checked })}/> Tajný odznak (nezobrazuje se před získáním)</label>
        <label className="badges-admin-check"><input type="checkbox" checked={!!badgeDraft.is_active} onChange={e => setBadgeDraft({ ...badgeDraft, is_active: e.target.checked })}/> Aktivní odznak</label>
        <section className="badges-admin-automation badges-rule-builder">
          <h4>Automatické udělování</h4>
          <p>Slož pravidla z jedné nebo více aktivit. Podmínky lze kombinovat.</p>
          <label>Vyhodnocení podmínek
            <select value={ruleDraft.logic} onChange={e=>setRuleDraft(v=>({...v,logic:e.target.value}))}>
              <option value="all">A ZÁROVEŇ – musí platit všechny</option>
              <option value="any">NEBO – stačí jedna</option>
            </select>
          </label>
          {ruleDraft.conditions.map((condition,index)=><div className="badges-rule-card" key={index}>
            <div className="badges-rule-card-head"><strong>Podmínka {index+1}</strong><button type="button" className="badges-admin-text-button" onClick={()=>setRuleDraft(v=>({...v,conditions:v.conditions.filter((_,i)=>i!==index)}))}>Odebrat</button></div>
            <label>Aktivita
              <select value={condition.event} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,event:e.target.value,subject_key:"",filters:{},time:{}}:c)}))}>
                {AUTOMATION_EVENTS.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <div className="badges-admin-two">
              <label>Co počítat<select value={condition.metric} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,metric:e.target.value}:c)}))}>{METRICS.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
              <label>Požadovaný počet<input type="number" min="1" value={condition.threshold} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,threshold:e.target.value}:c)}))}/></label>
            </div>
            {(condition.metric==="distinct_subjects" || condition.metric==="max_distinct_subjects_per_day") && condition.event==="chapter_read" && <label>Různé položky počítat podle
              <select value={condition.distinct_field||""} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,distinct_field:e.target.value}:c)}))}>
                <option value="">ID kapitoly (výchozí)</option>
                <option value="book_id">ID knihy</option>
              </select>
            </label>}
            <label>Konkrétní položka / ID (nepovinné)
              <input value={condition.subject_key||""} placeholder="Např. ID skladby, videa nebo kapitoly" onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,subject_key:e.target.value}:c)}))}/>
            </label>
            <div className="badges-admin-two">
              <label>Čas od (nepovinné)<input type="time" value={condition.time?.time_from||""} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,time:{...c.time,time_from:e.target.value}}:c)}))}/></label>
              <label>Čas do (nepovinné)<input type="time" value={condition.time?.time_to||""} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,time:{...c.time,time_to:e.target.value}}:c)}))}/></label>
            </div>
            <label>Omezení na posledních X dní (nepovinné)<input type="number" min="1" placeholder="Bez omezení" value={condition.time?.last_days||""} onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>i===index?{...c,time:{...c.time,last_days:e.target.value?Number(e.target.value):undefined}}:c)}))}/></label>
            <label>Textová podmínka (nepovinné)
              <input value={condition.filters?.text?.value||""} placeholder="Např. Alex – pro komentář" onChange={e=>setRuleDraft(v=>({...v,conditions:v.conditions.map((c,i)=>{if(i!==index)return c;const filters={...c.filters};if(e.target.value)filters.text={op:"word",value:e.target.value};else delete filters.text;return {...c,filters};})}))}/>
            </label>
            <small>Konkrétní ID se porovnává se subject_key události. Text se vyhodnocuje z pole text v datech události. Událost musí být zároveň zaznamenávána příslušnou částí webu.</small>
          </div>)}
          <button type="button" className="badges-rule-add" onClick={()=>setRuleDraft(v=>({...v,conditions:[...v.conditions,newCondition()]}))}>＋ Přidat podmínku</button>
          {!ruleDraft.conditions.length&&<small>Bez podmínek se odznak automaticky neuděluje. Prozatím ho můžeš udělit ručně.</small>}
          <div className="badges-admin-automation-preview">{ruleDraft.conditions.length?`Nastaveno ${ruleDraft.conditions.length} podmínek. Vyhodnocení: ${ruleDraft.logic==="all"?"všechny musí platit":"stačí jedna"}.`:"Automatické udělování je vypnuté."}</div>
        </section>
        <button className="badges-admin-primary submit" disabled={busy}>{busy ? "Ukládám…" : editingBadge ? "Uložit změny" : "Vytvořit odznak"}</button>
      </form>
    </div> : <div className="badges-admin-category-layout"><section className="badges-admin-list"><div className="badges-admin-section-head"><div><h3>Kategorie odznaků</h3><p>Pořadí určuje jejich zobrazení v katalogu.</p></div></div>{categories.map(category => { const categoryBadges = badges.filter(badge => Number(badge.category_id) === Number(category.id)); const expanded = openCategoryId === `manage-${category.id}`; return <section className="badges-admin-accordion badges-admin-category-accordion" key={category.id}><div className="badges-admin-category-row"><button type="button" className={`badges-admin-accordion-trigger ${expanded ? "open" : ""}`} onClick={() => setOpenCategoryId(expanded ? null : `manage-${category.id}`)} aria-expanded={expanded}><span><strong>{category.title}</strong><small>{categoryBadges.length} odznaků · {categoryBadges.filter(b => b.is_active).length} aktivních · pořadí {category.sort_order}</small></span><span className="badges-admin-accordion-chevron">{expanded ? "−" : "+"}</span></button><div className="badges-admin-item-actions"><button onClick={() => editCategory(category)}>Upravit</button><button className="danger" disabled={busy || categoryBadges.length > 0} onClick={() => deleteCategory(category)}>Smazat</button></div></div>{expanded && <div className="badges-admin-items">{categoryBadges.length ? categoryBadges.map(badge => <article className={`badges-admin-item ${!badge.is_active ? "inactive" : ""}`} key={badge.badge_key}><div className="badges-admin-thumb">{badge.image_url ? <img src={badge.image_url} alt=""/> : <span>Bez obrázku</span>}</div><div className="badges-admin-item-copy"><strong>{badge.title}</strong><small>{RARITIES.find(r => r.value === badge.rarity)?.label || badge.rarity}{!badge.is_active ? " · Deaktivovaný" : ""}</small><p>{badge.description}</p></div><div className="badges-admin-item-actions"><button onClick={() => { editBadge(badge); setView("badges"); }}>Upravit</button>{badge.is_active && <button className="danger" disabled={busy} onClick={() => deactivateBadge(badge)}>Deaktivovat</button>}<button className="danger" disabled={busy} onClick={() => permanentlyDeleteBadge(badge)}>Smazat</button></div></article>) : <p className="badges-admin-empty">V této kategorii zatím nejsou žádné odznaky.</p>}</div>}</section>; })}</section>
      <form className="badges-admin-form" onSubmit={saveCategory}><div className="badges-admin-section-head"><div><h3>{editingCategory ? "Upravit kategorii" : "Nová kategorie"}</h3><p>Názvy kategorií se zobrazí uživatelům.</p></div>{editingCategory && <button type="button" className="badges-admin-text-button" onClick={() => {setEditingCategory(null);setCategoryDraft(EMPTY_CATEGORY);}}>Zrušit</button>}</div><label>Interní klíč<input required value={categoryDraft.category_key} disabled={!!editingCategory} onChange={e => setCategoryDraft({ ...categoryDraft, category_key: e.target.value })} placeholder="napr-knihy"/></label><label>Název<input required value={categoryDraft.title} onChange={e => setCategoryDraft({ ...categoryDraft, title: e.target.value })}/></label><label>Popis<textarea rows="3" value={categoryDraft.description} onChange={e => setCategoryDraft({ ...categoryDraft, description: e.target.value })}/></label><label>Pořadí<input type="number" value={categoryDraft.sort_order} onChange={e => setCategoryDraft({ ...categoryDraft, sort_order: e.target.value })}/></label>{editingCategory && <label className="badges-admin-completion-toggle"><input type="checkbox" checked={!!categoryDraft.is_completed} onChange={e => setCategoryDraft({ ...categoryDraft, is_completed: e.target.checked })}/><span><strong>Série je dokončená</strong><small>Po zapnutí se bude počítat dokončení této kategorie do Síně slávy. Rozpracované kategorie se nevyhodnocují.</small></span></label>}<button className="badges-admin-primary submit" disabled={busy}>{busy ? "Ukládám…" : editingCategory ? "Uložit kategorii" : "Vytvořit kategorii"}</button></form></div>}
  </div>;
}
