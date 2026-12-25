
"""Private Supabase Storage helpers for audio/video media."""
import logging
import os
import re
from urllib.parse import quote

import requests
from flask import Response, jsonify, request

logger = logging.getLogger(__name__)

PRIVATE_MEDIA_BUCKET = "ineveryunivers-private-media"
PUBLIC_MEDIA_BUCKET = "ineveryunivers-media"


def storage_credentials():
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    apikey = os.getenv("SUPABASE_SECRET_KEY", "")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

    if not base or not apikey or not service_role_key:
        raise RuntimeError(
            "Chybí SUPABASE_URL, SUPABASE_SECRET_KEY "
            "nebo SUPABASE_SERVICE_ROLE_KEY."
        )

    return base, apikey, service_role_key



def storage_headers(apikey, service_role_key):
    """Use the project API key and server-side JWT in their proper headers.

    SUPABASE_SECRET_KEY (sb_secret_...) is the project's API key. The legacy
    service-role JWT is sent separately as the Bearer authorization token.
    """
    return {
        "apikey": apikey,
        "Authorization": f"Bearer {service_role_key}",
    }



def validate_path(path):
    path = str(path or "")
    parts = path.split("/")

    if (
        not path
        or any(part in ("", ".", "..") for part in parts)
        or any(ord(ch) < 32 for ch in path)
    ):
        return None

    return path


def upload_private(file_bytes, path, mime):
    base, apikey, service_role_key = storage_credentials()

    safe_path = validate_path(path)
    if not safe_path:
        raise ValueError("Neplatná cesta souboru.")

    encoded_path = quote(safe_path, safe="/")
    url = (
        f"{base}/storage/v1/object/"
        f"{PRIVATE_MEDIA_BUCKET}/{encoded_path}"
    )

    headers = {
        **storage_headers(apikey, service_role_key),
        "Content-Type": mime,
        "x-upsert": "false",
    }

    response = requests.post(
        url,
        headers=headers,
        data=file_bytes,
        timeout=90,
    )

    if not response.ok:
        logger.error(
            "Supabase upload failed: HTTP %s, response: %s",
            response.status_code,
            response.text[:500],
        )
        raise RuntimeError(
            f"Soukromé úložiště odmítlo soubor "
            f"(HTTP {response.status_code})."
        )

    return f"private://{safe_path}"



def upload_public(file_bytes, path, mime, bucket=PUBLIC_MEDIA_BUCKET):
    """Upload a public media object using the configured Supabase credentials."""
    base, apikey, service_role_key = storage_credentials()
    safe_path = validate_path(path)
    if not safe_path:
        raise ValueError("Neplatná cesta souboru.")

    encoded_path = quote(safe_path, safe="/")
    url = f"{base}/storage/v1/object/{bucket}/{encoded_path}"
    headers = {
        **storage_headers(apikey, service_role_key),
        "Content-Type": mime,
        "x-upsert": "false",
    }
    response = requests.post(url, headers=headers, data=file_bytes, timeout=90)
    if not response.ok:
        logger.error(
            "Supabase public upload failed: HTTP %s, response: %s",
            response.status_code,
            response.text[:500],
        )
        raise RuntimeError(
            f"Veřejné úložiště odmítlo soubor (HTTP {response.status_code})."
        )
    return f"{base}/storage/v1/object/public/{bucket}/{encoded_path}"

def stream_private(path, mime, filename=None, as_attachment=False):
    try:
        base, apikey, service_role_key = storage_credentials()
    except RuntimeError as exc:
        logger.error("Supabase configuration error: %s", exc)
        return jsonify({"message": str(exc)}), 503

    safe_path = validate_path(path)

    if not safe_path or safe_path != path:
        logger.warning("Supabase request rejected: invalid media path.")
        return jsonify({"message": "Neplatná cesta souboru."}), 400

    encoded_path = quote(safe_path, safe="/")
    url = (
        f"{base}/storage/v1/object/"
        f"{PRIVATE_MEDIA_BUCKET}/{encoded_path}"
    )

    headers = storage_headers(apikey, service_role_key)

    range_header = request.headers.get("Range")
    if range_header:
        headers["Range"] = range_header

    try:
        if request.method == "HEAD":
            upstream = requests.head(
                url,
                headers=headers,
                allow_redirects=True,
                timeout=(15, 60),
            )
        else:
            upstream = requests.get(
                url,
                headers=headers,
                stream=True,
                allow_redirects=True,
                timeout=(15, 120),
            )

    except requests.RequestException as exc:
        logger.exception(
            "Supabase Storage connection failed: %s",
            type(exc).__name__,
        )
        return jsonify({
            "message": "Soukromé úložiště momentálně neodpovídá."
        }), 502

    logger.info(
        "Supabase Storage response: HTTP %s, method=%s, range=%s",
        upstream.status_code,
        request.method,
        bool(range_header),
    )

    if upstream.status_code == 404:
        upstream.close()
        logger.warning("Supabase Storage: requested media file not found.")
        return jsonify({
            "message": "Mediální soubor není dostupný."
        }), 404

    if upstream.status_code not in (200, 206, 416):
        status = upstream.status_code

        try:
            error_body = upstream.text[:500]
        except Exception:
            error_body = "Response body unavailable."

        logger.error(
            "Supabase Storage rejected request: HTTP %s; response: %s",
            status,
            error_body,
        )

        upstream.close()

        return jsonify({
            "message": "Soukromé úložiště odmítlo požadavek.",
            "storage_status": status,
        }), 502

    response_headers = {
        "Accept-Ranges": upstream.headers.get(
            "Accept-Ranges", "bytes"
        ),
        "Cache-Control": "private, no-store",
    }

    for header in (
        "Content-Length",
        "Content-Range",
        "ETag",
        "Last-Modified",
    ):
        value = upstream.headers.get(header)
        if value:
            response_headers[header] = value

    disposition = "attachment" if as_attachment else "inline"

    if filename:
        clean = (
            re.sub(r"[^A-Za-z0-9._-]+", "-", filename).strip("-.")
            or "media"
        )
        response_headers["Content-Disposition"] = (
            f'{disposition}; filename="{clean}"'
        )

    if request.method == "HEAD" or upstream.status_code == 416:
        body = ()
    else:
        body = upstream.iter_content(chunk_size=64 * 1024)

    response = Response(
        body,
        status=upstream.status_code,
        content_type=upstream.headers.get(
            "Content-Type",
            mime or "application/octet-stream",
        ),
        headers=response_headers,
    )

    response.call_on_close(upstream.close)
    return response
