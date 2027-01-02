import hashlib
import json
import logging
import os
from database.database import get_connection

log = logging.getLogger("iu.monitoring")

def record_error(source, error_type, message, path=None, status_code=None, details=None):
    # Keep secrets and personal data out of monitoring payloads.
    safe_message = str(message or error_type or "Unknown error")[:1500]
    safe_path = str(path or "")[:500].split("?", 1)[0]
    safe_details = details if isinstance(details, dict) else {}
    try:
        details_json = json.dumps(safe_details, ensure_ascii=False, default=str)[:8000]
        fingerprint_source = "|".join([
            str(source), str(error_type), safe_message[:500], safe_path,
            str(status_code or "")
        ])
        fingerprint = hashlib.sha256(fingerprint_source.encode("utf-8")).hexdigest()
        connection = get_connection()
        try:
            cursor = connection.cursor()
            cursor.execute(
                """INSERT INTO monitoring_error_events
                   (fingerprint, source, error_type, message, path, status_code, details)
                   VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)""",
                (fingerprint, source, str(error_type)[:200], safe_message,
                 safe_path, status_code, details_json),
            )
            connection.commit()
        finally:
            connection.close()
        return True
    except Exception:
        # If Neon itself is down, preserve a structured line in platform logs.
        # The independent uptime monitor is responsible for detecting total outages.
        log.exception(
            "MONITORING_EVENT_PERSIST_FAILED source=%s type=%s path=%s",
            source, error_type, safe_path
        )
        return False
