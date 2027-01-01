"""User registration, login, session and profile API for ineveryunivers.books."""

import hashlib
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Blueprint, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from database.database import get_connection

user_auth_bp = Blueprint("user_auth", __name__)

SESSION_DAYS = 30
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
USERNAME_RE = re.compile(r"^[\w.-]{3,30}$", re.UNICODE)


def _welcome_email_html():
    """Responsive HTML version of the welcome email using public site assets."""
    return """<!doctype html>
<html lang="cs">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px;background:#f7f1e9;color:#332b2b;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:620px;margin:0 auto;padding:30px 28px;background:#fffdf9;border:1px solid #eadfce;border-radius:16px;">
    <p style="margin:0 0 22px;font-size:20px;line-height:1.5;font-weight:600;">
      Ahoj milá buňko,
      <img src="https://ineveryuniverse.cz/emoji/81.webp" width="42" height="42" alt="vážka"
           style="display:inline-block;vertical-align:middle;margin-left:8px;border:0;">
    </p>
    <p style="margin:0 0 16px;font-size:16px;line-height:1.7;">vítej v našem malém vesmíru!</p>
    <p style="margin:0 0 16px;font-size:16px;line-height:1.7;">
      Tvůj účet byl úspěšně vytvořen, takže se můžeš přihlásit a začít objevovat! Některá zákoutí webu jsou koneckonců přístupná pouze přihlášeným.
    </p>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.7;">Už jsi v tom s námi, gratulujeme!</p>
    <p style="margin:0 0 20px;font-size:16px;line-height:1.6;">Bára &amp; Lucka, dvě mozkové buňky</p>
    <p style="margin:0;font-size:14px;line-height:1.5;text-align:center;">
      <a href="https://ineveryuniverse.cz" style="color:#c66b37;text-decoration:none;">https://ineveryuniverse.cz</a>
    </p>
    <div style="text-align:center;margin:24px 0 0;">
      <img src="https://ineveryuniverse.cz/emoji/holky.webp" width="280" alt="Bára a Lucka"
           style="display:inline-block;width:100%;max-width:280px;height:auto;border:0;">
    </div>
  </div>
</body>
</html>"""


def _verification_email_html(verify_url):
    return f"""<!doctype html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="margin:0;padding:32px 16px;background:#0b1730;color:#e0c68d;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" style="max-width:560px;margin:auto;background:#101f3b;border:1px solid #c6a568;border-radius:14px;padding:32px;width:100%">
<tr><td style="text-align:center"><div style="font-family:Georgia,serif;color:#e0c68d;font-size:28px">✧ InEveryUniverse ✧</div>
<h1 style="font-family:Georgia,serif;font-weight:normal;color:#f0dfbd">Ověř svůj e-mail do vesmíru</h1>
<p style="line-height:1.7;color:#e0c68d">Ahoj, děkujeme za registraci! Ještě potřebujeme ověřit, že tato e-mailová adresa patří opravdu tobě.</p>
<p style="line-height:1.7;color:#e0c68d">Odkaz platí 24 hodin a lze ho použít jen jednou.</p>
<p style="margin:28px 0"><a href="{verify_url}" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#d7bd83;color:#101728;text-decoration:none;font-weight:bold">Ověřit e-mail</a></p>
<p style="font-size:12px;color:#aebbd0;line-height:1.6">Pokud ses neregistroval/a, tento e-mail ignoruj. Účet bez ověření nebude možné používat.</p>
<p style="color:#d8bd80">Bára &amp; Lucka, dvě mozkové buňky</p></td></tr></table></body></html>"""

def _send_verification_email(email, raw_token):
    from services.email_service import send_email
    verify_url = "https://ineveryuniverse.cz/account?verify=" + raw_token
    body = (
        "Ahoj, děkujeme za registraci do InEveryUniverse.\n\n"
        "Ověř svou e-mailovou adresu kliknutím na tento jednorázový odkaz (platnost 24 hodin):\n"
        f"{verify_url}\n\n"
        "Pokud ses neregistroval/a, tento e-mail ignoruj.\n\n"
        "Bára & Lucka, dvě mozkové buňky"
    )
    return send_email(email, "Ověření e-mailu – InEveryUniverse", body, html_body=_verification_email_html(verify_url))


