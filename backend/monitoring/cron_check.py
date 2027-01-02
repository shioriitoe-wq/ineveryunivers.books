"""Render Cron Job: run every 10 minutes and email only unreported critical events."""
import json
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from dotenv import load_dotenv

load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(BACKEND_DIR.parent / ".env", override=False)

import psycopg2
from services.email_service import send_email

RECIPIENT = os.getenv("MONITORING_ALERT_EMAIL", "ineveryuniverse.books@gmail.com").strip()
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()


def main():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is missing in the monitoring Cron Job.")

    connection = psycopg2.connect(DATABASE_URL, connect_timeout=15)
    try:
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id, source, error_type, message, path, status_code,
                   details, occurred_at
            FROM public.monitoring_error_events
            WHERE emailed_at IS NULL
              AND severity = 'critical'
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.monitoring_error_events sent
                  WHERE sent.fingerprint = monitoring_error_events.fingerprint
                    AND sent.emailed_at IS NOT NULL
              )
            ORDER BY occurred_at ASC
            LIMIT 100
            FOR UPDATE SKIP LOCKED
            """
        )
        rows = cursor.fetchall()
        if not rows:
            print("Monitoring: no new critical errors.")
            return

        lines = [
            "InEveryUniverse – nové závažné chyby",
            f"Počet nových událostí: {len(rows)}",
            "",
        ]
        for event_id, source, error_type, message, path, status, details, occurred_at in rows:
            lines.extend(
                [
                    f"ID: {event_id}",
                    f"Čas: {occurred_at.isoformat()}",
                    f"Zdroj: {source}",
                    f"Typ: {error_type}",
                    f"HTTP: {status or '-'}",
                    f"Cesta: {path or '-'}",
                    f"Chyba: {message}",
                    f"Detaily: {json.dumps(details or {}, ensure_ascii=False, default=str)[:1200]}",
                    "-" * 48,
                ]
            )

        sent = send_email(
            RECIPIENT,
            f"[InEveryUniverse] {len(rows)} nových závažných chyb",
            "\n".join(lines),
        )
        if not sent:
            raise RuntimeError("Alert email could not be sent; events remain unmarked for retry.")

        ids = [row[0] for row in rows]
        cursor.execute(
            "UPDATE public.monitoring_error_events SET emailed_at = NOW() WHERE id = ANY(%s)",
            (ids,),
        )
        connection.commit()
        print(f"Monitoring: emailed {len(ids)} new critical errors to {RECIPIENT}.")
    finally:
        connection.close()


if __name__ == "__main__":
    main()
