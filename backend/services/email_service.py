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


def _send_via_resend(to_email, subject, text_body, html_body=None):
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
                **({"html": html_body} if html_body else {}),
            },
            timeout=15,
        )
        if response.status_code not in (200, 201):
            # Do not log request headers or secrets.
            log.error("Resend email delivery failed (HTTP %s): %s", response.status_code, response.text[:1000])
            return False
        return True
    except requests.RequestException:
        log.exception("Resend email delivery request failed.")
        return False


def _send_via_smtp(to_email, subject, text_body, html_body=None):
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
        if html_body:
            msg.add_alternative(html_body, subtype="html")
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


def send_email(to_email, subject, text_body, html_body=None):
    """Send a transactional email with plain-text fallback and optional HTML. Never raises into the API request.

    Resend is preferred when RESEND_API_KEY and RESEND_FROM_EMAIL are configured.
    Legacy SMTP remains available as a fallback only when Resend is not configured.
    """
    if not to_email:
        log.info("Transactional email skipped: recipient is missing.")
        return False

    if os.getenv("RESEND_API_KEY", "").strip() and os.getenv("RESEND_FROM_EMAIL", "").strip():
        return _send_via_resend(to_email, subject, text_body, html_body=html_body)

    if os.getenv("SMTP_HOST", "").strip() and os.getenv("MAIL_FROM", "").strip():
        return _send_via_smtp(to_email, subject, text_body, html_body=html_body)

    log.info("Transactional email skipped: Resend/SMTP is not configured.")
    return False
