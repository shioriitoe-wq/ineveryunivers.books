import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import "./CommentPanel.css";

const API_BASE =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";

const CUSTOM_EMOJIS = [
  ...Array.from({ length: 48 }, (_, index) => String(index + 40)),
  ...Array.from({ length: 18 }, (_, index) => String(index + 92)),
];
const CUSTOM_EMOJI_TOKEN = /:iu_(?:4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9]):/g;

function emojiToken(id) {
  return `:iu_${id}:`;
}

function renderTextWithEmojis(text, keyPrefix = "text") {
  const parts = String(text ?? "").split(CUSTOM_EMOJI_TOKEN);
  if (parts.length === 1) return text;
  const matches = String(text ?? "").match(CUSTOM_EMOJI_TOKEN) || [];
  const output = [];
  parts.forEach((part, index) => {
    if (part) output.push(part);
    if (matches[index]) {
      const id = matches[index].match(/\d+/)?.[0];
      if (id) output.push(
        React.createElement("img", {
          key: `${keyPrefix}-${index}`,
          className: "iu-comment-inline-emoji",
          src: `/emoji/${id}.webp`,
          alt: emojiToken(id),
          draggable: false,
        })
      );
    }
  });
  return output;
}

function editorHtmlFromStored(value = "") {
  return String(value).replace(
    CUSTOM_EMOJI_TOKEN,
    (token) => {
      const id = token.match(/\d+/)?.[0];
      return `<img class="iu-comment-inline-emoji" src="/emoji/${id}.webp" data-iu-emoji="${id}" alt="${emojiToken(id)}" contenteditable="false" draggable="false">`;
    }
  );
}

function sanitizeCommentHtml(html = "") {
  if (typeof window === "undefined") return html;
  const parsed = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = parsed.body.firstElementChild;
  const allowed = new Set(["STRONG", "B", "EM", "I", "BR", "SPAN", "DIV", "P", "FONT"]);
  const clean = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName;
    if (tag === "IMG") {
      const id = node.getAttribute("data-iu-emoji")
        || node.getAttribute("src")?.match(/\/emoji\/(4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9])\.webp$/)?.[1];
      return id && CUSTOM_EMOJIS.includes(String(id)) ? emojiToken(id) : "";
    }
    const children = Array.from(node.childNodes).map(clean).join("");
    if (!allowed.has(tag)) return children;
    if (tag === "SPAN") {
      const color = node.style.color || node.getAttribute("color") || "";
      const safeColor = color.match(/^#[0-9a-f]{3,8}$/i)?.[0]
        || color.match(/^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i)?.[0];
      const fontWeight = node.style.fontWeight || "";
      const safeWeight = /^(normal|bold|[6-9]00)$/i.test(fontWeight) ? fontWeight : "";
      const fontStyle = node.style.fontStyle || "";
      const safeFontStyle = /^(normal|italic|oblique)$/i.test(fontStyle) ? fontStyle : "";
      const styles = [
        safeColor ? `color:${safeColor}` : "",
        safeWeight ? `font-weight:${safeWeight}` : "",
        safeFontStyle ? `font-style:${safeFontStyle}` : "",
      ].filter(Boolean).join(";");
      return styles ? `<span style="${styles}">${children}</span>` : children;
    }
    if (tag === "BR") return "<br>";
    const safeTag = tag === "B" ? "strong" : tag === "I" ? "em" : tag.toLowerCase();
    return `<${safeTag}>${children}</${safeTag}>`;
  };
  return Array.from(root.childNodes).map(clean).join("").slice(0, 12000);
}

