"""Transactional email delivery via Resend, with legacy SMTP fallback."""
import logging
import os
import smtplib
from email.message import EmailMessage

import requests

log = logging.getLogger(__name__)
RESEND_ENDPOINT = "https://api.resend.com/emails"


def email_is_configured():
    """Return True when either Resend or the legacy SMTP transport is configured."""
    resend_ready = bool(os.getenv("RESEND_API_KEY", "").strip() and os.getenv("RESEND_FROM_EMAIL", "").strip())
    smtp_ready = bool(os.getenv("SMTP_HOST", "").strip() and os.getenv("MAIL_FROM", "").strip())
    return resend_ready or smtp_ready


def _send_via_resend(to_email, subject, text_body):
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("RESEND_FROM_EMAIL", "").strip()
    if not api_key or not sender:
        return None

    try:
        response = requests.post(
            RESEND_ENDPOINT,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": sender,
                "to": [to_email],
                "subject": subject,
                "text": text_body,
            },
            timeout=15,
        )
        if response.status_code not in (200, 201):
            # Log the provider response, but never request headers or credentials.
            detail = (response.text or "<empty response>")[:1000]
            message = f"[EMAIL-DIAG] Resend rejected request: HTTP {response.status_code}; response={detail}"
            print(message, flush=True)
            log.error(message)
            return False
        message = f"[EMAIL-DIAG] Resend accepted email request: HTTP {response.status_code}"
        print(message, flush=True)
        log.info(message)
        return True
    except requests.RequestException as error:
        # Exception text may include endpoint/network details, but not the API key.
        message = f"[EMAIL-DIAG] Resend request exception: {type(error).__name__}: {str(error)[:500]}"
        print(message, flush=True)
        log.exception("Resend email delivery request failed.")
        return False
    except Exception as error:
        message = f"[EMAIL-DIAG] Unexpected Resend error: {type(error).__name__}: {str(error)[:500]}"
        print(message, flush=True)
        log.exception("Unexpected Resend email delivery error.")
        return False


def _send_via_smtp(to_email, subject, text_body):
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("MAIL_FROM", "").strip()
    if not host or not sender:
        return False
    try:
        port = int(os.getenv("SMTP_PORT", "587"))
        username = os.getenv("SMTP_USER", "").strip()
        password = os.getenv("SMTP_PASSWORD", "")
        use_ssl = os.getenv("SMTP_USE_SSL", "false").lower() in ("1", "true", "yes")
        use_tls = os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")
        msg = EmailMessage()
        msg["From"] = sender
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(text_body)
        smtp_cls = smtplib.SMTP_SSL if use_ssl else smtplib.SMTP
        with smtp_cls(host, port, timeout=15) as server:
            if use_tls and not use_ssl:
                server.starttls()
            if username:
                server.login(username, password)
            server.send_message(msg)
        return True
    except Exception:
        log.exception("SMTP email delivery failed.")
        return False


def send_email(to_email, subject, text_body):
    """Send a plain-text transactional email. Never raises into the API request.

    Resend is preferred when RESEND_API_KEY and RESEND_FROM_EMAIL are configured.
    Legacy SMTP remains available as a fallback only when Resend is not configured.
    """
    if not to_email:
        log.info("Transactional email skipped: recipient is missing.")
        return False

    resend_key_present = bool(os.getenv("RESEND_API_KEY", "").strip())
    resend_sender = os.getenv("RESEND_FROM_EMAIL", "").strip()
    if resend_key_present and resend_sender:
        print(f"[EMAIL-DIAG] Using Resend transport; sender_domain={resend_sender.rsplit('@', 1)[-1].rstrip('>') if '@' in resend_sender else 'unparsed'}", flush=True)
        return _send_via_resend(to_email, subject, text_body)

    if os.getenv("SMTP_HOST", "").strip() and os.getenv("MAIL_FROM", "").strip():
        print("[EMAIL-DIAG] Using legacy SMTP transport.", flush=True)
        return _send_via_smtp(to_email, subject, text_body)

    print(f"[EMAIL-DIAG] No email transport configured; resend_key_present={resend_key_present}; resend_sender_present={bool(resend_sender)}", flush=True)
    log.info("Transactional email skipped: Resend/SMTP is not configured.")
    return False
