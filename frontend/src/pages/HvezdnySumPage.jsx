import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import RichTextEditor from "../components/RichTextEditor";
import CommentPanel from "../components/CommentPanel";
import VideoPlayer from "../components/VideoPlayer";
import DragonflyLoader from "../components/DragonflyLoader";
import nightBackground from "../assets/images/night.webp";
import dayBackground from "../assets/images/day.webp";
import "./HvezdnySumPage.css";

const THEME_STORAGE_KEY = "iu-hvezdny-sum-theme";
const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "http://localhost:5000/api"
  : "https://ineveryunivers-books-api.onrender.com/api";
const authToken = () => sessionStorage.getItem("userToken") || "";
const plainText = (html = "") => String(html).replace(/<img[^>]*data-iu-emoji=["'](\d+)["'][^>]*>/gi, " :iu_$1: ").replace(/<img[^>]*\/emoji\/(\d+)\.webp[^>]*>/gi, " :iu_$1: ").replace(/<\/(p|div|li|h[1-6])>/gi, "\n").replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim();

function safeThreadHtml(html = "") {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div>${String(html)}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  const allowed = new Set(["P","DIV","BR","STRONG","B","EM","I","U","UL","OL","LI","H2","H3","BLOCKQUOTE","SPAN","A","IMG"]);
  const clean = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || "");
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    if (node.tagName === "IMG") {
      const id = node.getAttribute("data-iu-emoji") || node.getAttribute("src")?.match(/\/emoji\/(\d+)\.webp$/)?.[1];
      if (!id || !/^\d+$/.test(id)) return document.createDocumentFragment();
      const img = document.createElement("img");
      img.src = `/emoji/${id}.webp`; img.alt = `:iu_${id}:`; img.className = "hs-inline-emoji"; img.draggable = false;
      return img;
    }
    const tag = node.tagName;
    if (!allowed.has(tag)) {
      const fragment = document.createDocumentFragment();
      Array.from(node.childNodes).forEach((child) => fragment.appendChild(clean(child)));
      return fragment;
    }
    const el = document.createElement(tag.toLowerCase());
    if (["DIV", "P", "BLOCKQUOTE", "SPAN"].includes(tag)) {
      const className = node.getAttribute("class") || "";
      if (className && /^[a-zA-Z0-9 _-]{1,180}$/.test(className)) el.className = className;
      // Preserve the editor's decorative note/callout panels without allowing
      // arbitrary CSS, URLs, positioning, or scriptable style values.
      const rawStyle = node.getAttribute("style") || "";
      const allowedStyles = new Set(["background", "background-color", "border", "border-left", "border-color", "border-radius", "padding", "padding-left", "padding-right", "padding-top", "padding-bottom", "margin", "margin-top", "margin-bottom", "color", "box-shadow", "font-style", "font-weight", "text-align", "font-family", "font-size", "text-shadow", "min-height", "display", "align-items", "line-height"]);
      const safeDeclarations = rawStyle.split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
        const colon = part.indexOf(":");
        if (colon < 1) return "";
        const property = part.slice(0, colon).trim().toLowerCase();
        const value = part.slice(colon + 1).trim();
        if (!allowedStyles.has(property) || /url\s*\(|expression|javascript:|position|z-index/i.test(value)) return "";
        return `${property}: ${value}`;
      }).filter(Boolean);
      if (safeDeclarations.length) el.setAttribute("style", safeDeclarations.join("; "));
    }
    if (tag === "A") {
      const href = node.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href)) { el.href = href; el.rel = "noopener noreferrer"; el.target = "_blank"; }
    }
    Array.from(node.childNodes).forEach((child) => el.appendChild(clean(child)));
    return el;
  };
  const safe = document.createDocumentFragment();
  Array.from(root.childNodes).forEach((node) => safe.appendChild(clean(node)));
  const holder = document.createElement("div"); holder.appendChild(safe);
  return holder.innerHTML;
}

const CATEGORIES = [
  { id: "all", label: "Vše", icon: "sparkles", description: "Všechna témata z Hvězdného šumu." },
  { id: "theories", label: "Teorie a konspirace", icon: "orbit", description: "Tajemství, rozbory a fanouškovské teorie." },
  { id: "fanfiction", label: "Fanfikce", icon: "book", description: "Vlastní příběhy, pokračování a alternativní konce." },
  { id: "fanart", label: "Fanart", icon: "palette", description: "Ilustrace, kresby, koláže a další tvorba." },
  { id: "soundtrack", label: "Soundtrack", icon: "headphones", description: "Vlastní skladby, playlisty a hudba k příběhům." },
  { id: "filmoteka", label: "Filmotéka", icon: "film", description: "Videa, fan editace, trailery a filmové inspirace." },
  { id: "free", label: "Volná témata", icon: "messages", description: "Všechno ostatní, co chcete sdílet." },
];

function getAutomaticTheme(date = new Date()) {
  const hour = date.getHours();
  return hour >= 5 && hour < 17 ? "day" : "night";
}

