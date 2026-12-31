"""Discussion threads for the Hvězdný šum community space."""
from flask import Blueprint, jsonify, request, current_app
from werkzeug.utils import secure_filename
import os, uuid, requests, json
from database.database import get_connection
from routes.user_auth import require_user
from routes.authorization import user_roles

hvezdny_sum_bp = Blueprint("hvezdny_sum", __name__)
CATEGORIES = [
    {"id": "theories", "label": "Teorie a konspirace"},
    {"id": "fanfiction", "label": "Fanfikce"},
    {"id": "fanart", "label": "Fanart"},
    {"id": "soundtrack", "label": "Soundtrack"},
    {"id": "filmoteka", "label": "Filmotéka"},
    {"id": "free", "label": "Volná témata"},
]
CATEGORY_IDS = {item["id"] for item in CATEGORIES}


def _normalise_poll(raw):
    if raw in (None, False):
        return None
    if not isinstance(raw, dict):
        raise ValueError("Anketa má neplatný formát.")
    question = raw.get("question")
    options = raw.get("options")
    if not isinstance(question, str) or not question.strip() or len(question.strip()) > 180:
        raise ValueError("Otázka ankety musí mít 1 až 180 znaků.")
    if not isinstance(options, list):
        raise ValueError("Anketa musí obsahovat možnosti odpovědi.")
    cleaned = []
    for option in options:
        if isinstance(option, str) and option.strip():
            value = option.strip()
            if len(value) > 100:
                raise ValueError("Jedna možnost může mít maximálně 100 znaků.")
            if value.casefold() not in [item.casefold() for item in cleaned]:
                cleaned.append(value)
    if not 2 <= len(cleaned) <= 6:
        raise ValueError("Anketa musí mít 2 až 6 různých možností.")
    return {"question": question.strip(), "options": cleaned}


def _save_poll(cursor, thread_id, raw):
    """Save a poll while keeping option IDs stable for unchanged answers."""
    poll = _normalise_poll(raw)
    cursor.execute("SELECT id FROM hvezdny_sum_polls WHERE thread_id = ?", (thread_id,))
    existing = cursor.fetchone()
    if poll is None:
        if existing:
            poll_id = int(existing["id"])
            cursor.execute("DELETE FROM hvezdny_sum_poll_votes WHERE poll_id = ?", (poll_id,))
            cursor.execute("DELETE FROM hvezdny_sum_poll_options WHERE poll_id = ?", (poll_id,))
            cursor.execute("DELETE FROM hvezdny_sum_polls WHERE id = ?", (poll_id,))
        return
    if existing:
        poll_id = int(existing["id"])
        cursor.execute("UPDATE hvezdny_sum_polls SET question = ?, updated_at = NOW() WHERE id = ?", (poll["question"], poll_id))
    else:
        cursor.execute("INSERT INTO hvezdny_sum_polls (thread_id, question) VALUES (?, ?) RETURNING id", (thread_id, poll["question"]))
        poll_id = int(cursor.fetchone()["id"])
    cursor.execute("SELECT id, option_text FROM hvezdny_sum_poll_options WHERE poll_id = ? ORDER BY sort_order, id", (poll_id,))
    existing_options = cursor.fetchall()
    by_text = {str(row["option_text"]).strip().casefold(): row for row in existing_options}
    keep_ids = set()
    for index, option_text in enumerate(poll["options"]):
        old = by_text.get(option_text.casefold())
        if old:
            option_id = int(old["id"])
            keep_ids.add(option_id)
            cursor.execute("UPDATE hvezdny_sum_poll_options SET option_text = ?, sort_order = ? WHERE id = ?", (option_text, index, option_id))
        else:
            cursor.execute("INSERT INTO hvezdny_sum_poll_options (poll_id, option_text, sort_order) VALUES (?, ?, ?) RETURNING id", (poll_id, option_text, index))
            keep_ids.add(int(cursor.fetchone()["id"]))
    for old in existing_options:
        old_id = int(old["id"])
        if old_id not in keep_ids:
            cursor.execute("DELETE FROM hvezdny_sum_poll_votes WHERE option_id = ?", (old_id,))
            cursor.execute("DELETE FROM hvezdny_sum_poll_options WHERE id = ?", (old_id,))


