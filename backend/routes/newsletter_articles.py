"""CRUD and public delivery for Zápisky z vesmíru articles."""
import re
import unicodedata
from datetime import datetime
from html import escape
from html.parser import HTMLParser

from flask import Blueprint, jsonify, request

from database.database import get_connection
from routes.authorization import require_permission

newsletter_articles_bp = Blueprint("newsletter_articles", __name__)

_ALLOWED_TAGS = {
    "p", "div", "br", "h1", "h2", "h3", "h4", "strong", "b", "em", "i",
    "u", "s", "blockquote", "ul", "ol", "li", "a", "img", "span", "hr",
}
_VOID_TAGS = {"br", "img", "hr"}


class _ArticleSanitizer(HTMLParser):
    """Small allow-list sanitizer for editor HTML persisted in the database."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.stack = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag not in _ALLOWED_TAGS:
            return
        attrs = dict(attrs)
        safe = ""
        if tag == "a":
            href = (attrs.get("href") or "").strip()
            if href.startswith(("https://", "http://", "mailto:", "/", "#")):
                safe = f' href="{escape(href, quote=True)}" rel="noopener noreferrer"'
        elif tag == "img":
            src = (attrs.get("src") or "").strip()
            if src.startswith(("https://", "http://", "/")):
                safe = f' src="{escape(src, quote=True)}" alt="{escape(attrs.get("alt") or "", quote=True)}"'
                for key in ("width", "height"):
                    value = attrs.get(key, "")
                    if value.isdigit():
                        safe += f' {key}="{value}"'
                style = attrs.get("style", "")
                safe_style = []
                for match in re.finditer(r"(?:^|;)\s*(width|height)\s*:\s*(\d{1,4}px|100%)", style, re.I):
                    safe_style.append(f"{match.group(1).lower()}:{match.group(2)}")
                if safe_style:
                    safe += f' style="{escape(";".join(safe_style), quote=True)}"'
            else:
                return
        elif tag in {"span", "div", "p", "img"}:
            style = attrs.get("style", "")
            safe_style = []
            rules = {
                "color": r"#[0-9a-fA-F]{3,8}",
                "display": r"inline-block|block",
                "position": r"relative|absolute",
                "overflow": r"hidden",
                "vertical-align": r"middle|top|bottom",
                "line-height": r"0|normal",
                "width": r"(?:\d{1,4}px|100%)",
                "height": r"(?:\d{1,4}px|100%)",
                "left": r"-?\d{1,4}px",
                "top": r"-?\d{1,4}px",
                "object-fit": r"cover|contain|fill",
                "max-width": r"100%",
            }
            for declaration in style.split(";"):
                if ":" not in declaration:
                    continue
                key, value = (part.strip().lower() for part in declaration.split(":", 1))
                pattern = rules.get(key)
                if pattern and re.fullmatch(pattern, value, re.I):
                    safe_style.append(f"{key}:{value}")
            if safe_style:
                safe = f' style="{escape(";".join(safe_style), quote=True)}"'
        self.parts.append(f"<{tag}{safe}>")
        if tag not in _VOID_TAGS:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag.lower() not in _VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag not in self.stack:
            return
        while self.stack:
            opened = self.stack.pop()
            self.parts.append(f"</{opened}>")
            if opened == tag:
                break

    def handle_data(self, data):
        self.parts.append(escape(data))

    def close(self):
        super().close()
        while self.stack:
            self.parts.append(f"</{self.stack.pop()}>")


def _clean_html(value):
    if not isinstance(value, str):
        raise ValueError("Text článku musí být text.")
    parser = _ArticleSanitizer()
    parser.feed(value[:500000])
    parser.close()
    return "".join(parser.parts)


def _slugify(value):
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value or "zapisek"


def _text(data, key, required=False, limit=500):
    value = data.get(key, "")
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(f"Pole {key} musí být text.")
    value = value.strip()
    if required and not value:
        raise ValueError("Vyplň název článku.")
    if len(value) > limit:
        raise ValueError(f"Pole {key} je příliš dlouhé.")
    return value


def _list(data, key, allowed=None):
    value = data.get(key, [])
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"Pole {key} musí být seznam.")
    result = []
    for item in value:
        if not isinstance(item, str):
            raise ValueError(f"Položky v {key} musí být text.")
        item = item.strip()
        if item and item not in result and (allowed is None or item in allowed):
            result.append(item)
    return result


def _values(data):
    if not isinstance(data, dict):
        raise ValueError("Neplatná data článku.")
    title = _text(data, "title", True, 180)
    slug = _slugify(_text(data, "slug", False, 180) or title)
    excerpt = _text(data, "excerpt", False, 1200)
    category = _text(data, "category", False, 80) or "Oznámení"
    body_html = _clean_html(data.get("body_html", ""))
    cover_image = _text(data, "cover_image", False, 2000)
    cover_class = _text(data, "cover_class", False, 40)
    cover_eyebrow = _text(data, "cover_eyebrow", False, 80)
    author = _text(data, "author", False, 120)
    status = data.get("status", "draft")
    if status not in {"draft", "published", "archived"}:
        raise ValueError("Neplatný stav článku.")
    placements = _list(data, "placements")
    if not placements:
        placements = ["zapiski"]
    tags = _list(data, "tags")
    try:
        book_id = int(data["book_id"]) if data.get("book_id") not in (None, "") else None
        volume_id = int(data["volume_id"]) if data.get("volume_id") not in (None, "") else None
    except (TypeError, ValueError):
        raise ValueError("Vybraná kniha nebo svazek není platný.")
    if category != "Knihy":
        book_id = None
        volume_id = None
    elif book_id is None and volume_id is not None:
        raise ValueError("Nejdřív vyber knihu.")
    published_at = data.get("published_at")
    if published_at:
        try:
            datetime.fromisoformat(str(published_at).replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("Neplatné datum publikování.")
    return {
        "title": title, "slug": slug, "excerpt": excerpt, "body_html": body_html,
        "category": category, "tags": tags, "cover_image": cover_image,
        "cover_class": cover_class, "cover_eyebrow": cover_eyebrow,
        "author": author, "status": status, "placements": placements,
        "book_id": book_id, "volume_id": volume_id,
        "published_at": published_at,
    }


def _serialize(row):
    item = dict(row)
    for key in ("tags", "placements"):
        item[key] = list(item.get(key) or [])
    for key in ("created_at", "updated_at", "published_at"):
        value = item.get(key)
        item[key] = value.isoformat() if value else None
    item["book_id"] = item.get("book_id")
    item["volume_id"] = item.get("volume_id")
    item["resolved_cover_image"] = item.get("resolved_cover_image") or item.get("cover_image") or ""
    item["resolved_cover_class"] = item.get("resolved_cover_class") or item.get("cover_class") or "picnic"
    item["resolved_cover_eyebrow"] = item.get("resolved_cover_eyebrow") or item.get("cover_eyebrow") or item.get("category") or ""
    item["resolved_thumbnail_image"] = item.get("resolved_thumbnail_image") or ""
    item["resolved_thumbnail_class"] = item.get("resolved_thumbnail_class") or "picnic"
    return item


def _get_articles(where="", params=()):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            f"""SELECT a.id, a.slug, a.title, a.excerpt, a.body_html, a.category, a.tags,
                       a.cover_image, a.cover_class, a.cover_eyebrow, a.author, a.status,
                       a.placements, a.book_id, a.volume_id, a.published_at, a.created_at, a.updated_at,
                       /* Article hero cover and list thumbnail are separate assets.
                          resolved_cover_image remains the article-specific hero image.
                          The thumbnail is inherited only from volume -> book -> category. */
                       NULLIF(a.cover_image, '') AS resolved_cover_image,
                       COALESCE(NULLIF(a.cover_class, ''), 'picnic') AS resolved_cover_class,
                       COALESCE(NULLIF(a.cover_eyebrow, ''), a.category) AS resolved_cover_eyebrow,
                       COALESCE(NULLIF(vs.cover_image, ''), NULLIF(bs.cover_image, ''), NULLIF(cs.cover_image, '')) AS resolved_thumbnail_image,
                       COALESCE(NULLIF(vs.cover_class, ''), NULLIF(bs.cover_class, ''), NULLIF(cs.cover_class, ''), 'picnic') AS resolved_thumbnail_class
                FROM newsletter_articles a
                LEFT JOIN newsletter_cover_settings vs
                  ON vs.scope_type = 'volume' AND vs.volume_id = a.volume_id
                LEFT JOIN newsletter_cover_settings bs
                  ON bs.scope_type = 'book' AND bs.book_id = a.book_id
                LEFT JOIN newsletter_cover_settings cs
                  ON cs.scope_type = 'category' AND cs.category = a.category
                {where.replace('status', 'a.status').replace('placements', 'a.placements')}
                ORDER BY COALESCE(a.published_at, a.created_at) DESC, a.id DESC""",
            params,
        )
        return [_serialize(row) for row in cursor.fetchall()]
    finally:
        connection.close()





def _validate_book_volume(cursor, values):
    if values["book_id"] is None:
        return
    cursor.execute("SELECT id, uses_volumes FROM books WHERE id = ?", (values["book_id"],))
    book = cursor.fetchone()
    if not book:
        raise ValueError("Vybraná kniha už neexistuje.")
    if values["volume_id"] is not None:
        special_standalone = str(book.get("title") or "").strip().casefold() in {"aeil", "vespera"}
        if not book.get("uses_volumes") or special_standalone:
            raise ValueError("Tato kniha nemá výběr svazků.")
        cursor.execute("SELECT id FROM volumes WHERE id = ? AND book_id = ?", (values["volume_id"], values["book_id"]))
        if not cursor.fetchone():
            raise ValueError("Vybraný svazek nepatří do této knihy.")


def _slug_conflict(cursor, slug, exclude_id=None):
    if exclude_id is None:
        cursor.execute("SELECT id FROM newsletter_articles WHERE slug = ?", (slug,))
    else:
        cursor.execute("SELECT id FROM newsletter_articles WHERE slug = ? AND id <> ?", (slug, exclude_id))
    return bool(cursor.fetchone())


@newsletter_articles_bp.get("/api/admin/newsletter/catalog")
@require_permission("content.manage")
def admin_newsletter_catalog():
    """Return the live book/volume hierarchy; never duplicate book records."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, title, type, uses_volumes FROM books ORDER BY id")
        books = [dict(row) for row in cursor.fetchall()]
        cursor.execute("SELECT id, book_id, number, title FROM volumes ORDER BY book_id, number NULLS FIRST, number, id")
        volumes = [dict(row) for row in cursor.fetchall()]
        by_book = {}
        for volume in volumes:
            by_book.setdefault(int(volume["book_id"]), []).append(volume)
        for book in books:
            special_standalone = str(book.get("title") or "").strip().casefold() in {"aeil", "vespera"}
            book["uses_volumes"] = bool(book.get("uses_volumes")) and not special_standalone
            book["volumes"] = by_book.get(int(book["id"]), []) if book["uses_volumes"] else []
        cursor.execute("SELECT scope_type, scope_key, category, book_id, volume_id, cover_image, cover_class, cover_eyebrow FROM newsletter_cover_settings ORDER BY scope_type, scope_key")
        covers = [dict(row) for row in cursor.fetchall()]
        return jsonify({"books": books, "covers": covers})
    finally:
        connection.close()


