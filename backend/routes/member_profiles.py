"""Community member directory, public profile preferences, favorites and playlists."""
import os
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import quote

import requests
from flask import Blueprint, jsonify, request

from database.database import get_connection
from routes.user_auth import require_user, _current_user_id
from routes.authorization import filter_accessible_rows, resource_is_accessible
from services.private_media_storage import storage_credentials

member_profiles_bp = Blueprint("member_profiles", __name__)

FAVORITE_TYPES = {"book", "volume", "character", "track", "video", "quote"}
MAX_FAVORITES = 50
MAX_PLAYLISTS = 20
MAX_TRACKS_PER_PLAYLIST = 100


def _public_quote_exists(cursor, quote_id):
    """Quotes are public promotional excerpts; their parent content can remain locked."""
    cursor.execute(
        """
        SELECT q.id
        FROM character_quotes q
        JOIN characters c ON c.id=q.character_id
        JOIN books b ON b.id=c.book_id
        WHERE q.id=?
          AND BTRIM(COALESCE(q.quote,'')) <> ''
          AND COALESCE(c.published,1)=1
          AND COALESCE(b.status,'') NOT IN ('archived','deleted')
        """,
        (quote_id,),
    )
    return cursor.fetchone() is not None


@member_profiles_bp.get("/api/community/daily-quote")
def get_daily_quote():
    """Return one shared public quote for the current Europe/Prague calendar day."""
    viewer_id = _current_user_id()
    today = datetime.now(ZoneInfo("Europe/Prague")).date()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        quote_row = None

        # The primary key on quote_date makes this safe when several visitors
        # request the page simultaneously: only the first insert wins.
        for _ in range(2):
            cursor.execute(
                """
                INSERT INTO app_daily_quotes (quote_date, quote_id)
                SELECT ?, q.id
                FROM character_quotes q
                JOIN characters c ON c.id=q.character_id
                JOIN books b ON b.id=c.book_id
                WHERE BTRIM(COALESCE(q.quote,'')) <> ''
                  AND COALESCE(c.published,1)=1
                  AND COALESCE(b.status,'') NOT IN ('archived','deleted')
                ORDER BY RANDOM()
                LIMIT 1
                ON CONFLICT (quote_date) DO NOTHING
                """,
                (today,),
            )
            cursor.execute(
                """
                SELECT q.id, q.quote, q.author, q.character_id,
                       c.name AS character_name, c.book_id, b.title AS book_title,
                       q.volume_id,
                       CASE WHEN v.id IS NOT NULL
                            THEN COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text)
                            ELSE '' END AS volume_title
                FROM app_daily_quotes d
                JOIN character_quotes q ON q.id=d.quote_id
                JOIN characters c ON c.id=q.character_id
                JOIN books b ON b.id=c.book_id
                LEFT JOIN volumes v ON v.id=q.volume_id
                WHERE d.quote_date=?
                  AND BTRIM(COALESCE(q.quote,'')) <> ''
                  AND COALESCE(c.published,1)=1
                  AND COALESCE(b.status,'') NOT IN ('archived','deleted')
                LIMIT 1
                """,
                (today,),
            )
            quote_row = cursor.fetchone()
            if quote_row:
                break
            # The stored quote may have been deleted or unpublished since it
            # was selected. Remove the stale daily pointer and draw again.
            cursor.execute("DELETE FROM app_daily_quotes WHERE quote_date=?", (today,))

        connection.commit()
        if not quote_row:
            return jsonify({"quote": None, "date": today.isoformat()})

        is_favorite = False
        if viewer_id is not None:
            cursor.execute(
                """
                SELECT 1 FROM app_user_favorites
                WHERE user_id=? AND item_type='quote' AND item_id=?
                """,
                (viewer_id, quote_row["id"]),
            )
            is_favorite = cursor.fetchone() is not None

        return jsonify({
            "date": today.isoformat(),
            "quote": {
                "id": quote_row["id"],
                "text": quote_row["quote"],
                "author": quote_row["author"] or quote_row["character_name"],
                "character_id": quote_row["character_id"],
                "character_name": quote_row["character_name"],
                "book_id": quote_row["book_id"],
                "book_title": quote_row["book_title"],
                "volume_id": quote_row["volume_id"],
                "volume_title": quote_row["volume_title"] or "",
                "is_favorite": is_favorite,
            },
        })
    finally:
        connection.close()


@member_profiles_bp.post("/api/auth/profile/favorites/quotes/<int:quote_id>")
@require_user
def add_quote_favorite(quote_id):
    """Save a public quote without overwriting the member's other profile settings."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _public_quote_exists(cursor, quote_id):
            return jsonify({"message": "Tento citát už není dostupný."}), 404

        cursor.execute(
            """
            SELECT 1 FROM app_user_favorites
            WHERE user_id=? AND item_type='quote' AND item_id=?
            """,
            (request.user_id, quote_id),
        )
        already_saved = cursor.fetchone() is not None
        if not already_saved:
            cursor.execute(
                "SELECT COUNT(*) AS total FROM app_user_favorites WHERE user_id=?",
                (request.user_id,),
            )
            if int(cursor.fetchone()["total"] or 0) >= MAX_FAVORITES:
                return jsonify({"message": "Můžeš mít nejvýše 50 oblíbených položek."}), 400
            cursor.execute(
                """
                INSERT INTO app_user_favorites(user_id,item_type,item_id,sort_order)
                VALUES(?,'quote',?,0)
                ON CONFLICT(user_id,item_type,item_id) DO NOTHING
                """,
                (request.user_id, quote_id),
            )
        connection.commit()
        return jsonify({"is_favorite": True})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@member_profiles_bp.delete("/api/auth/profile/favorites/quotes/<int:quote_id>")
@require_user
def remove_quote_favorite(quote_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            DELETE FROM app_user_favorites
            WHERE user_id=? AND item_type='quote' AND item_id=?
            """,
            (request.user_id, quote_id),
        )
        connection.commit()
        return jsonify({"is_favorite": False})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _iso(value):
    return value.isoformat() if value else None


def _record_activity(cursor, user_id, activity_type, description, entity_id=None):
    cursor.execute(
        "INSERT INTO app_user_activity(user_id,activity_type,description,entity_id) VALUES(?,?,?,?)",
        (user_id, activity_type[:40], description[:240], entity_id),
    )