function getNextThemeBoundary(date = new Date()) {
  const next = new Date(date);
  const hour = date.getHours();
  if (hour >= 5 && hour < 17) {
    next.setHours(17, 0, 0, 0);
  } else {
    next.setHours(5, 0, 0, 0);
    if (hour >= 17) next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

function readThemePreference() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "null");
    if (saved?.mode && ["day", "night"].includes(saved.mode) && Number(saved.expiresAt) > Date.now()) {
      return saved;
    }
  } catch {
    // Ignore damaged or unavailable local storage and use the automatic mode.
  }
  return { mode: "auto", expiresAt: 0 };
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></>,
    orbit: <><circle cx="12" cy="12" r="2.3"/><ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-32 12 12)"/><path d="m18.7 5.8.1.1"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z"/><path d="M4 6v14a2 2 0 0 1 2-2h14M8 7h8M8 11h7"/></>,
    palette: <><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.7 1.7 0 0 1 1.2-2.9H18a3 3 0 0 0 3-3c0-4.8-4-8.7-9-8.7Z"/><circle cx="7.5" cy="11" r=".8"/><circle cx="10" cy="7.5" r=".8"/><circle cx="15" cy="8" r=".8"/></>,
    headphones: <><path d="M3 13v-1a9 9 0 0 1 18 0v1"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/><path d="M21 18a4 4 0 0 1-4 4h-2"/></>,
    film: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></>,
    messages: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5a2.5 2.5 0 0 1-1-2V5.5Z"/><path d="M8 8h8M8 12h5"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2Z"/>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chat: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.5a2.5 2.5 0 0 1-1-2v-8Z"/></>,
    upload: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return <svg {...common}>{paths[name] || paths.sparkles}</svg>;
}

function ThemeSwitch({ preference, onSelect, theme }) {
  return (
    <div className="hs-theme-switch" role="group" aria-label="Vzhled Hvězdného šumu">
      <button type="button" className={preference.mode === "auto" ? "is-active" : ""} onClick={() => onSelect("auto")} title="Automaticky podle místního času" aria-label="Automatický režim">
        <span className="hs-auto-symbol">A</span><span className="hs-switch-label">Auto</span>
      </button>
      <button type="button" className={preference.mode === "day" ? "is-active" : ""} onClick={() => onSelect("day")} title="Zapnout denní režim" aria-label="Denní režim"><Icon name="sun" size={17}/></button>
      <button type="button" className={preference.mode === "night" ? "is-active" : ""} onClick={() => onSelect("night")} title="Zapnout noční režim" aria-label="Noční režim"><Icon name="moon" size={17}/></button>
      <span className="hs-theme-current">{theme === "day" ? "Východ slunce" : "Hvězdná obloha"}</span>
    </div>
  );
}


const CUSTOM_HS_EMOJIS = [
  ...Array.from({ length: 48 }, (_, index) => String(index + 40)),
  ...Array.from({ length: 18 }, (_, index) => String(index + 92)),
];
const HS_EMOJI_TOKEN = /:iu_(?:4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9]):/g;
function renderHsTextWithEmojis(value, prefix = "hs-emoji") {
  const text = String(value ?? "");
  const parts = text.split(HS_EMOJI_TOKEN);
  const matches = text.match(HS_EMOJI_TOKEN) || [];
  if (!matches.length) return text;
  const output = [];
  parts.forEach((part, index) => {
    if (part) output.push(part);
    if (matches[index]) {
      const id = matches[index].match(/\d+/)?.[0];
      if (id) output.push(<img key={`${prefix}-${index}`} className="hs-inline-emoji" src={`/emoji/${id}.webp`} alt={matches[index]} draggable="false"/>);
    }
  });
  return output;
}
function EmojiInput({ value, onChange, placeholder, ...props }) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef(null);
  function insert(id) {
    const token = `:iu_${id}:`;
    const el = ref.current;
    if (!el) { onChange(`${value}${token}`); setOpen(false); return; }
    const start = el.selectionStart ?? value.length, end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    onChange(next); setOpen(false);
    requestAnimationFrame(() => { el.focus(); const pos = start + token.length; el.setSelectionRange(pos, pos); });
  }
  return <span className="hs-emoji-input-wrap"><input ref={ref} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} {...props}/><button type="button" className="hs-emoji-trigger" onClick={() => setOpen(v => !v)} aria-label="Vložit vlastní emoji">☺</button>{open && <span className="hs-emoji-popover" role="group" aria-label="Vlastní emoji">{CUSTOM_HS_EMOJIS.map(id => <button type="button" key={id} title={`Emoji ${id}`} onMouseDown={event => event.preventDefault()} onClick={() => insert(id)}><img src={`/emoji/${id}.webp`} alt={`:iu_${id}:`} loading="lazy"/></button>)}</span>}</span>;
}

