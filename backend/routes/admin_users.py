"""Role-protected user administration endpoints."""
from functools import wraps
import json
import uuid
from urllib.parse import quote

import requests
from flask import Blueprint, current_app, jsonify, request

from database.database import get_connection
from routes.authorization import has_permission, require_permission
from routes.notifications import create_notification
from services.private_media_storage import storage_credentials

admin_users_bp = Blueprint("admin_users", __name__)


def _roles_for_user(cursor, user_id):
    cursor.execute(
        """SELECT COALESCE(array_agg(r.role_key ORDER BY r.role_key), ARRAY[]::text[]) AS roles
           FROM app_user_roles ur JOIN app_roles r ON r.id = ur.role_id
           WHERE ur.user_id = ?""",
        (user_id,),
    )
    return cursor.fetchone()["roles"] or []


def _actor_roles(cursor, user_id):
    return _roles_for_user(cursor, user_id)


def _has_permission(cursor, user_id, permission_key):
    # Backwards-compatible alias for existing checks in this module.
    return has_permission(cursor, user_id, permission_key)


def _user_row(cursor, user_id):
    cursor.execute(
        """SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
                  u.account_status, u.email_verified_at, u.last_login_at, u.created_at,
                  COALESCE(array_agg(DISTINCT r.role_key) FILTER (WHERE r.role_key IS NOT NULL), ARRAY[]::text[]) AS roles
           FROM app_users u
           LEFT JOIN app_user_roles ur ON ur.user_id = u.id
           LEFT JOIN app_roles r ON r.id = ur.role_id
           WHERE u.id = ? GROUP BY u.id""",
        (user_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None
    return {
        "id": row["id"], "email": row["email"], "username": row["username"],
        "display_name": row["display_name"], "avatar_url": row["avatar_url"],
        "account_status": row["account_status"], "roles": row["roles"] or [],
        "email_verified_at": row["email_verified_at"].isoformat() if row["email_verified_at"] else None,
        "last_login_at": row["last_login_at"].isoformat() if row["last_login_at"] else None,
        "created_at": row["created_at"].isoformat() if row["created_at"] else None,
    }


@admin_users_bp.route("/api/admin/users/summary", methods=["GET"])
@require_permission("users.view")
def users_summary():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT COUNT(*) AS total,
                      COUNT(*) FILTER (WHERE account_status = 'active') AS active,
                      COUNT(*) FILTER (WHERE account_status = 'pending') AS pending,
                      COUNT(*) FILTER (WHERE account_status = 'suspended') AS suspended,
                      COUNT(*) FILTER (WHERE account_status = 'disabled') AS disabled,
                      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') AS new_last_7_days
               FROM app_users"""
        )
        row = cursor.fetchone()
        return jsonify({"summary": {key: row[key] for key in row.keys()}})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users", methods=["GET"])
@require_permission("users.view")
def list_users():
    search = (request.args.get("q") or "").strip()[:100]
    status = (request.args.get("status") or "").strip()
    role = (request.args.get("role") or "").strip()
    try:
        page = max(1, min(int(request.args.get("page", "1")), 100000))
        per_page = max(10, min(int(request.args.get("per_page", "25")), 100))
    except ValueError:
        return jsonify({"message": "Neplatné stránkování."}), 400
    if status and status not in {"active", "pending", "suspended", "disabled"}:
        return jsonify({"message": "Neplatný stav účtu."}), 400
    if role and role not in {"owner", "admin", "moderator", "member", "beta_tester"}:
        return jsonify({"message": "Neplatná role."}), 400

    where, params = [], []
    if search:
        where.append("(u.email ILIKE ? OR u.username ILIKE ? OR u.display_name ILIKE ?)")
        params.extend([f"%{search}%"] * 3)
    if status:
        where.append("u.account_status = ?")
        params.append(status)
    if role:
        where.append("EXISTS (SELECT 1 FROM app_user_roles ur2 JOIN app_roles r2 ON r2.id = ur2.role_id WHERE ur2.user_id = u.id AND r2.role_key = ?)")
        params.append(role)
    clause = (" WHERE " + " AND ".join(where)) if where else ""
    offset = (page - 1) * per_page

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(f"SELECT COUNT(*) AS total FROM app_users u{clause}", tuple(params))
        total = cursor.fetchone()["total"]
        cursor.execute(
            f"""SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
                       u.account_status, u.created_at, u.last_login_at,
                       COALESCE(array_agg(DISTINCT r.role_key) FILTER (WHERE r.role_key IS NOT NULL), ARRAY[]::text[]) AS roles
                FROM app_users u LEFT JOIN app_user_roles ur ON ur.user_id = u.id
                LEFT JOIN app_roles r ON r.id = ur.role_id {clause}
                GROUP BY u.id ORDER BY u.created_at DESC LIMIT ? OFFSET ?""",
            tuple(params + [per_page, offset]),
        )
        users = []
        for row in cursor.fetchall():
            users.append({
                "id": row["id"], "email": row["email"], "username": row["username"],
                "display_name": row["display_name"], "avatar_url": row["avatar_url"],
                "account_status": row["account_status"], "roles": row["roles"] or [],
                "created_at": row["created_at"].isoformat() if row["created_at"] else None,
                "last_login_at": row["last_login_at"].isoformat() if row["last_login_at"] else None,
            })
        return jsonify({"users": users, "page": page, "per_page": per_page, "total": total, "pages": (total + per_page - 1) // per_page})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>", methods=["GET"])
@require_permission("users.view")
def get_user(user_id):
    connection = get_connection()
    try:
        user = _user_row(connection.cursor(), user_id)
        if not user:
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404
        return jsonify({"user": user})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/status", methods=["PATCH"])
@require_permission("users.manage")
def update_user_status(user_id):
    data = request.get_json(silent=True) or {}
    status = data.get("account_status")
    if status not in {"active", "pending", "suspended", "disabled"}:
        return jsonify({"message": "Neplatný stav účtu."}), 400
    if user_id == request.user_id:
        return jsonify({"message": "Svůj vlastní účet nemůžeš tímto způsobem změnit."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _has_permission(cursor, request.user_id, "users.manage"):
            return jsonify({"message": "Nemáš oprávnění."}), 403
        actor_roles = _actor_roles(cursor, request.user_id)
        target_roles = _roles_for_user(cursor, user_id)
        if not target_roles and not _user_row(cursor, user_id):
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404
        if "owner" in target_roles:
            return jsonify({"message": "Účet vlastníka nelze pozastavit ani vypnout. Nejprve je nutné bezpečně převést roli vlastníka."}), 409
        cursor.execute("UPDATE app_users SET account_status = ?, updated_at = NOW() WHERE id = ?", (status, user_id))
        cursor.execute("UPDATE app_user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL", (user_id,))
        cursor.execute(
            "INSERT INTO app_user_admin_log (actor_user_id, target_user_id, action, details) VALUES (?, ?, 'status_changed', jsonb_build_object('account_status', ?))",
            (request.user_id, user_id, status),
        )
        connection.commit()
        return jsonify({"user": _user_row(cursor, user_id), "message": "Stav účtu byl změněn. Přihlášené relace uživatele byly ukončeny."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/roles", methods=["PUT"])
@require_permission("roles.manage")
def update_user_roles(user_id):
    data = request.get_json(silent=True) or {}
    roles = data.get("roles")
    allowed = {"owner", "admin", "moderator", "member", "beta_tester"}
    if not isinstance(roles, list) or not roles or any(role not in allowed for role in roles) or len(set(roles)) != len(roles):
        return jsonify({"message": "Vyber alespoň jednu platnou roli."}), 400

    connection = get_connection()
    try:
        cursor = connection.cursor()
        actor_roles = _actor_roles(cursor, request.user_id)
        actor_is_owner = "owner" in actor_roles
        actor_is_admin = "admin" in actor_roles
        if not actor_is_owner and not actor_is_admin:
            return jsonify({"message": "Role může spravovat pouze vlastník nebo administrátor."}), 403
        if user_id == request.user_id:
            return jsonify({"message": "Své vlastní role nemůžeš měnit tímto formulářem."}), 400
        cursor.execute("SELECT id FROM app_users WHERE id = ? FOR UPDATE", (user_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404
        current_roles = _roles_for_user(cursor, user_id)
        if "owner" in current_roles:
            return jsonify({"message": "Role vlastníka nelze měnit běžným formulářem správy uživatelů."}), 409
        # Administrators may manage ordinary roles, but cannot grant/revoke admin or owner.
        if not actor_is_owner:
            privileged = {"owner", "admin"}
            if privileged.intersection(roles) or privileged.intersection(current_roles):
                return jsonify({"message": "Administrátor nemůže přidělovat ani měnit role administrátora či vlastníka."}), 403
        cursor.execute("DELETE FROM app_user_roles WHERE user_id = ?", (user_id,))
        cursor.execute("INSERT INTO app_user_roles (user_id, role_id, assigned_by) SELECT ?, id, ? FROM app_roles WHERE role_key = ANY(?)", (user_id, request.user_id, roles))
        cursor.execute("INSERT INTO app_user_admin_log (actor_user_id, target_user_id, action, details) VALUES (?, ?, 'roles_changed', jsonb_build_object('roles', ?::jsonb))", (request.user_id, user_id, __import__('json').dumps(roles)))
        create_notification(cursor, user_id, "roles_changed", "Změna role účtu", "Role tvého účtu byly aktualizovány.", "/account?tab=notifications", {"roles": roles})
        connection.commit()
        return jsonify({"user": _user_row(cursor, user_id), "message": "Role byly aktualizovány."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/audit", methods=["GET"])
@require_permission("users.view")
def user_audit(user_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _user_row(cursor, user_id):
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404
        cursor.execute(
            """SELECT l.id, l.action, l.details, l.created_at,
                      actor.username AS actor_username
               FROM app_user_admin_log l
               LEFT JOIN app_users actor ON actor.id = l.actor_user_id
               WHERE l.target_user_id = ?
               ORDER BY l.created_at DESC
               LIMIT 50""",
            (user_id,),
        )
        events = []
        for row in cursor.fetchall():
            events.append({
                "id": row["id"],
                "action": row["action"],
                "details": row["details"] or {},
                "created_at": row["created_at"].isoformat() if row["created_at"] else None,
                "actor_username": row["actor_username"] or "Systém",
            })
        return jsonify({"events": events})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/permissions", methods=["GET"])
@require_permission("users.view")
def get_user_permissions(user_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _user_row(cursor, user_id):
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404

        cursor.execute(
            """
            SELECT
                p.permission_key,
                p.label,
                p.description,
                EXISTS (
                    SELECT 1
                    FROM app_user_roles ur
                    JOIN app_role_permissions rp ON rp.role_id = ur.role_id
                    WHERE ur.user_id = ?
                      AND rp.permission_id = p.id
                ) AS role_granted,
                EXISTS (
                    SELECT 1
                    FROM app_user_roles ur
                    JOIN app_roles r ON r.id = ur.role_id
                    WHERE ur.user_id = ? AND r.role_key = 'owner'
                ) AS is_owner,
                up.granted AS user_override
            FROM app_permissions p
            LEFT JOIN app_user_permissions up
              ON up.permission_id = p.id AND up.user_id = ?
            ORDER BY p.permission_key
            """,
            (user_id, user_id, user_id),
        )
        permissions = []
        for row in cursor.fetchall():
            override = row["user_override"]
            role_granted = bool(row["role_granted"])
            is_target_owner = bool(row["is_owner"])
            effective = True if is_target_owner else (bool(override) if override is not None else role_granted)
            permissions.append({
                "permission_key": row["permission_key"],
                "label": row["label"],
                "description": row["description"],
                "role_granted": role_granted,
                "user_override": override,
                "effective": effective,
                "source": (
                    "owner" if is_target_owner
                    else "individual_allow" if override is True
                    else "individual_deny" if override is False
                    else "role" if role_granted
                    else "none"
                ),
            })
        return jsonify({"permissions": permissions})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/permissions", methods=["PUT"])
@require_permission("roles.manage")
def update_user_permissions(user_id):
    # Individual overrides can grant powerful access, so only an owner may edit them.
    connection = get_connection()
    try:
        cursor = connection.cursor()
        actor_roles = _actor_roles(cursor, request.user_id)
        if "owner" not in actor_roles:
            return jsonify({"message": "Individuální oprávnění může měnit pouze vlastník."}), 403

        if not _user_row(cursor, user_id):
            return jsonify({"message": "Uživatel nebyl nalezen."}), 404

        data = request.get_json(silent=True) or {}
        overrides = data.get("overrides")
        if not isinstance(overrides, list):
            return jsonify({"message": "Očekáván seznam individuálních oprávnění."}), 400

        normalized = {}
        for item in overrides:
            if not isinstance(item, dict):
                return jsonify({"message": "Neplatný záznam oprávnění."}), 400
            key = item.get("permission_key")
            granted = item.get("granted")
            if not isinstance(key, str) or not key.strip() or type(granted) is not bool:
                return jsonify({"message": "Každé oprávnění musí obsahovat klíč a hodnotu granted true/false."}), 400
            if key in normalized:
                return jsonify({"message": "Oprávnění je v požadavku uvedeno vícekrát."}), 400
            normalized[key] = granted

        if len(normalized) > 100:
            return jsonify({"message": "Příliš mnoho individuálních oprávnění."}), 400

        if normalized:
            cursor.execute(
                "SELECT permission_key FROM app_permissions WHERE permission_key = ANY(?)",
                (list(normalized.keys()),),
            )
            known = {row["permission_key"] for row in cursor.fetchall()}
            unknown = set(normalized) - known
            if unknown:
                return jsonify({"message": "Neznámé oprávnění: " + ", ".join(sorted(unknown))}), 400

        cursor.execute("DELETE FROM app_user_permissions WHERE user_id = ?", (user_id,))
        for permission_key, granted in normalized.items():
            cursor.execute(
                """
                INSERT INTO app_user_permissions
                    (user_id, permission_id, granted, granted_by, granted_at)
                SELECT ?, id, ?, ?, NOW()
                FROM app_permissions
                WHERE permission_key = ?
                """,
                (user_id, granted, request.user_id, permission_key),
            )

        create_notification(cursor, user_id, "permissions_changed", "Změna oprávnění účtu", "Individuální oprávnění tvého účtu byla aktualizována.", "/account?tab=notifications")
        cursor.execute(
            """
            INSERT INTO app_user_admin_log
                (actor_user_id, target_user_id, action, details)
            VALUES (?, ?, 'permissions_changed', jsonb_build_object('overrides', ?::jsonb))
            """,
            (request.user_id, user_id, json.dumps(
                [{"permission_key": key, "granted": value} for key, value in normalized.items()],
                ensure_ascii=False,
            )),
        )
        connection.commit()
        return jsonify({"message": "Individuální oprávnění byla uložena."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badges/upload", methods=["POST"])
@require_permission("users.manage")
def upload_badge_image():
    image = request.files.get("file")
    if not image or not image.filename:
        return jsonify({"message": "Vyber obrázek odznaku z počítače."}), 400
    allowed = {"image/jpeg": ("jpg", b"\xff\xd8\xff"), "image/png": ("png", b"\x89PNG\r\n\x1a\n"), "image/webp": ("webp", None)}
    file_type = allowed.get(image.mimetype or "")
    if not file_type:
        return jsonify({"message": "Podporujeme pouze PNG, JPG a WEBP."}), 400
    extension, signature = file_type
    content = image.read(5 * 1024 * 1024 + 1)
    if not content or len(content) > 5 * 1024 * 1024:
        return jsonify({"message": "Obrázek musí mít nejvýše 5 MB."}), 400
    valid = content.startswith(signature) if signature else (content.startswith(b"RIFF") and content[8:12] == b"WEBP")
    if not valid:
        return jsonify({"message": "Soubor neodpovídá deklarovanému typu obrázku."}), 400
    try:
        base, apikey, service_key = storage_credentials()
        bucket = "ineveryunivers-media"
        path = f"badges/{uuid.uuid4().hex}.{extension}"
        encoded = quote(path, safe="/")
        response = requests.post(
            f"{base}/storage/v1/object/{bucket}/{encoded}",
            headers={"apikey": apikey, "Authorization": f"Bearer {service_key}", "Content-Type": image.mimetype, "x-upsert": "false"},
            data=content, timeout=45,
        )
        if not response.ok:
            # Log upstream Storage details, never credentials.
            current_app.logger.error(
                "Badge image upload rejected by Supabase Storage: "
                "HTTP %s; response=%s",
                response.status_code,
                (response.text or "")[:1000],
            )
            return jsonify({
                "message": "Obrázek se nepodařilo uložit do úložiště.",
                "storage_status": response.status_code,
            }), 502
        image_url = f"{base}/storage/v1/object/public/{bucket}/{encoded}"
        current_app.logger.info("Badge image uploaded to Supabase Storage successfully.")
        return jsonify({"image_url": image_url, "message": "Obrázek odznaku byl nahrán."}), 201
    except RuntimeError as exc:
        current_app.logger.error("Badge image storage configuration error: %s", exc)
        return jsonify({"message": str(exc)}), 503
    except requests.RequestException as exc:
        current_app.logger.exception(
            "Badge image upload could not reach Supabase Storage (%s).",
            type(exc).__name__,
        )
        return jsonify({"message": "Úložiště obrázků není momentálně dostupné."}), 502

@admin_users_bp.route("/api/admin/badges", methods=["GET"])
@require_permission("users.view")
def list_badges():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT b.badge_key,b.title,b.description,b.icon,b.rarity,b.is_hidden,b.is_active,
                                 b.image_url,b.category_id,b.condition_config,b.conditions,b.max_awards,b.starts_at,b.ends_at,
                                 c.category_key,c.title AS category_title
                          FROM app_badges b LEFT JOIN app_badge_categories c ON c.id=b.category_id
                          ORDER BY c.sort_order NULLS LAST,b.created_at ASC""")
        badges = []
        for row in cursor.fetchall():
            item = dict(row)
            if item.get("starts_at"):
                item["starts_at"] = item["starts_at"].isoformat()
            if item.get("ends_at"):
                item["ends_at"] = item["ends_at"].isoformat()
            badges.append(item)
        return jsonify({"badges": badges})
    finally:
        connection.close()



def _evaluate_completed_badge_category(cursor, category_id):
    cursor.execute("SELECT id,title,is_completed FROM app_badge_categories WHERE id=?", (category_id,))
    category = cursor.fetchone()
    if not category or not category["is_completed"]:
        return 0
    cursor.execute("SELECT id FROM app_badges WHERE category_id=? AND is_active=TRUE", (category_id,))
    badge_ids = [row["id"] for row in cursor.fetchall()]
    if not badge_ids:
        return 0
    marks = ",".join("?" for _ in badge_ids)
    cursor.execute(f"""SELECT ub.user_id FROM app_user_badges ub
                       WHERE ub.badge_id IN ({marks})
                       GROUP BY ub.user_id HAVING COUNT(DISTINCT ub.badge_id)=?""",
                   (*badge_ids, len(badge_ids)))
    created = 0
    for row in cursor.fetchall():
        user_id = row["user_id"]
        cursor.execute("""INSERT INTO app_badge_category_completions(user_id,category_id,category_title)
                          VALUES(?,?,?) ON CONFLICT(user_id,category_id) DO NOTHING RETURNING id""",
                       (user_id, category_id, category["title"]))
        if cursor.fetchone():
            cursor.execute("""INSERT INTO app_user_notifications(user_id,notification_type,title,body,target_path,metadata)
                              VALUES(?,?,?,?,?,?::jsonb)""",
                           (user_id, "badge_category_completed", "🏆 Dokončil jsi celou sérii odznaků!"
                            f"Dokončil jsi všechny achievementy úrovně {category['title']}!\n\nJsme tak hrdé! ❤️ Prošel jsi všemi výzvami a získal každý odznak této série.\n\nPatříš na nástěnku!",
                            "/community/sin-slavy", json.dumps({"category_id": category_id, "category_title": category["title"]}, ensure_ascii=False)))
            created += 1
    return created


@admin_users_bp.route("/api/hall-of-fame", methods=["GET"])
def public_hall_of_fame():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT c.id,u.id AS user_id,
                                 COALESCE(NULLIF(u.display_name,''),u.username) AS display_name,
                                 u.avatar_url,c.category_title,c.completed_at
                          FROM app_badge_category_completions c
                          JOIN app_users u ON u.id=c.user_id
                          WHERE u.account_status='active'
                          ORDER BY c.completed_at DESC,c.id DESC""")
        entries = []
        for row in cursor.fetchall():
            item = dict(row)
            item["completed_at"] = item["completed_at"].isoformat() if item.get("completed_at") else None
            entries.append(item)
        return jsonify({"entries": entries})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badge-categories", methods=["GET"])
@require_permission("users.view")
def list_badge_categories():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT c.id,c.category_key,c.title,c.description,c.sort_order,COALESCE(c.is_completed,FALSE) AS is_completed,
                                 COUNT(b.id) FILTER (WHERE b.is_active=TRUE) AS badge_count
                          FROM app_badge_categories c LEFT JOIN app_badges b ON b.category_id=c.id
                          GROUP BY c.id ORDER BY c.sort_order,c.title""")
        return jsonify({"categories": [dict(row) for row in cursor.fetchall()]})
    finally:
        connection.close()