function convertLegacyColorTags(value = "") {
  // Backward compatibility for comments created by the earlier toolbar.
  return value.replace(
    /\[color=(#[0-9a-f]{3,8})\]([\s\S]*?)\[\/color\]/gi,
    (_match, color, text) => `<span style="color:${color}">${text}</span>`
  );
}

function renderLegacyText(value = "") {
  // Render older plain-text formatting safely instead of exposing its markup.
  // Escape user text first, then translate only the small legacy syntax we support.
  const source = String(value ?? "");
  const escaped = source
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const converted = escaped
    .replace(/\[color=(#[0-9a-f]{3,8})\]([\s\S]*?)\[\/color\]/gi,
      (_match, color, text) => `<span style="color:${color}">${text}</span>`)
    .replace(/\*\*([\s\S]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/\r?\n/g, "<br>")
    // Remove orphaned legacy color markers from malformed older comments.
    .replace(/\[\/?color(?:=[^\]]+)?\]/gi, "");

  return converted === escaped ? renderTextWithEmojis(source, "plain-emoji") : renderSafeHtml(converted);
}

function renderSafeHtml(html = "") {
  const legacyConverted = convertLegacyColorTags(html);
  if (typeof window === "undefined" || !legacyConverted.includes("<")) {
    return renderLegacyText(legacyConverted);
  }
  const parsed = new DOMParser().parseFromString(
    `<div>${sanitizeCommentHtml(legacyConverted)}</div>`,
    "text/html"
  );
  const convert = (node, index) => {
    if (node.nodeType === Node.TEXT_NODE) return renderTextWithEmojis(node.textContent, `comment-${index}`);
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const props = { key: index };
    if (node.tagName === "SPAN" || node.tagName === "FONT") {
      const color = node.style.color || node.getAttribute("color") || "";
      const style = {};
      if (/^#[0-9a-f]{3,8}$/i.test(color) || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(color)) {
        style.color = color;
        // Theme rules set -webkit-text-fill-color on the comment body.
        // Set it on the colored span too, otherwise the inherited theme fill wins.
        style.WebkitTextFillColor = color;
      }
      const weight = node.style.fontWeight || "";
      if (/^(normal|bold|[6-9]00)$/i.test(weight)) style.fontWeight = weight;
      const fontStyle = node.style.fontStyle || "";
      if (/^(normal|italic|oblique)$/i.test(fontStyle)) style.fontStyle = fontStyle;
      if (Object.keys(style).length) props.style = style;
    }
    const tag = ["STRONG", "EM", "BR", "SPAN", "DIV", "P"].includes(node.tagName)
      ? node.tagName.toLowerCase()
      : "span";
    return React.createElement(tag, props, ...Array.from(node.childNodes).map(convert));
  };
  return Array.from(parsed.body.firstElementChild.childNodes).map(convert);
}

function CommentEditor({ value, onChange, placeholder, maxLength = 3000, submitLabel, submitting = false, onSubmit, count = true }) {
  const editorRef = useRef(null);
  const savedRangeRef = useRef(null);
  const lastEmittedRef = useRef(value);
  const initializedRef = useRef(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [color, setColor] = useState("#ffd75e");
  const [textLength, setTextLength] = useState(0);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || (initializedRef.current && value === lastEmittedRef.current)) return;
    editor.innerHTML = editorHtmlFromStored(sanitizeCommentHtml(value || ""));
    lastEmittedRef.current = value || "";
    initializedRef.current = true;
    setTextLength(editor.innerText.length);
  }, [value]);

  const saveSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return null;

    let range = savedRangeRef.current;
    if (range && editor.contains(range.commonAncestorContainer)) {
      try {
        selection.removeAllRanges();
        selection.addRange(range);
        return selection.getRangeAt(0);
      } catch {
        savedRangeRef.current = null;
      }
    }

    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    savedRangeRef.current = range.cloneRange();
    return range;
  };

  const emitEditorValue = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const plain = editor.innerText || "";
    if (plain.length > maxLength) {
      editor.innerText = plain.slice(0, maxLength);
    }
    const clean = sanitizeCommentHtml(editor.innerHTML);
    lastEmittedRef.current = clean;
    onChange(clean);
    setTextLength((editor.innerText || "").length);
    saveSelection();
  };

  const format = (command, commandValue = null) => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = restoreSelection();
    if (!range || !editor.contains(range.commonAncestorContainer)) return;

    // Bold and italic use DOM ranges so the selection survives toolbar clicks.
    if (command === "bold" || command === "italic") {
      const selection = window.getSelection();
      const startNode = range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement;
      const styledNode = startNode?.closest?.("strong, b, em, i, span") || startNode;
      const computed = styledNode ? window.getComputedStyle(styledNode) : null;
      const isActive = command === "bold"
        ? Boolean(computed && (computed.fontWeight === "bold" || Number(computed.fontWeight) >= 600))
        : Boolean(computed && computed.fontStyle !== "normal");

      const wrapper = document.createElement(
        command === "bold" ? (isActive ? "span" : "strong") : (isActive ? "span" : "em")
      );
      if (isActive) {
        if (command === "bold") wrapper.style.fontWeight = "normal";
        else wrapper.style.fontStyle = "normal";
      }

      if (range.collapsed) {
        // Insert a zero-width anchor carrying the selected typing style.
        const marker = document.createTextNode("\u200B");
        wrapper.appendChild(marker);
        range.insertNode(wrapper);
        const next = document.createRange();
        next.setStart(marker, 1);
        next.collapse(true);
        selection.removeAllRanges();
        selection.addRange(next);
        savedRangeRef.current = next.cloneRange();
        emitEditorValue();
        return;
      }

      const fragment = range.extractContents();
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
      const next = document.createRange();
      next.selectNodeContents(wrapper);
      selection.removeAllRanges();
      selection.addRange(next);
      savedRangeRef.current = next.cloneRange();
      emitEditorValue();
      return;
    }

    // Wrap the selected text in a real colored span. Avoid execCommand("foreColor"),
    // which may create legacy FONT markup that the comment sanitizer strips.
    if (command === "foreColor") {
      const safeColor = String(commandValue || "");
      if (!/^#[0-9a-f]{6}$/i.test(safeColor)) return;
      const selection = window.getSelection();
      const wrapper = document.createElement("span");
      wrapper.style.color = safeColor;

      if (range.collapsed) {
        const marker = document.createTextNode("\u200B");
        wrapper.appendChild(marker);
        range.insertNode(wrapper);
        const next = document.createRange();
        next.setStart(marker, 1);
        next.collapse(true);
        selection.removeAllRanges();
        selection.addRange(next);
        savedRangeRef.current = next.cloneRange();
      } else {
        wrapper.appendChild(range.extractContents());
        range.insertNode(wrapper);
        const next = document.createRange();
        next.selectNodeContents(wrapper);
        selection.removeAllRanges();
        selection.addRange(next);
        savedRangeRef.current = next.cloneRange();
      }
      emitEditorValue();
    }
  };

  const addEmoji = (id) => {
    restoreSelection();
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;

    const image = document.createElement("img");
    image.className = "iu-comment-inline-emoji";
    image.src = `/emoji/${id}.webp`;
    image.alt = emojiToken(id);
    image.dataset.iuEmoji = id;
    image.contentEditable = "false";
    image.draggable = false;

    range.deleteContents();
    range.insertNode(image);
    const spacer = document.createTextNode("\u00a0");
    image.after(spacer);
    range.setStartAfter(spacer);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    emitEditorValue();
    setEmojiOpen(false);
  };

  const hasText = (value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;

  return (
    <form className="iu-comment-editor" onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}>
      <div className="iu-comment-toolbar" aria-label="Formátování komentáře">
        <button type="button" title="Tučně" aria-label="Tučně"
          onMouseDown={(event) => { saveSelection(); event.preventDefault(); }}
          onClick={() => format("bold")}><strong>B</strong></button>
        <button type="button" title="Kurzíva" aria-label="Kurzíva"
          onMouseDown={(event) => { saveSelection(); event.preventDefault(); }}
          onClick={() => format("italic")}><em>I</em></button>
        <label className="iu-comment-color-control" title="Barva textu" aria-label="Barva textu">
          <span>A</span>
          <input type="color" value={color}
            onMouseDown={saveSelection}
            onChange={(event) => { setColor(event.target.value); format("foreColor", event.target.value); }} />
        </label>
        <div className="iu-comment-editor-emoji-wrap">
          <button type="button" title="Vložit emoji" aria-label="Vložit emoji"
            onMouseDown={(event) => { saveSelection(); event.preventDefault(); }}
            onClick={() => setEmojiOpen((open) => !open)}>☺</button>
          {emojiOpen && <div className="iu-comment-editor-emoji" aria-label="Vlastní emoji">
            {CUSTOM_EMOJIS.map((id) => <button type="button" key={id}
              title={`Emoji ${id}`}
              onMouseDown={(event) => { saveSelection(); event.preventDefault(); }}
              onClick={() => addEmoji(id)}>
              <img src={`/emoji/${id}.webp`} alt={emojiToken(id)} />
            </button>)}
          </div>}
        </div>
      </div>
      <div
        ref={editorRef}
        className="iu-comment-richtext"
        contentEditable
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        suppressContentEditableWarning
        onInput={emitEditorValue}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={saveSelection}
      />
      <div className="iu-comment-composer-footer">
        {count ? <small>{textLength}/{maxLength}</small> : <span />}
        <button type="submit" disabled={!hasText || submitting}>
          {submitting ? "Odesílám…" : submitLabel} <span aria-hidden="true">↗</span>
        </button>
      </div>
    </form>
  );
}