def _load_badge_categories(cursor, target_id):
    """Return all seven categories and their active badges with privacy-safe secret data."""
    cursor.execute(
        """SELECT c.category_key,c.title AS category_title,
                  COALESCE(c.description,'') AS category_description,
                  COALESCE(c.sort_order,999) AS category_sort_order,
                  b.badge_key,
                  CASE WHEN b.is_hidden=TRUE AND ub.user_id IS NULL THEN '' ELSE b.title END AS title,
                  CASE WHEN b.is_hidden=TRUE AND ub.user_id IS NULL THEN '' ELSE COALESCE(b.description,'') END AS description,
                  CASE WHEN b.is_hidden=TRUE AND ub.user_id IS NULL THEN '' ELSE COALESCE(b.conditions,'') END AS conditions,
                  CASE WHEN b.is_hidden=TRUE AND ub.user_id IS NULL THEN '' ELSE COALESCE(b.icon,'✧') END AS icon,
                  b.image_url,CASE WHEN b.is_hidden=TRUE AND ub.user_id IS NULL THEN '' ELSE b.rarity END AS rarity,COALESCE(b.is_hidden,FALSE) AS is_hidden,
                  ub.awarded_at,(ub.user_id IS NOT NULL) AS earned
           FROM app_badge_categories c
           LEFT JOIN app_badges b
             ON b.is_active=TRUE
            AND COALESCE(
                b.category_id,
                CASE b.badge_key
                    WHEN 'bookworm' THEN (SELECT id FROM app_badge_categories WHERE category_key='fakt-posledni-stranka')
                    WHEN 'first_steps' THEN (SELECT id FROM app_badge_categories WHERE category_key='plot-twist')
                    WHEN 'pioneer' THEN (SELECT id FROM app_badge_categories WHERE category_key='omylem-legendarni')
                    ELSE (SELECT id FROM app_badge_categories WHERE category_key='omylem-legendarni')
                END
            )=c.id
           LEFT JOIN app_user_badges ub
             ON ub.badge_id=b.id AND ub.user_id=?
           ORDER BY COALESCE(c.sort_order,999),c.title,b.created_at,b.title""",
        (target_id,),
    )
    grouped = {}
    for row in cursor.fetchall():
        key = row["category_key"]
        category = grouped.setdefault(key, {
            "category_key": key,
            "title": row["category_title"],
            "description": row["category_description"],
            "sort_order": row["category_sort_order"],
            "badges": [],
        })
        if row["badge_key"] is None:
            continue
        category["badges"].append({
            "badge_key": row["badge_key"],
            "title": row["title"],
            "description": row["description"],
            "conditions": row["conditions"],
            "icon": row["icon"],
            "image_url": row["image_url"],
            "rarity": row["rarity"],
            "is_hidden": bool(row["is_hidden"]),
            "earned": bool(row["earned"]),
            "awarded_at": _iso(row["awarded_at"]),
        })
    return sorted(grouped.values(), key=lambda item: (item["sort_order"], item["title"].lower()))


def _member_role(cursor, user_id):
    cursor.execute(
        """SELECT COALESCE(array_agg(DISTINCT r.role_key) FILTER (WHERE r.role_key IS NOT NULL), ARRAY[]::text[]) AS roles
           FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=?""",
        (user_id,),
    )
    row = cursor.fetchone()
    return row["roles"] if row else []