function CommunityChat({ mobile = false, onClose }) {
  const [draft, setDraft] = useState("");
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editingMessageDraft, setEditingMessageDraft] = useState("");
  const [messageBusy, setMessageBusy] = useState(false);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(Boolean(authToken()));

  useEffect(() => {
    let live = true;
    let timer;
    let currentLastId = 0;
    const token = authToken();
    setLoggedIn(Boolean(token));

    if (!token) {
      setLoading(false);
      setError("Pro vstup do Hvězdného chatu se přihlas.");
      return () => { live = false; };
    }

    async function loadMessages(initial = false) {
      try {
        // Načti poslední zprávy celé, aby se v živém chatu propsaly i úpravy a smazání ostatních autorů.
        const query = "";
        const response = await fetch(`${API_BASE}/community/hvezdny-sum/chat${query}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Chat se nepodařilo načíst.");
        if (!live) return;
        const incoming = Array.isArray(data.items) ? data.items : [];
        setMessages(incoming);
        if (typeof data.last_id === "number") {
          currentLastId = data.last_id;
        }
        setError("");
      } catch (e) {
        if (live) setError(e.message || "Spojení s chatem se přerušilo.");
      } finally {
        if (live) setLoading(false);
      }
    }

    loadMessages(true);
    timer = window.setInterval(() => loadMessages(false), 4000);
    return () => { live = false; if (timer) window.clearInterval(timer); };
  }, [loggedIn]);

  async function sendMessage(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    if (!authToken()) {
      setLoggedIn(false);
      setError("Pro odesílání zpráv se přihlas.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/community/hvezdny-sum/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken()}` },
        body: JSON.stringify({ body })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Zprávu se nepodařilo odeslat.");
      if (data.message) {
        setMessages((current) => [...current.filter((item) => item.id !== data.message.id), data.message].slice(-100));
      }
      setDraft("");
    } catch (e) {
      setError(e.message || "Zprávu se nepodařilo odeslat.");
    } finally {
      setSending(false);
    }
  }


  async function saveMessage(messageId) {
    const body = editingMessageDraft.trim();
    if (!body || messageBusy) return;
    setMessageBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/community/hvezdny-sum/chat/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken()}` },
        body: JSON.stringify({ body })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Zprávu se nepodařilo upravit.");
      if (data.message) setMessages(current => current.map(item => item.id === messageId ? data.message : item));
      setEditingMessageId(null); setEditingMessageDraft("");
    } catch (e) { setError(e.message || "Zprávu se nepodařilo upravit."); }
    finally { setMessageBusy(false); }
  }

  async function removeMessage(messageId) {
    if (!window.confirm("Opravdu chceš tuto zprávu smazat?") || messageBusy) return;
    setMessageBusy(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/community/hvezdny-sum/chat/${messageId}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${authToken()}` }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Zprávu se nepodařilo smazat.");
      setMessages(current => current.filter(item => item.id !== messageId));
      if (editingMessageId === messageId) { setEditingMessageId(null); setEditingMessageDraft(""); }
    } catch (e) { setError(e.message || "Zprávu se nepodařilo smazat."); }
    finally { setMessageBusy(false); }
  }

  return (
    <aside className={`hs-chat ${mobile ? "hs-chat--mobile" : ""}`} aria-label="Kosmická kavárna">
      <div className="hs-chat-heading">
        <div className="hs-chat-heading-icon"><Icon name="chat" size={20}/></div>
        <div className="hs-chat-title-wrap"><h2>Kosmická kavárna</h2><span><i/> Komunitní prostor</span></div>
        {mobile && <button className="hs-icon-button hs-chat-close" onClick={onClose} aria-label="Zavřít chat"><Icon name="close"/></button>}
      </div>
      <div className="hs-chat-messages" aria-live="polite" aria-label="Zprávy chatu">
        {loading && <div className="hs-chat-state">Načítáme zprávy pod hvězdami…</div>}
        {!loading && !messages.length && !error && (
          <div className="hs-chat-empty">
            <div className="hs-chat-orbit"><Icon name="sparkles" size={28}/></div>
            <h3>Potkejme se pod hvězdami</h3>
            <p>Buď první, kdo pošle pozdrav ostatním fanouškům.</p>
          </div>
        )}
        {messages.map((message) => (
          <article className={`hs-chat-message ${message.is_mine ? "is-mine" : ""}`} key={message.id}>
            <div className="hs-chat-avatar">
              {message.avatar_url ? <img src={message.avatar_url} alt=""/> : <span>{(message.display_name || message.username || "?").slice(0,1).toUpperCase()}</span>}
            </div>
            <div className="hs-chat-message-bubble">
              <div className="hs-chat-message-meta">
                <strong className="hs-chat-nickname">{message.display_name || message.username}</strong>
                <time dateTime={message.created_at}>{message.created_label}</time>
              </div>
              {editingMessageId === message.id ? (
                <div className="hs-chat-edit">
                  <EmojiInput value={editingMessageDraft} onChange={setEditingMessageDraft} aria-label="Upravit zprávu" maxLength={1000}/>
                  <button type="button" disabled={messageBusy || !editingMessageDraft.trim()} onClick={() => saveMessage(message.id)}>Uložit</button>
                  <button type="button" disabled={messageBusy} onClick={() => { setEditingMessageId(null); setEditingMessageDraft(""); }}>Zrušit</button>
                </div>
              ) : <p>{renderHsTextWithEmojis(message.body, `chat-${message.id}`)}</p>}
            </div>
            {message.is_mine && editingMessageId !== message.id && <div className="hs-chat-message-actions">
              <button type="button" aria-label="Upravit zprávu" title="Upravit" onClick={() => { setEditingMessageId(message.id); setEditingMessageDraft(message.body); }}>U</button>
              <button type="button" aria-label="Smazat zprávu" title="Smazat" onClick={() => removeMessage(message.id)}>S</button>
            </div>}
          </article>
        ))}
        <div className="hs-chat-bottom-spacer"/>
      </div>
      {error && <p className="hs-chat-error" role="status">{error}</p>}
      <form className="hs-chat-compose" onSubmit={sendMessage}>
        <EmojiInput value={draft} onChange={setDraft} placeholder={loggedIn ? "Napsat zprávu…" : "Nejdřív se přihlas…"} aria-label="Napsat zprávu" maxLength={1000} disabled={!loggedIn || sending}/>
        <button type="submit" disabled={!loggedIn || sending || !draft.trim()} aria-label="Odeslat zprávu"><Icon name="arrow"/></button>
      </form>
      <p className="hs-chat-note">{loggedIn ? "Zprávy se obnovují automaticky." : "Chat je dostupný přihlášeným členům komunity."}</p>
    </aside>
  );
}

