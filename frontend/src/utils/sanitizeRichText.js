const ALLOWED_TAGS = new Set([
  "P", "BR", "STRONG", "B", "EM", "I", "U", "S", "UL", "OL", "LI",
  "BLOCKQUOTE", "H2", "H3", "SPAN", "A", "IMG"
]);

export function sanitizeRichText(html = "") {
  if (typeof window === "undefined" || !html) return "";
  const doc = new DOMParser().parseFromString(String(html), "text/html");

  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      if (!ALLOWED_TAGS.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        return;
      }

      [...child.attributes].forEach((attr) => {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "srcset" || name === "class" || name === "id") {
          child.removeAttribute(attr.name);
        }
      });

      if (child.tagName === "A") {
        const href = child.getAttribute("href") || "";
        if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href)) child.removeAttribute("href");
        child.setAttribute("rel", "noopener noreferrer");
        child.setAttribute("target", "_blank");
      } else if (child.tagName === "IMG") {
        const src = child.getAttribute("src") || "";
        if (!/^\/emoji\/\d+\.webp$/i.test(src)) {
          child.replaceWith(doc.createTextNode(child.getAttribute("alt") || ""));
          return;
        }
        child.setAttribute("alt", child.getAttribute("alt") || "Emoji");
        child.removeAttribute("style");
      } else {
        const style = child.getAttribute("style") || "";
        const safeStyles = [];
        const color = style.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,8}|[a-z]{3,20})\s*(?=;|$)/i);
        const align = style.match(/(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?=;|$)/i);
        if (color) safeStyles.push(`color:${color[1]}`);
        if (align) safeStyles.push(`text-align:${align[1]}`);
        if (safeStyles.length) child.setAttribute("style", safeStyles.join(";"));
        else child.removeAttribute("style");
      }
      clean(child);
    });
  };

  clean(doc.body);
  return doc.body.innerHTML;
}

export function richTextPlainLength(html = "") {
  if (typeof window === "undefined") return String(html).replace(/<[^>]*>/g, "").length;
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  return (doc.body.textContent || "").trim().length;
}