def _profile_access(cursor, target_id, viewer_id):
    cursor.execute(
        """SELECT COALESCE(p.profile_visibility,'members') AS visibility
           FROM app_users u LEFT JOIN app_user_profiles p ON p.user_id=u.id
           WHERE u.id=? AND u.account_status='active'""",
        (target_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None
    if target_id == viewer_id:
        return "own"
    if row["visibility"] == "private":
        return None
    if row["visibility"] == "members":
        cursor.execute(
            """SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id
               WHERE ur.user_id=? AND r.role_key='member' LIMIT 1""",
            (viewer_id,),
        )
        if not cursor.fetchone():
            return None
    return row["visibility"]


def _catalog_item_exists(cursor, item_type, item_id, viewer_id=None):
    queries = {
        "book": ("SELECT id FROM books WHERE id=? AND COALESCE(status,'') NOT IN ('archived','deleted')",),
        "volume": ("SELECT v.id FROM volumes v JOIN books b ON b.id=v.book_id WHERE v.id=? AND COALESCE(b.status,'') NOT IN ('archived','deleted')",),
        "character": ("SELECT id FROM characters WHERE id=? AND COALESCE(published,1)=1",),
        "track": ("SELECT id FROM music_tracks WHERE id=? AND published=TRUE",),
        "video": ("SELECT id FROM media_videos WHERE id=? AND published=TRUE",),
        "quote": ("""SELECT q.id FROM character_quotes q
                    JOIN characters c ON c.id=q.character_id
                    JOIN books b ON b.id=c.book_id
                    WHERE q.id=? AND BTRIM(COALESCE(q.quote,'')) <> ''
                      AND COALESCE(c.published,1)=1
                      AND COALESCE(b.status,'') NOT IN ('archived','deleted')""",),
    }
    cursor.execute(queries[item_type][0], (item_id,))
    row = cursor.fetchone()
    if not row:
        return False
    if viewer_id is None:
        return True
    if item_type == "book":
        return resource_is_accessible(cursor, f"book:{item_id}", viewer_id)
    if item_type == "volume":
        return resource_is_accessible(cursor, f"volume:{item_id}", viewer_id)
    if item_type == "character":
        return resource_is_accessible(cursor, f"character:{item_id}", viewer_id)
    if item_type == "track":
        return resource_is_accessible(cursor, f"track:{item_id}", viewer_id)
    if item_type == "video":
        return resource_is_accessible(cursor, f"video:{item_id}", viewer_id)
    if item_type == "quote":
        # Quote text is intentionally public as a teaser. Only the linked
        # character/book page remains protected by the normal access system.
        return True
    return False


def _catalog_label(cursor, item_type, item_id):
    queries = {
        "book": "SELECT title AS label,'' AS parent,cover_url AS image_url FROM books WHERE id=?",
        "volume": "SELECT COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text) AS label,b.title AS parent,v.cover_url AS image_url FROM volumes v JOIN books b ON b.id=v.book_id WHERE v.id=?",
        "character": "SELECT c.name AS label,b.title AS parent,c.main_image AS image_url,c.book_id FROM characters c LEFT JOIN books b ON b.id=c.book_id WHERE c.id=?",
        "track": """SELECT mt.title AS label,mt.artist AS parent,mt.cover_url AS image_url,
                         mt.book_id,b.title AS book_title
                  FROM music_tracks mt LEFT JOIN books b ON b.id=mt.book_id
                  WHERE mt.id=?""",
        "video": """SELECT v.title AS label,'' AS parent,v.poster_url AS image_url,
                         linked_book.book_id,linked_book.book_title,linked_book.volume_id,
                         linked_book.volume_title,linked_book.volume_number
                  FROM media_videos v
                  LEFT JOIN LATERAL (
                      SELECT b.id AS book_id,b.title AS book_title,mvb.volume_id,
                             vol.title AS volume_title,vol.number AS volume_number
                      FROM media_video_books mvb
                      JOIN books b ON b.id=mvb.book_id
                      LEFT JOIN volumes vol ON vol.id=mvb.volume_id
                      WHERE mvb.video_id=v.id
                      ORDER BY (mvb.volume_id IS NULL),vol.number,b.id
                      LIMIT 1
                  ) linked_book ON TRUE
                  WHERE v.id=?""",
        "quote": """SELECT q.quote AS label,
                         CONCAT_WS(' · ',b.title,
                           CASE WHEN v.id IS NOT NULL THEN COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text) END,
                           c.name) AS parent,
                         q.author,c.id AS character_id,c.book_id,b.title AS book_title,
                         q.volume_id,
                         CASE WHEN v.id IS NOT NULL
                              THEN COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text)
                              ELSE '' END AS volume_title
                  FROM character_quotes q
                  JOIN characters c ON c.id=q.character_id
                  JOIN books b ON b.id=c.book_id
                  LEFT JOIN volumes v ON v.id=q.volume_id
                  WHERE q.id=?""",
    }
    cursor.execute(queries[item_type], (item_id,))
    row = cursor.fetchone()
    if not row:
        return None
    label = row["label"] or ""
    parent = row.get("parent") or ""
    image_url = row.get("image_url") or ""
    return {
        "id": item_id, "type": item_type, "label": label, "parent": parent,
        "image_url": image_url, "book_id": row.get("book_id"),
        "book_title": row.get("book_title") or "",
        "character_id": row.get("character_id"),
        "author": row.get("author") or "",
        "volume_id": row.get("volume_id"),
        "volume_title": row.get("volume_title") or "",
        "volume_number": row.get("volume_number"),
    }


def _playlist_payload(cursor, playlist_row, viewer_id=None):
    cursor.execute(
        """SELECT mt.id,mt.title,mt.artist,mt.audio_url,mt.cover_url,mt.duration_seconds,
                  mt.book_id,b.title AS book_title,mt.slug,upt.sort_order
           FROM app_user_playlist_tracks upt
           JOIN music_tracks mt ON mt.id=upt.track_id
           LEFT JOIN books b ON b.id=mt.book_id
           WHERE upt.playlist_id=? AND mt.published=TRUE
           ORDER BY upt.sort_order,upt.added_at,mt.id""",
        (playlist_row["id"],),
    )
    track_rows = [dict(row) for row in cursor.fetchall()]
    if viewer_id is None:
        tracks = track_rows
    else:
        tracks = filter_accessible_rows(
            cursor, track_rows, lambda row: f"track:{row['id']}", viewer_id
        )
    for track in tracks:
        if str(track.get("audio_url") or "").startswith("private://"):
            track["audio_url"] = f"{request.host_url.rstrip('/')}/api/media/soundtracks/{track['id']}/play"
    return {
        "id": playlist_row["id"],
        "user_id": playlist_row["user_id"],
        "title": playlist_row["title"],
        "description": playlist_row["description"] or "",
        "cover_url": playlist_row["cover_url"] or "",
        "visibility": playlist_row["visibility"],
        "sort_order": playlist_row["sort_order"],
        "updated_at": _iso(playlist_row["updated_at"]),
        "tracks": tracks,
        "track_count": len(tracks),
    }


def _load_playlists(cursor, user_id, public_only=False, viewer_id=None):
    sql = "SELECT * FROM app_user_playlists WHERE user_id=?"
    if public_only:
        sql += " AND visibility='public'"
    sql += " ORDER BY sort_order,updated_at DESC,id DESC"
    cursor.execute(sql, (user_id,))
    return [_playlist_payload(cursor, row, viewer_id=viewer_id) for row in cursor.fetchall()]


def _video_collection_payload(cursor, collection_row, viewer_id=None):
    cursor.execute(
        """SELECT v.id,v.title,v.poster_url,v.duration_seconds,items.sort_order,
                  linked_book.book_id,linked_book.book_title,linked_book.volume_id,
                  linked_book.volume_title,linked_book.volume_number
           FROM app_user_video_collection_items items
           JOIN media_videos v ON v.id=items.video_id
           LEFT JOIN LATERAL (
               SELECT b.id AS book_id,b.title AS book_title,mvb.volume_id,
                      vol.title AS volume_title,vol.number AS volume_number
               FROM media_video_books mvb
               JOIN books b ON b.id=mvb.book_id
               LEFT JOIN volumes vol ON vol.id=mvb.volume_id
               WHERE mvb.video_id=v.id
               ORDER BY (mvb.volume_id IS NULL),vol.number,b.id
               LIMIT 1
           ) linked_book ON TRUE
           WHERE items.collection_id=? AND v.published=TRUE
           ORDER BY items.sort_order,items.added_at,v.id""",
        (collection_row["id"],),
    )
    video_rows = [dict(row) for row in cursor.fetchall()]
    if viewer_id is None:
        videos = video_rows
    else:
        videos = filter_accessible_rows(
            cursor, video_rows, lambda row: f"video:{row['id']}", viewer_id
        )
    return {
        "id": collection_row["id"], "user_id": collection_row["user_id"],
        "title": collection_row["title"], "description": collection_row["description"] or "",
        "cover_url": collection_row["cover_url"] or "", "visibility": collection_row["visibility"],
        "sort_order": collection_row["sort_order"], "videos": videos, "video_count": len(videos),
        "updated_at": _iso(collection_row["updated_at"]),
    }


def _load_video_collections(cursor, user_id, public_only=False, viewer_id=None):
    sql = "SELECT * FROM app_user_video_collections WHERE user_id=?"
    if public_only:
        sql += " AND visibility='public'"
    sql += " ORDER BY sort_order,updated_at DESC,id DESC"
    cursor.execute(sql, (user_id,))
    return [_video_collection_payload(cursor, row, viewer_id=viewer_id) for row in cursor.fetchall()]


@member_profiles_bp.get("/api/community/directory")
@require_user
def directory():
    query = (request.args.get("q") or "").strip()[:60]
    filter_by = (request.args.get("filter") or "all").strip().lower()
    try:
        limit = min(max(int(request.args.get("limit", 24)), 1), 60)
        offset = max(int(request.args.get("offset", 0)), 0)
    except ValueError:
        return jsonify({"message": "Neplatné stránkování."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        viewer_roles = _member_role(cursor, request.user_id)
        params = [f"%{query}%", f"%{query}%"]
        visibility_clause = "COALESCE(p.profile_visibility,'members')<>'private'" if "member" in viewer_roles else "COALESCE(p.profile_visibility,'members')='public'"
        where = ["u.account_status='active'", visibility_clause, "(u.username ILIKE ? OR u.display_name ILIKE ?)"]
        if filter_by == "new":
            order = "u.created_at DESC,u.id DESC"
        elif filter_by == "active":
            order = "u.last_login_at DESC NULLS LAST,u.created_at DESC"
        elif filter_by == "beta":
            where.append("EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.role_key='beta_tester')")
            order = "u.created_at DESC"
        elif filter_by == "authors":
            where.append("EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.role_key IN ('owner','admin'))")
            order = "u.created_at DESC"
        else:
            order = "COALESCE(NULLIF(u.display_name,''),u.username),u.username"
        cursor.execute(
            f"""SELECT u.id,u.username,u.display_name,u.avatar_url,u.created_at,
                       COALESCE(p.profile_visibility,'members') AS visibility
                FROM app_users u LEFT JOIN app_user_profiles p ON p.user_id=u.id
                WHERE {' AND '.join(where)} ORDER BY {order} LIMIT ? OFFSET ?""",
            tuple(params + [limit, offset]),
        )
        members = []
        for row in cursor.fetchall():
            roles = _member_role(cursor, row["id"])
            members.append({
                "id": row["id"], "username": row["username"],
                "display_name": row["display_name"] or row["username"],
                "avatar_url": row["avatar_url"] or "", "roles": roles,
                "is_self": row["id"] == request.user_id,
                "membership": next((r for r in ("owner", "admin", "moderator", "beta_tester", "member") if r in roles), "member"),
                "created_at": _iso(row["created_at"]),
            })
        return jsonify({"members": members, "limit": limit, "offset": offset})
    finally:
        connection.close()


@member_profiles_bp.get("/api/community/directory/<int:target_id>")
@require_user
def public_profile(target_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        access = _profile_access(cursor, target_id, request.user_id)
        if access is None:
            return jsonify({"message": "Profil není dostupný."}), 404
        cursor.execute(
            """SELECT u.id,u.username,u.display_name,u.avatar_url,u.created_at,
                      COALESCE(p.bio,'') AS bio,COALESCE(p.profile_motto,'') AS profile_motto,
                      COALESCE(p.show_bio,TRUE) AS show_bio,COALESCE(p.show_motto,TRUE) AS show_motto,
                      COALESCE(p.show_favorites,TRUE) AS show_favorites,COALESCE(p.show_playlists,TRUE) AS show_playlists,
                      COALESCE(p.show_activity,FALSE) AS show_activity,COALESCE(p.show_badges,TRUE) AS show_badges,
                      COALESCE(p.show_join_date,TRUE) AS show_join_date
               FROM app_users u LEFT JOIN app_user_profiles p ON p.user_id=u.id
               WHERE u.id=? AND u.account_status='active'""",
            (target_id,),
        )
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Profil nebyl nalezen."}), 404
        own = access == "own"
        result = {
            "id": row["id"], "username": row["username"],
            "display_name": row["display_name"] or row["username"],
            "avatar_url": row["avatar_url"] or "", "roles": _member_role(cursor, target_id),
            "created_at": _iso(row["created_at"]) if (own or row["show_join_date"]) else None,
            "bio": row["bio"] if (own or row["show_bio"]) else "",
            "motto": row["profile_motto"] if (own or row["show_motto"]) else "",
            "favorites": [], "playlists": [], "badges": [], "activity": [],
            "show_activity": bool(row["show_activity"]), "show_badges": bool(row["show_badges"]),
        }
        if own or row["show_favorites"]:
            cursor.execute("SELECT item_type,item_id,sort_order FROM app_user_favorites WHERE user_id=? ORDER BY item_type,sort_order,created_at", (target_id,))
            for favorite in cursor.fetchall():
                item = _catalog_label(cursor, favorite["item_type"], favorite["item_id"]) if _catalog_item_exists(cursor, favorite["item_type"], favorite["item_id"], viewer_id=request.user_id) else None
                if item:
                    result["favorites"].append(item)
        if own or row["show_playlists"]:
            result["playlists"] = _load_playlists(cursor, target_id, public_only=not own, viewer_id=request.user_id)
            result["video_collections"] = _load_video_collections(cursor, target_id, public_only=not own, viewer_id=request.user_id)
        else:
            result["video_collections"] = []
        if own or row["show_badges"]:
            result["badge_categories"] = _load_badge_categories(cursor, target_id)
            result["badges"] = [
                badge
                for category in result["badge_categories"]
                for badge in category["badges"]
                if badge["earned"]
            ]
        if own or row["show_activity"]:
            cursor.execute("SELECT id,activity_type,description,created_at FROM app_user_activity WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 12", (target_id,))
            result["activity"] = [{"id": a["id"], "type": a["activity_type"], "description": a["description"], "created_at": _iso(a["created_at"])} for a in cursor.fetchall()]
        return jsonify({"user": result})
    finally:
        connection.close()


@member_profiles_bp.get("/api/auth/profile/community")
@require_user
def get_my_community_profile():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT COALESCE(bio,'') AS bio,COALESCE(profile_motto,'') AS profile_motto,
                      COALESCE(profile_visibility,'members') AS profile_visibility,
                      COALESCE(show_bio,TRUE) AS show_bio,COALESCE(show_motto,TRUE) AS show_motto,
                      COALESCE(show_favorites,TRUE) AS show_favorites,COALESCE(show_playlists,TRUE) AS show_playlists,
                      COALESCE(show_activity,FALSE) AS show_activity,COALESCE(show_badges,TRUE) AS show_badges,
                      COALESCE(show_join_date,TRUE) AS show_join_date,COALESCE(allow_messages_from,'members') AS allow_messages_from
               FROM app_user_profiles WHERE user_id=?""", (request.user_id,)
        )
        row = cursor.fetchone()
        profile = dict(row) if row else {
            "bio": "", "profile_motto": "", "profile_visibility": "members", "show_bio": True,
            "show_motto": True, "show_favorites": True, "show_playlists": True,
            "show_activity": False, "show_badges": True, "show_join_date": True,
            "allow_messages_from": "members",
        }
        cursor.execute("SELECT item_type,item_id,sort_order FROM app_user_favorites WHERE user_id=? ORDER BY item_type,sort_order,created_at", (request.user_id,))
        profile["favorites"] = [{"type": r["item_type"], "id": r["item_id"]} for r in cursor.fetchall()]
        profile["playlists"] = _load_playlists(cursor, request.user_id, public_only=False, viewer_id=request.user_id)
        profile["video_collections"] = _load_video_collections(cursor, request.user_id, public_only=False, viewer_id=request.user_id)
        profile["badge_categories"] = _load_badge_categories(cursor, request.user_id)
        profile["badges_catalog"] = [
            badge
            for category in profile["badge_categories"]
            for badge in category["badges"]
        ]
        return jsonify({"profile": profile})
    finally:
        connection.close()


@member_profiles_bp.put("/api/auth/profile/community")
@require_user
def save_my_community_profile():
    data = request.get_json(silent=True) or {}
    bio = data.get("bio", "")
    motto = data.get("profile_motto", "")
    favorites = data.get("favorites", [])
    visibility = data.get("profile_visibility", "members")
    allow_messages = data.get("allow_messages_from", "members")
    flags = {key: data.get(key, default) for key, default in {
        "show_bio": True, "show_motto": True, "show_favorites": True,
        "show_playlists": True, "show_activity": False, "show_badges": True,
        "show_join_date": True,
    }.items()}
    if not isinstance(bio, str) or len(bio.strip()) > 12000:
        return jsonify({"message": "Představení je příliš dlouhé (maximálně 12 000 znaků formátovaného obsahu)."}), 400
    if not isinstance(motto, str) or len(motto.strip()) > 2400:
        return jsonify({"message": "Citát nebo motto je příliš dlouhé (maximálně 2 400 znaků formátovaného obsahu)."}), 400
    if not isinstance(favorites, list) or len(favorites) > MAX_FAVORITES:
        return jsonify({"message": "Vyber nejvýše 50 oblíbených položek."}), 400
    if visibility not in ("public", "members", "private") or allow_messages not in ("everyone", "members", "none") or not all(isinstance(v, bool) for v in flags.values()):
        return jsonify({"message": "Nastavení profilu nemá správný formát."}), 400
    clean_favorites = []
    seen = set()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        for index, item in enumerate(favorites):
            if not isinstance(item, dict) or item.get("type") not in FAVORITE_TYPES:
                return jsonify({"message": "Některá oblíbená položka není platná."}), 400
            try:
                item_id = int(item.get("id"))
            except (TypeError, ValueError):
                return jsonify({"message": "Některá oblíbená položka nemá platné ID."}), 400
            key = (item["type"], item_id)
            if key in seen:
                continue
            seen.add(key)
            if not _catalog_item_exists(cursor, key[0], key[1], viewer_id=request.user_id):
                return jsonify({"message": "Některá vybraná položka už není dostupná."}), 400
            clean_favorites.append((request.user_id, key[0], key[1], index))
        cursor.execute(
            """INSERT INTO app_user_profiles(user_id,bio,profile_motto,profile_visibility,show_badges,show_join_date,
                      allow_messages_from,show_bio,show_motto,show_favorites,show_playlists,show_activity,updated_at)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NOW())
               ON CONFLICT(user_id) DO UPDATE SET bio=EXCLUDED.bio,profile_motto=EXCLUDED.profile_motto,
                 profile_visibility=EXCLUDED.profile_visibility,show_badges=EXCLUDED.show_badges,
                 show_join_date=EXCLUDED.show_join_date,allow_messages_from=EXCLUDED.allow_messages_from,
                 show_bio=EXCLUDED.show_bio,show_motto=EXCLUDED.show_motto,show_favorites=EXCLUDED.show_favorites,
                 show_playlists=EXCLUDED.show_playlists,show_activity=EXCLUDED.show_activity,updated_at=NOW()""",
            (request.user_id,bio.strip(),motto.strip(),visibility,flags["show_badges"],flags["show_join_date"],allow_messages,
             flags["show_bio"],flags["show_motto"],flags["show_favorites"],flags["show_playlists"],flags["show_activity"]),
        )
        cursor.execute("DELETE FROM app_user_favorites WHERE user_id=?", (request.user_id,))
        if clean_favorites:
            cursor.executemany("INSERT INTO app_user_favorites(user_id,item_type,item_id,sort_order) VALUES(?,?,?,?)", clean_favorites)
        _record_activity(cursor, request.user_id, "profile_updated", "Upravil/a svůj veřejný profil.")
        from services.badge_awards import record_badge_event
        record_badge_event(cursor, request.user_id, "profile_updated", reference_key=f"profile-updated:{request.user_id}:{int(__import__('time').time())}", subject_key="profile", event_data={"action": "profile_updated"})
        connection.commit()
        return jsonify({"message": "Veřejný profil byl uložen."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@member_profiles_bp.get("/api/auth/profile/catalog")
@require_user
def profile_catalog():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        catalogs = {}
        queries = {
            "books": ("""
                SELECT catalog.id,catalog.item_type,catalog.label,
                       catalog.parent,catalog.image_url
                FROM (
                    -- Pokud Vespera nebo AEIL mají svazky, zobrazíme jednotlivé svazky.
                    SELECT v.id,'volume'::text AS item_type,
                           COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text) AS label,
                           b.title AS parent,v.cover_url AS image_url,
                           b.title AS book_sort,v.number AS volume_sort
                    FROM volumes v
                    JOIN books b ON b.id=v.book_id
                    WHERE COALESCE(b.status,'') NOT IN ('archived','deleted')

                    UNION ALL

                    -- V aktuálních datech jsou AEIL a Vespera samostatné knihy bez svazků.
                    -- V takovém případě nabídneme jejich vlastní knižní kartu.
                    SELECT b.id,'book'::text AS item_type,b.title AS label,
                           '' AS parent,b.cover_url AS image_url,
                           b.title AS book_sort,NULL AS volume_sort
                    FROM books b
                    WHERE COALESCE(b.status,'') NOT IN ('archived','deleted')
                      AND LOWER(BTRIM(b.title)) IN ('vespera','aeil')
                      AND NOT EXISTS (
                          SELECT 1 FROM volumes v WHERE v.book_id=b.id
                      )
                ) AS catalog
                ORDER BY catalog.book_sort,catalog.volume_sort NULLS FIRST,catalog.label
            """, None),
            "characters": ("SELECT c.id,c.name AS label,b.title AS parent,c.main_image AS image_url,c.book_id FROM characters c LEFT JOIN books b ON b.id=c.book_id WHERE COALESCE(c.published,1)=1 ORDER BY c.name", "character"),
            "tracks": ("SELECT id,title AS label,artist AS parent,cover_url AS image_url FROM music_tracks WHERE published=TRUE ORDER BY sort_order,title", "track"),
            "videos": ("SELECT id,title AS label,'' AS parent,poster_url AS image_url FROM media_videos WHERE published=TRUE ORDER BY sort_order,title", "video"),
            "quotes": ("""
                SELECT q.id,q.quote AS label,c.name AS parent,
                       c.id AS character_id,c.book_id,b.title AS book_title,
                       q.volume_id,
                       COALESCE(NULLIF(v.title,''),'Svazek ' || v.number::text) AS volume_title
                FROM character_quotes q
                JOIN characters c ON c.id=q.character_id
                LEFT JOIN books b ON b.id=c.book_id
                LEFT JOIN volumes v ON v.id=q.volume_id
                WHERE COALESCE(c.published,1)=1
                  AND COALESCE(b.status,'') NOT IN ('archived','deleted')
                ORDER BY b.title,v.number NULLS FIRST,q.id DESC
                LIMIT 1000
            """, "quote"),
        }
        catalog_rows = []
        row_groups = {}
        for key, (sql, item_type) in queries.items():
            cursor.execute(sql)
            rows = [dict(row) for row in cursor.fetchall()]
            row_groups[key] = (rows, item_type)
            for row in rows:
                row["_catalog_group"] = key
                row["_catalog_type"] = row.get("item_type") or item_type
                catalog_rows.append(row)

        # Quotes are public promotional excerpts, including excerpts from
        # locked books. All other catalog entries still use normal access rules.
        public_quote_rows = [
            row for row in catalog_rows if row["_catalog_type"] == "quote"
        ]
        protected_catalog_rows = [
            row for row in catalog_rows if row["_catalog_type"] != "quote"
        ]
        visible_rows = list(public_quote_rows)
        if protected_catalog_rows:
            visible_rows.extend(filter_accessible_rows(
                cursor,
                protected_catalog_rows,
                lambda row: f"{row['_catalog_type']}:{row['id']}",
                request.user_id,
            ))

        visible_by_group = {}
        for row in visible_rows:
            visible_by_group.setdefault(row["_catalog_group"], []).append(row)

        for key, (rows, item_type) in row_groups.items():
            catalogs[key] = []
            for row in visible_by_group.get(key, []):
                row_type = row.get("item_type") or item_type
                catalogs[key].append({
                    "id": row["id"], "type": row_type, "label": row["label"],
                    "parent": row.get("parent") or "", "image_url": row.get("image_url") or "",
                    "book_id": row.get("book_id"), "book_title": row.get("book_title") or "",
                    "volume_id": row.get("volume_id"), "volume_title": row.get("volume_title") or "",
                })
        return jsonify({"catalog": catalogs})
    finally:
        connection.close()


@member_profiles_bp.get("/api/auth/profile/playlists")
@require_user
def my_playlists():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        return jsonify({"playlists": _load_playlists(cursor, request.user_id, public_only=False, viewer_id=request.user_id)})
    finally:
        connection.close()


@member_profiles_bp.post("/api/auth/profile/playlists")
@require_user
def create_playlist():
    data = request.get_json(silent=True) or {}
    title = data.get("title", "")
    description = data.get("description", "")
    cover_url = data.get("cover_url", "")
    visibility = data.get("visibility", "private")
    track_ids = data.get("track_ids", [])
    if not isinstance(title, str) or not title.strip() or len(title.strip()) > 80 or not isinstance(description, str) or len(description) > 500 or not isinstance(cover_url, str) or len(cover_url) > 2048 or (cover_url and not cover_url.startswith(("https://", "http://"))) or visibility not in ("public", "private"):
        return jsonify({"message": "Údaje playlistu nejsou platné."}), 400
    if not isinstance(track_ids, list) or len(track_ids) > MAX_TRACKS_PER_PLAYLIST:
        return jsonify({"message": "Playlist může obsahovat nejvýše 100 skladeb."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT COUNT(*) AS count FROM app_user_playlists WHERE user_id=?", (request.user_id,))
        if cursor.fetchone()["count"] >= MAX_PLAYLISTS:
            return jsonify({"message": "Můžeš vytvořit nejvýše 20 playlistů."}), 400
        valid_ids = []
        for raw_id in track_ids:
            try: track_id = int(raw_id)
            except (TypeError, ValueError): return jsonify({"message": "Playlist obsahuje neplatnou skladbu."}), 400
            cursor.execute("SELECT id FROM music_tracks WHERE id=? AND published=TRUE", (track_id,))
            if not cursor.fetchone() or not resource_is_accessible(cursor, f"track:{track_id}", request.user_id): return jsonify({"message": "Některá skladba už není dostupná."}), 400
            if track_id not in valid_ids: valid_ids.append(track_id)
        cursor.execute("INSERT INTO app_user_playlists(user_id,title,description,cover_url,visibility) VALUES(?,?,?,?,?) RETURNING id", (request.user_id,title.strip(),description.strip(),cover_url.strip(),visibility))
        playlist_id = cursor.fetchone()["id"]
        if valid_ids:
            cursor.executemany("INSERT INTO app_user_playlist_tracks(playlist_id,track_id,sort_order) VALUES(?,?,?)", [(playlist_id, tid, i) for i, tid in enumerate(valid_ids)])
        _record_activity(cursor, request.user_id, "playlist_created", f"Vytvořil/a playlist „{title.strip()}“.", playlist_id)
        from services.badge_awards import record_badge_event
        record_badge_event(cursor, request.user_id, "playlist_created", reference_key=f"playlist:{playlist_id}", subject_key=str(playlist_id), event_data={"title": title.strip()})
        connection.commit()
        cursor.execute("SELECT * FROM app_user_playlists WHERE id=?", (playlist_id,))
        return jsonify({"playlist": _playlist_payload(cursor, cursor.fetchone(), viewer_id=request.user_id)}), 201
    except Exception:
        connection.rollback(); raise
    finally:
        connection.close()


@member_profiles_bp.put("/api/auth/profile/playlists/<int:playlist_id>")
@require_user
def update_playlist(playlist_id):
    data = request.get_json(silent=True) or {}
    title = data.get("title")
    description = data.get("description")
    cover_url = data.get("cover_url")
    visibility = data.get("visibility")
    track_ids = data.get("track_ids")
    if title is not None and (not isinstance(title, str) or not title.strip() or len(title.strip()) > 80): return jsonify({"message": "Název playlistu není platný."}), 400
    if description is not None and (not isinstance(description, str) or len(description) > 500): return jsonify({"message": "Popis playlistu není platný."}), 400
    if cover_url is not None and (not isinstance(cover_url, str) or len(cover_url) > 2048 or (cover_url and not cover_url.startswith(("https://", "http://")))): return jsonify({"message": "Obrázek playlistu není platný."}), 400
    if visibility is not None and visibility not in ("public", "private"): return jsonify({"message": "Viditelnost playlistu není platná."}), 400
    if track_ids is not None and (not isinstance(track_ids, list) or len(track_ids) > MAX_TRACKS_PER_PLAYLIST): return jsonify({"message": "Playlist může obsahovat nejvýše 100 skladeb."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM app_user_playlists WHERE id=? AND user_id=?", (playlist_id, request.user_id))
        existing = cursor.fetchone()
        if not existing: return jsonify({"message": "Playlist nebyl nalezen."}), 404
        fields, values = [], []
        for key, value in (("title", title.strip() if isinstance(title,str) else None), ("description", description.strip() if isinstance(description,str) else None), ("cover_url", cover_url.strip() if isinstance(cover_url,str) else None), ("visibility", visibility)):
            if value is not None: fields.append(f"{key}=?"); values.append(value)
        if fields:
            cursor.execute(f"UPDATE app_user_playlists SET {','.join(fields)},updated_at=NOW() WHERE id=? AND user_id=?", tuple(values+[playlist_id,request.user_id]))
        if track_ids is not None:
            ids=[]
            for raw in track_ids:
                try: tid=int(raw)
                except (TypeError,ValueError): return jsonify({"message":"Playlist obsahuje neplatnou skladbu."}),400
                cursor.execute("SELECT id FROM music_tracks WHERE id=? AND published=TRUE",(tid,))
                if not cursor.fetchone() or not resource_is_accessible(cursor, f"track:{tid}", request.user_id): return jsonify({"message":"Některá skladba už není dostupná."}),400
                if tid not in ids: ids.append(tid)
            cursor.execute("DELETE FROM app_user_playlist_tracks WHERE playlist_id=?",(playlist_id,))
            if ids: cursor.executemany("INSERT INTO app_user_playlist_tracks(playlist_id,track_id,sort_order) VALUES(?,?,?)",[(playlist_id,tid,i) for i,tid in enumerate(ids)])
        _record_activity(cursor, request.user_id, "playlist_updated", f"Upravil/a playlist „{title.strip() if isinstance(title,str) else existing['title']}“.", playlist_id)
        connection.commit()
        cursor.execute("SELECT * FROM app_user_playlists WHERE id=?",(playlist_id,))
        return jsonify({"playlist":_playlist_payload(cursor,cursor.fetchone(),viewer_id=request.user_id)})
    except Exception:
        connection.rollback(); raise
    finally:
        connection.close()


@member_profiles_bp.delete("/api/auth/profile/playlists/<int:playlist_id>")
@require_user
def delete_playlist(playlist_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT title FROM app_user_playlists WHERE id=? AND user_id=?", (playlist_id, request.user_id))
        existing = cursor.fetchone()
        if not existing: return jsonify({"message": "Playlist nebyl nalezen."}), 404
        cursor.execute("DELETE FROM app_user_playlists WHERE id=? AND user_id=?", (playlist_id, request.user_id))
        _record_activity(cursor, request.user_id, "playlist_deleted", f"Odstranil/a playlist „{existing['title']}“.")
        connection.commit()
        return jsonify({"message": "Playlist byl odstraněn."})
    finally:
        connection.close()


@member_profiles_bp.get("/api/auth/profile/video-collections")
@require_user
def my_video_collections():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        return jsonify({"collections": _load_video_collections(cursor, request.user_id, public_only=False, viewer_id=request.user_id)})
    finally:
        connection.close()


@member_profiles_bp.post("/api/auth/profile/video-collections")
@require_user
def create_video_collection():
    data = request.get_json(silent=True) or {}
    title = data.get("title", "")
    description = data.get("description", "")
    cover_url = data.get("cover_url", "")
    visibility = data.get("visibility", "private")
    video_ids = data.get("video_ids", [])
    if not isinstance(title, str) or not title.strip() or len(title.strip()) > 80:
        return jsonify({"message": "Název sbírky musí mít 1 až 80 znaků."}), 400
    if not isinstance(description, str) or len(description) > 500:
        return jsonify({"message": "Popis může mít nejvýše 500 znaků."}), 400
    if not isinstance(cover_url, str) or len(cover_url) > 2048 or (cover_url and not cover_url.startswith(("https://", "http://"))):
        return jsonify({"message": "Obrázek sbírky není platný."}), 400
    if visibility not in ("public", "private") or not isinstance(video_ids, list) or len(video_ids) > 100:
        return jsonify({"message": "Nastavení sbírky není platné."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        valid_ids = []
        for raw in video_ids:
            try:
                video_id = int(raw)
            except (TypeError, ValueError):
                return jsonify({"message": "Sbírka obsahuje neplatné video."}), 400
            cursor.execute("SELECT id FROM media_videos WHERE id=? AND published=TRUE", (video_id,))
            if not cursor.fetchone() or not resource_is_accessible(cursor, f"video:{video_id}", request.user_id):
                return jsonify({"message": "Některé video již není dostupné."}), 400
            if video_id not in valid_ids:
                valid_ids.append(video_id)
        cursor.execute("INSERT INTO app_user_video_collections(user_id,title,description,cover_url,visibility) VALUES(?,?,?,?,?) RETURNING id",
                       (request.user_id, title.strip(), description.strip(), cover_url.strip(), visibility))
        collection_id = cursor.fetchone()["id"]
        if valid_ids:
            cursor.executemany("INSERT INTO app_user_video_collection_items(collection_id,video_id,sort_order) VALUES(?,?,?)",
                               [(collection_id, video_id, index) for index, video_id in enumerate(valid_ids)])
        _record_activity(cursor, request.user_id, "video_collection_created", f"Vytvořil/a filmovou sbírku „{title.strip()}“.", collection_id)
        from services.badge_awards import record_badge_event
        record_badge_event(cursor, request.user_id, "video_collection_created", reference_key=f"video-collection:{collection_id}", subject_key=str(collection_id), event_data={"title": title.strip()})
        connection.commit()
        cursor.execute("SELECT * FROM app_user_video_collections WHERE id=?", (collection_id,))
        return jsonify({"collection": _video_collection_payload(cursor, cursor.fetchone(), viewer_id=request.user_id)}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@member_profiles_bp.put("/api/auth/profile/video-collections/<int:collection_id>")
@require_user
def update_video_collection(collection_id):
    data = request.get_json(silent=True) or {}
    title, description = data.get("title"), data.get("description")
    cover_url, visibility, video_ids = data.get("cover_url"), data.get("visibility"), data.get("video_ids")
    if title is not None and (not isinstance(title, str) or not title.strip() or len(title.strip()) > 80):
        return jsonify({"message": "Název sbírky musí mít 1 až 80 znaků."}), 400
    if description is not None and (not isinstance(description, str) or len(description) > 500):
        return jsonify({"message": "Popis může mít nejvýše 500 znaků."}), 400
    if cover_url is not None and (not isinstance(cover_url, str) or len(cover_url) > 2048 or (cover_url and not cover_url.startswith(("https://", "http://")))):
        return jsonify({"message": "Obrázek sbírky není platný."}), 400
    if visibility is not None and visibility not in ("public", "private"):
        return jsonify({"message": "Viditelnost sbírky není platná."}), 400
    if video_ids is not None and (not isinstance(video_ids, list) or len(video_ids) > 100):
        return jsonify({"message": "Sbírka může obsahovat nejvýše 100 videí."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM app_user_video_collections WHERE id=? AND user_id=?", (collection_id, request.user_id))
        existing = cursor.fetchone()
        if not existing:
            return jsonify({"message": "Filmová sbírka nebyla nalezena."}), 404
        fields, values = [], []
        for key, value in (("title", title.strip() if isinstance(title, str) else None),
                           ("description", description.strip() if isinstance(description, str) else None),
                           ("cover_url", cover_url.strip() if isinstance(cover_url, str) else None),
                           ("visibility", visibility)):
            if value is not None:
                fields.append(f"{key}=?")
                values.append(value)
        if fields:
            cursor.execute(f"UPDATE app_user_video_collections SET {','.join(fields)},updated_at=NOW() WHERE id=? AND user_id=?",
                           tuple(values + [collection_id, request.user_id]))
        if video_ids is not None:
            ids = []
            for raw in video_ids:
                try:
                    video_id = int(raw)
                except (TypeError, ValueError):
                    return jsonify({"message": "Sbírka obsahuje neplatné video."}), 400
                cursor.execute("SELECT id FROM media_videos WHERE id=? AND published=TRUE", (video_id,))
                if not cursor.fetchone() or not resource_is_accessible(cursor, f"video:{video_id}", request.user_id):
                    return jsonify({"message": "Některé video již není dostupné."}), 400
                if video_id not in ids:
                    ids.append(video_id)
            cursor.execute("DELETE FROM app_user_video_collection_items WHERE collection_id=?", (collection_id,))
            if ids:
                cursor.executemany("INSERT INTO app_user_video_collection_items(collection_id,video_id,sort_order) VALUES(?,?,?)",
                                   [(collection_id, video_id, index) for index, video_id in enumerate(ids)])
        _record_activity(cursor, request.user_id, "video_collection_updated", "Upravil/a filmovou sbírku.", collection_id)
        connection.commit()
        cursor.execute("SELECT * FROM app_user_video_collections WHERE id=?", (collection_id,))
        return jsonify({"collection": _video_collection_payload(cursor, cursor.fetchone(), viewer_id=request.user_id)})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@member_profiles_bp.delete("/api/auth/profile/video-collections/<int:collection_id>")
@require_user
def delete_video_collection(collection_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT title FROM app_user_video_collections WHERE id=? AND user_id=?", (collection_id, request.user_id))
        existing = cursor.fetchone()
        if not existing:
            return jsonify({"message": "Filmová sbírka nebyla nalezena."}), 404
        cursor.execute("DELETE FROM app_user_video_collections WHERE id=? AND user_id=?", (collection_id, request.user_id))
        _record_activity(cursor, request.user_id, "video_collection_deleted", f"Odstranil/a filmovou sbírku „{existing['title']}“.")
        connection.commit()
        return jsonify({"message": "Filmová sbírka byla odstraněna."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@member_profiles_bp.post("/api/auth/profile/avatar")
@require_user
def upload_profile_avatar():
    image = request.files.get("avatar")
    if not image or not image.filename:
        return jsonify({"message": "Vyber obrázek profilové fotografie."}), 400
    allowed = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
    extension = allowed.get(image.mimetype or "")
    if not extension:
        return jsonify({"message": "Podporujeme pouze JPG, PNG a WEBP."}), 400
    content = image.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        return jsonify({"message": "Obrázek musí mít nejvýše 5 MB."}), 400
    valid_signature = (
        (extension == "jpg" and content.startswith(b"\xff\xd8\xff"))
        or (extension == "png" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (extension == "webp" and content.startswith(b"RIFF") and content[8:12] == b"WEBP")
    )
    if not valid_signature:
        return jsonify({"message": "Soubor neodpovídá deklarovanému typu obrázku."}), 400
    try:
        base, apikey, service_key = storage_credentials()
        bucket = os.getenv("SUPABASE_PUBLIC_MEDIA_BUCKET", "ineveryunivers-media")
        path = f"avatars/{request.user_id}/{uuid.uuid4().hex}.{extension}"
        encoded = quote(path, safe="/")
        response = requests.post(
            f"{base}/storage/v1/object/{bucket}/{encoded}",
            headers={"apikey": apikey, "Authorization": f"Bearer {service_key}", "Content-Type": image.mimetype, "x-upsert": "false"},
            data=content, timeout=45,
        )
        if not response.ok:
            return jsonify({"message": "Obrázek se nepodařilo uložit do úložiště."}), 502
        avatar_url = f"{base}/storage/v1/object/public/{bucket}/{encoded}"
        connection = get_connection()
        try:
            cursor = connection.cursor()
            cursor.execute("UPDATE app_users SET avatar_url=?,updated_at=NOW() WHERE id=?", (avatar_url, request.user_id))
            _record_activity(cursor, request.user_id, "avatar_updated", "Změnil/a profilový obrázek.")
            connection.commit()
        finally:
            connection.close()
        return jsonify({"avatar_url": avatar_url})
    except RuntimeError as exc:
        return jsonify({"message": str(exc)}), 503
    except requests.RequestException:
        return jsonify({"message": "Úložiště obrázků momentálně neodpovídá."}), 502


@member_profiles_bp.post("/api/auth/profile/media/cover")
@require_user
def upload_profile_collection_cover():
    image = request.files.get("cover")
    if not image or not image.filename:
        return jsonify({"message": "Vyber obrázek obálky."}), 400
    allowed = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
    extension = allowed.get(image.mimetype or "")
    if not extension:
        return jsonify({"message": "Podporujeme pouze JPG, PNG a WEBP."}), 400
    content = image.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        return jsonify({"message": "Obrázek může mít nejvýše 5 MB."}), 400
    valid_signature = (
        (extension == "jpg" and content.startswith(b"\xff\xd8\xff"))
        or (extension == "png" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (extension == "webp" and content.startswith(b"RIFF") and content[8:12] == b"WEBP")
    )
    if not valid_signature:
        return jsonify({"message": "Soubor neodpovídá deklarovanému typu obrázku."}), 400
    try:
        base, apikey, service_key = storage_credentials()
        bucket = os.getenv("SUPABASE_PUBLIC_MEDIA_BUCKET", "ineveryunivers-media")
        path = f"profile-media/{request.user_id}/covers/{uuid.uuid4().hex}.{extension}"
        encoded = quote(path, safe="/")
        response = requests.post(
            f"{base}/storage/v1/object/{bucket}/{encoded}",
            headers={
                "apikey": apikey,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": image.mimetype,
                "x-upsert": "false",
            },
            data=content,
            timeout=45,
        )
        if not response.ok:
            return jsonify({"message": "Obrázek se nepodařilo uložit do úložiště."}), 502
        return jsonify({"url": f"{base}/storage/v1/object/public/{bucket}/{encoded}"})
    except RuntimeError as exc:
        return jsonify({"message": str(exc)}), 503
    except requests.RequestException:
        return jsonify({"message": "Úložiště obrázků momentálně neodpovídá."}), 502