function TopicComposer({ onClose, books, onPublish, initial = null }) {
  const [title, setTitle] = useState(initial?.title || "");
  const [category, setCategory] = useState(initial?.category || "theories");
  const [book, setBook] = useState(initial?.book_id ? String(initial.book_id) : "all");
  const [volume, setVolume] = useState(initial?.volume_id ? String(initial.volume_id) : "all");
  const selectedBook = books.find((item) => String(item.id) === book);
  const availableVolumes = selectedBook?.volumes || [];
  const [body, setBody] = useState(initial?.body || "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url || "");
  const [attachments, setAttachments] = useState(initial?.attachments || []);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollLoading, setPollLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  useEffect(() => {
    if (!initial?.id) return;
    let live = true;
    setPollLoading(true);
    fetch(`${API_BASE}/community/hvezdny-sum/threads/${initial.id}/poll`, { headers: { Authorization: `Bearer ${authToken()}` } })
      .then((response) => response.ok ? response.json() : { poll: null })
      .then((data) => {
        if (!live || !data.poll) return;
        setPollEnabled(true); setPollQuestion(data.poll.question); setPollOptions(data.poll.options.map((item) => item.text));
      }).catch(() => {})
      .finally(() => { if (live) setPollLoading(false); });
    return () => { live = false; };
  }, [initial?.id]);
  async function chooseImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setError("Vyber JPG, PNG, WebP nebo GIF."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Obrázek může mít maximálně 5 MB."); return; }
    setImageBusy(true); setError("");
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
        reader.readAsDataURL(file);
      });
      setImageUrl(String(dataUrl));
    } catch (e) { setError(e.message); }
    finally { setImageBusy(false); event.target.value = ""; }
  }
  async function chooseAttachments(event) {
    const files = Array.from(event.target.files || []); if (!files.length) return;
    setAttachmentBusy(true); setError("");
    try {
      const uploaded = [];
      for (const file of files) {
        if (file.size > 50 * 1024 * 1024) throw new Error(`${file.name}: maximální velikost je 50 MB.`);
        const form = new FormData(); form.append("file", file);
        const response = await fetch(`${API_BASE}/community/hvezdny-sum/upload`, { method: "POST", headers: { Authorization: `Bearer ${authToken()}` }, body: form });
        const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.message || `Soubor ${file.name} se nepodařilo nahrát.`);
        uploaded.push({ name: file.name, url: data.url, mime_type: file.type || "application/octet-stream", size: file.size });
      }
      setAttachments(current => [...current, ...uploaded]);
    } catch (e) { setError(e.message); } finally { setAttachmentBusy(false); event.target.value = ""; }
  }
  async function submit(event) {
    event.preventDefault();
    if (!authToken()) { setError("Pro založení tématu se nejdřív přihlas."); return; }
    setBusy(true); setError("");
    try {
      const poll = pollEnabled ? { question: pollQuestion, options: pollOptions } : null;
      await onPublish({ title, category, book_id: book === "all" ? null : Number(book), volume_id: volume === "all" ? null : Number(volume), body, image_url: imageUrl, attachments, poll });
      onClose();
    } catch (e) { setError(e.message || "Téma se nepodařilo uložit."); }
    finally { setBusy(false); }
  }
  return (
    <div className="hs-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="hs-topic-modal hs-topic-modal--cosmic" role="dialog" aria-modal="true" aria-labelledby="hs-topic-modal-title" onSubmit={submit}>
        <div className="hs-modal-heading"><div><span className="hs-eyebrow">{initial ? "ÚPRAVA VLÁKNA" : "NOVÉ VLÁKNO"}</span><h2 id="hs-topic-modal-title">{initial ? "Uprav své téma" : "Začni nový rozhovor"}</h2></div><button type="button" className="hs-icon-button" onClick={onClose} aria-label="Zavřít"><Icon name="close"/></button></div>
        <div className="hs-composer-layout">
          <div className="hs-composer-main">
            <label className="hs-field"><span>Název tématu</span><EmojiInput value={title} onChange={setTitle} placeholder="O čem si chceš povídat?" maxLength={140} required/></label>
            <div className="hs-modal-fields">
              <label className="hs-field"><span>Rubrika</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.filter((item) => item.id !== "all").map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
              <label className="hs-field"><span>Kniha</span><select value={book} onChange={(event) => { setBook(event.target.value); setVolume("all"); }}><option value="all">Obecné téma / všechny knihy</option>{books.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
              <label className="hs-field"><span>Svazek</span><select value={volume} onChange={(event) => setVolume(event.target.value)} disabled={book === "all" || !availableVolumes.length}><option value="all">Všechny svazky / bez výběru</option>{availableVolumes.map((item) => <option key={item.id} value={item.id}>{item.title || `Svazek ${item.number || ""}`}</option>)}</select></label>
            </div>
            <label className="hs-field"><span>Obsah příspěvku</span></label>
            <div className="hs-editor-frame"><RichTextEditor value={body} onChange={setBody} placeholder="Napiš svůj příspěvek…" minHeight={230} className="hs-topic-rich-editor" ariaLabel="Obsah nového tématu"/></div>
            <section className="hs-attachments-composer"><strong>✧ Připojit soubory k příspěvku</strong><p>Obrázky, hudba, video i dokumenty · max. 50 MB na soubor</p><label className="hs-image-picker">{attachmentBusy ? "Nahrávám soubory…" : "＋ Přidat soubory"}<input type="file" multiple onChange={chooseAttachments} disabled={attachmentBusy}/></label>{attachments.map((file, i) => <div className="hs-attachment-row" key={`${file.url}-${i}`}><span>{file.name}</span><button type="button" onClick={() => setAttachments(items => items.filter((_, n) => n !== i))}>×</button></div>)}</section>
            <section className="hs-poll-composer">
              <label className="hs-poll-toggle"><input type="checkbox" checked={pollEnabled} onChange={(event) => setPollEnabled(event.target.checked)}/> <span><strong>✧ Přidat krátkou anketu</strong><small>Členové budou moci hlasovat pro jednu možnost.</small></span></label>
              {pollEnabled && <div className="hs-poll-fields">
                <label className="hs-field"><span>Otázka ankety</span><EmojiInput value={pollQuestion} onChange={setPollQuestion} maxLength={180} placeholder="Na co se chceš zeptat?"/></label>
                {pollOptions.map((option, index) => <label className="hs-field hs-poll-option-field" key={index}><span>Možnost {index + 1}</span><EmojiInput value={option} maxLength={100} onChange={(value) => setPollOptions((current) => current.map((item, i) => i === index ? value : item))} placeholder={`Odpověď ${index + 1}`}/>{pollOptions.length > 2 && <button type="button" onClick={() => setPollOptions((current) => current.filter((_, i) => i !== index))} aria-label="Odebrat možnost">×</button>}</label>)}
                {pollOptions.length < 6 && <button type="button" className="hs-poll-add-option" onClick={() => setPollOptions((current) => [...current, ""])}>+ Přidat možnost</button>}
                <small className="hs-poll-hint">2 až 6 možností · každý může hlasovat jednou</small>
              </div>}
            </section>
          </div>
          <aside className="hs-topic-image-side">
            <span className="hs-eyebrow">OBRÁZEK TÉMATU</span>
            <div className="hs-topic-image-orbit">{imageUrl ? <img src={imageUrl} alt="Náhled obrázku tématu"/> : <DragonflyLoader size={112} className="hs-topic-dragonfly"/>}</div>
            <label className="hs-image-picker"><Icon name="upload" size={16}/>{imageBusy ? "Načítám…" : imageUrl ? "Změnit obrázek" : "Přidat obrázek"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={chooseImage} disabled={imageBusy}/></label>
            {imageUrl && <button type="button" className="hs-image-remove" onClick={() => setImageUrl("")}>Odebrat obrázek</button>}
            <small>JPG, PNG, WebP nebo GIF · max. 5 MB</small>
          </aside>
        </div>
        {error && <p className="hs-form-error" role="alert">{error}</p>}
        <div className="hs-modal-footer"><p>Téma se po zveřejnění zobrazí ostatním členům komunity.</p><button type="submit" className="hs-primary-button" disabled={busy || imageBusy || attachmentBusy || !title.trim() || !plainText(body).trim()}><Icon name="plus" size={17}/>{busy ? "Ukládám…" : initial ? "Uložit změny" : "Publikovat téma"}</button></div>
      </form>
    </div>
  );
}

function HeartButton({ thread, onToggle, compact = false }) {
  return <button type="button" className={`hs-heart-button ${thread.liked_by_me ? "is-liked" : ""} ${compact ? "is-compact" : ""}`} aria-label={thread.liked_by_me ? "Odebrat srdíčko" : "Dát srdíčko"} aria-pressed={!!thread.liked_by_me} onClick={(event) => { event.stopPropagation(); onToggle(thread); }}>
    <Icon name="heart" size={compact ? 17 : 20}/><span>{thread.heart_count || 0}</span>
  </button>;
}

function ThreadPoll({ threadId }) {
  const [poll, setPoll] = useState(null);
  const [loading, setLoading] = useState(true);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/community/hvezdny-sum/threads/${threadId}/poll`, { headers: { Authorization: `Bearer ${authToken()}` } })
      .then(async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.message || "Anketu se nepodařilo načíst."); return data; })
      .then((data) => { if (live) setPoll(data.poll); })
      .catch((e) => { if (live) setError(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [threadId]);
  async function vote(optionId, optionText) {
    setVoting(true); setError("");
    try {
      const response = await fetch(`${API_BASE}/community/hvezdny-sum/threads/${threadId}/poll/vote`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken()}` }, body: JSON.stringify({ option_id: optionId, option_text: optionText }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 409) {
          const refreshed = await fetch(`${API_BASE}/community/hvezdny-sum/threads/${threadId}/poll`, { headers: { Authorization: `Bearer ${authToken()}` } });
          const latest = await refreshed.json().catch(() => ({}));
          if (refreshed.ok && latest.poll) setPoll(latest.poll);
        }
        throw new Error(data.message || "Hlas se nepodařilo uložit.");
      }
      setPoll(data.poll);
    } catch (e) { setError(e.message); }
    finally { setVoting(false); }
  }
  if (loading || !poll) return loading ? <div className="hs-poll-loading">Načítám anketu…</div> : null;
  return <section className="hs-thread-poll" onClick={(event) => event.stopPropagation()}><div className="hs-poll-heading"><span>✧ RYCHLÁ ANKETA</span><small>{poll.total_votes} {poll.total_votes === 1 ? "hlas" : poll.total_votes >= 2 && poll.total_votes <= 4 ? "hlasy" : "hlasů"}</small></div><h3>{poll.question}</h3><div className="hs-poll-results">{poll.options.map((option) => { const percent = poll.total_votes ? Math.round(option.votes / poll.total_votes * 100) : 0; return <button type="button" key={option.id} className={`hs-poll-choice ${poll.voted ? "has-results" : ""} ${option.selected ? "is-selected" : ""}`} disabled={poll.voted || voting} onClick={(event) => { event.stopPropagation(); vote(option.id, option.text); }}><span className="hs-poll-choice-label">{option.text}</span>{poll.voted && <><span className="hs-poll-bar" style={{ width: `${percent}%` }}/><strong>{percent}% · {option.votes}</strong></>}</button>; })}</div>{poll.voted ? <small className="hs-poll-thanks">Děkujeme za hlasování. Výsledky se průběžně aktualizují.</small> : <small className="hs-poll-hint">Vyber jednu možnost. Hlasovat můžeš pouze jednou.</small>}{error && <p className="hs-form-error">{error}</p>}</section>;
}