def _thread_reactions(cursor, rows, user_id):
    ids = [int(row["id"]) for row in rows]
    if not ids:
        return {}
    marks = ",".join(["?"] * len(ids))
    cursor.execute(f"SELECT thread_id, COUNT(*) AS heart_count, BOOL_OR(user_id = ?) AS liked_by_me FROM hvezdny_sum_thread_likes WHERE thread_id IN ({marks}) GROUP BY thread_id", tuple([user_id] + ids))
    return {int(row["thread_id"]): {"heart_count": int(row["heart_count"]), "liked_by_me": bool(row["liked_by_me"])} for row in cursor.fetchall()}


def _moderator(cursor, user_id):
    return bool(set(user_roles(cursor, user_id)) & {"owner", "admin", "moderator"})


def _payload(row, current_user_id=None, can_manage=False):
    return {
        "id": int(row["id"]), "category": row["category"],
        "book_id": int(row["book_id"]) if row["book_id"] is not None else None,
        "volume_id": int(row["volume_id"]) if row.get("volume_id") is not None else None,
        "book_title": row.get("book_title") or "",
        "volume_title": row.get("volume_title") or "",
        "title": row["title"], "body": row["body"], "image_url": row.get("image_url") or "",
        "attachments": (json.loads(row.get("attachments")) if isinstance(row.get("attachments"), str) else row.get("attachments")) or [],
        "user_id": int(row["user_id"]), "username": row.get("display_name") or row.get("username") or "Člen komunity",
        "avatar_url": row.get("avatar_url") or "", "status": row["status"],
        "is_mine": current_user_id is not None and int(row["user_id"]) == int(current_user_id),
        "can_manage": bool(can_manage),
        "is_pinned": bool(row["is_pinned"]),
        "heart_count": int(row.get("heart_count") or 0),
        "liked_by_me": bool(row.get("liked_by_me") or False),
        "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
        "updated_at": row["updated_at"].isoformat() if row.get("updated_at") else None,
    }


def _thread_select(where="", order="t.is_pinned DESC, t.created_at DESC"):
    return f"""SELECT t.id, t.user_id, t.category, t.book_id, t.title, t.body,
                      t.status, t.is_pinned, t.created_at, t.updated_at, t.image_url, t.volume_id, t.attachments,
                      u.username, u.display_name, u.avatar_url,
                      COALESCE(b.title, '') AS book_title,
                      COALESCE(v.title, '') AS volume_title
               FROM hvezdny_sum_threads t
               JOIN app_users u ON u.id = t.user_id
               LEFT JOIN books b ON b.id = t.book_id
               LEFT JOIN volumes v ON v.id = t.volume_id
               {where} ORDER BY {order}"""