def _send_welcome_email(email):
    from services.email_service import send_email
    body = (
        "Ahoj milá buňko,\n\n"
        "vítej v našem malém vesmíru!\n\n"
        "Tvůj e-mail je ověřený a účet je připravený. Můžeš se přihlásit a začít objevovat!\n\n"
        "Už jsi v tom s námi, gratulujeme!\n\n"
        "Bára & Lucka, dvě mozkové buňky\n\nhttps://ineveryuniverse.cz"
    )
    return send_email(email, "Vítej v InEveryUniverse!", body, html_body=_welcome_email_html())


def _token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _request_bearer_token():
    """Read and validate the bearer token without opening a database connection."""
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    token = header[7:].strip()
    if not token or len(token) > 512:
        return None
    return token


def _public_user(row):
    return {
        "id": row["id"],
        "email": row["email"],
        "username": row["username"],
        "display_name": row["display_name"] or "",
        "avatar_url": row["avatar_url"] or "",
        "account_status": row["account_status"],
        "email_verified_at": row["email_verified_at"].isoformat() if row.get("email_verified_at") else None,
        "roles": row.get("roles", []),
        "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
    }


def _load_user(cursor, user_id):
    cursor.execute(
        """
        SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
               u.account_status, u.email_verified_at, u.created_at,
               COALESCE(array_agg(DISTINCT r.role_key) FILTER (WHERE r.role_key IS NOT NULL), ARRAY[]::text[]) AS roles
        FROM app_users u
        LEFT JOIN app_user_roles ur ON ur.user_id = u.id
        LEFT JOIN app_roles r ON r.id = ur.role_id
        WHERE u.id = ?
        GROUP BY u.id
        """,
        (user_id,),
    )
    return cursor.fetchone()


