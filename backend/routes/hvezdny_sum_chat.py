"""Shared live chat for the Hvězdný šum community page."""
from flask import Blueprint, jsonify, request

from database.database import get_connection
from routes.user_auth import require_user

hvezdny_sum_chat_bp = Blueprint("hvezdny_sum_chat", __name__)


def _format_message(row, current_user_id):
    created_at = row["created_at"]
    return {
        "id": int(row["id"]),
        "user_id": int(row["user_id"]),
        "username": row["username"],
        "display_name": row["display_name"] or row["username"],
        "avatar_url": row["avatar_url"] or "",
        "body": row["body"],
        "created_at": created_at.isoformat() if created_at else None,
        "created_label": created_at.strftime("%H:%M") if created_at else "",
        "is_mine": int(row["user_id"]) == int(current_user_id),
    }


@hvezdny_sum_chat_bp.get("/api/community/hvezdny-sum/chat")
@require_user
def list_chat_messages():
    try:
        after_id = max(int(request.args.get("after_id", "0")), 0)
    except (TypeError, ValueError):
        return jsonify({"message": "Neplatný identifikátor zprávy."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        if after_id:
            cursor.execute(
                """
                SELECT m.id, m.user_id, u.username, u.display_name, u.avatar_url,
                       m.body, m.created_at
                FROM hvezdny_sum_chat_messages m
                JOIN app_users u ON u.id = m.user_id
                WHERE m.id > ?
                ORDER BY m.id ASC
                LIMIT 100
                """,
                (after_id,),
            )
        else:
            cursor.execute(
                """
                SELECT m.id, m.user_id, u.username, u.display_name, u.avatar_url,
                       m.body, m.created_at
                FROM (
                    SELECT id, user_id, body, created_at
                    FROM hvezdny_sum_chat_messages
                    ORDER BY id DESC
                    LIMIT 60
                ) m
                JOIN app_users u ON u.id = m.user_id
                ORDER BY m.id ASC
                """
            )
        rows = cursor.fetchall()
        items = [_format_message(row, request.user_id) for row in rows]
        cursor.execute("SELECT COALESCE(MAX(id), 0) AS last_id FROM hvezdny_sum_chat_messages")
        last_id = int(cursor.fetchone()["last_id"])
        return jsonify({"items": items, "last_id": last_id})
    finally:
        connection.close()


@hvezdny_sum_chat_bp.post("/api/community/hvezdny-sum/chat")
@require_user
def send_chat_message():
    data = request.get_json(silent=True) or {}
    body = data.get("body")
    if not isinstance(body, str):
        return jsonify({"message": "Zpráva nemá platný formát."}), 400
    body = " ".join(body.split()).strip()
    if not body:
        return jsonify({"message": "Napiš nejdřív zprávu."}), 400
    if len(body) > 1000:
        return jsonify({"message": "Zpráva může mít maximálně 1 000 znaků."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO hvezdny_sum_chat_messages (user_id, body)
            VALUES (?, ?)
            RETURNING id, user_id, body, created_at
            """,
            (request.user_id, body),
        )
        saved = cursor.fetchone()
        from services.badge_awards import record_badge_event
        record_badge_event(
            cursor, request.user_id, "community_chat_message",
            reference_key=f"hvezdny-sum-chat:{saved['id']}", subject_key="hvezdny_sum_chat",
            event_data={"text": body},
        )
        connection.commit()
        cursor.execute(
            """
            SELECT m.id, m.user_id, u.username, u.display_name, u.avatar_url,
                   m.body, m.created_at
            FROM hvezdny_sum_chat_messages m
            JOIN app_users u ON u.id = m.user_id
            WHERE m.id = ?
            """,
            (saved["id"],),
        )
        row = cursor.fetchone()
        return jsonify({"message": _format_message(row, request.user_id)}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@hvezdny_sum_chat_bp.patch("/api/community/hvezdny-sum/chat/<int:message_id>")
@require_user
def edit_chat_message(message_id):
    data = request.get_json(silent=True) or {}
    body = data.get("body")
    if not isinstance(body, str):
        return jsonify({"message": "Zpráva nemá platný formát."}), 400
    body = " ".join(body.split()).strip()
    if not body:
        return jsonify({"message": "Zpráva nemůže být prázdná."}), 400
    if len(body) > 1000:
        return jsonify({"message": "Zpráva může mít maximálně 1 000 znaků."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            UPDATE hvezdny_sum_chat_messages
            SET body = ?
            WHERE id = ? AND user_id = ?
            RETURNING id
            """,
            (body, message_id, request.user_id),
        )
        updated = cursor.fetchone()
        if not updated:
            connection.rollback()
            return jsonify({"message": "Zpráva neexistuje nebo ji může upravit pouze její autor."}), 404
        connection.commit()
        cursor.execute(
            """
            SELECT m.id, m.user_id, u.username, u.display_name, u.avatar_url,
                   m.body, m.created_at
            FROM hvezdny_sum_chat_messages m
            JOIN app_users u ON u.id = m.user_id
            WHERE m.id = ?
            """,
            (message_id,),
        )
        row = cursor.fetchone()
        return jsonify({"message": _format_message(row, request.user_id)})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@hvezdny_sum_chat_bp.delete("/api/community/hvezdny-sum/chat/<int:message_id>")
@require_user
def delete_chat_message(message_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            DELETE FROM hvezdny_sum_chat_messages
            WHERE id = ? AND user_id = ?
            RETURNING id
            """,
            (message_id, request.user_id),
        )
        deleted = cursor.fetchone()
        if not deleted:
            connection.rollback()
            return jsonify({"message": "Zpráva neexistuje nebo ji může smazat pouze její autor."}), 404
        connection.commit()
        return jsonify({"success": True, "id": message_id})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