async function apiRequest(path, token, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Komentáře se nepodařilo načíst.");
  return data;
}

function displayName(comment) {
  return comment.display_name || comment.username || "Člen";
}

function commentAuthorId(comment) {
  return comment.user_id
    ?? comment.author_id
    ?? comment.member_id
    ?? comment.userId
    ?? comment.authorId
    ?? comment.user?.id
    ?? comment.author?.id
    ?? comment.member?.id
    ?? null;
}

function Avatar({ comment }) {
  const name = displayName(comment);
  return comment.avatar_url ? (
    <img className="iu-comment-avatar" src={comment.avatar_url} alt={`Avatar ${name}`} />
  ) : (
    <span className="iu-comment-avatar iu-comment-avatar-fallback" aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

export default function CommentPanel({ targetType = "chapter", targetId, theme = "summer", title = "", presentation = "drawer", triggerContent = null, triggerClassName = "", drawerClassName = "" }) {
  const [token] = useState(() => sessionStorage.getItem("userToken") || "");
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [reactionPickerFor, setReactionPickerFor] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const loadedEndpointRef = useRef(null);
  const loadingEndpointRef = useRef(null);

  const endpoint = useMemo(() => {
    if (targetType === "books_home") return "/comments/books-home";
    if (targetType === "soundtrack_home") return "/comments/soundtrack-home";
    if (targetType === "videos_home") return "/comments/videos-home";
    if (targetType === "newsletter_article" && Number.isInteger(Number(targetId)) && Number(targetId) > 0) {
      return `/comments/newsletter-article/${Number(targetId)}`;
    }
    if (!Number.isInteger(Number(targetId)) || Number(targetId) <= 0) return "";
    if (targetType === "community_thread") return `/comments/community-thread/${Number(targetId)}`;
    if (targetType === "calendar_event") return `/comments/calendar-event/${Number(targetId)}`;
    if (targetType === "chapter") return `/comments/chapter/${Number(targetId)}`;
    if (targetType === "book") return `/comments/book/${Number(targetId)}`;
    if (targetType === "track") return `/comments/track/${Number(targetId)}`;
    if (targetType === "video") return `/comments/video/${Number(targetId)}`;
    if (targetType === "character") return `/comments/character/${Number(targetId)}`;
    if (targetType === "vespera_character") return `/comments/vespera-character/${Number(targetId)}`;
    if (targetType === "aeil_map") return "/comments/aeil-map";
    if (targetType === "aeil_dictionary") return "/comments/aeil-dictionary";
    if (targetType === "aeil_races") return "/comments/aeil-races";
    return "";
  }, [targetType, targetId]);

  const loadComments = useCallback(async ({ silent = false, force = false } = {}) => {
    if (!token || !endpoint || loadingEndpointRef.current === endpoint) return;
    if (!force && loadedEndpointRef.current === endpoint) return;
    loadingEndpointRef.current = endpoint;
    if (!silent && comments.length === 0) setLoading(true);
    setError("");
    try {
      const data = await apiRequest(endpoint, token);
      setComments(Array.isArray(data.comments) ? data.comments : []);
      loadedEndpointRef.current = endpoint;
    } catch (err) {
      loadedEndpointRef.current = null;
      setError(err.message || "Komentáře se nepodařilo načíst.");
    } finally {
      if (loadingEndpointRef.current === endpoint) loadingEndpointRef.current = null;
      setLoading(false);
    }
  }, [endpoint, token]);

  useEffect(() => {
    setComments([]);
    setDraft("");
    setReplyDraft("");
    setReplyingTo(null);
    loadedEndpointRef.current = null;
    loadComments({ force: true });
  }, [endpoint, loadComments]);

  useEffect(() => {
    if (presentation !== "inline-thread" || !endpoint || !token) return undefined;
    const timer = window.setInterval(() => loadComments({ silent: true, force: true }), 12000);
    return () => window.clearInterval(timer);
  }, [presentation, endpoint, token, loadComments]);

  const groupedComments = useMemo(() => {
    const roots = comments.filter((item) => item.parent_id === null);
    return roots.map((root) => ({
      ...root,
      replies: comments.filter((item) => Number(item.parent_id) === Number(root.id)),
    }));
  }, [comments]);

  async function submitComment(parentId = null) {
    const body = (parentId === null ? draft : replyDraft).trim();
    if (!body || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await apiRequest(endpoint, token, {
        method: "POST",
        body: JSON.stringify({ body, parent_id: parentId }),
      });
      if (parentId === null) setDraft("");
      else {
        setReplyDraft("");
        setReplyingTo(null);
      }
      await loadComments({ silent: true, force: true });
    } catch (err) {
      setError(err.message || "Komentář se nepodařilo odeslat.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleReaction(commentId, emoji) {
    try {
      await apiRequest(`/comments/${commentId}/reactions`, token, {
        method: "POST",
        body: JSON.stringify({ emoji }),
      });
      await loadComments({ silent: true, force: true });
      setReactionPickerFor(null);
    } catch (err) {
      setError(err.message || "Reakci se nepodařilo uložit.");
    }
  }

  async function saveEdit(commentId) {
    if (!editDraft.trim()) return;
    try {
      await apiRequest(`/comments/${commentId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ body: editDraft.trim() }),
      });
      setEditingId(null);
      setEditDraft("");
      await loadComments({ silent: true, force: true });
    } catch (err) {
      setError(err.message || "Komentář se nepodařilo upravit.");
    }
  }

  async function deleteComment(commentId) {
    if (!window.confirm("Opravdu chceš tento komentář odstranit?")) return;
    try {
      await apiRequest(`/comments/${commentId}`, token, { method: "DELETE" });
      await loadComments({ silent: true, force: true });
    } catch (err) {
      setError(err.message || "Komentář se nepodařilo odstranit.");
    }
  }

  function renderReactionEmoji(value) {
    const match = String(value ?? "").match(/^:iu_(4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9]):$/);
    if (match) {
      return <img className="iu-comment-reaction-emoji" src={`/emoji/${match[1]}.webp`} alt={value} />;
    }
    return value;
  }

  function renderComment(comment, isReply = false) {
    const canEdit = !comment.is_deleted && (comment.is_mine || comment.can_manage);
    return (
      <article className={`iu-comment ${isReply ? "iu-comment-reply" : ""} ${comment.is_mine ? "is-mine" : "is-other"}`} key={comment.id}>
        <Avatar comment={comment} />
        <div className="iu-comment-main">
          <div className="iu-comment-meta">
            {commentAuthorId(comment) != null ? (
              <Link
                className="iu-comment-author-link"
                to={`/community/fans?userId=${encodeURIComponent(commentAuthorId(comment))}`}
                title={`Zobrazit profil uživatele ${displayName(comment)}`}
              >
                {displayName(comment)}
              </Link>
            ) : (
              <strong>{displayName(comment)}</strong>
            )}
            <time dateTime={comment.created_at}>{formatDate(comment.created_at)}</time>
            {comment.updated_at && comment.updated_at !== comment.created_at && <span className="iu-comment-edited">upraveno</span>}
          </div>
          {editingId === comment.id ? (
            <div className="iu-comment-editbox">
              <CommentEditor value={editDraft} onChange={setEditDraft} placeholder="Uprav komentář…" submitLabel="Uložit" submitting={false} onSubmit={() => saveEdit(comment.id)} count={false} />
              <div><button type="button" onClick={() => setEditingId(null)}>Zrušit úpravy</button></div>
            </div>
          ) : (
            <div className="iu-comment-body">{renderSafeHtml(comment.body)}</div>
          )}
          {!comment.is_deleted && <div className="iu-comment-actions">
            {(comment.reactions || []).map((reaction) => (
              <button
                type="button"
                key={reaction.emoji}
                className={`iu-comment-reaction ${reaction.reacted_by_me ? "is-active" : ""}`}
                onClick={() => toggleReaction(comment.id, reaction.emoji)}
                aria-label={`${reaction.emoji}, ${reaction.count} reakcí`}
              >{renderReactionEmoji(reaction.emoji)} <span>{reaction.count}</span></button>
            ))}
            <button type="button" className="iu-comment-action-link" onClick={() => { setReactionPickerFor(reactionPickerFor === comment.id ? null : comment.id); setReplyingTo(null); }}>＋ reakce</button>
            {!isReply && <button type="button" className="iu-comment-action-link" onClick={() => { setReplyingTo(replyingTo === comment.id ? null : comment.id); setReactionPickerFor(null); }}>Odpovědět</button>}
            {canEdit && <button type="button" className="iu-comment-action-link" onClick={() => { setEditingId(comment.id); setEditDraft(comment.body); }}>Upravit</button>}
            {canEdit && <button type="button" className="iu-comment-action-link iu-comment-delete" onClick={() => deleteComment(comment.id)}>Smazat</button>}
          </div>}
          {!comment.is_deleted && reactionPickerFor === comment.id && (
            <div className="iu-comment-emoji-picker" aria-label="Vyber reakci">
              {CUSTOM_EMOJIS.map((id) => {
                const emoji = emojiToken(id);
                return <button type="button" key={id} title={`Emoji ${id}`} onClick={() => toggleReaction(comment.id, emoji)}>
                  <img src={`/emoji/${id}.webp`} alt={emoji} />
                </button>;
              })}
            </div>
          )}
          {!comment.is_deleted && !isReply && replyingTo === comment.id && (
            <CommentEditor value={replyDraft} onChange={setReplyDraft} placeholder="Napiš odpověď…" submitLabel="Odeslat odpověď" submitting={submitting} onSubmit={() => submitComment(comment.id)} count={false} />
          )}
        </div>
      </article>
    );
  }

  if (!token || !endpoint) return null;

  if (presentation === "inline-thread") {
    return (
      <section className="hs-inline-thread-comments" aria-label={`Komentáře k tématu ${title || targetId}`}>
        <div className="hs-inline-thread-heading">
          <div><span className="hs-eyebrow">KOMUNITNÍ DISKUZE</span><h3>Komentáře</h3></div>
          <span className="hs-inline-thread-count">{comments.length}</span>
        </div>
        <div className="soundtracks-track-messenger hs-inline-thread-messenger">
          <div className="soundtracks-track-messenger-list hs-inline-thread-list" aria-live="polite">
            {loading ? (
              <p className="soundtracks-track-messenger-status">Načítám konverzaci…</p>
            ) : groupedComments.length === 0 ? (
              <div className="soundtracks-track-messenger-empty">
                <span>✧</span><strong>Zatím tu nikdo nic nenapsal.</strong><small>Začni konverzaci k tomuto tématu.</small>
              </div>
            ) : groupedComments.map((root) => (
              <div className="iu-comment-thread" key={root.id}>
                {renderComment(root)}
                {root.replies.map((reply) => renderComment(reply, true))}
              </div>
            ))}
          </div>
          {error && <p className="soundtracks-track-messenger-error" role="alert">{error}</p>}
          <CommentEditor value={draft} onChange={setDraft} placeholder="Napiš komentář…" submitLabel="Odeslat" submitting={submitting} onSubmit={() => submitComment()}/>
        </div>
      </section>
    );
  }

  if (presentation === "inline-messenger") {
    return (
      <section className={`soundtracks-track-comments ${open ? "is-open" : ""}`} data-theme={theme} aria-label={`Komentáře ke skladbě ${title || targetId}`}>
        <button
          type="button"
          className="soundtracks-track-comments-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          <span className="soundtracks-track-comments-copy">
            <span className="soundtracks-eyebrow">KONVERZACE KE SKLADBĚ</span>
            <strong>Komentáře</strong>
            {title && <small>{title}</small>}
          </span>
          <span className="soundtracks-track-comments-count">{comments.length}</span>
          <span className="soundtracks-track-comments-icon" aria-hidden="true">{open ? "−" : "+"}</span>
        </button>

        {open && (
          <div className="soundtracks-track-messenger">
            <div className="soundtracks-track-messenger-list" aria-live="polite">
              {loading ? (
                <p className="soundtracks-track-messenger-status">Načítám konverzaci…</p>
              ) : groupedComments.length === 0 ? (
                <div className="soundtracks-track-messenger-empty">
                  <span>✧</span>
                  <strong>Zatím tu nikdo nic nenapsal.</strong>
                  <small>Začni konverzaci k této skladbě.</small>
                </div>
              ) : groupedComments.map((root) => (
                <div className="iu-comment-thread" key={root.id}>
                  {renderComment(root)}
                  {root.replies.map((reply) => renderComment(reply, true))}
                </div>
              ))}
            </div>
            {error && <p className="soundtracks-track-messenger-error" role="alert">{error}</p>}
            <CommentEditor
              value={draft}
              onChange={setDraft}
              placeholder="Napiš zprávu k této skladbě…"
              submitLabel="Odeslat"
              submitting={submitting}
              onSubmit={() => submitComment()}
            />
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <button
        type="button"
        className={`iu-comment-trigger ${triggerClassName}`.trim()}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="iu-comment-drawer"
        aria-label="Otevřít komentáře"
      >
        {triggerContent ? (
          <span className="iu-comment-trigger-custom-content">
            {triggerContent}
            <span className="iu-comment-trigger-count" aria-label={`${comments.length} komentářů`}>
              {comments.length}
            </span>
          </span>
        ) : (
          <>
            <span className="iu-comment-trigger-icon" aria-hidden="true">☷</span>
            KOMENTÁŘE
            {comments.length > 0 && <span className="iu-comment-trigger-count">{comments.length}</span>}
          </>
        )}
      </button>

      {typeof document !== "undefined" && createPortal(
        <section
          id="iu-comment-drawer"
          className={`iu-comment-drawer ${drawerClassName} ${open ? "is-open" : ""}`.trim()}
          data-theme={theme}
          aria-hidden={!open}
          role="dialog"
          aria-label={
            targetType === "soundtrack_home" ? "Komentáře k celé sekci Soundtrack"
              : targetType === "videos_home" ? "Komentáře k celé Filmotéce"
              : targetType === "video" ? `Komentáře k videu ${title || targetId}`
              : targetType === "books_home" ? "Komentáře k hlavní stránce knih"
              : targetType === "book" ? "Komentáře ke knize"
              : targetType === "track" ? "Komentáře ke skladbě"
              : targetType === "character" || targetType === "vespera_character" ? "Komentáře k postavě"
              : targetType === "aeil_map" ? "Komentáře k mapě AEIL"
              : targetType === "aeil_dictionary" ? "Komentáře ke slovníku AEIL"
              : targetType === "aeil_races" ? "Komentáře k rasám AEIL"
              : targetType === "newsletter_article" ? `Komentáře k článku ${title || targetId}`
              : targetType === "calendar_event" ? `Komentáře k události ${title || targetId}`
              : "Komentáře ke kapitole"
          }
        >
          <header className="iu-comment-header">
            <div>
              <span className="iu-comment-eyebrow">INEVERYUNIVERSE</span>
              <h2>Komentáře <span>{comments.length}</span></h2>
            </div>
            <button type="button" className="iu-comment-close" onClick={() => setOpen(false)} aria-label="Zavřít komentáře">×</button>
          </header>

          {error && <p className="iu-comment-error" role="alert">{error}</p>}
          <div className="iu-comment-list" aria-live="polite">
            {loading ? <p className="iu-comment-empty">Načítám komentáře…</p> : groupedComments.length === 0 ? (
              <div className="iu-comment-empty"><span>✧</span><p>Zatím tu nikdo nic nenapsal.</p><small>Buď první, kdo zahájí konverzaci.</small></div>
            ) : groupedComments.map((root) => (
              <div className="iu-comment-thread" key={root.id}>
                {renderComment(root)}
                {root.replies.map((reply) => renderComment(reply, true))}
              </div>
            ))}
          </div>

          <CommentEditor value={draft} onChange={setDraft} placeholder="Napiš komentář…" submitLabel="Přidat komentář" submitting={submitting} onSubmit={() => submitComment()} />
        </section>,
        document.body
      )}
    </>
  );
}
