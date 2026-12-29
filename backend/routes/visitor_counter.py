"""Public, privacy-friendly unique browser visitor counter."""
import uuid

from flask import Blueprint, jsonify, request

from database.database import get_connection

visitor_counter_bp = Blueprint("visitor_counter", __name__)


@visitor_counter_bp.post("/api/visitors/track")
def track_visitor():
    """Count a browser once using its persistent random UUID."""
    payload = request.get_json(silent=True) or {}
    raw_visitor_id = payload.get("visitor_id")

    try:
        visitor_id = str(uuid.UUID(str(raw_visitor_id)))
    except (ValueError, TypeError, AttributeError):
        return jsonify({"message": "Neplatný identifikátor návštěvníka."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "INSERT INTO visitor_counter_visitors (visitor_id) VALUES (?) "
            "ON CONFLICT (visitor_id) DO NOTHING",
            (visitor_id,),
        )
        cursor.execute("SELECT COUNT(*) AS total FROM visitor_counter_visitors")
        row = cursor.fetchone()
        total = int(row["total"] if row else 0)
        connection.commit()
        return jsonify({"total": total})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