@hvezdny_sum_bp.post("/api/community/hvezdny-sum/upload")
@require_user
def upload_thread_attachment():
    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"message": "Vyber soubor k nahrání."}), 400
    filename = secure_filename(uploaded.filename) or "soubor"
    extension = os.path.splitext(filename)[1].lower()
    allowed = {
        ".jpg": {"image/jpeg"}, ".jpeg": {"image/jpeg"}, ".png": {"image/png"},
        ".webp": {"image/webp"}, ".gif": {"image/gif"},
        ".mp3": {"audio/mpeg", "audio/mp3"}, ".wav": {"audio/wav", "audio/x-wav"},
        ".ogg": {"audio/ogg", "application/ogg"}, ".m4a": {"audio/mp4", "audio/x-m4a"},
        ".mp4": {"video/mp4"}, ".webm": {"video/webm"}, ".mov": {"video/quicktime"},
        ".pdf": {"application/pdf"}, ".txt": {"text/plain"}, ".doc": {"application/msword"},
        ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
        ".zip": {"application/zip", "application/x-zip-compressed"}
    }
    mime = uploaded.mimetype or "application/octet-stream"
    if extension not in allowed or mime not in allowed[extension]:
        return jsonify({"message": "Tento typ souboru není povolen."}), 400
    content = uploaded.read(50 * 1024 * 1024 + 1)
    if not content: return jsonify({"message": "Soubor je prázdný."}), 400
    if len(content) > 50 * 1024 * 1024: return jsonify({"message": "Soubor může mít maximálně 50 MB."}), 413
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    api_key = os.getenv("SUPABASE_SECRET_KEY", "")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base or not api_key or not service_role_key:
        return jsonify({"message": "Supabase Storage není nakonfigurováno. Zkontroluj SUPABASE_URL, SUPABASE_SECRET_KEY a SUPABASE_SERVICE_ROLE_KEY."}), 500
    object_path = f"community-attachments/{uuid.uuid4().hex}{extension}"
    try:
        response = requests.post(
            f"{base}/storage/v1/object/ineveryunivers-media/{object_path}",
            headers={
                "apikey": api_key,
                "Authorization": f"Bearer {service_role_key}",
                "Content-Type": mime,
                "x-upsert": "false",
            },
            data=content,
            timeout=90,
        )
        if not response.ok:
            current_app.logger.error(
                "Hvezdny sum attachment upload failed: status=%s response=%s",
                response.status_code, response.text[:2000],
            )
            return jsonify({"message": "Uložení souboru do úložiště selhalo.", "storage_status": response.status_code}), 502
    except requests.RequestException as exc:
        current_app.logger.exception("Hvezdny sum attachment storage request failed: %s", exc)
        return jsonify({"message": "Úložiště se nepodařilo kontaktovat."}), 502
    return jsonify({"url": f"{base}/storage/v1/object/public/ineveryunivers-media/{object_path}", "name": filename, "mime_type": mime, "size": len(content)}), 201


@hvezdny_sum_bp.get("/api/community/hvezdny-sum/categories")
def categories():
    return jsonify(CATEGORIES)


@hvezdny_sum_bp.get("/api/community/hvezdny-sum/threads")
@require_user
def list_threads():
    category = (request.args.get("category") or "all").strip()
    book_id = (request.args.get("book_id") or "all").strip()
    search = (request.args.get("search") or "").strip()[:120]
    volume_id = (request.args.get("volume_id") or "all").strip()
    sort = request.args.get("sort", "recent")
    limit = min(max(request.args.get("limit", 30, type=int), 1), 100)
    offset = max(request.args.get("offset", 0, type=int), 0)
    if category != "all" and category not in CATEGORY_IDS:
        return jsonify({"message": "Neznámá rubrika."}), 400
    clauses, params = ["t.status = 'published'"], []
    if category != "all": clauses.append("t.category = ?"); params.append(category)
    if book_id != "all":
        try: params.append(int(book_id)); clauses.append("t.book_id = ?")
        except (TypeError, ValueError): return jsonify({"message": "Neplatná kniha."}), 400
    if volume_id != "all":
        try: params.append(int(volume_id)); clauses.append("t.volume_id = ?")
        except (TypeError, ValueError): return jsonify({"message": "Neplatný svazek."}), 400
    if search:
        clauses.append("(t.title ILIKE ? OR t.body ILIKE ? OR b.title ILIKE ? OR v.title ILIKE ?)")
        params.extend([f"%{search}%", f"%{search}%", f"%{search}%", f"%{search}%"])
    order = {
        "recent": "t.is_pinned DESC, t.created_at DESC",
        "oldest": "t.is_pinned DESC, t.created_at ASC",
        "alphabetical": "LOWER(t.title) ASC, t.created_at DESC",
        "book": "LOWER(COALESCE(b.title, '')) ASC, t.created_at DESC",
        "topic": "t.category ASC, t.created_at DESC",
    }.get(sort, "t.is_pinned DESC, t.created_at DESC")
    connection = get_connection()
    try:
        cursor = connection.cursor()
        where = "WHERE " + " AND ".join(clauses)
        cursor.execute("SELECT COUNT(*) AS total FROM hvezdny_sum_threads t " + where, tuple(params))
        total = int(cursor.fetchone()["total"])
        cursor.execute(_thread_select(where, order) + " LIMIT ? OFFSET ?", tuple(params + [limit, offset]))
        raw_rows = cursor.fetchall()
        reactions = _thread_reactions(cursor, raw_rows, request.user_id)
        rows = []
        for row in raw_rows:
            item = _payload(row, request.user_id, _moderator(cursor, request.user_id))
            item.update(reactions.get(int(row["id"]), {}))
            rows.append(item)
        return jsonify({"items": rows, "total": total, "limit": limit, "offset": offset})
    finally:
        connection.close()