def _current_user_id():
    """Resolve the bearer session once per HTTP request."""
    if hasattr(g, "_ineveryunivers_user_id_resolved"):
        return g._ineveryunivers_user_id

    g._ineveryunivers_user_id_resolved = True
    g._ineveryunivers_user_id = None

    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None

    token = header[7:].strip()
    if not token or len(token) > 512:
        return None

    token_hash = _token_hash(token)
    auth_started = time.perf_counter()
    connect_started = time.perf_counter()
    connection = get_connection()
    connect_ms = (time.perf_counter() - connect_started) * 1000

    try:
        cursor = connection.cursor()
        query_started = time.perf_counter()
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
            SELECT user_id
            FROM valid_session
            LIMIT 1
            """,
            (token_hash,),
        )

        row = cursor.fetchone()
        query_ms = (time.perf_counter() - query_started) * 1000

        if row:
            g._ineveryunivers_user_id = row["user_id"]
            connection.commit()

        return g._ineveryunivers_user_id

    finally:
        connection.close()
        total_ms = (time.perf_counter() - auth_started) * 1000
        print(
            f"[AUTH-PERF] session connect={connect_ms:.1f} ms "
            f"query={locals().get('query_ms', 0):.1f} ms total={total_ms:.1f} ms"
        )


def require_user(function):
    @wraps(function)
    def wrapped(*args, **kwargs):
        user_id = _current_user_id()
        if user_id is None:
            return jsonify({"message": "Pro pokračování se přihlas."}), 401
        request.user_id = user_id
        return function(*args, **kwargs)
    return wrapped


def _issue_session(cursor, user_id):
    token = secrets.token_urlsafe(48)
    cursor.execute(
        """
        INSERT INTO app_user_sessions
            (user_id, token_hash, expires_at, user_agent, ip_address)
        VALUES (?, ?, NOW() + (? * INTERVAL '1 day'), ?, ?)
        """,
        (
            user_id,
            _token_hash(token),
            SESSION_DAYS,
            (request.headers.get("User-Agent") or "")[:500],
            request.remote_addr,
        ),
    )
    return token


@user_auth_bp.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    email = data.get("email", "")
    username = data.get("username", "")
    display_name = data.get("display_name", "")
    password = data.get("password", "")

    if not all(isinstance(value, str) for value in (email, username, display_name, password)):
        return jsonify({"message": "Vyplněné údaje nemají správný formát."}), 400

    email = email.strip().lower()
    username = username.strip()
    display_name = display_name.strip()

    if len(email) > 254 or not EMAIL_RE.fullmatch(email):
        return jsonify({"message": "Zadej platnou e-mailovou adresu."}), 400
    if not USERNAME_RE.fullmatch(username):
        return jsonify({"message": "Uživatelské jméno musí mít 3–30 znaků (písmena, čísla, tečka, pomlčka nebo podtržítko)."}), 400
    if len(password) < 10 or len(password) > 256:
        return jsonify({"message": "Heslo musí mít alespoň 10 znaků a nejvýše 256 znaků."}), 400
    if len(display_name) > 60:
        return jsonify({"message": "Zobrazované jméno může mít nejvýše 60 znaků."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """INSERT INTO app_users (email, username, display_name, password_hash, account_status, email_verified_at)
               VALUES (?, ?, ?, ?, 'active', NULL) RETURNING id""",
            (email, username, display_name or username, generate_password_hash(password)),
        )
        user_id = cursor.fetchone()["id"]
        cursor.execute(
            "INSERT INTO app_user_roles (user_id, role_id) SELECT ?, id FROM app_roles WHERE role_key = 'member'",
            (user_id,),
        )
        from services.badge_awards import record_badge_event
        record_badge_event(cursor, user_id, "registration", reference_key="account-created")
        from routes.notifications import create_notification
        create_notification(cursor, user_id, "welcome", "Vítej v našem multivesmíru!",
            "Děkujeme za registraci. Ověř svou e-mailovou adresu a potom se můžeš přihlásit.",
            "/account", {})
        raw_token = secrets.token_urlsafe(48)
        cursor.execute("DELETE FROM app_email_verification_tokens WHERE user_id=? OR expires_at <= NOW()", (user_id,))
        cursor.execute(
            "INSERT INTO app_email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL '24 hours')",
            (user_id, _token_hash(raw_token)),
        )
        connection.commit()
        email_sent = _send_verification_email(email, raw_token)
        return jsonify({
            "verification_required": True,
            "email_sent": bool(email_sent),
            "message": ("Účet je vytvořený. Poslali jsme ti ověřovací e-mail. Zkontroluj také spam." if email_sent
                        else "Účet je vytvořený, ale ověřovací e-mail se nepodařilo odeslat. Požádej o jeho opětovné zaslání.")
        }), 201
    except Exception as error:
        connection.rollback()
        if getattr(error, "pgcode", None) == "23505":
            return jsonify({"message": "Tento e-mail nebo uživatelské jméno už někdo používá."}), 409
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    identifier = data.get("identifier", "")
    password = data.get("password", "")
    if not isinstance(identifier, str) or not isinstance(password, str) or not identifier.strip() or not password:
        return jsonify({"message": "Vyplň e-mail nebo uživatelské jméno a heslo."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT id, password_hash, account_status, email_verified_at FROM app_users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?) LIMIT 1",
            (identifier.strip(), identifier.strip()),
        )
        row = cursor.fetchone()
        if not row or not check_password_hash(row["password_hash"], password):
            return jsonify({"message": "Neplatné přihlašovací údaje."}), 401
        if not row["email_verified_at"]:
            return jsonify({"message": "Nejdřív ověř svou e-mailovou adresu. Zkontroluj doručenou poštu nebo si vyžádej nový ověřovací e-mail.", "email_verification_required": True}), 403
        if row["account_status"] != "active":
            return jsonify({"message": "Tento účet není aktivní. Pokud potřebuješ pomoc, kontaktuj správce webu."}), 403

        token = _issue_session(cursor, row["id"])
        cursor.execute("UPDATE app_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = ?", (row["id"],))
        from services.badge_awards import record_badge_event
        record_badge_event(cursor, row["id"], "login", reference_key=_token_hash(token))
        connection.commit()
        user = _load_user(cursor, row["id"])
        return jsonify({"user": _public_user(user), "token": token, "expires_in_days": SESSION_DAYS})
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/me", methods=["GET"])
def me():
    """Validate the session and load the public user profile in one DB round trip."""
    token = _request_bearer_token()
    if token is None:
        return jsonify({"message": "Pro pokračování se přihlas."}), 401

    connection = get_connection()
    try:
        cursor = connection.cursor()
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
            SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
                   u.account_status, u.email_verified_at, u.created_at,
                   COALESCE(
                       array_agg(DISTINCT r.role_key)
                           FILTER (WHERE r.role_key IS NOT NULL),
                       ARRAY[]::text[]
                   ) AS roles
            FROM valid_session v
            JOIN app_users u ON u.id = v.user_id
            LEFT JOIN app_user_roles ur ON ur.user_id = u.id
            LEFT JOIN app_roles r ON r.id = ur.role_id
            GROUP BY u.id
            """,
            (_token_hash(token),),
        )
        user = cursor.fetchone()
        connection.commit()
        if not user:
            return jsonify({"message": "Přihlášení vypršelo."}), 401
        return jsonify({"user": _public_user(user)})
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/logout", methods=["POST"])
@require_user
def logout():
    token = request.headers.get("Authorization", "")[7:].strip()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "UPDATE app_user_sessions SET revoked_at = NOW() WHERE token_hash = ? AND user_id = ? AND revoked_at IS NULL",
            (_token_hash(token), request.user_id),
        )
        connection.commit()
        return jsonify({"message": "Byl/a jsi odhlášen/a."})
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/profile", methods=["PUT"])
@require_user
def update_profile():
    data = request.get_json(silent=True) or {}
    display_name = data.get("display_name")
    avatar_url = data.get("avatar_url")
    if display_name is not None and (not isinstance(display_name, str) or len(display_name.strip()) > 60):
        return jsonify({"message": "Zobrazované jméno může mít nejvýše 60 znaků."}), 400
    if avatar_url is not None and (not isinstance(avatar_url, str) or len(avatar_url) > 2048 or (avatar_url and not avatar_url.startswith(("https://", "http://")))):
        return jsonify({"message": "Adresa avataru musí být platná HTTP(S) adresa."}), 400

    fields, values = [], []
    if display_name is not None:
        fields.append("display_name = ?")
        values.append(display_name.strip())
    if avatar_url is not None:
        fields.append("avatar_url = ?")
        values.append(avatar_url.strip())
    if not fields:
        return jsonify({"message": "Nebyly zadány žádné změny."}), 400
    fields.append("updated_at = NOW()")

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(f"UPDATE app_users SET {', '.join(fields)} WHERE id = ?", tuple(values + [request.user_id]))
        connection.commit()
        user = _load_user(cursor, request.user_id)
        return jsonify({"user": _public_user(user)})
    finally:
        connection.close()

