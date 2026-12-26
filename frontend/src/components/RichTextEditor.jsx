import { useCallback, useEffect, useRef, useState } from "react";
import { uploadEditorImage } from "../services/booksService";
import "./RichTextEditor.css";

const COLORS = [
  ["Výchozí", "default"], ["Černá", "#111111"], ["Tmavě modrá", "#263b63"],
  ["Vínová", "#7a2638"], ["Zelená", "#49634f"], ["Zlatá", "#a17b32"], ["Šedá", "#666666"],
];

function getImageFrame(image) {
  const parent = image?.parentElement;
  return parent?.dataset?.editorImageFrame === "true" ? parent : image;
}

function ensureImageFrame(image) {
  if (!image) return null;
  const existing = getImageFrame(image);
  if (existing !== image) return existing;
  const rect = image.getBoundingClientRect();
  const width = Math.max(1, rect.width || image.naturalWidth || 320);
  const height = Math.max(1, rect.height || image.naturalHeight || 180);
  const frame = document.createElement("span");
  frame.dataset.editorImageFrame = "true";
  frame.style.cssText = `display:inline-block;position:relative;overflow:hidden;width:${Math.round(width)}px;height:${Math.round(height)}px;max-width:100%;vertical-align:middle;line-height:0;box-sizing:border-box`;
  image.parentNode.insertBefore(frame, image);
  frame.appendChild(image);
  image.style.cssText += `;position:absolute;left:0px;top:0px;width:${Math.round(width)}px;height:${Math.round(height)}px;max-width:none;max-height:none;object-fit:fill;display:block`;
  return frame;
}

function safeUrl(raw, image = false) {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value, window.location.origin);
    const allowed = image ? ["https:"] : ["http:", "https:", "mailto:"];
    return allowed.includes(parsed.protocol) ? value : "";
  } catch { return ""; }
}