function ThreadDetail({ thread, onClose, onEdit, onDelete, onToggleHeart }) {
  return (
    <div className="hs-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="hs-thread-detail hs-topic-modal" role="dialog" aria-modal="true" aria-labelledby="hs-thread-detail-title">
        <div className="hs-modal-heading"><div><span className="hs-eyebrow">{CATEGORIES.find((x) => x.id === thread.category)?.label || thread.category}</span><h2 id="hs-thread-detail-title">{renderHsTextWithEmojis(thread.title, `thread-title-${thread.id}`)}</h2><p>{thread.username}{thread.book_title ? ` · ${thread.book_title}` : ""}{thread.volume_title ? ` · ${thread.volume_title}` : ""}</p></div><button type="button" className="hs-icon-button" onClick={onClose} aria-label="Zavřít"><Icon name="close"/></button></div>
        {thread.image_url && <img className="hs-thread-detail-image" src={thread.image_url} alt="Obrázek tématu"/>}
        {!!thread.attachments?.length && <div className="hs-thread-attachments">{thread.attachments.map((file, i) => <div className="hs-thread-attachment" key={`${file.url}-${i}`}>{file.mime_type?.startsWith("audio/") ? <audio controls src={file.url}/> : file.mime_type?.startsWith("video/") ? <VideoPlayer src={file.url} title={file.name || "Video"}/> : <a href={file.url} target="_blank" rel="noreferrer">↗ {file.name}</a>}<small>{file.name}</small></div>)}</div>}
        <div className="hs-thread-detail-actions"><HeartButton thread={thread} onToggle={onToggleHeart}/></div>
        <div className="hs-thread-detail-body" dangerouslySetInnerHTML={{ __html: safeThreadHtml(thread.body || "") }}/>
        <ThreadPoll threadId={thread.id}/>
        {(thread.is_mine || thread.can_manage) && <div className="hs-thread-owner-actions"><button type="button" onClick={onEdit}>Upravit téma</button><button type="button" onClick={onDelete}>Smazat téma</button></div>}
        <div className="hs-thread-comments"><h3>Diskuze pod tématem</h3><CommentPanel targetType="community_thread" targetId={thread.id} theme="summer" title={thread.title} presentation="inline-thread"/></div>
      </section>
    </div>
  );
}