@user_auth_bp.route("/api/auth/change-password", methods=["POST"])
@require_user
def change_password():
    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password", "")
    new_password = data.get("new_password", "")
    if not isinstance(current_password, str) or not isinstance(new_password, str):
        return jsonify({"message": "Zadané údaje nemají správný formát."}), 400
    if len(new_password) < 10 or len(new_password) > 256:
        return jsonify({"message": "Nové heslo musí mít alespoň 10 znaků a nejvýše 256 znaků."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT password_hash FROM app_users WHERE id = ?", (request.user_id,))
        row = cursor.fetchone()
        if not row or not check_password_hash(row["password_hash"], current_password):
            return jsonify({"message": "Současné heslo není správné."}), 400
        cursor.execute("UPDATE app_users SET password_hash = ?, updated_at = NOW() WHERE id = ?", (generate_password_hash(new_password), request.user_id))
        current_token = request.headers.get("Authorization", "")[7:].strip()
        cursor.execute("UPDATE app_user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL AND token_hash <> ?", (request.user_id, _token_hash(current_token)))
        connection.commit()
        return jsonify({"message": "Heslo bylo změněno. Ostatní přihlášená zařízení byla odhlášena."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/badges", methods=["GET"])
@require_user
def my_badges():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT b.badge_key,b.title,b.description,b.icon,b.rarity,b.is_hidden,
                          ub.awarded_at, (ub.user_id IS NOT NULL) AS earned
                   FROM app_badges b LEFT JOIN app_user_badges ub
                     ON ub.badge_id=b.id AND ub.user_id=?
                   WHERE b.is_active=TRUE AND (b.is_hidden=FALSE OR ub.user_id IS NOT NULL)
                   ORDER BY earned DESC,b.created_at ASC""", (request.user_id,))
        badges=[]
        for row in cursor.fetchall():
            badges.append({"badge_key":row["badge_key"],"title":row["title"],"description":row["description"],"icon":row["icon"],"rarity":row["rarity"],"earned":bool(row["earned"]),"awarded_at":row["awarded_at"].isoformat() if row["awarded_at"] else None})
        return jsonify({"badges":badges})
    finally:
        connection.close()

@user_auth_bp.route("/api/auth/badge-awards/pending", methods=["GET"])
def pending_badge_awards():
    """Validate the session and load pending badge awards in one DB round trip."""
    total_started = time.perf_counter()
    token = _request_bearer_token()
    if token is None:
        return jsonify({"message": "Pro pokračování se přihlas."}), 401

    connect_started = time.perf_counter()
    connection = get_connection()
    connect_ms = (time.perf_counter() - connect_started) * 1000
    query_ms = 0.0
    try:
        cursor = connection.cursor()
        query_started = time.perf_counter()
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
            SELECT v.user_id, n.id, b.badge_key, b.title, b.icon,
                   b.image_url, b.rarity, n.created_at
            FROM valid_session v
            LEFT JOIN app_badge_award_notifications n
              ON n.user_id = v.user_id AND n.acknowledged_at IS NULL
            LEFT JOIN app_badges b ON b.id = n.badge_id
            ORDER BY n.created_at ASC NULLS LAST, n.id ASC NULLS LAST
            LIMIT 10
            """,
            (_token_hash(token),),
        )
        rows = cursor.fetchall()
        query_ms = (time.perf_counter() - query_started) * 1000
        connection.commit()

        if not rows:
            return jsonify({"message": "Přihlášení vypršelo."}), 401

        awards = []
        for row in rows:
            if row["id"] is None:
                continue
            awards.append({
                "id": row["id"],
                "badge_key": row["badge_key"],
                "title": row["title"],
                "icon": row["icon"],
                "image_url": row["image_url"],
                "rarity": row["rarity"],
                "created_at": row["created_at"].isoformat() if row["created_at"] else None,
            })
        return jsonify({"awards": awards})
    finally:
        connection.close()
        total_ms = (time.perf_counter() - total_started) * 1000
        print(
            "[BADGE-PERF] pending "
            f"connect={connect_ms:.1f} ms query={query_ms:.1f} ms "
            f"total={total_ms:.1f} ms",
            flush=True,
        )


@user_auth_bp.route("/api/auth/badge-awards/acknowledge", methods=["POST"])
@require_user
def acknowledge_badge_awards():
    """Mark only this user's displayed badge popups as acknowledged."""
    data = request.get_json(silent=True) or {}
    raw_ids = data.get("ids", [])
    if not isinstance(raw_ids, list):
        return jsonify({"message": "Neplatný seznam oznámení."}), 400
    ids = []
    for value in raw_ids[:20]:
        try:
            item_id = int(value)
        except (TypeError, ValueError):
            continue
        if item_id > 0 and item_id not in ids:
            ids.append(item_id)
    if not ids:
        return jsonify({"acknowledged": 0})

    connection = get_connection()
    try:
        cursor = connection.cursor()
        placeholders = ",".join(["?"] * len(ids))
        cursor.execute(
            f"""UPDATE app_badge_award_notifications
                SET acknowledged_at=NOW()
                WHERE user_id=? AND acknowledged_at IS NULL
                  AND id IN ({placeholders})""",
            tuple([request.user_id] + ids),
        )
        count = cursor.rowcount
        connection.commit()
        return jsonify({"acknowledged": count})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()





@user_auth_bp.route("/api/auth/verify-email", methods=["POST"])
def verify_email():
    data = request.get_json(silent=True) or {}
    raw_token = data.get("token", "")
    if not isinstance(raw_token, str) or not raw_token or len(raw_token) > 256:
        return jsonify({"message": "Ověřovací odkaz není platný nebo už vypršel."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT t.user_id, u.email, u.email_verified_at
               FROM app_email_verification_tokens t
               JOIN app_users u ON u.id=t.user_id
               WHERE t.token_hash=? AND t.expires_at > NOW()
               LIMIT 1 FOR UPDATE OF t""",
            (_token_hash(raw_token),),
        )
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Ověřovací odkaz není platný nebo už vypršel. Požádej o nový."}), 400
        cursor.execute("UPDATE app_users SET email_verified_at=COALESCE(email_verified_at, NOW()), updated_at=NOW() WHERE id=?", (row["user_id"],))
        cursor.execute("DELETE FROM app_email_verification_tokens WHERE user_id=?", (row["user_id"],))
        connection.commit()
        if not row["email_verified_at"]:
            _send_welcome_email(row["email"])
        return jsonify({"message": "E-mailová adresa byla úspěšně ověřena. Nyní se můžeš přihlásit."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/resend-verification", methods=["POST"])
def resend_verification():
    data = request.get_json(silent=True) or {}
    email = data.get("email", "")
    if not isinstance(email, str) or not EMAIL_RE.fullmatch(email.strip()):
        return jsonify({"message": "Zadej platnou e-mailovou adresu."}), 400
    generic_message = "Pokud účet existuje a jeho e-mail ještě není ověřený, pošleme nový ověřovací odkaz. Zkontroluj také spam."
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, email, email_verified_at FROM app_users WHERE LOWER(email)=LOWER(?) AND account_status='active' LIMIT 1", (email.strip(),))
        user = cursor.fetchone()
        if user and not user["email_verified_at"]:
            cursor.execute("SELECT 1 FROM app_email_verification_tokens WHERE user_id=? AND created_at > NOW() - INTERVAL '60 seconds' LIMIT 1", (user["id"],))
            recently_sent = bool(cursor.fetchone())
            if not recently_sent:
                raw_token = secrets.token_urlsafe(48)
                cursor.execute("DELETE FROM app_email_verification_tokens WHERE user_id=? OR expires_at <= NOW()", (user["id"],))
                cursor.execute("INSERT INTO app_email_verification_tokens (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL '24 hours')", (user["id"], _token_hash(raw_token)))
                connection.commit()
                _send_verification_email(user["email"], raw_token)
        return jsonify({"message": generic_message})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/forgot-password", methods=["POST"])
def forgot_password():
    """Request a single-use password reset link without revealing account existence."""
    data = request.get_json(silent=True) or {}
    email = data.get("email", "")
    if not isinstance(email, str) or not EMAIL_RE.fullmatch(email.strip()):
        return jsonify({"message": "Zadej platnou e-mailovou adresu."}), 400

    generic_message = (
        "Pokud je e-mailová adresa u nás registrovaná, poslali jsme na ni "
        "odkaz pro nastavení nového hesla. Zkontroluj také spam."
    )
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT id, email FROM app_users WHERE LOWER(email)=LOWER(?) "
            "AND account_status='active' LIMIT 1",
            (email.strip(),),
        )
        user = cursor.fetchone()
        if user:
            raw_token = secrets.token_urlsafe(48)
            cursor.execute(
                "DELETE FROM app_password_reset_tokens WHERE user_id=? OR expires_at <= NOW()",
                (user["id"],),
            )
            cursor.execute(
                """INSERT INTO app_password_reset_tokens (user_id, token_hash, expires_at)
                   VALUES (?, ?, NOW() + INTERVAL '30 minutes')""",
                (user["id"], _token_hash(raw_token)),
            )
            connection.commit()
            from services.email_service import send_email
            reset_url = "https://ineveryuniverse.cz/account?reset=" + raw_token
            body = (
                "Ahoj,\n\n"
                "přišla nám žádost o nastavení nového hesla k účtu InEveryUniverse.\n\n"
                "Odkaz platí 30 minut a lze ho použít jen jednou:\n"
                f"{reset_url}\n\n"
                "Pokud jsi o změnu nežádal/a, tento e-mail ignoruj. Tvoje současné heslo zůstane beze změny.\n\n"
                "Bára & Lucka, dvě mozkové buňky"
            )
            html = f"""<!doctype html><html lang="cs"><meta charset="utf-8">
<body style="margin:0;padding:32px 16px;background:#0b1730;color:#eee8da;font-family:Arial,sans-serif">
<table role="presentation" style="max-width:560px;margin:auto;background:#101f3b;border:1px solid #c6a568;border-radius:14px;padding:32px;width:100%">
<tr><td style="text-align:center"><div style="font-family:Georgia,serif;color:#e0c68d;font-size:28px">✧ InEveryUniverse ✧</div>
<h1 style="font-family:Georgia,serif;font-weight:normal;color:#f0dfbd">Nové heslo do vesmíru</h1>
<p style="line-height:1.7">Ahoj, přišla nám žádost o nastavení nového hesla k tvému účtu.</p>
<p style="line-height:1.7">Odkaz platí <strong>30 minut</strong> a lze ho použít jen jednou.</p>
<p style="margin:28px 0"><a href="{reset_url}" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#d7bd83;color:#101728;text-decoration:none;font-weight:bold">Nastavit nové heslo</a></p>
<p style="font-size:12px;color:#aebbd0;line-height:1.6">Pokud jsi o změnu nežádal/a, e-mail ignoruj. Tvoje současné heslo zůstane beze změny.</p>
<p style="color:#d8bd80">Bára &amp; Lucka, dvě mozkové buňky</p></td></tr></table></body></html>"""
            if not send_email(user["email"], "Nastavení nového hesla – InEveryUniverse", body, html_body=html):
                # Do not reveal whether the address exists; the token expires automatically.
                print("[PASSWORD-RESET] Email delivery failed.", flush=True)
        return jsonify({"message": generic_message})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/auth/reset-password", methods=["POST"])
def reset_password():
    data = request.get_json(silent=True) or {}
    raw_token = data.get("token", "")
    new_password = data.get("new_password", "")
    if not isinstance(raw_token, str) or not raw_token or len(raw_token) > 256:
        return jsonify({"message": "Odkaz pro obnovu hesla není platný nebo už vypršel."}), 400
    if not isinstance(new_password, str) or len(new_password) < 10 or len(new_password) > 256:
        return jsonify({"message": "Nové heslo musí mít alespoň 10 znaků a nejvýše 256 znaků."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT user_id FROM app_password_reset_tokens
               WHERE token_hash=? AND expires_at > NOW()
               LIMIT 1 FOR UPDATE""",
            (_token_hash(raw_token),),
        )
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Odkaz pro obnovu hesla není platný nebo už vypršel."}), 400

        user_id = row["user_id"]
        cursor.execute(
            "UPDATE app_users SET password_hash=?, updated_at=NOW() WHERE id=? AND account_status='active'",
            (generate_password_hash(new_password), user_id),
        )
        if cursor.rowcount != 1:
            connection.rollback()
            return jsonify({"message": "Účet není aktivní. Obrať se na správce webu."}), 400
        cursor.execute("DELETE FROM app_password_reset_tokens WHERE user_id=?", (user_id,))
        cursor.execute(
            "UPDATE app_user_sessions SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL",
            (user_id,),
        )
        connection.commit()
        return jsonify({"message": "Heslo bylo změněno. Nyní se můžeš přihlásit novým heslem."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@user_auth_bp.route("/api/admin/email-test/welcome", methods=["POST"])
@require_user
def send_welcome_email_test():
    """One-off owner-only delivery check; safe to use during prelaunch."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id "
            "WHERE ur.user_id=? AND r.role_key='owner' LIMIT 1",
            (request.user_id,),
        )
        if not cursor.fetchone():
            return jsonify({"message": "K odeslání testovacího e-mailu nemáš oprávnění."}), 403
    finally:
        connection.close()

    from services.email_service import send_email

    recipient = "aoiaoiaoi@seznam.cz"
    subject = "Vítej v InEveryUniverse!"
    body = (
        "Ahoj milá buňko,\n\n"
        "vítej v našem malém vesmíru!\n\n"
        "Tvůj účet byl úspěšně vytvořen, takže se můžeš přihlásit a začít objevovat! "
        "Některá zákoutí webu jsou koneckonců přístupná pouze přihlášeným.\n\n"
        "Už jsi v tom s námi, gratulujeme!\n\n"
        "Bára & Lucka, dvě mozkové buňky\n\n"
        "https://ineveryuniverse.cz"
    )
    if not send_email(recipient, subject, body, html_body=_welcome_email_html()):
        return jsonify({"message": "Odeslání se nezdařilo. Zkontroluj konfiguraci Resend a logy backendu."}), 502
    return jsonify({"message": "Kontrolní uvítací e-mail byl odeslán.", "recipient": recipient})