@newsletter_articles_bp.put("/api/admin/newsletter/covers")
@require_permission("content.manage")
def save_newsletter_cover_setting():
    data = request.get_json(silent=True) or {}
    scope_type = data.get("scope_type")
    scope_key = str(data.get("scope_key") or "").strip()
    category = str(data.get("category") or "").strip()
    cover_image = _text(data, "cover_image", False, 2000)
    cover_class = _text(data, "cover_class", False, 40) or "picnic"
    cover_eyebrow = _text(data, "cover_eyebrow", False, 80)
    if scope_type not in {"category", "book", "volume"} or not scope_key or not cover_image:
        return jsonify({"message": "Vyber úroveň a nahraj obrázek obálky."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        book_id = None
        volume_id = None
        if scope_type == "category":
            allowed = {"Ze zákulisí", "Knihy", "Postavy", "Hudba", "Videa", "Komunita", "Oznámení"}
            if scope_key not in allowed:
                return jsonify({"message": "Neznámá rubrika."}), 400
            category = scope_key
        elif scope_type == "book":
            try: book_id = int(scope_key)
            except ValueError: return jsonify({"message": "Neplatná kniha."}), 400
            cursor.execute("SELECT id FROM books WHERE id = ?", (book_id,))
            if not cursor.fetchone(): return jsonify({"message": "Kniha nebyla nalezena."}), 404
        else:
            try: volume_id = int(scope_key)
            except ValueError: return jsonify({"message": "Neplatný svazek."}), 400
            cursor.execute("SELECT id, book_id FROM volumes WHERE id = ?", (volume_id,))
            volume = cursor.fetchone()
            if not volume: return jsonify({"message": "Svazek nebyl nalezen."}), 404
            book_id = volume["book_id"]
        cursor.execute(
            """INSERT INTO newsletter_cover_settings
               (scope_type, scope_key, category, book_id, volume_id, cover_image, cover_class, cover_eyebrow, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
               ON CONFLICT (scope_type, scope_key) DO UPDATE SET
                 category=EXCLUDED.category, book_id=EXCLUDED.book_id, volume_id=EXCLUDED.volume_id,
                 cover_image=EXCLUDED.cover_image, cover_class=EXCLUDED.cover_class,
                 cover_eyebrow=EXCLUDED.cover_eyebrow, updated_at=NOW()""",
            (scope_type, scope_key, category, book_id, volume_id, cover_image, cover_class, cover_eyebrow),
        )
        connection.commit()
        cursor.execute(
            "SELECT cover_image FROM newsletter_cover_settings WHERE scope_type = ? AND scope_key = ?",
            (scope_type, scope_key),
        )
        saved = cursor.fetchone()
        if not saved or not saved.get("cover_image"):
            return jsonify({"message": "Obálku se nepodařilo ověřit po uložení."}), 500
        return jsonify({"message": "Výchozí obálka byla uložena.", "cover_image": saved["cover_image"], "scope_type": scope_type, "scope_key": scope_key})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@newsletter_articles_bp.get("/api/newsletter/articles")
def public_newsletter_articles():
    articles = _get_articles(
        """WHERE status = 'published'
           AND (published_at IS NULL OR published_at <= NOW())
           AND 'zapiski' = ANY(placements)"""
    )
    return jsonify({"articles": articles})


@newsletter_articles_bp.get("/api/admin/newsletter/articles")
@require_permission("content.manage")
def admin_newsletter_articles():
    return jsonify({"articles": _get_articles()})


@newsletter_articles_bp.post("/api/admin/newsletter/articles")
@require_permission("content.manage")
def create_newsletter_article():
    data = request.get_json(silent=True) or {}
    try:
        values = _values(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        _validate_book_volume(cursor, values)
        if _slug_conflict(cursor, values["slug"]):
            return jsonify({"message": "Tato URL adresa už u jiného článku existuje."}), 409
        cursor.execute(
            """INSERT INTO newsletter_articles
               (slug, title, excerpt, body_html, category, tags, cover_image,
                cover_class, cover_eyebrow, author, status, placements, book_id, volume_id, published_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                       CASE WHEN ? = 'published' THEN COALESCE(?::timestamptz, NOW()) ELSE NULL END)
               RETURNING id""",
            (
                values["slug"], values["title"], values["excerpt"], values["body_html"],
                values["category"], values["tags"], values["cover_image"],
                values["cover_class"], values["cover_eyebrow"], values["author"],
                values["status"], values["placements"], values["book_id"], values["volume_id"], values["status"], values["published_at"],
            ),
        )
        article_id = cursor.fetchone()["id"]
        connection.commit()
        return jsonify({"message": "Článek byl vytvořen.", "id": article_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@newsletter_articles_bp.put("/api/admin/newsletter/articles/<int:article_id>")
@require_permission("content.manage")
def update_newsletter_article(article_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _values(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        _validate_book_volume(cursor, values)
        if _slug_conflict(cursor, values["slug"], article_id):
            return jsonify({"message": "Tato URL adresa už u jiného článku existuje."}), 409
        cursor.execute(
            """UPDATE newsletter_articles
               SET slug=?, title=?, excerpt=?, body_html=?, category=?, tags=?,
                   cover_image=?, cover_class=?, cover_eyebrow=?, author=?,
                   status=?, placements=?, book_id=?, volume_id=?,
                   published_at=CASE
                     WHEN ? = 'published' THEN COALESCE(published_at, ?::timestamptz, NOW())
                     ELSE NULL END,
                   updated_at=NOW()
               WHERE id=? RETURNING id""",
            (
                values["slug"], values["title"], values["excerpt"], values["body_html"],
                values["category"], values["tags"], values["cover_image"],
                values["cover_class"], values["cover_eyebrow"], values["author"],
                values["status"], values["placements"], values["book_id"], values["volume_id"],
                values["status"], values["published_at"], article_id,
            ),
        )
        if not cursor.fetchone():
            connection.rollback()
            return jsonify({"message": "Článek nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"message": "Článek byl uložen."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@newsletter_articles_bp.delete("/api/admin/newsletter/articles/<int:article_id>")
@require_permission("content.manage")
def archive_newsletter_article(article_id):
    """Archive rather than hard-delete so its discussion and reactions survive."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """UPDATE newsletter_articles
               SET status='archived', published_at=NULL, updated_at=NOW()
               WHERE id=? RETURNING id""",
            (article_id,),
        )
        if not cursor.fetchone():
            connection.rollback()
            return jsonify({"message": "Článek nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"message": "Článek byl archivován. Komentáře zůstaly zachované."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