export default function HvezdnySumPage() {
  const [preference, setPreference] = useState(readThemePreference);
  const [clock, setClock] = useState(() => new Date());
  const [activeCategory, setActiveCategory] = useState("all");
  const [bookFilter, setBookFilter] = useState("all");
  const [volumeFilter, setVolumeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [search, setSearch] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingThread, setEditingThread] = useState(null);
  const [selectedThread, setSelectedThread] = useState(null);
  const [threads, setThreads] = useState([]);
  const [threadTotal, setThreadTotal] = useState(0);
  const [threadPage, setThreadPage] = useState(1);
  const THREADS_PER_PAGE = 6;
  const [books, setBooks] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [forumError, setForumError] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/books`).then((r) => r.ok ? r.json() : []).then(async (data) => {
      const visible = Array.isArray(data) ? data.filter((book) => book.status !== "hidden") : [];
      const withVolumes = await Promise.all(visible.map(async (book) => {
        if (!book.uses_volumes) return { ...book, volumes: [] };
        try {
          const response = await fetch(`${API_BASE}/books/${book.id}/volumes`);
          const volumes = response.ok ? await response.json() : [];
          return { ...book, volumes: Array.isArray(volumes) ? volumes.filter((volume) => volume.access_status !== "hidden") : [] };
        } catch { return { ...book, volumes: [] }; }
      }));
      if (live) setBooks(withVolumes);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    setThreadPage(1);
  }, [activeCategory, bookFilter, volumeFilter, search, sortBy]);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams();
    if (activeCategory !== "all") params.set("category", activeCategory);
    if (bookFilter !== "all") params.set("book_id", bookFilter);
    if (volumeFilter !== "all") params.set("volume_id", volumeFilter);
    if (search.trim()) params.set("search", search.trim());
    params.set("sort", sortBy);
    params.set("limit", String(THREADS_PER_PAGE));
    params.set("offset", String((threadPage - 1) * THREADS_PER_PAGE));
    setLoadingThreads(true); setForumError("");
    fetch(`${API_BASE}/community/hvezdny-sum/threads?${params.toString()}`)
      .then(async (response) => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.message || "Témata se nepodařilo načíst."); return data; })
      .then((data) => { if (live) { setThreads(data.items || []); setThreadTotal(Number(data.total || 0)); } })
      .catch((error) => { if (live) setForumError(error.message); })
      .finally(() => { if (live) setLoadingThreads(false); });
    return () => { live = false; };
  }, [activeCategory, bookFilter, volumeFilter, search, sortBy, threadPage]);

  async function toggleHeart(thread) {
    if (!authToken()) { window.alert("Pro přidání srdíčka se nejdřív přihlas."); return; }
    const response = await fetch(`${API_BASE}/community/hvezdny-sum/threads/${thread.id}/heart`, { method: "POST", headers: { Authorization: `Bearer ${authToken()}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { window.alert(data.message || "Srdíčko se nepodařilo uložit."); return; }
    const update = (item) => item.id === thread.id ? { ...item, liked_by_me: data.liked_by_me, heart_count: data.heart_count } : item;
    setThreads((current) => current.map(update));
    setSelectedThread((current) => current?.id === thread.id ? { ...current, liked_by_me: data.liked_by_me, heart_count: data.heart_count } : current);
  }

  async function publishThread(payload, threadId = null) {
    const response = await fetch(`${API_BASE}/community/hvezdny-sum/threads${threadId ? `/${threadId}` : ""}`, {
      method: threadId ? "PATCH" : "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken()}` }, body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Téma se nepodařilo uložit.");
    if (threadId) {
      const updated = data.thread || { ...payload, id: threadId };
      setThreads((current) => current.map((item) => item.id === threadId ? { ...item, ...updated } : item));
      setSelectedThread((current) => current?.id === threadId ? { ...current, ...updated } : current);
    } else {
      setThreads((current) => [data.thread, ...current]);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (preference.mode !== "auto" && preference.expiresAt <= clock.getTime()) {
      const automatic = { mode: "auto", expiresAt: 0 };
      setPreference(automatic);
      try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(automatic)); } catch { /* Storage is optional. */ }
    }
  }, [clock, preference]);

  const theme = preference.mode === "auto" ? getAutomaticTheme(clock) : preference.mode;
  const background = theme === "day" ? dayBackground : nightBackground;
  const activeCategoryData = useMemo(() => CATEGORIES.find((item) => item.id === activeCategory) || CATEGORIES[0], [activeCategory]);

  function selectTheme(mode) {
    const next = mode === "auto" ? { mode: "auto", expiresAt: 0 } : { mode, expiresAt: getNextThemeBoundary(new Date()) };
    setPreference(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }

  const formattedTime = clock.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });

  return (
    <main className={`hvezdny-sum-page hs-${theme}`}>
      <div className="hs-fixed-background" style={{ backgroundImage: `url(${background})` }} aria-hidden="true" />
      <div className="hs-atmosphere" aria-hidden="true"><i/><i/><i/><i/><i/></div>
      <div className="hs-page-shell">
        <header className="hs-topbar">
          <Link to="/community" className="hs-back-link"><span>‹</span> ZPĚT DO KOMUNITY</Link>
          <span className="hs-brand">IN EVERY UNIVERSE</span>
          <ThemeSwitch preference={preference} onSelect={selectTheme} theme={theme}/>
        </header>

        <section className="hs-hero">
          <div className="hs-hero-ornament"><span/><span/><span/></div>
          <p className="hs-hero-kicker">KOMUNITA · PROSTOR PRO FANOUŠKY</p>
          <h1>Hvězdný šum</h1>
          <p className="hs-hero-subtitle">Místo pro vaše nápady, teorie, tvorbu a nekonečné debaty.</p>
          <div className="hs-hero-meta"><span><Icon name={theme === "day" ? "sun" : "moon"} size={14}/>{theme === "day" ? "Východ slunce" : "Hvězdná obloha"}</span><b>✧</b><span>{formattedTime} místního času</span></div>
        </section>

        <div className="hs-workspace">
          <CommunityChat/>
          <section className="hs-forum" aria-label="Diskuzní prostor Hvězdného šumu">
            <nav className="hs-category-nav" aria-label="Rubriky Hvězdného šumu">
              {CATEGORIES.map((item) => <button key={item.id} type="button" className={`hs-category-pill ${activeCategory === item.id ? "is-active" : ""}`} onClick={() => setActiveCategory(item.id)} aria-pressed={activeCategory === item.id}><Icon name={item.icon} size={19}/><span>{item.label}</span></button>)}
            </nav>

            <div className="hs-forum-panel">
              <div className="hs-forum-toolbar">
                <div className="hs-section-heading"><span className="hs-heading-star">✧</span><div><h2>{activeCategoryData.label === "Vše" ? "Všechna témata" : activeCategoryData.label}</h2><p>{activeCategoryData.description}</p></div></div>
                <div className="hs-filters">
                  <label><span>Kniha</span><select value={bookFilter} onChange={(event) => { setBookFilter(event.target.value); setVolumeFilter("all"); }}><option value="all">Všechny knihy</option>{books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}</select></label>
                  <label><span>Svazek</span><select value={volumeFilter} onChange={(event) => setVolumeFilter(event.target.value)} disabled={bookFilter === "all" || !(books.find((book) => String(book.id) === bookFilter)?.volumes || []).length}><option value="all">Všechny svazky</option>{(books.find((book) => String(book.id) === bookFilter)?.volumes || []).map((volume) => <option key={volume.id} value={volume.id}>{volume.title || `Svazek ${volume.number || ""}`}</option>)}</select></label>
                  <label><span>Řadit</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="recent">Nejnovější</option><option value="oldest">Nejstarší</option><option value="alphabetical">Abecedně A–Z</option><option value="book">Podle knihy</option><option value="topic">Podle rubriky</option></select></label>
                  <label className="hs-search"><Icon name="search" size={17}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Hledat témata…" aria-label="Hledat témata"/></label>
                </div>
              </div>

              {loadingThreads ? <div className="hs-empty-state"><div className="hs-empty-orbit"><Icon name="sparkles" size={35}/></div><h3>Načítám témata…</h3></div> : forumError ? <div className="hs-empty-state"><h3>Témata se nepodařilo načíst</h3><p>{forumError}</p></div> : threads.length ? <div className="hs-thread-list">{threads.map((thread) => <article className={`hs-thread-card ${thread.is_pinned ? "is-pinned" : ""}`} key={thread.id} role="button" tabIndex={0} onClick={() => setSelectedThread(thread)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedThread(thread); }}>
                <div className="hs-thread-card-top"><span className="hs-thread-category">{CATEGORIES.find((item) => item.id === thread.category)?.label || thread.category}</span>{thread.is_pinned && <span className="hs-thread-pinned">Připnuto</span>}<time>{thread.created_at ? new Date(thread.created_at).toLocaleDateString("cs-CZ") : ""}</time><HeartButton thread={thread} onToggle={toggleHeart} compact/></div>
                <div className="hs-thread-card-content"><div><h3>{renderHsTextWithEmojis(thread.title, `thread-card-title-${thread.id}`)}</h3><div className="hs-thread-meta"><span>{thread.username}</span>{thread.book_title && <><i>·</i><span>{thread.book_title}</span></>}{thread.volume_title && <><i>·</i><span>{thread.volume_title}</span></>}</div>
                <div className="hs-thread-body hs-thread-body-rich hs-thread-preview" dangerouslySetInnerHTML={{ __html: safeThreadHtml(thread.body || "") }}/></div><div className="hs-thread-thumb">{thread.image_url ? <img src={thread.image_url} alt="" /> : <DragonflyLoader size={76} className="hs-topic-dragonfly"/>}</div></div>
              </article>)}</div> : <div className="hs-empty-state">
                <div className="hs-empty-orbit"><Icon name="sparkles" size={35}/></div>
                <span className="hs-eyebrow">NOVÝ PROSTOR PRO KOMUNITU</span>
                <h3>Vesmír čeká na vaše příběhy</h3>
                <p>Zatím tu není žádné téma. Založ první rozhovor a pozvi ostatní fanoušky do debaty.</p>
                <button type="button" className="hs-outline-button" onClick={() => setComposerOpen(true)}><Icon name="plus" size={17}/> Založit první téma</button>
              </div>}

              <div className="hs-forum-bottom">
                <div className="hs-result-note">{`Zobrazeno ${threads.length} z ${threadTotal} témat · strana ${threadPage}` }</div>
                <div className="hs-pagination"><button type="button" disabled={threadPage <= 1} onClick={() => setThreadPage(p => p - 1)}>‹ Předchozí</button><span>{threadPage} / {Math.max(1, Math.ceil(threadTotal / THREADS_PER_PAGE))}</span><button type="button" disabled={threadPage >= Math.ceil(threadTotal / THREADS_PER_PAGE)} onClick={() => setThreadPage(p => p + 1)}>Další ›</button></div><button type="button" className="hs-primary-button" onClick={() => setComposerOpen(true)}><Icon name="plus" size={18}/> Založit nové téma</button>
              </div>
            </div>


          </section>
        </div>

        <footer className="hs-footer"><span>IN EVERY UNIVERSE</span><span>✧</span><span>KAŽDÝ PŘÍBĚH MÁ SVŮJ VESMÍR</span></footer>
      </div>

      <button type="button" className="hs-mobile-chat-trigger" onClick={() => setChatOpen(true)} aria-label="Otevřít Kosmická kavárna"><Icon name="chat" size={20}/><span>Kosmická kavárna</span></button>
      {chatOpen && <div className="hs-mobile-chat-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setChatOpen(false); }}><CommunityChat mobile onClose={() => setChatOpen(false)}/></div>}
      {composerOpen && <TopicComposer books={books} onPublish={publishThread} onClose={() => setComposerOpen(false)}/>}
      {editingThread && <TopicComposer books={books} initial={editingThread} onPublish={(payload) => publishThread(payload, editingThread.id)} onClose={() => setEditingThread(null)}/>}
      {selectedThread && <ThreadDetail thread={selectedThread} onToggleHeart={toggleHeart} onClose={() => setSelectedThread(null)} onEdit={() => { setEditingThread(selectedThread); setSelectedThread(null); }} onDelete={async () => {
        if (!window.confirm("Opravdu chceš toto téma smazat?")) return;
        const response = await fetch(`${API_BASE}/community/hvezdny-sum/threads/${selectedThread.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${authToken()}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) { window.alert(data.message || "Téma se nepodařilo smazat."); return; }
        setThreads((current) => current.filter((item) => item.id !== selectedThread.id)); setSelectedThread(null);
      }}/>}
    </main>
  );
}