export default function RichTextEditor({ value = "", onChange, placeholder = "Začni psát…", minHeight = 430, className = "", ariaLabel = "Textový editor" }) {
  const editorRef = useRef(null);
  const editorShellRef = useRef(null);
  const resizeStartRef = useRef(null);
  const cropResizeStartRef = useRef(null);
  const cropDragRef = useRef(null);
  const cropFrameDragRef = useRef(null);
  const imageMoveRef = useRef(null);
  const savedRangeRef = useRef(null);
  const lastEmittedHtml = useRef(null);
  const fileInputRef = useRef(null);
  const [dialog, setDialog] = useState(null);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState("video");
  const [imageBusy, setImageBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [imageLayout, setImageLayout] = useState("between");
  const [imageBounds, setImageBounds] = useState(null);
  const [resizeDrag, setResizeDrag] = useState(null);
  const [cropResizeDrag, setCropResizeDrag] = useState(null);
  const [cropDragging, setCropDragging] = useState(false);
  const [cropFrameRatio, setCropFrameRatio] = useState(1);
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const saveSelection = useCallback(() => {
    const editor = editorRef.current;
    const selection = window.getSelection?.();
    if (!editor || !selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) savedRangeRef.current = range.cloneRange();
  }, []);

  const restoreSelection = useCallback(() => {
    const editor = editorRef.current;
    const range = savedRangeRef.current;
    if (!editor || !range) return false;
    if (!editor.contains(range.commonAncestorContainer)) return false;
    editor.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const incoming = value || "";
    if (incoming === lastEmittedHtml.current) {
      lastEmittedHtml.current = null;
      return;
    }
    if (editor.innerHTML !== incoming && document.activeElement !== editor) editor.innerHTML = incoming;
  }, [value]);

  const emitChange = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    // Editor-only selection styling must never be written into saved chapter/character HTML.
    editor.querySelectorAll(".rich-text-editor__image-selected").forEach((image) => {
      image.classList.remove("rich-text-editor__image-selected");
    });
    const html = editor.innerHTML;
    if (selectedImage && editor.contains(selectedImage)) {
      selectedImage.classList.add("rich-text-editor__image-selected");
    }
    lastEmittedHtml.current = html;
    onChange?.(html);
    saveSelection();
  }, [onChange, saveSelection, selectedImage]);

  const runCommand = useCallback((command, argument = null) => {
  if (!restoreSelection()) editorRef.current?.focus();

  try {
    const result = document.execCommand(command, false, argument);

    console.log("EDITOR COMMAND:", command);
    console.log("RESULT:", result);
    console.log("HTML:", editorRef.current?.innerHTML);
  } catch (error) {
    console.error(`Editor command failed: ${command}`, error);
  }

  saveSelection();
  emitChange();
}, [emitChange, restoreSelection, saveSelection]);

  // Použijeme nativní příkaz pro kurzívu. Původní ruční extractContents()
  // rozbíjel výběry, které začínaly uvnitř již formátovaného uzlu.
  const toggleItalic = useCallback(() => {
    const restored = restoreSelection(); console.log("ITALIC CLICKED");
console.log("RESTORED:", restored);
console.log("SELECTION:", window.getSelection()?.toString());
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !restored || !selection || !selection.rangeCount ||
        selection.isCollapsed ||
        !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      setMessage("Nejdřív označ text, který chceš napsat kurzívou.");
      return;
    }

    try {
  document.execCommand("italic", false, null); console.log("ITALIC HTML AFTER:", editor.innerHTML);
      saveSelection();
      emitChange();
      setMessage("");
    } catch (error) {
      console.error("Nepodařilo se použít kurzívu:", error);
      setMessage("Kurzívu se nepodařilo použít. Zkus text znovu označit.");
    }
  }, [emitChange, restoreSelection, saveSelection]);

  const openLinkDialog = () => {
    saveSelection();
    const selected = window.getSelection?.()?.toString() || "";
    setLinkText(selected);
    setLinkUrl("");
    setDialog("link");
  };

  const insertLink = () => {
    const url = safeUrl(linkUrl, false);
    const label = linkText.trim();
    if (!url || !label) { setMessage("Vyplň zobrazovaný text a platnou adresu odkazu."); return; }
    restoreSelection();
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    range.deleteContents();
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.textContent = label;
    anchor.rel = "noopener noreferrer";
    range.insertNode(anchor);
    range.setStartAfter(anchor);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    savedRangeRef.current = range.cloneRange();
    setDialog(null);
    emitChange();
  };

  const insertImage = (url) => {
    const safe = safeUrl(url, true);
    if (!safe) { setMessage("Obrázek musí mít platnou HTTPS adresu."); return; }
    restoreSelection();
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    const image = document.createElement("img");
    image.src = safe;
    image.alt = "";
    image.loading = "lazy";
    image.style.maxWidth = "100%";
    image.style.height = "auto";
    range.deleteContents();
    range.insertNode(image);
    range.setStartAfter(image);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    savedRangeRef.current = range.cloneRange();
    setDialog(null);
    emitChange();
  };

  const insertMedia = () => {
    const url = safeUrl(mediaUrl, false);
    if (!url || !/^https:\/\//i.test(url)) { setMessage("Médium musí mít platnou HTTPS adresu."); return; }
    restoreSelection();
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange(); range.selectNodeContents(editor); range.collapse(false);
    }
    const wrapper = document.createElement("div");
    wrapper.style.cssText = "display:block;max-width:100%;margin:16px 0";
    if (mediaType === "audio") {
      const audio = document.createElement("audio"); audio.controls = true; audio.preload = "metadata"; audio.src = url; audio.style.maxWidth = "100%"; wrapper.appendChild(audio);
    } else {
      let embed = "";
      try {
        const parsed = new URL(url);
        if (parsed.hostname.includes("youtu.be")) embed = `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`;
        else if (parsed.hostname.includes("youtube.com") && parsed.searchParams.get("v")) embed = `https://www.youtube-nocookie.com/embed/${parsed.searchParams.get("v")}`;
      } catch {}
      if (embed) {
        const frame = document.createElement("iframe"); frame.src = embed; frame.title = "Vložené video"; frame.loading = "lazy"; frame.allowFullscreen = true;
        frame.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
        frame.style.cssText = "width:100%;aspect-ratio:16/9;border:0"; wrapper.appendChild(frame);
      } else {
        const video = document.createElement("video"); video.controls = true; video.preload = "metadata"; video.src = url; video.style.cssText = "width:100%;max-height:520px"; wrapper.appendChild(video);
      }
    }
    range.deleteContents(); range.insertNode(wrapper); range.setStartAfter(wrapper); range.collapse(true);
    selection?.removeAllRanges(); selection?.addRange(range); savedRangeRef.current = range.cloneRange();
    setDialog(null); setMediaUrl(""); emitChange();
  };

  const uploadImageFile = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setMessage("Vyber JPG, PNG, WebP nebo GIF."); return; }
    if (file.size > 8 * 1024 * 1024) { setMessage("Obrázek může mít maximálně 8 MB."); return; }
    setImageBusy(true);
    setMessage("");
    try {
      const uploaded = await uploadEditorImage(file);
      insertImage(uploaded.url);
    } catch (error) {
      setMessage(error?.message || "Obrázek se nepodařilo nahrát.");
    } finally {
      setImageBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const updateImageBounds = useCallback((image = selectedImage) => {
    const shell = editorShellRef.current;
    if (!shell || !image || !shell.contains(image)) {
      setImageBounds(null);
      return;
    }
    const shellRect = shell.getBoundingClientRect();
    const imageRect = getImageFrame(image).getBoundingClientRect();
    setImageBounds({
      left: imageRect.left - shellRect.left,
      top: imageRect.top - shellRect.top,
      width: imageRect.width,
      height: imageRect.height,
    });
  }, [selectedImage]);

  useEffect(() => {
    if (!selectedImage) { setImageBounds(null); return undefined; }
    const refresh = () => updateImageBounds(selectedImage);
    refresh();
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    const observer = typeof ResizeObserver !== "undefined" && editorRef.current
      ? new ResizeObserver(refresh) : null;
    if (observer && editorRef.current) observer.observe(editorRef.current);
    return () => {
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
      observer?.disconnect();
    };
  }, [selectedImage, updateImageBounds]);

  const handleImageClick = (event) => {
    const image = event.target.closest?.("img");
    if (!image || !editorRef.current?.contains(image)) {
      if (!event.target.closest?.(".rich-text-editor__image-controls")) {
        selectedImage?.classList.remove("rich-text-editor__image-selected");
        setSelectedImage(null);
      }
      return;
    }
    editorRef.current.querySelectorAll("img.rich-text-editor__image-selected").forEach((item) => {
      item.classList.remove("rich-text-editor__image-selected");
    });
    image.classList.add("rich-text-editor__image-selected");
    setSelectedImage(image);
    setImageLayout(image.style.float === "left" ? "left" : image.style.float === "right" ? "right" : "between");
    requestAnimationFrame(() => updateImageBounds(image));
  };

  const updateImageLayout = (layout, preferredSide = null) => {
    if (!selectedImage) return;
    const layoutNode = getImageFrame(selectedImage);
    const editorRect = editorRef.current?.getBoundingClientRect();
    const imageRect = layoutNode.getBoundingClientRect();
    const side = preferredSide || (editorRect && imageRect.left + imageRect.width / 2 > editorRect.left + editorRect.width / 2 ? "right" : "left");
    layoutNode.style.float = "";
    layoutNode.style.display = "block";
    layoutNode.style.clear = "both";
    layoutNode.style.maxWidth = "100%";
    layoutNode.style.margin = "1em auto";
    if (layout === "wrap" || layout === "left" || layout === "right") {
      const floatSide = layout === "left" || layout === "right" ? layout : side;
      layoutNode.style.maxWidth = "48%";
      layoutNode.style.float = floatSide;
      layoutNode.style.clear = "none";
      layoutNode.style.margin = floatSide === "left" ? "0.35em 1.1em 0.8em 0" : "0.35em 0 0.8em 1.1em";
    }
    setImageLayout(layout === "left" || layout === "right" ? "wrap" : layout);
    requestAnimationFrame(() => updateImageBounds(selectedImage));
    emitChange();
  };

  const beginImageResize = (event, corner) => {
    if (!selectedImage) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = getImageFrame(selectedImage).getBoundingClientRect();
    const displayedRatio = rect.width / Math.max(rect.height, 1);
    resizeStartRef.current = {
      image: selectedImage,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: rect.width,
      startFrameHeight: rect.height,
      startImageWidth: selectedImage.getBoundingClientRect().width,
      startImageLeft: Number.parseFloat(selectedImage.style.left) || 0,
      startImageTop: Number.parseFloat(selectedImage.style.top) || 0,
      ratio: displayedRatio || 1,
    };
    setResizeDrag({ corner });
  };

  useEffect(() => {
    if (!resizeDrag) return undefined;
    const move = (event) => {
      const start = resizeStartRef.current;
      if (!start?.image || !editorRef.current?.contains(start.image)) return;
      const dx = event.clientX - start.startX;
      const dy = event.clientY - start.startY;
      const horizontal = start.corner.includes("e") ? dx : start.corner.includes("w") ? -dx : 0;
      const vertical = start.corner.includes("s") ? dy : start.corner.includes("n") ? -dy : 0;
      // Oba smery sa premietnu do jednej zmeny šírky, aby sa zachoval pomer strán.
      const delta = Math.abs(horizontal) >= Math.abs(vertical * start.ratio) ? horizontal : vertical * start.ratio;
      const maxWidth = Math.max(120, editorRef.current.clientWidth - 48);
      const nextWidth = Math.min(maxWidth, Math.max(48, start.startWidth + delta));
      const frame = getImageFrame(start.image);
      if (frame !== start.image) {
        const oldFrameWidth = Math.max(start.startWidth, 1);
        const scale = nextWidth / oldFrameWidth;
        frame.style.width = `${Math.round(nextWidth)}px`;
        frame.style.height = `${Math.round(start.startFrameHeight * scale)}px`;
        start.image.style.width = `${Math.round(start.startImageWidth * scale)}px`;
        start.image.style.height = "auto";
        start.image.style.left = `${Math.round(start.startImageLeft * scale)}px`;
        start.image.style.top = `${Math.round(start.startImageTop * scale)}px`;
      } else {
        start.image.style.width = `${Math.round(nextWidth)}px`;
        start.image.style.height = "auto";
        start.image.style.maxWidth = "100%";
      }
      updateImageBounds(start.image);
    };
    const finish = () => {
      if (resizeStartRef.current) {
        updateImageBounds(resizeStartRef.current.image);
        emitChange();
      }
      resizeStartRef.current = null;
      setResizeDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, { once: true });
    window.addEventListener("pointercancel", finish, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [resizeDrag, emitChange, updateImageBounds]);

  // Boční úchyty upravují skutečný výřez. Vnější span má overflow:hidden,
  // takže obsah obrázku mimo rámeček není vidět ani ve veřejném HTML.
  const beginImageCropResize = (event, edge) => {
    if (!selectedImage) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = ensureImageFrame(selectedImage);
    const fr = frame.getBoundingClientRect();
    const ir = selectedImage.getBoundingClientRect();
    cropResizeStartRef.current = {
      image: selectedImage, frame, edge, x: event.clientX, y: event.clientY,
      width: fr.width, height: fr.height,
      frameLeft: Number.parseFloat(frame.style.left) || 0,
      frameTop: Number.parseFloat(frame.style.top) || 0,
      imageLeft: Number.parseFloat(selectedImage.style.left) || 0,
      imageTop: Number.parseFloat(selectedImage.style.top) || 0,
      imageWidth: ir.width, imageHeight: ir.height,
    };
    setCropResizeDrag({ edge });
    requestAnimationFrame(() => updateImageBounds(selectedImage));
  };

  useEffect(() => {
    if (!cropResizeDrag) return undefined;
    const move = (event) => {
      const s = cropResizeStartRef.current;
      if (!s?.image || !editorRef.current?.contains(s.frame)) return;
      const dx = event.clientX - s.x;
      const dy = event.clientY - s.y;
      const min = 36;
      let w = s.width, h = s.height, fl = s.frameLeft, ft = s.frameTop;
      let il = s.imageLeft, it = s.imageTop;
      if (s.edge === "left") {
        const d = Math.max(-s.imageLeft, Math.min(dx, s.imageWidth - min));
        w = Math.max(min, s.width - d); fl = s.frameLeft + d; il = s.imageLeft - d;
      } else if (s.edge === "right") {
        w = Math.max(min, Math.min(s.width + dx, s.imageWidth - s.imageLeft));
      } else if (s.edge === "top") {
        const d = Math.max(-s.imageTop, Math.min(dy, s.imageHeight - min));
        h = Math.max(min, s.height - d); ft = s.frameTop + d; it = s.imageTop - d;
      } else if (s.edge === "bottom") {
        h = Math.max(min, Math.min(s.height + dy, s.imageHeight - s.imageTop));
      }
      s.frame.style.width = `${Math.round(w)}px`;
      s.frame.style.height = `${Math.round(h)}px`;
      s.frame.style.left = `${Math.round(fl)}px`;
      s.frame.style.top = `${Math.round(ft)}px`;
      s.image.style.left = `${Math.round(il)}px`;
      s.image.style.top = `${Math.round(it)}px`;
      updateImageBounds(s.image);
    };
    const finish = () => {
      if (cropResizeStartRef.current) {
        updateImageBounds(cropResizeStartRef.current.image);
        emitChange();
      }
      cropResizeStartRef.current = null;
      setCropResizeDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, { once: true });
    window.addEventListener("pointercancel", finish, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [cropResizeDrag, emitChange, updateImageBounds]);

  const openCropDialog = () => {
    if (!selectedImage) return;
    const image = selectedImage;
    const width = Number.parseFloat(image.style.width) || image.getBoundingClientRect().width || 320;
    const height = Number.parseFloat(image.style.height) || image.getBoundingClientRect().height || width;
    const ratio = width / Math.max(height, 1);
    setCropFrameRatio(Math.max(0.35, Math.min(3, ratio)));
    const pos = (image.style.objectPosition || "50% 50%").split(" ");
    setCropX(Number.parseFloat(pos[0]) || 50);
    setCropY(Number.parseFloat(pos[1]) || 50);
    setDialog("crop");
  };

  const beginCropPan = (event) => {
    event.preventDefault();
    cropDragRef.current = { x: event.clientX, y: event.clientY, cropX, cropY };
    setCropDragging(true);
    const move = (moveEvent) => {
      const start = cropDragRef.current;
      const preview = document.querySelector(".rich-text-editor__crop-preview");
      if (!start || !preview) return;
      const rect = preview.getBoundingClientRect();
      setCropX(Math.max(0, Math.min(100, start.cropX - ((moveEvent.clientX - start.x) / Math.max(rect.width, 1)) * 100)));
      setCropY(Math.max(0, Math.min(100, start.cropY - ((moveEvent.clientY - start.y) / Math.max(rect.height, 1)) * 100)));
    };
    const finish = () => {
      cropDragRef.current = null;
      setCropDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const beginCropFrameResize = (event, edge) => {
    event.preventDefault();
    event.stopPropagation();
    cropFrameDragRef.current = { edge, x: event.clientX, y: event.clientY, ratio: cropFrameRatio };
    const move = (moveEvent) => {
      const start = cropFrameDragRef.current;
      if (!start) return;
      const preview = document.querySelector(".rich-text-editor__crop-preview");
      const rect = preview?.getBoundingClientRect();
      if (!rect) return;
      let next = start.ratio;
      if (start.edge === "left" || start.edge === "right") next = start.ratio + ((moveEvent.clientX - start.x) * (start.edge === "left" ? -1 : 1)) / Math.max(rect.height, 1);
      else next = start.ratio / Math.max(0.35, 1 + ((moveEvent.clientY - start.y) * (start.edge === "top" ? -1 : 1)) / Math.max(rect.height, 1));
      setCropFrameRatio(Math.max(0.35, Math.min(3, next)));
    };
    const finish = () => {
      cropFrameDragRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const handleEditorKeyDown = (event) => {
    if (event.key !== "Backspace" && event.key !== "Delete") return;
    const editor = editorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    let target = selectedImage && editor.contains(selectedImage) ? selectedImage : null;

    // Podporuj i běžné mazání obrázku, když kurzor stojí těsně před ním nebo za ním.
    if (!target && selection?.rangeCount && selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      let node = null;
      if (event.key === "Backspace") {
        if (range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset > 0) return;
        node = range.startContainer.nodeType === Node.TEXT_NODE
          ? range.startContainer.previousSibling
          : range.startContainer.childNodes[range.startOffset - 1];
        if (node?.nodeType === Node.ELEMENT_NODE && node.tagName !== "IMG") node = node.lastChild;
      } else {
        if (range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset < range.startContainer.textContent.length) return;
        node = range.startContainer.nodeType === Node.TEXT_NODE
          ? range.startContainer.nextSibling
          : range.startContainer.childNodes[range.startOffset];
        if (node?.nodeType === Node.ELEMENT_NODE && node.tagName !== "IMG") node = node.firstChild;
      }
      if (node?.nodeType === Node.ELEMENT_NODE && node.tagName === "IMG") target = node;
    }

    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    const removeNode = getImageFrame(target);
    const parent = removeNode.parentNode;
    const next = removeNode.nextSibling;
    target.classList.remove("rich-text-editor__image-selected");
    removeNode.remove();
    setSelectedImage(null);
    setImageBounds(null);
    // Zachovej editovatelný kurzor na místě odstraněného obrázku.
    if (parent && editor.contains(parent)) {
      const range = document.createRange();
      if (next && next.parentNode === parent) range.setStartBefore(next);
      else range.selectNodeContents(parent), range.collapse(false);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      savedRangeRef.current = range.cloneRange();
    }
    emitChange();
  };

  const handleImagePointerDown = (event) => {
    const image = event.target.closest?.("img");
    if (!image || image !== selectedImage || event.button !== 0 || dialog) return;
    event.preventDefault();
    imageMoveRef.current = { image, startX: event.clientX, startY: event.clientY, moved: false };
    const move = (moveEvent) => {
      const state = imageMoveRef.current;
      if (!state) return;
      if (Math.abs(moveEvent.clientX - state.startX) + Math.abs(moveEvent.clientY - state.startY) > 5) state.moved = true;
      if (state.moved) {
        state.image.style.opacity = "0.55";
        const content = editorRef.current?.getBoundingClientRect();
        if (content) {
          const x = Math.max(content.left, Math.min(content.right, moveEvent.clientX));
          const y = Math.max(content.top, Math.min(content.bottom, moveEvent.clientY));
          state.dropX = x; state.dropY = y;
          updateImageBounds(state.image);
        }
      }
    };
    const finish = (upEvent) => {
      const state = imageMoveRef.current;
      if (state) {
        state.image.style.opacity = "";
        if (state.moved) {
          const movingNode = getImageFrame(state.image);
          const doc = document;
          let range = doc.caretRangeFromPoint?.(upEvent.clientX, upEvent.clientY);
          if (!range && doc.caretPositionFromPoint) {
            const pos = doc.caretPositionFromPoint(upEvent.clientX, upEvent.clientY);
            if (pos) { range = doc.createRange(); range.setStart(pos.offsetNode, pos.offset); range.collapse(true); }
          }
          const editor = editorRef.current;
          if (range && editor?.contains(range.startContainer) &&
              !state.image.contains(range.startContainer)) {
            // Vložení na skutečné místo kurzoru v textu, nikoli pouze změna vizuální pozice.
            range.deleteContents();
            range.insertNode(movingNode);
            const after = document.createRange();
            after.setStartAfter(movingNode);
            after.collapse(true);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(after);
            savedRangeRef.current = after.cloneRange();
            const bounds = editor.getBoundingClientRect();
            const relativeX = upEvent.clientX - bounds.left;
            const imageCenter = relativeX / Math.max(bounds.width, 1);
            if (imageCenter < 0.42) updateImageLayout("wrap", "left");
            else if (imageCenter > 0.58) updateImageLayout("wrap", "right");
            else updateImageLayout("between");
            setSelectedImage(state.image);
            requestAnimationFrame(() => updateImageBounds(state.image));
            emitChange();
          }
        }
        imageMoveRef.current = null;
        requestAnimationFrame(() => updateImageBounds(state.image));
      }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const applyCrop = () => {
    if (!selectedImage) return;
    const image = selectedImage;
    const width = Number.parseFloat(image.style.width) || image.getBoundingClientRect().width || 320;
    const ratio = cropFrameRatio || (image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 1);
    image.style.width = `${Math.round(width)}px`;
    image.style.height = `${Math.round(width / ratio)}px`;
    image.style.objectFit = "cover";
    image.style.objectPosition = `${cropX}% ${cropY}%`;
    image.style.maxWidth = "100%";
    image.dataset.cropMode = "cover";
    setDialog(null);
    emitChange();
  };

  const resetCrop = () => {
    if (!selectedImage) return;
    selectedImage.style.height = "auto";
    selectedImage.style.objectFit = "contain";
    selectedImage.style.objectPosition = "50% 50%";
    delete selectedImage.dataset.cropMode;
    setDialog(null);
    emitChange();
  };

  const changeBlock = (event) => {
    const tag = event.target.value;
    if (tag) runCommand("formatBlock", `<${tag}>`);
    event.target.value = "p";
  };

  const insertNotePanel = () => {
    const editor = editorRef.current;
    if (!editor) return;
    restoreSelection();
    const selection = window.getSelection();
    let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }

    // Panel is a real block element, placed after the paragraph under the caret
    // (never nested inside a paragraph or heading).
    let anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer : range.startContainer.parentElement;
    const block = anchor?.closest?.("p, h2, h3, blockquote, ul, ol, div");
    const panel = document.createElement("blockquote");
    panel.className = "newsletter-note-panel";
    panel.setAttribute("data-newsletter-note", "true");
    const noteHeading = document.createElement("h3");
    noteHeading.textContent = "Sem napiš důležitou poznámku…";
    panel.appendChild(noteHeading);

    if (block && editor.contains(block) && block !== editor) block.insertAdjacentElement("afterend", panel);
    else if (range.startContainer === editor || editor.contains(range.startContainer)) range.insertNode(panel);
    else editor.appendChild(panel);

    // Vždy vytvoř samostatný editovatelný řádek za panelem. Prázdný <p><br></p>
    // dává prohlížeči skutečnou plochu, do které lze kliknout a pokračovat v psaní.
    const continuation = document.createElement("p");
    continuation.setAttribute("data-note-continuation", "true");
    continuation.setAttribute("data-placeholder", "Pokračuj v psaní…");
    // A real text node gives contenteditable a reliable caret target.
    // A lone <br> can collapse to zero height and is difficult to click.
    const caretText = document.createTextNode("\u200B");
    continuation.appendChild(caretText);
    panel.insertAdjacentElement("afterend", continuation);

    const placeCaret = (target) => {
      if (!editor.isConnected || !target?.isConnected) return;
      if (!target.firstChild) target.appendChild(document.createTextNode("\u200B"));
      const textNode = target.firstChild;
      const caret = document.createRange();
      caret.setStart(textNode, textNode.textContent?.length || 0);
      caret.collapse(true);
      editor.focus({ preventScroll: true });
      const currentSelection = window.getSelection();
      currentSelection?.removeAllRanges();
      currentSelection?.addRange(caret);
      savedRangeRef.current = caret.cloneRange();
    };

    placeCaret(continuation);
    setMessage("Panel je vložený. Pokračovat můžeš v řádku pod ním.");
    emitChange();
    // Restore after React's controlled-value update so the range never points
    // to a detached paragraph from the previous editor DOM.
    requestAnimationFrame(() => {
      placeCaret(editor.querySelector('[data-note-continuation="true"]'));
    });
  };

  const addUnicodeEmoji = (emoji) => {
    if (!restoreSelection()) editorRef.current?.focus();
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;
    range.deleteContents();
    const text = document.createTextNode(emoji);
    range.insertNode(text);
    range.setStartAfter(text); range.collapse(true);
    selection.removeAllRanges(); selection.addRange(range);
    savedRangeRef.current = range.cloneRange();
    emitChange(); setEmojiOpen(false);
  };

  const addCustomEmoji = (id) => {
    if (!restoreSelection()) editorRef.current?.focus();
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;
    const image = document.createElement("img");
    image.className = "iu-comment-inline-emoji";
    image.src = `/emoji/${id}.webp`;
    image.alt = `:iu_${id}:`;
    image.dataset.iuEmoji = String(id);
    image.contentEditable = "false";
    image.draggable = false;
    range.deleteContents(); range.insertNode(image);
    const spacer = document.createTextNode("\u00a0"); image.after(spacer);
    range.setStartAfter(spacer); range.collapse(true);
    selection.removeAllRanges(); selection.addRange(range);
    emitChange(); setEmojiOpen(false);
  };

  const handleNoteContinuationPointerDown = (event) => {
    const continuation = event.target.closest?.('[data-note-continuation="true"]');
    const editor = editorRef.current;
    if (!continuation || !editor?.contains(continuation)) return;

    let caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
    if (!caret && document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (position) {
        caret = document.createRange();
        caret.setStart(position.offsetNode, position.offset);
        caret.collapse(true);
      }
    }
    if (!caret || !continuation.contains(caret.startContainer)) {
      if (!continuation.firstChild) continuation.appendChild(document.createTextNode("\u200B"));
      caret = document.createRange();
      caret.setStart(continuation.firstChild, continuation.firstChild.textContent?.length || 0);
      caret.collapse(true);
    }

    event.preventDefault();
    editor.focus({ preventScroll: true });
    const currentSelection = window.getSelection();
    currentSelection?.removeAllRanges();
    currentSelection?.addRange(caret);
    savedRangeRef.current = caret.cloneRange();
  };

  const keepSelection = (event) => {
    saveSelection();
    if (event.currentTarget.tagName === "BUTTON") event.preventDefault();
  };

  const applyColor = (event) => {
    const color = event.target.value;
    if (color === "default") runCommand("removeFormat");
    else if (color) runCommand("foreColor", color);
    event.target.value = "default";
  };

  return (
    <div ref={editorShellRef} className={`rich-text-editor ${className}`.trim()}>
      <div className="rich-text-editor__toolbar" role="toolbar" aria-label="Formátování textu">
        <button type="button" title="Zpět" onMouseDown={keepSelection} onClick={() => runCommand("undo")}>↶</button>
        <button type="button" title="Znovu" onMouseDown={keepSelection} onClick={() => runCommand("redo")}>↷</button>
        <span className="rich-text-editor__separator" />
        <button type="button" title="Tučně" onMouseDown={keepSelection} onClick={() => runCommand("bold")}><strong>B</strong></button>
<button type="button" title="Kurzíva" onMouseDown={keepSelection} onClick={toggleItalic}><em>I</em></button>        
<button type="button" title="Podtržení" onMouseDown={keepSelection} onClick={() => runCommand("underline")}><u>U</u></button>
        <select aria-label="Barva textu" defaultValue="default" onMouseDown={keepSelection} onChange={applyColor}>
          {COLORS.map(([label, color]) => <option key={label} value={color}>{label}</option>)}
        </select>
        <select aria-label="Typ odstavce" defaultValue="p" onMouseDown={keepSelection} onChange={changeBlock}>
          <option value="p">Odstavec</option><option value="h2">Nadpis 2</option><option value="h3">Nadpis 3</option><option value="blockquote">Citace</option>
        </select>
        <button type="button" title="Odrážkový seznam" onMouseDown={keepSelection} onClick={() => runCommand("insertUnorderedList")}>• Seznam</button>
        <button type="button" title="Číslovaný seznam" onMouseDown={keepSelection} onClick={() => runCommand("insertOrderedList")}>1. Seznam</button>
        <span className="rich-text-editor__separator" />
        <button type="button" title="Zarovnat vlevo" onMouseDown={keepSelection} onClick={() => runCommand("justifyLeft")}>⇤</button>
        <button type="button" title="Zarovnat na střed" onMouseDown={keepSelection} onClick={() => runCommand("justifyCenter")}>↔</button>
        <button type="button" title="Zarovnat vpravo" onMouseDown={keepSelection} onClick={() => runCommand("justifyRight")}>⇥</button>
        <button type="button" onMouseDown={keepSelection} onClick={openLinkDialog}>🔗 Odkaz</button>
        <button type="button" onMouseDown={keepSelection} onClick={() => { saveSelection(); setImageUrl(""); setDialog("image"); }}>▧ Obrázek</button>
        <button type="button" title="Vložit video nebo hudbu" onMouseDown={keepSelection} onClick={() => { saveSelection(); setMediaUrl(""); setMediaType("video"); setDialog("media"); }}>▶ Média</button>
        <button type="button" title="Vložit zvýrazněný informační panel" onMouseDown={keepSelection} onClick={insertNotePanel}>✧ Panel poznámky</button>
        <div className="rich-text-editor__emoji-wrap">
          <button type="button" title="Vložit emoji" aria-label="Vložit emoji" onMouseDown={keepSelection} onClick={() => { saveSelection(); setEmojiOpen((open) => !open); }}>☺ Emoji</button>
          {emojiOpen && <div className="rich-text-editor__emoji-picker" aria-label="Emoji z komentářů">
            {[...Array.from({ length: 48 }, (_, i) => i + 40), ...Array.from({ length: 18 }, (_, i) => i + 92)].map((id) => <button type="button" key={id} title={`Vlastní emoji ${id}`} onMouseDown={keepSelection} onClick={() => addCustomEmoji(id)}><img src={`/emoji/${id}.webp`} alt={`:iu_${id}:`} /></button>)}
          </div>}
        </div>
        <span className="rich-text-editor__hint">Rohy mění velikost, boční úchyty upravují ořez.</span>
        <button type="button" title="Odstranit formátování" onMouseDown={keepSelection} onClick={() => runCommand("removeFormat")}>Vyčistit</button>
        <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => uploadImageFile(event.target.files?.[0])} />
      </div>
      <div ref={editorRef} className="rich-text-editor__content" contentEditable suppressContentEditableWarning
        role="textbox" aria-label={ariaLabel} aria-multiline="true" data-placeholder={placeholder}
        style={{ minHeight }} onInput={() => { emitChange(); if (selectedImage) requestAnimationFrame(() => updateImageBounds(selectedImage)); }} onKeyDown={handleEditorKeyDown} onKeyUp={() => { saveSelection(); if (selectedImage) updateImageBounds(selectedImage); }} onMouseUp={saveSelection}
        onClick={handleImageClick} onPointerDownCapture={handleNoteContinuationPointerDown}
        onPointerDown={handleImagePointerDown} onBlur={saveSelection} />
      {selectedImage && imageBounds && dialog !== "crop" && <div className="rich-text-editor__image-controls" style={{ left: imageBounds.left, top: imageBounds.top, width: imageBounds.width, height: imageBounds.height }} onPointerDown={(event) => event.stopPropagation()}>
        <div className="rich-text-editor__image-outline" />
        <div className="rich-text-editor__image-toolbar">
          <select aria-label="Umístění obrázku vůči textu" title="Umístění obrázku" value={imageLayout} onChange={(event) => updateImageLayout(event.target.value)}>
            <option value="between">Mezi odstavci</option>
            <option value="wrap">Obtékání textem</option>
          </select>
          <button type="button" title="Zrušit výběr" onClick={() => { selectedImage.classList.remove("rich-text-editor__image-selected"); setSelectedImage(null); }}>Hotovo</button>
        </div>
        {["top", "bottom", "left", "right"].map((edge) => <button key={edge} type="button" aria-label={`Oříznout obrázek ${edge}`} className={`rich-text-editor__crop-handle rich-text-editor__crop-handle--${edge}`} onPointerDown={(event) => beginImageCropResize(event, edge)} />)}
        {["nw", "ne", "sw", "se"].map((corner) => <button key={corner} type="button" aria-label={`Změnit velikost obrázku ${corner}`} className={`rich-text-editor__resize-handle rich-text-editor__resize-handle--${corner}`} onPointerDown={(event) => beginImageResize(event, corner)} />)}
      </div>}
      {message && <div className="rich-text-editor__message" role="status">{message}</div>}
      {dialog === "link" && <div className="rich-text-editor__dialog" role="dialog" aria-modal="true" aria-label="Vložit odkaz">
        <div className="rich-text-editor__dialog-card"><h3>Vložit odkaz</h3>
          <label>Zobrazovaný text<input value={linkText} onChange={(e) => setLinkText(e.target.value)} autoFocus /></label>
          <label>Adresa odkazu<input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" /></label>
          <div className="rich-text-editor__dialog-actions"><button type="button" onClick={() => setDialog(null)}>Zrušit</button><button type="button" onClick={insertLink}>Vložit odkaz</button></div>
        </div></div>}
      {dialog === "media" && <div className="rich-text-editor__dialog" role="dialog" aria-modal="true" aria-label="Vložit video nebo hudbu">
        <div className="rich-text-editor__dialog-card"><h3>Vložit video nebo hudbu</h3>
          <label>Typ média<select value={mediaType} onChange={(e) => setMediaType(e.target.value)}><option value="video">Video (MP4 / WebM / YouTube)</option><option value="audio">Hudba / zvuk (MP3 / WAV / OGG)</option></select></label>
          <label>Adresa média (HTTPS)<input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://…" /></label>
          <p>Vloží přehrávač přímo do textu. YouTube odkazy se zobrazí jako vložené video.</p>
          <div className="rich-text-editor__dialog-actions"><button type="button" onClick={() => setDialog(null)}>Zrušit</button><button type="button" onClick={insertMedia}>Vložit médium</button></div>
        </div></div>}
      {dialog === "image" && <div className="rich-text-editor__dialog" role="dialog" aria-modal="true" aria-label="Vložit obrázek">
        <div className="rich-text-editor__dialog-card"><h3>Vložit obrázek</h3>
          <label>Adresa obrázku (HTTPS)<input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" /></label>
          <button type="button" onClick={() => insertImage(imageUrl)}>Vložit z URL</button>
          <div className="rich-text-editor__upload-divider">nebo</div>
          <button type="button" disabled={imageBusy} onClick={() => fileInputRef.current?.click()}>{imageBusy ? "Nahrávám obrázek…" : "Vybrat obrázek z počítače"}</button>
          <div className="rich-text-editor__dialog-actions"><button type="button" onClick={() => setDialog(null)}>Zavřít</button></div>
        </div></div>}
    </div>
  );
}