def _badge_text(value, field, limit, required=False):
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(f"Pole {field} musí být text.")
    value = value.strip()
    if required and not value:
        raise ValueError(f"Vyplň pole {field}.")
    if len(value) > limit:
        raise ValueError(f"Pole {field} je příliš dlouhé.")
    return value


def _badge_category_payload(data):
    import re
    key = _badge_text(data.get("category_key"), "klíč kategorie", 80, True).lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", key):
        raise ValueError("Klíč kategorie může obsahovat pouze malá písmena bez diakritiky, čísla, pomlčky a podtržítka.")
    title = _badge_text(data.get("title"), "název", 120, True)
    description = _badge_text(data.get("description"), "popis", 500)
    try:
        sort_order = int(data.get("sort_order", 0))
    except (TypeError, ValueError):
        raise ValueError("Pořadí musí být celé číslo.")
    is_completed = bool(data.get("is_completed", False))
    return key, title, description, sort_order, is_completed


@admin_users_bp.route("/api/admin/badge-categories", methods=["POST"])
@require_permission("users.manage")
def create_badge_category():
    data = request.get_json(silent=True) or {}
    try:
        values = _badge_category_payload(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""INSERT INTO app_badge_categories(category_key,title,description,sort_order,is_completed)
                          VALUES(?,?,?,?,?) RETURNING id,category_key,title,description,sort_order,is_completed""", values)
        row = dict(cursor.fetchone())
        connection.commit()
        return jsonify({"category": row, "message": "Kategorie byla vytvořena."}), 201
    except Exception as error:
        connection.rollback()
        if "unique" in str(error).lower():
            return jsonify({"message": "Kategorie s tímto klíčem už existuje."}), 409
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badge-categories/<int:category_id>", methods=["PUT"])
@require_permission("users.manage")
def update_badge_category(category_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _badge_category_payload(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""UPDATE app_badge_categories SET category_key=?,title=?,description=?,sort_order=?,is_completed=?,updated_at=NOW()
                          WHERE id=? RETURNING id,category_key,title,description,sort_order,is_completed""", (*values, category_id))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Kategorie nebyla nalezena."}), 404
        if bool(row.get("is_completed")):
            _evaluate_completed_badge_category(cursor, category_id)
        connection.commit()
        return jsonify({"category": dict(row), "message": "Kategorie byla uložena."})
    except Exception as error:
        connection.rollback()
        if "unique" in str(error).lower():
            return jsonify({"message": "Kategorie s tímto klíčem už existuje."}), 409
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badge-categories/<int:category_id>", methods=["DELETE"])
@require_permission("users.manage")
def delete_badge_category(category_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT COUNT(*) AS total FROM app_badges WHERE category_id=?", (category_id,))
        if cursor.fetchone()["total"]:
            return jsonify({"message": "Kategorie obsahuje odznaky. Nejdřív je přesuň do jiné kategorie."}), 409
        cursor.execute("DELETE FROM app_badge_categories WHERE id=?", (category_id,))
        if not cursor.rowcount:
            return jsonify({"message": "Kategorie nebyla nalezena."}), 404
        connection.commit()
        return jsonify({"message": "Kategorie byla odstraněna."})
    finally:
        connection.close()


def _badge_payload(data):
    import re
    key = _badge_text(data.get("badge_key"), "interní klíč", 100, True).lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", key):
        raise ValueError("Interní klíč může obsahovat pouze malá písmena bez diakritiky, čísla, pomlčky a podtržítka.")
    title = _badge_text(data.get("title"), "název", 120, True)
    description = _badge_text(data.get("description"), "komentář", 1000)
    conditions = _badge_text(data.get("conditions"), "podmínky získání", 2000)
    icon = _badge_text(data.get("icon", "✧"), "symbol", 20) or "✧"
    image_url = _badge_text(data.get("image_url"), "cesta k obrázku", 1000)
    rarity = data.get("rarity", "common")
    if rarity not in {"common", "rare", "epic", "legendary"}:
        raise ValueError("Neplatná vzácnost odznaku.")
    category_id = data.get("category_id")
    if category_id in ("", None):
        category_id = None
    else:
        try:
            category_id = int(category_id)
        except (TypeError, ValueError):
            raise ValueError("Vyber platnou kategorii.")
    max_awards = data.get("max_awards")
    if max_awards in ("", None):
        max_awards = None
    else:
        try:
            max_awards = int(max_awards)
            if max_awards < 1:
                raise ValueError()
        except (TypeError, ValueError):
            raise ValueError("Maximální počet držitelů musí být kladné celé číslo.")
    condition = data.get("condition_config") or {}
    if isinstance(condition, str):
        try:
            condition = json.loads(condition or "{}")
        except json.JSONDecodeError:
            raise ValueError("Podmínky musí být platný JSON.")
    if not isinstance(condition, dict):
        raise ValueError("Nastavení podmínek musí být objekt JSON.")
    return (key, title, description, conditions, icon, rarity, bool(data.get("is_hidden", False)),
            bool(data.get("is_active", True)), image_url, category_id,
            json.dumps(condition, ensure_ascii=False), max_awards,
            data.get("starts_at") or None, data.get("ends_at") or None)


@admin_users_bp.route("/api/admin/badges", methods=["POST"])
@require_permission("users.manage")
def create_badge():
    data = request.get_json(silent=True) or {}
    try:
        values = _badge_payload(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""INSERT INTO app_badges
            (badge_key,title,description,conditions,icon,rarity,is_hidden,is_active,image_url,category_id,condition_config,max_awards,starts_at,ends_at)
            VALUES(?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?::timestamptz,?::timestamptz)
            RETURNING badge_key,title,description,conditions,icon,rarity,is_hidden,is_active,image_url,category_id,condition_config,max_awards""", values)
        badge = dict(cursor.fetchone())
        connection.commit()
        return jsonify({"badge": badge, "message": "Odznak byl vytvořen."}), 201
    except Exception as error:
        connection.rollback()
        if "unique" in str(error).lower():
            return jsonify({"message": "Odznak s tímto interním klíčem už existuje."}), 409
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badges/<badge_key>", methods=["PUT"])
@require_permission("users.manage")
def update_badge(badge_key):
    data = request.get_json(silent=True) or {}
    try:
        values = _badge_payload(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""UPDATE app_badges SET badge_key=?,title=?,description=?,conditions=?,icon=?,rarity=?,is_hidden=?,is_active=?,
                          image_url=?,category_id=?,condition_config=?::jsonb,max_awards=?,starts_at=?::timestamptz,ends_at=?::timestamptz,updated_at=NOW()
                          WHERE badge_key=? RETURNING badge_key,title,description,conditions,icon,rarity,is_hidden,is_active,image_url,category_id,condition_config,max_awards""",
                       (*values, badge_key))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Odznak nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"badge": dict(row), "message": "Odznak byl uložen."})
    except Exception as error:
        connection.rollback()
        if "unique" in str(error).lower():
            return jsonify({"message": "Odznak s tímto interním klíčem už existuje."}), 409
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badges/<badge_key>", methods=["PATCH"])
@require_permission("users.manage")
def deactivate_badge(badge_key):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE app_badges SET is_active=FALSE,updated_at=NOW() WHERE badge_key=?", (badge_key,))
        if not cursor.rowcount:
            return jsonify({"message": "Odznak nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"message": "Odznak byl deaktivován. Historie získání zůstala zachována."})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/badges/<badge_key>", methods=["DELETE"])
@require_permission("users.manage")
def permanently_delete_badge(badge_key):
    """Permanently remove a badge and all user awards associated with it."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, title FROM app_badges WHERE badge_key=? FOR UPDATE", (badge_key,))
        badge = cursor.fetchone()
        if not badge:
            return jsonify({"message": "Odznak nebyl nalezen."}), 404
        cursor.execute("DELETE FROM app_user_badges WHERE badge_id=?", (badge["id"],))
        removed_awards = cursor.rowcount
        cursor.execute("DELETE FROM app_badges WHERE id=?", (badge["id"],))
        connection.commit()
        return jsonify({"message": f"Odznak {badge['title']} byl trvale smazán. Odebraná získání: {removed_awards}.", "removed_awards": removed_awards})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/badges", methods=["GET"])
@require_permission("users.view")
def get_user_badges(user_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _user_row(cursor, user_id):
            return jsonify({"message":"Uživatel nebyl nalezen."}), 404
        cursor.execute("""SELECT b.badge_key,b.title,b.description,b.icon,b.rarity,ub.awarded_at
                          FROM app_user_badges ub JOIN app_badges b ON b.id=ub.badge_id
                          WHERE ub.user_id=? ORDER BY ub.awarded_at DESC""", (user_id,))
        badges=[]
        for row in cursor.fetchall():
            badges.append({"badge_key":row["badge_key"],"title":row["title"],"description":row["description"],"icon":row["icon"],"rarity":row["rarity"],"awarded_at":row["awarded_at"].isoformat() if row["awarded_at"] else None})
        return jsonify({"badges":badges})
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/badges", methods=["POST"])
@require_permission("users.manage")
def award_user_badge(user_id):
    data = request.get_json(silent=True) or {}
    badge_key = data.get("badge_key")
    if not isinstance(badge_key, str) or not badge_key.strip():
        return jsonify({"message":"Vyber platný odznak."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _user_row(cursor, user_id):
            return jsonify({"message":"Uživatel nebyl nalezen."}), 404
        cursor.execute("SELECT id FROM app_badges WHERE badge_key=? AND is_active=TRUE", (badge_key.strip(),))
        badge = cursor.fetchone()
        if not badge:
            return jsonify({"message":"Odznak nebyl nalezen."}), 404
        cursor.execute(
            """INSERT INTO app_user_badges(user_id,badge_id,awarded_by)
               VALUES(?,?,?) ON CONFLICT(user_id,badge_id) DO NOTHING
               RETURNING badge_id""",
            (user_id,badge["id"],request.user_id),
        )
        newly_awarded = cursor.fetchone()
        if newly_awarded:
            cursor.execute(
                """INSERT INTO app_badge_award_notifications(user_id,badge_id)
                   VALUES(?,?)""",
                (user_id,badge["id"]),
            )
        cursor.execute("INSERT INTO app_user_admin_log(actor_user_id,target_user_id,action,details) VALUES(?,?, 'badge_awarded', jsonb_build_object('badge_key',?))", (request.user_id,user_id,badge_key.strip()))
        connection.commit()
        return jsonify({"message":"Odznak byl uživateli přidělen."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@admin_users_bp.route("/api/admin/users/<int:user_id>/badges/<badge_key>", methods=["DELETE"])
@require_permission("users.manage")
def revoke_user_badge(user_id, badge_key):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM app_user_badges ub USING app_badges b WHERE ub.badge_id=b.id AND ub.user_id=? AND b.badge_key=?", (user_id,badge_key))
        if cursor.rowcount:
            cursor.execute("INSERT INTO app_user_admin_log(actor_user_id,target_user_id,action,details) VALUES(?,?, 'badge_revoked', jsonb_build_object('badge_key',?))", (request.user_id,user_id,badge_key))
        connection.commit()
        return jsonify({"message":"Odznak byl odebrán."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

