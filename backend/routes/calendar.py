"""Calendar events and category management."""
import os
import re
import uuid
import hmac
from pathlib import Path
from html import escape

import requests
from flask import Blueprint, jsonify, request
from database.database import get_connection
from routes.authorization import require_permission
from services.private_media_storage import storage_credentials, storage_headers
from routes.user_auth import require_user
from routes.notifications import create_notification
from services.email_service import send_email

calendar_bp = Blueprint("calendar", __name__)

ASSET_RULES = {
    "image": {
        "bucket": "ineveryunivers-media",
        "max_size": 5 * 1024 * 1024,
        "extensions": {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"},
        "folder": "calendar-images",
    },
    "video": {
        "bucket": "ineveryunivers-media",
        "max_size": 50 * 1024 * 1024,
        "extensions": {".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime"},
        "folder": "calendar-videos",
    },
    "audio": {
        "bucket": "ineveryunivers-media",
        "max_size": 25 * 1024 * 1024,
        "extensions": {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".aac": "audio/aac"},
        "folder": "calendar-audio",
    },
}


def _slug(value):
    import unicodedata
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value or "kategorie"


def _event_payload(row):
    item = dict(row)
    for key in ("comments_enabled",):
        item[key] = bool(item.get(key))
    item["id"] = int(item["id"])
    if item.get("event_date") is not None and hasattr(item["event_date"], "isoformat"):
        item["event_date"] = item["event_date"].isoformat()
    if item.get("category_id") is not None:
        item["category_id"] = int(item["category_id"])
    if item.get("event_time") is not None and hasattr(item["event_time"], "isoformat"):
        item["event_time"] = item["event_time"].isoformat()
    return item


def _clean_text(data, key, limit, required=False):
    value = data.get(key, "")
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(f"Pole {key} musí být text.")
    value = value.strip()
    if required and not value:
        raise ValueError("Vyplň název události.")
    if len(value) > limit:
        raise ValueError(f"Pole {key} je příliš dlouhé.")
    return value


def _values(data):
    title = _clean_text(data, "title", 180, True)
    date = _clean_text(data, "event_date", 10, True)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        raise ValueError("Vyber platné datum události.")
    event_time = _clean_text(data, "event_time", 5)
    if event_time and not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", event_time):
        raise ValueError("Čas události musí být ve formátu HH:MM.")
    icon = _clean_text(data, "icon", 32) or "✨"
    image_url = _clean_text(data, "image_url", 2000)
    body_html = _clean_text(data, "body_html", 20000)
    video_url = _clean_text(data, "video_url", 2000)
    audio_url = _clean_text(data, "audio_url", 2000)
    link_url = _clean_text(data, "link_url", 2000)
    for key, value in (("obrázek", image_url), ("video", video_url), ("hudba", audio_url), ("odkaz", link_url)):
        if value and not value.startswith(("https://", "http://", "/")):
            raise ValueError(f"Pole {key} musí být platná URL adresa.")
    category_id = data.get("category_id")
    if category_id in ("", None):
        category_id = None
    else:
        try:
            category_id = int(category_id)
        except (TypeError, ValueError):
            raise ValueError("Vyber platnou kategorii.")
    status = data.get("status", "draft")
    if status not in {"draft", "published", "archived"}:
        raise ValueError("Neplatný stav události.")
    comments_enabled = bool(data.get("comments_enabled", True))
    return (title, date, event_time or None, category_id, icon, image_url, body_html, video_url, audio_url, link_url, comments_enabled, status)


@calendar_bp.post("/api/admin/calendar/upload-url")
@require_permission("content.manage")
def calendar_upload_url():
    data = request.get_json(silent=True) or {}
    kind = str(data.get("kind") or "")
    rules = ASSET_RULES.get(kind)
    if not rules:
        return jsonify({"message": "Neznámý typ souboru."}), 400
    filename = Path(str(data.get("filename") or "")).name
    ext = Path(filename).suffix.lower()
    mime = str(data.get("mime_type") or "").lower()
    try:
        size = int(data.get("size") or 0)
    except (TypeError, ValueError):
        size = 0
    if ext not in rules["extensions"] or rules["extensions"][ext] != mime:
        return jsonify({"message": "Formát souboru neodpovídá jeho typu."}), 400
    if size < 1 or size > rules["max_size"]:
        return jsonify({"message": f"Soubor překračuje limit {rules['max_size'] // (1024 * 1024)} MB."}), 413
    try:
        base, apikey, service_role_key = storage_credentials()
    except RuntimeError as exc:
        return jsonify({"message": str(exc)}), 503
    path = f"{rules['folder']}/{uuid.uuid4().hex}{ext}"
    try:
        response = requests.post(
            f"{base}/storage/v1/object/upload/sign/{rules['bucket']}/{path}",
            headers={**storage_headers(apikey, service_role_key), "Content-Type": "application/json"},
            json={"upsert": False}, timeout=30,
        )
        if not response.ok:
            return jsonify({"message": "Nepodařilo se připravit nahrání souboru.", "storage_status": response.status_code}), 502
        payload = response.json()
        signed = payload.get("signedURL") or payload.get("signedUrl")
        token = payload.get("token")
        if not signed and not token:
            return jsonify({"message": "Úložiště nevrátilo nahrávací odkaz."}), 502
        upload_url = signed if signed and signed.startswith("http") else (f"{base}{signed}" if signed else f"{base}/storage/v1/object/upload/sign/{rules['bucket']}/{path}?token={token}")
        public_url = f"{base}/storage/v1/object/public/{rules['bucket']}/{path}"
        return jsonify({"upload_url": upload_url, "public_url": public_url, "mime_type": mime}), 200
    except requests.RequestException:
        return jsonify({"message": "Úložiště momentálně neodpovídá."}), 502


@calendar_bp.get("/api/admin/calendar/categories")
@require_permission("content.manage")
def admin_calendar_categories():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, name, slug, icon FROM calendar_event_categories ORDER BY name")
        return jsonify({"categories": [dict(row) for row in cursor.fetchall()]})
    finally:
        connection.close()


@calendar_bp.post("/api/admin/calendar/categories")
@require_permission("content.manage")
def create_calendar_category():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "").strip()
    if not name or len(name) > 80:
        return jsonify({"message": "Název kategorie musí mít 1 až 80 znaků."}), 400
    slug = _slug(name)
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("INSERT INTO calendar_event_categories (name, slug, icon) VALUES (?, ?, '✨') ON CONFLICT (slug) DO NOTHING RETURNING id, name, slug, icon", (name, slug))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Kategorie s tímto názvem už existuje."}), 409
        connection.commit()
        return jsonify({"category": dict(row), "message": "Kategorie byla přidána."}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@calendar_bp.delete("/api/admin/calendar/categories/<int:category_id>")
@require_permission("content.manage")
def delete_calendar_category(category_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT COUNT(*) AS count FROM calendar_events WHERE category_id = ?", (category_id,))
        if int(cursor.fetchone()["count"]) > 0:
            return jsonify({"message": "Kategorie se používá u událostí. Nejdřív jim přiřaď jinou kategorii."}), 409
        cursor.execute("DELETE FROM calendar_event_categories WHERE id = ? RETURNING id", (category_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Kategorie nebyla nalezena."}), 404
        connection.commit()
        return jsonify({"message": "Kategorie byla odstraněna."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@calendar_bp.get("/api/admin/calendar/events")
@require_permission("content.manage")
def admin_calendar_events():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT e.*, c.name AS category_name, c.icon AS category_icon
            FROM calendar_events e LEFT JOIN calendar_event_categories c ON c.id=e.category_id
            ORDER BY e.event_date DESC, e.id DESC""")
        return jsonify({"events": [_event_payload(row) for row in cursor.fetchall()]})
    finally:
        connection.close()


@calendar_bp.post("/api/admin/calendar/events")
@require_permission("content.manage")
def create_calendar_event():
    data = request.get_json(silent=True) or {}
    try:
        values = _values(data)
    except ValueError as exc:
        return jsonify({"message": str(exc)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if values[3] is not None:
            cursor.execute("SELECT id FROM calendar_event_categories WHERE id = ?", (values[3],))
            if not cursor.fetchone():
                return jsonify({"message": "Vybraná kategorie neexistuje."}), 400
        cursor.execute("""INSERT INTO calendar_events
            (title,event_date,event_time,category_id,icon,image_url,body_html,video_url,audio_url,link_url,comments_enabled,status,created_by)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id""", (*values, request.user_id))
        event_id = int(cursor.fetchone()["id"])
        connection.commit()
        return jsonify({"id": event_id, "message": "Událost byla vytvořena."}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@calendar_bp.put("/api/admin/calendar/events/<int:event_id>")
@require_permission("content.manage")
def update_calendar_event(event_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _values(data)
    except ValueError as exc:
        return jsonify({"message": str(exc)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""UPDATE calendar_events SET
            title=?,event_date=?,event_time=?,category_id=?,icon=?,image_url=?,body_html=?,video_url=?,audio_url=?,link_url=?,
            comments_enabled=?,status=?,updated_at=NOW() WHERE id=? RETURNING id""", (*values, event_id))
        if not cursor.fetchone():
            return jsonify({"message": "Událost nebyla nalezena."}), 404
        connection.commit()
        return jsonify({"message": "Událost byla uložena."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@calendar_bp.delete("/api/admin/calendar/events/<int:event_id>")
@require_permission("content.manage")
def archive_calendar_event(event_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE calendar_events SET status='archived', updated_at=NOW() WHERE id=? RETURNING id", (event_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Událost nebyla nalezena."}), 404
        connection.commit()
        return jsonify({"message": "Událost byla archivována."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()




@calendar_bp.get("/api/notifications/calendar-reminders")
@require_user
def list_calendar_reminders():
    raw_ids = request.args.get("event_ids", "")
    try:
        event_ids = sorted({int(value) for value in raw_ids.split(",") if value.strip()})
    except ValueError:
        return jsonify({"message": "Neplatný seznam událostí."}), 400
    if not event_ids or len(event_ids) > 100:
        return jsonify({"event_ids": []})
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT event_id FROM calendar_event_reminders
               WHERE user_id = ? AND event_id = ANY(?)""",
            (request.user_id, event_ids),
        )
        return jsonify({"event_ids": [int(row["event_id"]) for row in cursor.fetchall()]})
    finally:
        connection.close()


@calendar_bp.post("/api/notifications/calendar-reminders")
@require_user
def update_calendar_reminders():
    data = request.get_json(silent=True) or {}
    raw_ids = data.get("event_ids")
    enabled = data.get("enabled")
    if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 100 or not isinstance(enabled, bool):
        return jsonify({"message": "Požadavek na připomínky není platný."}), 400
    try:
        event_ids = sorted({int(value) for value in raw_ids})
    except (TypeError, ValueError):
        return jsonify({"message": "Seznam událostí není platný."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        if enabled:
            cursor.execute(
                """SELECT id FROM calendar_events
                   WHERE id = ANY(?) AND status = 'published' AND event_date > CURRENT_DATE""",
                (event_ids,),
            )
            valid_ids = {int(row["id"]) for row in cursor.fetchall()}
            if not valid_ids:
                return jsonify({"message": "Připomínku lze zapnout jen u budoucí zveřejněné události."}), 400
            for event_id in valid_ids:
                cursor.execute(
                    """INSERT INTO calendar_event_reminders (user_id, event_id)
                       VALUES (?, ?) ON CONFLICT (user_id, event_id) DO NOTHING
                       RETURNING id""",
                    (request.user_id, event_id),
                )
                reminder_inserted = cursor.fetchone()
                if reminder_inserted:
                    from services.badge_awards import record_badge_event
                    record_badge_event(
                        cursor, request.user_id, "calendar_reminder_set",
                        reference_key=f"calendar-reminder:{event_id}",
                        subject_key=str(event_id),
                        event_data={"calendar_event_id": event_id},
                    )
            connection.commit()
            return jsonify({
                "message": "Připomínání je zapnuté.",
                "event_ids": sorted(valid_ids),
                "enabled": True,
            })
        cursor.execute(
            "DELETE FROM calendar_event_reminders WHERE user_id = ? AND event_id = ANY(?)",
            (request.user_id, event_ids),
        )
        connection.commit()
        return jsonify({"message": "Připomínání je vypnuté.", "event_ids": event_ids, "enabled": False})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@calendar_bp.get("/api/cron/calendar-reminders")
def dispatch_calendar_reminders():
    """Render Cron endpoint: deliver in-app reminders one day before each event."""
    expected_secret = os.getenv("CALENDAR_REMINDER_CRON_SECRET", "").strip()
    supplied_secret = request.headers.get("X-Calendar-Cron-Secret", "")
    if not expected_secret:
        return jsonify({"message": "Není nastaven CALENDAR_REMINDER_CRON_SECRET."}), 503
    if not supplied_secret or not hmac.compare_digest(supplied_secret, expected_secret):
        return jsonify({"message": "Neplatné oprávnění."}), 401

    connection = get_connection()
    pending_emails = []
    created = 0
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT r.id, r.user_id, r.event_id, r.sent_at, r.email_sent_at,
                      u.email, e.title, e.event_date, e.event_time
               FROM calendar_event_reminders r
               JOIN app_users u ON u.id = r.user_id
               JOIN calendar_events e ON e.id = r.event_id
               WHERE e.status = 'published'
                 AND e.event_date = CURRENT_DATE + 1
                 AND (r.sent_at IS NULL OR (r.email_sent_at IS NULL AND u.email IS NOT NULL))
               ORDER BY r.id
               LIMIT 200
               FOR UPDATE OF r SKIP LOCKED"""
        )
        rows = cursor.fetchall()
        for row in rows:
            if row["sent_at"] is None:
                event_date = row["event_date"].strftime("%d. %m. %Y") if hasattr(row["event_date"], "strftime") else str(row["event_date"])
                event_time = str(row["event_time"] or "").strip()
                body = f"Zítra se koná událost „{row['title']}“ ({event_date})"
                if event_time:
                    body += f" v {event_time}"
                body += ". Ať ti nic neuteče!"
                create_notification(
                    cursor,
                    row["user_id"],
                    "calendar_reminder",
                    "Malá připomínka na cestě…",
                    "Připomeneme ti to den předem. Slibujeme, že nebudeme spamovat tvé nebohé mozkové buňky! "
                    + body,
                    "/community/calendar",
                    {"event_id": int(row["event_id"]), "event_date": str(row["event_date"])},
                )
                cursor.execute(
                    "UPDATE calendar_event_reminders SET sent_at = NOW() WHERE id = ?",
                    (row["id"],),
                )
                created += 1
            if row["email_sent_at"] is None and row["email"]:
                pending_emails.append({
                    "id": int(row["id"]),
                    "email": row["email"],
                    "title": row["title"],
                    "event_date": row["event_date"],
                    "event_time": row["event_time"],
                })
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    email_sent = 0
    for item in pending_emails:
        event_date = item["event_date"].strftime("%d. %m. %Y") if hasattr(item["event_date"], "strftime") else str(item["event_date"])
        event_time = str(item["event_time"] or "").strip()
        when = event_date + (f" v {event_time}" if event_time else "")
        if send_email(
            item["email"],
            f"Malá připomínka: {item['title']}",
            f"Ahoj!\n\nMalá připomínka na cestě…\n"
            f"Zítra se koná událost „{item['title']}“ ({when}).\n\n"
            "Připomeneme ti to den předem. Slibujeme, že nebudeme spamovat tvé nebohé mozkové buňky!\n\n"
            "InEveryUniverse",
        ):
            update_connection = get_connection()
            try:
                update_cursor = update_connection.cursor()
                update_cursor.execute(
                    "UPDATE calendar_event_reminders SET email_sent_at = NOW() WHERE id = ? AND email_sent_at IS NULL",
                    (item["id"],),
                )
                update_connection.commit()
                email_sent += 1
            finally:
                update_connection.close()

    return jsonify({"created_notifications": created, "sent_emails": email_sent, "checked": len(rows)})


@calendar_bp.get("/api/community/calendar/events")
def public_calendar_events():
    month = request.args.get("month", "")
    if not re.fullmatch(r"\d{4}-\d{2}", month):
        return jsonify({"message": "Parametr month musí mít formát YYYY-MM."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT e.id,e.title,e.event_date,e.event_time,e.category_id,e.icon,e.image_url,e.body_html,
            e.video_url,e.audio_url,e.link_url,e.comments_enabled,c.name AS category_name,c.icon AS category_icon
            FROM calendar_events e LEFT JOIN calendar_event_categories c ON c.id=e.category_id
            WHERE e.status='published' AND e.event_date >= (? || '-01')::date
              AND e.event_date < ((? || '-01')::date + INTERVAL '1 month')
            ORDER BY e.event_date,e.id""", (month, month))
        return jsonify({"events": [_event_payload(row) for row in cursor.fetchall()]})
    finally:
        connection.close()


@calendar_bp.get("/api/community/calendar/events/<int:event_id>")
def public_calendar_event(event_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT e.id,e.title,e.event_date,e.event_time,e.category_id,e.icon,e.image_url,e.body_html,
            e.video_url,e.audio_url,e.link_url,e.comments_enabled,c.name AS category_name,c.icon AS category_icon
            FROM calendar_events e LEFT JOIN calendar_event_categories c ON c.id=e.category_id
            WHERE e.id=? AND e.status='published'""", (event_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Událost nebyla nalezena."}), 404
        return jsonify({"event": _event_payload(row)})
    finally:
        connection.close()
