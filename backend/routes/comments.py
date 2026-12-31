"""Authenticated comments for content resources (initial pilot: chapters)."""
from flask import Blueprint, jsonify, request
from html import escape
from html.parser import HTMLParser
import re

from database.database import get_connection
from routes.authorization import resource_is_accessible, user_roles
from routes.notifications import create_notification
from routes.user_auth import require_user

comments_bp = Blueprint("comments", __name__)

ALLOWED_EMOJIS = {"❤️", "😂", "😍", "😮", "👏", "😢", "🔥", "👍"}
class _CommentSanitizer(HTMLParser):
    """Allow only basic inline formatting and a validated text color."""
    ALLOWED_TAGS = {"strong", "b", "em", "i", "span", "br", "div", "p"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.output = []
        self.plain_text = []
        self.stack = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag == "img":
            attributes = dict(attrs)
            emoji_id = attributes.get("data-iu-emoji") or re.search(
                r"/emoji/(4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9])\\.webp(?:$|[?#])",
                attributes.get("src") or "",
            )
            if isinstance(emoji_id, re.Match):
                emoji_id = emoji_id.group(1)
            if emoji_id and re.fullmatch(r"(?:4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9])", str(emoji_id)):
                token = f":iu_{emoji_id}:"
                self.output.append(escape(token))
                self.plain_text.append(token)
            return
        if tag not in self.ALLOWED_TAGS:
            return
        if tag == "br":
            self.output.append("<br>")
            self.plain_text.append("\n")
            return
        if tag == "span":
            attrs = dict(attrs)
            raw_style = (attrs.get("style") or "")
            safe_styles = []
            color_match = re.search(
                r"(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,8}|rgb\([^;]*\))\s*(?:;|$)",
                raw_style,
                re.I,
            )
            weight_match = re.search(r"(?:^|;)\s*font-weight\s*:\s*(normal|bold|[6-9]00)\s*(?:;|$)", raw_style, re.I)
            italic_match = re.search(r"(?:^|;)\s*font-style\s*:\s*(normal|italic|oblique)\s*(?:;|$)", raw_style, re.I)
            if color_match:
                candidate = color_match.group(1)
                rgb_match = re.fullmatch(
                    r"rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)",
                    candidate,
                    re.I,
                )
                if candidate.startswith("#"):
                    safe_styles.append(f"color:{candidate}")
                elif rgb_match and all(0 <= int(channel) <= 255 for channel in rgb_match.groups()):
                    red, green, blue = (int(channel) for channel in rgb_match.groups())
                    safe_styles.append(f"color:rgb({red}, {green}, {blue})")
            if weight_match:
                safe_styles.append(f"font-weight:{weight_match.group(1)}")
            if italic_match:
                safe_styles.append(f"font-style:{italic_match.group(1)}")
            style_attr = f' style="{";".join(safe_styles)}"' if safe_styles else ""
            self.output.append(f"<span{style_attr}>")
        else:
            self.output.append(f"<{tag}>")
        self.stack.append(tag)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag not in self.stack:
            return
        while self.stack:
            opened = self.stack.pop()
            self.output.append(f"</{opened}>")
            if opened == tag:
                break

    def handle_data(self, data):
        self.output.append(escape(data))
        self.plain_text.append(data)

    def close(self):
        super().close()
        while self.stack:
            self.output.append(f"</{self.stack.pop()}>")

    @property
    def clean_html(self):
        return "".join(self.output)

    @property
    def text_content(self):
        return "".join(self.plain_text)


def _sanitize_comment_body(raw_body, max_chars=3000):
    if not isinstance(raw_body, str):
        return None
    # Convert the old toolbar's color tokens to actual HTML before sanitizing.
    raw_body = re.sub(
        r"\[color=(#[0-9a-fA-F]{3,8})\]([\s\S]*?)\[/color\]",
        lambda match: f'<span style="color:{match.group(1)}">{match.group(2)}</span>',
        raw_body,
    )
    parser = _CommentSanitizer()
    parser.feed(raw_body)
    parser.close()
    visible_text = parser.text_content.strip()
    if not visible_text or len(visible_text) > max_chars:
        return None
    return parser.clean_html


def _chapter_is_accessible(cursor, chapter_id, user_id):
    # Komentáře nejsou omezené jen na pilotní knihu (ID 1).
    # Každá publikovaná kapitola používá vlastní hierarchické oprávnění
    # chapter:{id}, které zároveň respektuje nadřazenou knihu, díl i část.
    cursor.execute(
        "SELECT id, book_id, status FROM chapters WHERE id = ?",
        (chapter_id,),
    )
    chapter = cursor.fetchone()
    if not chapter or chapter["status"] != "published":
        return False
    return resource_is_accessible(cursor, f"chapter:{chapter_id}", user_id)


def _book_is_accessible(cursor, book_id, user_id):
    cursor.execute("SELECT id FROM books WHERE id = ?", (book_id,))
    if not cursor.fetchone():
        return False
    return resource_is_accessible(cursor, f"book:{book_id}", user_id)


def _resource_is_accessible(cursor, resource_type, resource_id, user_id):
    if resource_type == "community_thread":
        cursor.execute("SELECT id FROM hvezdny_sum_threads WHERE id = ? AND status = 'published'", (resource_id,))
        return bool(cursor.fetchone())
    if resource_type == "calendar_event":
        cursor.execute("SELECT id FROM calendar_events WHERE id = ? AND status = 'published' AND comments_enabled = TRUE", (resource_id,))
        return bool(cursor.fetchone())
    if resource_type == "chapter":
        return _chapter_is_accessible(cursor, resource_id, user_id)
    if resource_type == "book":
        return _book_is_accessible(cursor, resource_id, user_id)
    if resource_type == "books_home":
        return int(resource_id) == 1
    if resource_type == "soundtrack_home":
        return int(resource_id) == 1 and resource_is_accessible(cursor, "section:soundtrack", user_id)
    if resource_type == "videos_home":
        return int(resource_id) == 1 and resource_is_accessible(cursor, "section:filmoteka", user_id)
    if resource_type == "video":
        cursor.execute("SELECT id, published FROM media_videos WHERE id = ?", (resource_id,))
        video = cursor.fetchone()
        if not video or not video["published"] or not resource_is_accessible(cursor, f"video:{int(resource_id)}", user_id):
            return False
        from routes.videos import _video_contexts_accessible
        return _video_contexts_accessible(cursor, int(resource_id), user_id)
    if resource_type == "newsletter_article":
        cursor.execute(
            "SELECT id FROM newsletter_articles WHERE id = ? AND status = 'published'",
            (resource_id,),
        )
        return bool(cursor.fetchone())
    if resource_type == "track":
        cursor.execute("SELECT id, published FROM music_tracks WHERE id = ?", (resource_id,))
        track = cursor.fetchone()
        return bool(track and track["published"] and resource_is_accessible(cursor, "section:soundtrack", user_id))
    if resource_type == "character":
        cursor.execute(
            "SELECT id, book_id FROM characters WHERE id = ?",
            (resource_id,),
        )
        character = cursor.fetchone()
        if not character:
            return False
        book_id = int(character["book_id"])
        return (
            resource_is_accessible(cursor, f"book:{book_id}", user_id)
            and resource_is_accessible(cursor, f"character:{int(character['id'])}", user_id)
        )
    if resource_type in {"aeil_map", "aeil_dictionary", "aeil_races"}:
        # Statické sekce světa AEIL mají vlastní oddělená vlákna komentářů.
        return int(resource_id) == 1 and resource_is_accessible(cursor, "book:2", user_id)
    if resource_type == "vespera_character":
        cursor.execute(
            "SELECT id, book_id FROM vespera_characters WHERE id = ? AND book_id = 3",
            (resource_id,),
        )
        character = cursor.fetchone()
        if not character:
            return False
        return (
            resource_is_accessible(cursor, "book:3", user_id)
            and resource_is_accessible(
                cursor, f"vespera_character:{int(character['id'])}", user_id
            )
        )
    return False


def _comment_payloads(cursor, resource_type, resource_id, current_user_id):
    cursor.execute(
        """SELECT c.id, c.resource_type, c.resource_id, c.parent_id, c.user_id,
                  c.body, c.created_at, c.updated_at, c.deleted_at,
                  u.username, u.display_name, u.avatar_url
           FROM app_content_comments c
           JOIN app_users u ON u.id = c.user_id
           WHERE c.resource_type = ?
             AND c.resource_id = ?
           ORDER BY c.created_at ASC, c.id ASC""",
        (resource_type, resource_id),
    )
    rows = cursor.fetchall()
    ids = [int(row["id"]) for row in rows]
    reactions_by_comment = {comment_id: [] for comment_id in ids}
    if ids:
        cursor.execute(
            """SELECT comment_id, emoji, COUNT(*) AS reaction_count,
                      BOOL_OR(user_id = ?) AS reacted_by_me
               FROM app_content_comment_reactions
               WHERE comment_id = ANY(?::bigint[])
               GROUP BY comment_id, emoji
               ORDER BY emoji""",
            (current_user_id, ids),
        )
        for reaction in cursor.fetchall():
            reactions_by_comment[int(reaction["comment_id"])].append({
                "emoji": reaction["emoji"],
                "count": int(reaction["reaction_count"]),
                "reacted_by_me": bool(reaction["reacted_by_me"]),
            })

    can_manage = _can_manage_others(cursor, current_user_id)
    return [{
        "id": int(row["id"]),
        "parent_id": int(row["parent_id"]) if row["parent_id"] is not None else None,
        "user_id": int(row["user_id"]),
        "body": "[Komentář byl odstraněn.]" if row["deleted_at"] else row["body"],
        "is_deleted": row["deleted_at"] is not None,
        "can_manage": can_manage,
        "created_at": row["created_at"].isoformat() if row["created_at"] else None,
        "updated_at": row["updated_at"].isoformat() if row["updated_at"] else None,
        "username": row["username"],
        "display_name": row["display_name"] or row["username"],
        "avatar_url": row["avatar_url"] or "",
        "is_mine": int(row["user_id"]) == int(current_user_id),
        "reactions": reactions_by_comment.get(int(row["id"]), []),
    } for row in rows]


def _can_manage_others(cursor, user_id):
    roles = set(user_roles(cursor, user_id))
    return bool(roles.intersection({"owner", "admin"}))


def _comment_and_resource(cursor, comment_id, user_id):
    cursor.execute(
        """SELECT id, resource_type, resource_id, parent_id, user_id, body
           FROM app_content_comments
           WHERE id = ? AND deleted_at IS NULL""",
        (comment_id,),
    )
    comment = cursor.fetchone()
    if not comment or comment["resource_type"] not in {
        "chapter", "book", "track", "video", "books_home", "soundtrack_home", "videos_home", "character", "vespera_character",
        "aeil_map", "aeil_dictionary", "aeil_races", "newsletter_article", "community_thread", "calendar_event"
    }:
        return None
    if not _resource_is_accessible(
        cursor, comment["resource_type"], int(comment["resource_id"]), user_id
    ):
        return None
    return comment


@comments_bp.get("/api/comments/community-thread/<int:thread_id>")
@require_user
def list_community_thread_comments(thread_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "community_thread", thread_id, request.user_id):
            return jsonify({"message": "Toto téma není dostupné."}), 404
        comments = _comment_payloads(cursor, "community_thread", thread_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/community-thread/<int:thread_id>")
@require_user
def create_community_thread_comment(thread_id):
    return _create_resource_comment("community_thread", thread_id)


@comments_bp.get("/api/comments/chapter/<int:chapter_id>")
@require_user
def list_chapter_comments(chapter_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _chapter_is_accessible(cursor, chapter_id, request.user_id):
            return jsonify({"message": "K této kapitole nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "chapter", chapter_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


def _create_resource_comment(resource_type, resource_id):
    data = request.get_json(silent=True) or {}
    body = _sanitize_comment_body(data.get("body"))
    parent_id = data.get("parent_id")
    if body is None:
        return jsonify({"message": "Komentář musí obsahovat 1 až 3000 znaků."}), 400
    if parent_id is not None:
        try:
            parent_id = int(parent_id)
        except (TypeError, ValueError):
            return jsonify({"message": "Neplatná odpověď."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, resource_type, resource_id, request.user_id):
            return jsonify({"message": "K tomuto obsahu nemáš přístup."}), 403

        parent = None
        if parent_id is not None:
            parent = _comment_and_resource(cursor, parent_id, request.user_id)
            if (not parent
                    or parent["resource_type"] != resource_type
                    or int(parent["resource_id"]) != resource_id
                    or parent["parent_id"] is not None):
                return jsonify({"message": "Na tento komentář nelze odpovědět."}), 400

        cursor.execute(
            """INSERT INTO app_content_comments
                 (resource_type, resource_id, parent_id, user_id, body)
               VALUES (?, ?, ?, ?, ?)
               RETURNING id""",
            (resource_type, resource_id, parent_id, request.user_id, body),
        )
        comment_id = int(cursor.fetchone()["id"])

        # Badge activity is recorded only after the comment has been accepted and inserted.
        from services.badge_awards import record_badge_event
        record_badge_event(
            cursor, request.user_id, "comment_created",
            reference_key=f"comment:{comment_id}", subject_key=str(resource_id),
            event_data={"text": body, "resource_type": resource_type, "resource_id": resource_id},
        )

        if parent and int(parent["user_id"]) != int(request.user_id):
            cursor.execute(
                "SELECT COALESCE(NULLIF(display_name, ''), username) AS display_name FROM app_users WHERE id = ?",
                (request.user_id,),
            )
            actor = cursor.fetchone()
            if resource_type == "chapter":
                target_url = f"/books/nezacalo/chapters/{resource_id}"
            elif resource_type == "books_home":
                target_url = "/books"
            elif resource_type == "soundtrack_home":
                target_url = "/soundtracks"
            elif resource_type in {"videos_home", "video"}:
                target_url = "/videos"
            elif resource_type == "newsletter_article":
                target_url = "/community/newsletter"
            elif resource_type == "calendar_event":
                target_url = "/community/calendar"
            elif resource_type == "track":
                cursor.execute("SELECT slug FROM music_tracks WHERE id = ?", (resource_id,))
                track_row = cursor.fetchone()
                target_url = f"/soundtracks/{track_row['slug']}" if track_row and track_row["slug"] else "/soundtracks"
            elif resource_type == "vespera_character":
                target_url = f"/books/vespera/characters/{resource_id}"
            elif resource_type == "aeil_map":
                target_url = "/books/aeil/map"
            elif resource_type == "aeil_dictionary":
                target_url = "/books/aeil/word"
            elif resource_type == "aeil_races":
                target_url = "/books/aeil/races"
            elif resource_type == "character":
                cursor.execute(
                    "SELECT book_id FROM characters WHERE id = ?",
                    (resource_id,),
                )
                character_row = cursor.fetchone()
                character_book_id = int(character_row["book_id"]) if character_row else 1
                target_url = f"/project/{character_book_id}/characters/{resource_id}"
            else:
                target_url = "/books/nezacalo"
            create_notification(
                cursor,
                int(parent["user_id"]),
                "comment_reply",
                "Nová odpověď na komentář",
                f"{actor['display_name'] if actor else 'Člen'} odpověděl/a na tvůj komentář.",
                target_url,
                {"comment_id": comment_id, f"{resource_type}_id": resource_id},
            )
        connection.commit()
        return jsonify({"message": "Komentář byl přidán.", "id": comment_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@comments_bp.post("/api/comments/chapter/<int:chapter_id>")
@require_user
def create_chapter_comment(chapter_id):
    return _create_resource_comment("chapter", chapter_id)


@comments_bp.get("/api/comments/book/<int:book_id>")
@require_user
def list_book_comments(book_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _book_is_accessible(cursor, book_id, request.user_id):
            return jsonify({"message": "K této knize nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "book", book_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/book/<int:book_id>")
@require_user
def create_book_comment(book_id):
    return _create_resource_comment("book", book_id)


@comments_bp.get("/api/comments/soundtrack-home")
@require_user
def list_soundtrack_home_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "soundtrack_home", 1, request.user_id):
            return jsonify({"message": "K sekci Soundtrack nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "soundtrack_home", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/soundtrack-home")
@require_user
def create_soundtrack_home_comment():
    return _create_resource_comment("soundtrack_home", 1)


@comments_bp.get("/api/comments/videos-home")
@require_user
def list_videos_home_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "videos_home", 1, request.user_id):
            return jsonify({"message": "K Filmotéce nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "videos_home", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/videos-home")
@require_user
def create_videos_home_comment():
    return _create_resource_comment("videos_home", 1)


@comments_bp.get("/api/comments/video/<int:video_id>")
@require_user
def list_video_comments(video_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "video", video_id, request.user_id):
            return jsonify({"message": "K tomuto videu nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "video", video_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/video/<int:video_id>")
@require_user
def create_video_comment(video_id):
    return _create_resource_comment("video", video_id)


@comments_bp.get("/api/comments/track/<int:track_id>")
@require_user
def list_track_comments(track_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "track", track_id, request.user_id):
            return jsonify({"message": "K této skladbě nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "track", track_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/track/<int:track_id>")
@require_user
def create_track_comment(track_id):
    return _create_resource_comment("track", track_id)


@comments_bp.get("/api/comments/character/<int:character_id>")
@require_user
def list_character_comments(character_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "character", character_id, request.user_id):
            return jsonify({"message": "K této postavě nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "character", character_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/character/<int:character_id>")
@require_user
def create_character_comment(character_id):
    return _create_resource_comment("character", character_id)


@comments_bp.get("/api/comments/vespera-character/<int:character_id>")
@require_user
def list_vespera_character_comments(character_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "vespera_character", character_id, request.user_id):
            return jsonify({"message": "K této postavě nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "vespera_character", character_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/vespera-character/<int:character_id>")
@require_user
def create_vespera_character_comment(character_id):
    return _create_resource_comment("vespera_character", character_id)


@comments_bp.get("/api/comments/aeil-map")
@require_user
def list_aeil_map_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "aeil_map", 1, request.user_id):
            return jsonify({"message": "K mapě AEIL nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "aeil_map", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/aeil-map")
@require_user
def create_aeil_map_comment():
    return _create_resource_comment("aeil_map", 1)


@comments_bp.get("/api/comments/aeil-dictionary")
@require_user
def list_aeil_dictionary_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "aeil_dictionary", 1, request.user_id):
            return jsonify({"message": "Ke slovníku AEIL nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "aeil_dictionary", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/aeil-dictionary")
@require_user
def create_aeil_dictionary_comment():
    return _create_resource_comment("aeil_dictionary", 1)


@comments_bp.get("/api/comments/aeil-races")
@require_user
def list_aeil_races_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "aeil_races", 1, request.user_id):
            return jsonify({"message": "K rasám AEIL nemáš přístup."}), 403
        comments = _comment_payloads(cursor, "aeil_races", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/aeil-races")
@require_user
def create_aeil_races_comment():
    return _create_resource_comment("aeil_races", 1)


@comments_bp.patch("/api/comments/<int:comment_id>")
@require_user
def edit_comment(comment_id):
    data = request.get_json(silent=True) or {}
    body = _sanitize_comment_body(data.get("body"))
    if body is None:
        return jsonify({"message": "Komentář musí obsahovat 1 až 3000 znaků."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        comment = _comment_and_resource(cursor, comment_id, request.user_id)
        if not comment:
            return jsonify({"message": "Komentář nebyl nalezen."}), 404
        if int(comment["user_id"]) != int(request.user_id) and not _can_manage_others(cursor, request.user_id):
            return jsonify({"message": "Tento komentář nemůžeš upravit."}), 403
        cursor.execute(
            "UPDATE app_content_comments SET body = ?, updated_at = NOW() WHERE id = ?",
            (body, comment_id),
        )
        connection.commit()
        return jsonify({"message": "Komentář byl upraven."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@comments_bp.delete("/api/comments/<int:comment_id>")
@require_user
def delete_comment(comment_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        comment = _comment_and_resource(cursor, comment_id, request.user_id)
        if not comment:
            return jsonify({"message": "Komentář nebyl nalezen."}), 404
        if int(comment["user_id"]) != int(request.user_id) and not _can_manage_others(cursor, request.user_id):
            return jsonify({"message": "Tento komentář nemůžeš smazat."}), 403
        cursor.execute(
            "UPDATE app_content_comments SET deleted_at = NOW(), body = '[Komentář byl odstraněn.]', updated_at = NOW() WHERE id = ?",
            (comment_id,),
        )
        connection.commit()
        return jsonify({"message": "Komentář byl odstraněn."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@comments_bp.get("/api/comments/newsletter-article/<int:article_id>")
@require_user
def list_newsletter_article_comments(article_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "newsletter_article", article_id, request.user_id):
            return jsonify({"message": "Tento článek není dostupný."}), 404
        comments = _comment_payloads(cursor, "newsletter_article", article_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/newsletter-article/<int:article_id>")
@require_user
def create_newsletter_article_comment(article_id):
    return _create_resource_comment("newsletter_article", article_id)


@comments_bp.post("/api/comments/<int:comment_id>/reactions")
@require_user
def toggle_comment_reaction(comment_id):
    data = request.get_json(silent=True) or {}
    emoji = data.get("emoji")
    is_custom_emoji = (
        isinstance(emoji, str)
        and re.fullmatch(r":iu_(?:4[0-9]|5[0-9]|6[0-9]|7[0-9]|8[0-7]|9[2-9]|10[0-9]):", emoji)
        is not None
    )
    if not isinstance(emoji, str) or (emoji not in ALLOWED_EMOJIS and not is_custom_emoji):
        return jsonify({"message": "Tato reakce není povolená."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        comment = _comment_and_resource(cursor, comment_id, request.user_id)
        if not comment:
            return jsonify({"message": "Komentář nebyl nalezen."}), 404
        cursor.execute(
            """DELETE FROM app_content_comment_reactions
               WHERE comment_id = ? AND user_id = ? AND emoji = ?""",
            (comment_id, request.user_id, emoji),
        )
        removed = cursor.rowcount > 0
        if not removed:
            cursor.execute(
                """INSERT INTO app_content_comment_reactions (comment_id, user_id, emoji)
                   VALUES (?, ?, ?) ON CONFLICT DO NOTHING""",
                (comment_id, request.user_id, emoji),
            )
            owner_id = int(comment["user_id"]) if comment.get("user_id") is not None else None
            if owner_id and owner_id != int(request.user_id):
                from services.badge_awards import record_badge_event
                record_badge_event(
                    cursor, owner_id, "reaction_received",
                    reference_key=f"comment-reaction:{comment_id}:{request.user_id}:{emoji}",
                    subject_key=str(comment_id),
                    event_data={
                        "comment_id": comment_id,
                        "reactor_id": request.user_id,
                        "emoji": emoji,
                        "resource_type": comment["resource_type"],
                        "resource_id": comment["resource_id"],
                    },
                )
        connection.commit()
        return jsonify({"message": "Reakce byla odebrána." if removed else "Reakce byla přidána."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@comments_bp.get("/api/comments/books-home")
@require_user
def list_books_home_comments():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        comments = _comment_payloads(cursor, "books_home", 1, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/books-home")
@require_user
def create_books_home_comment():
    return _create_resource_comment("books_home", 1)


@comments_bp.get("/api/comments/calendar-event/<int:event_id>")
@require_user
def list_calendar_event_comments(event_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _resource_is_accessible(cursor, "calendar_event", event_id, request.user_id):
            return jsonify({"message": "Komentáře k této události nejsou dostupné."}), 404
        comments = _comment_payloads(cursor, "calendar_event", event_id, request.user_id)
        return jsonify({"comments": comments, "count": len(comments)})
    finally:
        connection.close()


@comments_bp.post("/api/comments/calendar-event/<int:event_id>")
@require_user
def create_calendar_event_comment(event_id):
    return _create_resource_comment("calendar_event", event_id)