@hvezdny_sum_bp.post("/api/community/hvezdny-sum/threads")
@require_user
def create_thread():
    data = request.get_json(silent=True) or {}
    category = data.get("category")
    title = data.get("title")
    body = data.get("body")
    book_id = data.get("book_id")
    if category not in CATEGORY_IDS:
        return jsonify({"message": "Vyber platnou rubriku."}), 400
    if not isinstance(title, str) or not title.strip() or len(title.strip()) > 140:
        return jsonify({"message": "Název musí mít 1 až 140 znaků."}), 400
    if not isinstance(body, str) or not body.strip() or len(body) > 50000:
        return jsonify({"message": "Příspěvek nesmí být prázdný a může mít maximálně 50 000 znaků."}), 400
    if book_id in (None, "", "all"): book_id = None
    else:
        try: book_id = int(book_id)
        except (TypeError, ValueError): return jsonify({"message": "Neplatná kniha."}), 400
    volume_id = data.get("volume_id")
    if volume_id in (None, "", "all"): volume_id = None
    else:
        try: volume_id = int(volume_id)
        except (TypeError, ValueError): return jsonify({"message": "Neplatný svazek."}), 400
    if volume_id is not None and book_id is None:
        return jsonify({"message": "Nejdřív vyber knihu."}), 400
    attachments = data.get("attachments") or []
    if not isinstance(attachments, list) or len(attachments) > 20 or any(not isinstance(item, dict) or not str(item.get("url", "")).startswith("https://") for item in attachments):
        return jsonify({"message": "Přílohy nejsou platné."}), 400
    image_url = data.get("image_url") or ""
    if not isinstance(image_url, str) or len(image_url) > 7_100_000 or (image_url and not image_url.startswith("data:image/")):
        return jsonify({"message": "Obrázek není platný nebo je příliš velký."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if book_id is not None:
            cursor.execute("SELECT id FROM books WHERE id = ?", (book_id,))
            if not cursor.fetchone(): return jsonify({"message": "Vybraná kniha neexistuje."}), 400
        if volume_id is not None:
            cursor.execute("SELECT id FROM volumes WHERE id = ? AND book_id = ?", (volume_id, book_id))
            if not cursor.fetchone(): return jsonify({"message": "Vybraný svazek nepatří do této knihy."}), 400
        cursor.execute(
            "INSERT INTO hvezdny_sum_threads (user_id, category, book_id, volume_id, title, body, image_url, attachments) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb) RETURNING id",
            (request.user_id, category, book_id, volume_id, title.strip(), body.strip(), image_url, json.dumps(attachments)),
        )
        thread_id = int(cursor.fetchone()["id"])
        if "poll" in data and data.get("poll") is not None:
            try: _save_poll(cursor, thread_id, data.get("poll"))
            except ValueError as error: return jsonify({"message": str(error)}), 400
        from services.badge_awards import record_badge_event
        event_type = "theory_created" if category == "theories" else "post_created"
        record_badge_event(
            cursor, request.user_id, event_type,
            reference_key=f"hvezdny-thread:{thread_id}", subject_key=thread_id,
            event_data={"category": category, "thread_id": thread_id, "title": title.strip(), "body": body.strip()},
        )
        connection.commit()
        cursor.execute(_thread_select("WHERE t.id = ?"), (thread_id,))
        created = cursor.fetchone()
        payload = _payload(created, request.user_id, _moderator(cursor, request.user_id))
        payload.update(_thread_reactions(cursor, [created], request.user_id).get(thread_id, {}))
        return jsonify({"thread": payload}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@hvezdny_sum_bp.patch("/api/community/hvezdny-sum/threads/<int:thread_id>")
@require_user
def update_thread(thread_id):
    data = request.get_json(silent=True) or {}
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT user_id FROM hvezdny_sum_threads WHERE id = ? AND status <> 'deleted'", (thread_id,))
        row = cursor.fetchone()
        if not row: return jsonify({"message": "Téma nebylo nalezeno."}), 404
        moderator = _moderator(cursor, request.user_id)
        if int(row["user_id"]) != int(request.user_id) and not moderator:
            return jsonify({"message": "Toto téma může upravit jen jeho autor nebo moderátor."}), 403
        fields, params = [], []
        if "title" in data:
            title = data["title"]
            if not isinstance(title, str) or not title.strip() or len(title.strip()) > 140: return jsonify({"message": "Neplatný název."}), 400
            fields.append("title = ?"); params.append(title.strip())
        if "body" in data:
            body = data["body"]
            if not isinstance(body, str) or not body.strip() or len(body) > 50000: return jsonify({"message": "Neplatný obsah."}), 400
            fields.append("body = ?"); params.append(body.strip())
        if "category" in data:
            if data["category"] not in CATEGORY_IDS: return jsonify({"message": "Neplatná rubrika."}), 400
            fields.append("category = ?"); params.append(data["category"])
        if "book_id" in data:
            book_id = data["book_id"]
            if book_id in (None, "", "all"):
                book_id = None
            else:
                try: book_id = int(book_id)
                except (TypeError, ValueError): return jsonify({"message": "Neplatná kniha."}), 400
                cursor.execute("SELECT id FROM books WHERE id = ?", (book_id,))
                if not cursor.fetchone(): return jsonify({"message": "Vybraná kniha neexistuje."}), 400
            fields.append("book_id = ?"); params.append(book_id)
        if "volume_id" in data:
            volume_id = data["volume_id"]
            if volume_id in (None, "", "all"):
                volume_id = None
            else:
                try: volume_id = int(volume_id)
                except (TypeError, ValueError): return jsonify({"message": "Neplatný svazek."}), 400
                current_book_id = data.get("book_id")
                if current_book_id is None:
                    cursor.execute("SELECT book_id FROM hvezdny_sum_threads WHERE id = ?", (thread_id,))
                    current_book_id = cursor.fetchone()["book_id"]
                cursor.execute("SELECT id FROM volumes WHERE id = ? AND book_id = ?", (volume_id, current_book_id))
                if not cursor.fetchone(): return jsonify({"message": "Vybraný svazek nepatří do této knihy."}), 400
            fields.append("volume_id = ?"); params.append(volume_id)
        if "attachments" in data:
            attachments = data.get("attachments") or []
            if not isinstance(attachments, list) or len(attachments) > 20 or any(not isinstance(item, dict) or not str(item.get("url", "")).startswith("https://") for item in attachments):
                return jsonify({"message": "Přílohy nejsou platné."}), 400
            fields.append("attachments = ?::jsonb"); params.append(json.dumps(attachments))
        if "image_url" in data:
            image_url = data.get("image_url") or ""
            if not isinstance(image_url, str) or len(image_url) > 7_100_000 or (image_url and not image_url.startswith("data:image/")):
                return jsonify({"message": "Obrázek není platný nebo je příliš velký."}), 400
            fields.append("image_url = ?"); params.append(image_url)
        if not fields: return jsonify({"message": "Nebyly zadány žádné změny."}), 400
        fields.append("updated_at = NOW()"); params.append(thread_id)
        cursor.execute("UPDATE hvezdny_sum_threads SET " + ", ".join(fields) + " WHERE id = ?", tuple(params))
        if "poll" in data:
            try: _save_poll(cursor, thread_id, data.get("poll"))
            except ValueError as error: return jsonify({"message": str(error)}), 400
        connection.commit()
        cursor.execute(_thread_select("WHERE t.id = ?"), (thread_id,))
        updated = cursor.fetchone()
        payload = _payload(updated, request.user_id, moderator)
        payload.update(_thread_reactions(cursor, [updated], request.user_id).get(thread_id, {}))
        return jsonify({"message": "Téma bylo upraveno.", "thread": payload})
    except Exception:
        connection.rollback(); raise
    finally: connection.close()


@hvezdny_sum_bp.delete("/api/community/hvezdny-sum/threads/<int:thread_id>")
@require_user
def delete_thread(thread_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT user_id FROM hvezdny_sum_threads WHERE id = ? AND status <> 'deleted'", (thread_id,))
        row = cursor.fetchone()
        if not row: return jsonify({"message": "Téma nebylo nalezeno."}), 404
        if int(row["user_id"]) != int(request.user_id) and not _moderator(cursor, request.user_id):
            return jsonify({"message": "Toto téma nemůžeš odstranit."}), 403
        cursor.execute("UPDATE hvezdny_sum_threads SET status = 'deleted', updated_at = NOW() WHERE id = ?", (thread_id,))
        connection.commit()
        return jsonify({"message": "Téma bylo odstraněno."})
    except Exception:
        connection.rollback(); raise
    finally: connection.close()


@hvezdny_sum_bp.patch("/api/community/hvezdny-sum/threads/<int:thread_id>/moderation")
@require_user
def moderate_thread(thread_id):
    data = request.get_json(silent=True) or {}
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _moderator(cursor, request.user_id): return jsonify({"message": "Nemáš oprávnění moderovat témata."}), 403
        cursor.execute("SELECT id FROM hvezdny_sum_threads WHERE id = ? AND status <> 'deleted'", (thread_id,))
        if not cursor.fetchone(): return jsonify({"message": "Téma nebylo nalezeno."}), 404
        fields, params = [], []
        if "is_pinned" in data and isinstance(data["is_pinned"], bool): fields.append("is_pinned = ?"); params.append(data["is_pinned"])
        if data.get("status") in {"published", "hidden"}: fields.append("status = ?"); params.append(data["status"])
        if not fields: return jsonify({"message": "Neplatná moderátorská změna."}), 400
        fields.append("updated_at = NOW()"); params.append(thread_id)
        cursor.execute("UPDATE hvezdny_sum_threads SET " + ", ".join(fields) + " WHERE id = ?", tuple(params))
        connection.commit()
        return jsonify({"message": "Moderace byla uložena."})
    except Exception:
        connection.rollback(); raise
    finally: connection.close()


@hvezdny_sum_bp.post("/api/community/hvezdny-sum/threads/<int:thread_id>/heart")
@require_user
def toggle_thread_heart(thread_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM hvezdny_sum_threads WHERE id = ? AND status = 'published'", (thread_id,))
        if not cursor.fetchone(): return jsonify({"message": "Téma nebylo nalezeno."}), 404
        cursor.execute("SELECT id FROM hvezdny_sum_thread_likes WHERE thread_id = ? AND user_id = ?", (thread_id, request.user_id))
        existing = cursor.fetchone()
        if existing:
            cursor.execute("DELETE FROM hvezdny_sum_thread_likes WHERE id = ?", (existing["id"],))
            liked = False
        else:
            cursor.execute("INSERT INTO hvezdny_sum_thread_likes (thread_id, user_id) VALUES (?, ?) ON CONFLICT (thread_id, user_id) DO NOTHING", (thread_id, request.user_id))
            liked = True
            cursor.execute("SELECT user_id FROM hvezdny_sum_threads WHERE id = ?", (thread_id,))
            owner = cursor.fetchone()
            owner_id = int(owner["user_id"]) if owner else None
            if owner_id and owner_id != int(request.user_id):
                from services.badge_awards import record_badge_event
                record_badge_event(
                    cursor, owner_id, "reaction_received",
                    reference_key=f"thread-heart:{thread_id}:{request.user_id}",
                    subject_key=request.user_id,
                    event_data={"thread_id": thread_id, "category": "hvezdny_sum"},
                )
        cursor.execute("SELECT COUNT(*) AS total FROM hvezdny_sum_thread_likes WHERE thread_id = ?", (thread_id,))
        count = int(cursor.fetchone()["total"])
        connection.commit()
        return jsonify({"liked_by_me": liked, "heart_count": count})
    except Exception:
        connection.rollback(); raise
    finally: connection.close()


@hvezdny_sum_bp.get("/api/community/hvezdny-sum/threads/<int:thread_id>/poll")
@require_user
def get_thread_poll(thread_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT p.id, p.question FROM hvezdny_sum_polls p JOIN hvezdny_sum_threads t ON t.id = p.thread_id WHERE p.thread_id = ? AND t.status = 'published'", (thread_id,))
        poll = cursor.fetchone()
        if not poll: return jsonify({"poll": None})
        cursor.execute("""SELECT o.id, o.option_text, COUNT(v.id) AS votes, BOOL_OR(v.user_id = ?) AS selected
                          FROM hvezdny_sum_poll_options o LEFT JOIN hvezdny_sum_poll_votes v ON v.option_id = o.id
                          WHERE o.poll_id = ? GROUP BY o.id, o.option_text, o.sort_order ORDER BY o.sort_order, o.id""", (request.user_id, poll["id"]))
        options = [{"id": int(row["id"]), "text": row["option_text"], "votes": int(row["votes"]), "selected": bool(row["selected"])} for row in cursor.fetchall()]
        total = sum(item["votes"] for item in options)
        cursor.execute("SELECT id FROM hvezdny_sum_poll_votes WHERE poll_id = ? AND user_id = ?", (poll["id"], request.user_id))
        voted = bool(cursor.fetchone())
        return jsonify({"poll": {"id": int(poll["id"]), "question": poll["question"], "options": options, "total_votes": total, "voted": voted}})
    finally: connection.close()


@hvezdny_sum_bp.post("/api/community/hvezdny-sum/threads/<int:thread_id>/poll/vote")
@require_user
def vote_thread_poll(thread_id):
    data = request.get_json(silent=True) or {}
    option_text = data.get("option_text")
    try:
        option_id = int(data.get("option_id")) if data.get("option_id") is not None else None
    except (TypeError, ValueError):
        option_id = None
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT p.id FROM hvezdny_sum_polls p JOIN hvezdny_sum_threads t ON t.id = p.thread_id WHERE p.thread_id = ? AND t.status = 'published'", (thread_id,))
        poll = cursor.fetchone()
        if not poll:
            return jsonify({"message": "Anketa nebyla nalezena."}), 404
        # Resolve by the answer text first so stale IDs cannot point at a different poll.
        valid_option = None
        if isinstance(option_text, str) and option_text.strip():
            cursor.execute("SELECT id FROM hvezdny_sum_poll_options WHERE poll_id = ? AND LOWER(TRIM(option_text)) = LOWER(TRIM(?)) ORDER BY id LIMIT 1", (poll["id"], option_text.strip()))
            valid_option = cursor.fetchone()
        if not valid_option and option_id is not None:
            cursor.execute("SELECT id FROM hvezdny_sum_poll_options WHERE id = ? AND poll_id = ?", (option_id, poll["id"]))
            valid_option = cursor.fetchone()
        if not valid_option:
            connection.rollback()
            return jsonify({"message": "Tato možnost už v aktuální anketě není. Obnovila se aktuální anketa, zkus hlasovat znovu."}), 409
        option_id = int(valid_option["id"])
        cursor.execute("INSERT INTO hvezdny_sum_poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?) ON CONFLICT (poll_id, user_id) DO NOTHING RETURNING id", (poll["id"], option_id, request.user_id))
        if not cursor.fetchone():
            connection.rollback()
            return jsonify({"message": "V této anketě už jsi hlasoval/a."}), 409
        connection.commit()
        return get_thread_poll(thread_id)
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
