"""In-app notification inbox and unread indicator."""
from flask import Blueprint, jsonify, request
from database.database import get_connection
from routes.user_auth import require_user, _request_bearer_token, _token_hash
import time
notifications_bp = Blueprint("notifications", __name__)

def create_notification(cursor, user_id, notification_type, title, body="", target_path="/account", metadata=None):
    if not user_id:
        return
    cursor.execute(
        """INSERT INTO app_user_notifications
           (user_id, notification_type, title, body, target_path, metadata)
           VALUES (?, ?, ?, ?, ?, ?::jsonb)""",
        (user_id, notification_type, title, body[:1000], target_path[:500], __import__("json").dumps(metadata or {}, ensure_ascii=False)),
    )

@notifications_bp.get("/api/notifications/unread-count")
def unread_count():
    """Validate the session and count unread activity in one DB round trip."""
    request_started = time.perf_counter()
    token = _request_bearer_token()
    if token is None:
        return jsonify({"message": "Pro pokračování se přihlas."}), 401

    connection_started = time.perf_counter()
    connection = get_connection()
    connection_ready = time.perf_counter()

    try:
        cursor = connection.cursor()
        sql_started = time.perf_counter()
        cursor.execute(
            """
            WITH valid_session AS MATERIALIZED (
                SELECT s.user_id, s.token_hash
                FROM app_user_sessions s
                JOIN app_users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                  AND s.revoked_at IS NULL
                  AND s.expires_at > NOW()
                  AND u.account_status = 'active'
                LIMIT 1
            ),
            touch_session AS (
                UPDATE app_user_sessions s
                SET last_seen_at = NOW()
                FROM valid_session v
                WHERE s.token_hash = v.token_hash
                  AND s.last_seen_at < NOW() - INTERVAL '5 minutes'
                RETURNING s.token_hash
            )
            SELECT
                v.user_id,
                (SELECT COUNT(*) FROM app_user_notifications
                 WHERE user_id = v.user_id AND read_at IS NULL) AS notification_count,
                (SELECT COUNT(*)
                 FROM app_private_messages m
                 JOIN app_private_conversations c ON c.id = m.conversation_id
                 JOIN app_private_conversation_state s
                   ON s.conversation_id = c.id AND s.user_id = v.user_id
                 WHERE (c.user_low_id = v.user_id OR c.user_high_id = v.user_id)
                   AND m.sender_id <> v.user_id
                   AND m.deleted_at IS NULL
                   AND (s.last_read_at IS NULL OR m.created_at > s.last_read_at)
                ) AS message_count
            FROM valid_session v
            """,
            (_token_hash(token),),
        )
        row = cursor.fetchone()
        sql_finished = time.perf_counter()
        connection.commit()

        if not row:
            return jsonify({"message": "Přihlášení vypršelo."}), 401

        notification_count = int(row["notification_count"] or 0)
        message_count = int(row["message_count"] or 0)
        response = jsonify({
            "notification_unread_count": notification_count,
            "message_unread_count": message_count,
            "unread_count": notification_count + message_count,
        })

        request_finished = time.perf_counter()
        print(
            "[API-PERF] unread-count | "
            f"connection={(connection_ready - connection_started) * 1000:.2f} ms | "
            f"sql={(sql_finished - sql_started) * 1000:.2f} ms | "
            f"total={(request_finished - request_started) * 1000:.2f} ms",
            flush=True,
        )
        return response
    finally:
        connection.close()


@notifications_bp.get("/api/notifications")
@require_user
def list_notifications():
    try:
        limit = min(max(int(request.args.get("limit", 50)), 1), 100)
    except ValueError:
        return jsonify({"message": "Neplatný limit."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT id,notification_type,title,body,target_path,metadata,created_at,read_at
                          FROM app_user_notifications WHERE user_id=?
                          ORDER BY created_at DESC,id DESC LIMIT ?""", (request.user_id, limit))
        rows = cursor.fetchall()
        return jsonify({"notifications": [{"id":r["id"],"type":r["notification_type"],"title":r["title"],"body":r["body"],"target_path":r["target_path"],"metadata":r["metadata"] or {},"created_at":r["created_at"].isoformat(),"read_at":r["read_at"].isoformat() if r["read_at"] else None} for r in rows]})
    finally:
        connection.close()

@notifications_bp.patch("/api/notifications/<int:notification_id>/read")
@require_user
def mark_read(notification_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE app_user_notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=? AND user_id=? RETURNING id", (notification_id, request.user_id))
        if not cursor.fetchone():
            return jsonify({"message":"Upozornění nebylo nalezeno."}),404
        connection.commit()
        return jsonify({"message":"Upozornění bylo označeno jako přečtené."})
    except Exception:
        connection.rollback(); raise
    finally:
        connection.close()

@notifications_bp.post("/api/notifications/read-all")
@require_user
def mark_all_read():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE app_user_notifications SET read_at=NOW() WHERE user_id=? AND read_at IS NULL", (request.user_id,))
        count = cursor.rowcount
        connection.commit()
        return jsonify({"message":"Upozornění byla označena jako přečtená.","updated":count})
    except Exception:
        connection.rollback(); raise
    finally:
        connection.close()
