"""Central authorization helpers for InEveryUnivers.

This module is the single decision point for:
- functional permissions (role grants + per-user allow/deny overrides)
- hierarchical content access (access_resources + access_rules)

The helpers do not create or modify database records.
"""
from functools import wraps

from flask import jsonify, request, g, has_request_context

from database.database import get_connection
from routes.user_auth import _current_user_id, require_user



def user_roles(cursor, user_id):
    """Return all role keys assigned to a user, cached for this request."""
    if user_id is None:
        return []

    cache = None

    if has_request_context():
        cache = getattr(g, "_ineveryunivers_role_cache", None)

        if cache is None:
            cache = {}
            g._ineveryunivers_role_cache = cache

        if user_id in cache:
            return list(cache[user_id])

    cursor.execute(
        """
        SELECT COALESCE(
            array_agg(r.role_key ORDER BY r.role_key),
            ARRAY[]::text[]
        ) AS roles
        FROM app_user_roles ur
        JOIN app_roles r ON r.id = ur.role_id
        WHERE ur.user_id = ?
        """,
        (user_id,),
    )

    row = cursor.fetchone()
    roles = list(row["roles"] or []) if row else []

    if cache is not None:
        cache[user_id] = roles

    return list(roles)


def is_owner(cursor, user_id):
    return "owner" in user_roles(cursor, user_id)


def has_permission(cursor, user_id, permission_key):
    """Check a functional permission with the existing precedence.

    Precedence:
      1. Owner bypass.
      2. Explicit per-user entry (granted TRUE or FALSE).
      3. Grant inherited from any assigned role.
      4. Deny by default.
    """
    if user_id is None or not isinstance(permission_key, str) or not permission_key:
        return False

    permission_cache = None
    cache_key = (user_id, permission_key)
    if has_request_context():
        permission_cache = getattr(g, "_ineveryunivers_permission_cache", None)
        if permission_cache is None:
            permission_cache = {}
            g._ineveryunivers_permission_cache = permission_cache
        if cache_key in permission_cache:
            return bool(permission_cache[cache_key])

    cursor.execute(
        """
        WITH user_override AS MATERIALIZED (
            SELECT up.granted
            FROM app_user_permissions up
            JOIN app_permissions p ON p.id = up.permission_id
            WHERE up.user_id = ?
              AND p.permission_key = ?
            LIMIT 1
        )
        SELECT CASE
            WHEN EXISTS (
                SELECT 1
                FROM app_user_roles ur
                JOIN app_roles r ON r.id = ur.role_id
                WHERE ur.user_id = ?
                  AND r.role_key = 'owner'
            ) THEN TRUE

            WHEN EXISTS (SELECT 1 FROM user_override) THEN
                (SELECT granted FROM user_override)

            ELSE EXISTS (
                SELECT 1
                FROM app_user_roles ur
                JOIN app_role_permissions rp ON rp.role_id = ur.role_id
                JOIN app_permissions p ON p.id = rp.permission_id
                WHERE ur.user_id = ?
                  AND p.permission_key = ?
            )
        END AS allowed
        """,
        (user_id, permission_key, user_id, user_id, permission_key),
    )

    row = cursor.fetchone()
    allowed = bool(row and row["allowed"])
    if permission_cache is not None:
        permission_cache[cache_key] = allowed
    return allowed



def require_permission(permission_key):
    """Flask decorator for endpoints requiring a functional permission."""
    def decorator(function):
        @wraps(function)
        @require_user
        def wrapped(*args, **kwargs):
            cache = getattr(g, "_ineveryunivers_permission_cache", {})
            cache_key = (request.user_id, permission_key)
            if cache_key in cache:
                allowed = bool(cache[cache_key])
            else:
                connection = get_connection()
                try:
                    cursor = connection.cursor()
                    allowed = has_permission(cursor, request.user_id, permission_key)
                finally:
                    connection.close()

            if not allowed:
                return jsonify({"message": "K této části webu nemáš oprávnění."}), 403
            return function(*args, **kwargs)
        return wrapped
    return decorator


def get_resource_access_decision(cursor, user_id, resource_key):
    """Return one resource's access decision using the batched SQL evaluator.

    The list evaluator already resolves the complete ancestor chain, owner
    bypass, role/user/profile membership, active flags and time windows in a
    single PostgreSQL round trip. Reuse it for one resource too, rather than
    issuing a recursive query followed by separate role/membership queries.
    """
    hidden = {
        "status": "hidden",
        "allowed": False,
        "locked_message": None,
        "resource_key": resource_key,
    }
    if not isinstance(resource_key, str) or not resource_key.strip():
        return hidden

    evaluated = annotate_resource_access_rows(
        cursor,
        [{"resource_key": resource_key.strip()}],
        lambda row: row["resource_key"],
        user_id,
    )
    if not evaluated:
        return hidden

    row = evaluated[0]
    status = row.get("access_status") or "hidden"
    allowed = status == "active"
    return {
        "status": status,
        "allowed": allowed,
        "locked_message": row.get("locked_message"),
        "resource_key": resource_key,
    }


def can_access_resource(cursor, user_id, resource_key):
    """Check one protected resource with a single batched authorization query.

    The list helper already evaluates the complete ancestor chain, role/user
    membership, profiles, time windows and owner bypass in one SQL round trip.
    Reusing it here avoids the former recursive-query + separate role-query
    sequence for every protected detail endpoint.
    """
    if not isinstance(resource_key, str) or not resource_key.strip():
        return False

    marker = {"resource_key": resource_key.strip()}
    allowed_rows = filter_accessible_rows(
        cursor,
        [marker],
        lambda row: row["resource_key"],
        user_id,
    )
    return bool(allowed_rows)


def require_resource_access(resource_key):
    """Flask decorator for endpoints serving a protected content resource."""
    def decorator(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            # Resource rules can explicitly allow public access, so guests must
            # be evaluated too instead of being rejected by require_user first.
            request.user_id = _current_user_id()
            connection = get_connection()
            try:
                cursor = connection.cursor()
                allowed = can_access_resource(cursor, request.user_id, resource_key)
            finally:
                connection.close()

            if not allowed:
                return jsonify({"message": "K tomuto obsahu nemáš přístup."}), 403
            return function(*args, **kwargs)
        return wrapped
    return decorator


def filter_accessible_rows(cursor, rows, resource_key_for_row, user_id):
    """Filter a collection of resources with one recursive SQL query.

    The previous implementation called ``can_access_resource`` once per row.
    Each call performed a recursive resource lookup and, for signed-in users,
    another role lookup. On a remote PostgreSQL database this became an N+1
    round-trip bottleneck for books with many chapters or characters.

    This implementation preserves the same rules while resolving all resource
    chains, nearest explicit rules, active ancestors, and membership checks in
    one database round trip. Unknown resources remain denied and owner access
    still requires the resource to exist, matching ``can_access_resource``.
    """
    if not rows:
        return []

    row_keys = []
    for row in rows:
        key = resource_key_for_row(row)
        if isinstance(key, str) and key.strip():
            row_keys.append(key.strip())

    if not row_keys:
        return []

    # Keep first-seen order while avoiding duplicate VALUES entries.
    keys = list(dict.fromkeys(row_keys))
    values_sql = ", ".join("(?)" for _ in keys)

    cursor.execute(
        f"""
        WITH RECURSIVE requested(resource_key) AS (
            VALUES {values_sql}
        ),
        context AS (
            SELECT ?::bigint AS user_id
        ),
        resource_chain AS (
            SELECT requested.resource_key AS requested_key,
                   r.id, r.parent_resource_id, r.is_active,
                   0 AS depth, ARRAY[r.id] AS visited
            FROM requested
            JOIN access_resources r ON r.resource_key = requested.resource_key

            UNION ALL

            SELECT child.requested_key, parent.id, parent.parent_resource_id,
                   parent.is_active, child.depth + 1,
                   child.visited || parent.id
            FROM resource_chain child
            JOIN access_resources parent ON parent.id = child.parent_resource_id
            WHERE NOT parent.id = ANY(child.visited)
              AND child.depth < 50
        ),
        chain_status AS (
            SELECT requested_key, BOOL_AND(is_active) AS all_active
            FROM resource_chain
            GROUP BY requested_key
        ),
        rule_summary AS (
            SELECT
                chain.requested_key,
                BOOL_OR(
                    NOT (
                        (rule.available_from IS NULL OR NOW() >= rule.available_from)
                        AND (rule.available_until IS NULL OR NOW() < rule.available_until)
                    )
                    OR CASE
                        WHEN rule.access_mode = 'public' THEN FALSE
                        WHEN rule.access_mode = 'authenticated' THEN context.user_id IS NULL
                        WHEN rule.access_mode = 'locked' THEN TRUE
                        WHEN rule.access_mode IN ('roles', 'hidden') THEN NOT (
                            EXISTS (
                                SELECT 1 FROM access_rule_roles arr
                                JOIN app_user_roles ur ON ur.role_id = arr.role_id
                                WHERE arr.access_rule_id = rule.id
                                  AND ur.user_id = context.user_id
                            )
                            OR EXISTS (
                                SELECT 1 FROM access_rule_users aru
                                WHERE aru.access_rule_id = rule.id
                                  AND aru.user_id = context.user_id
                            )
                        )
                        WHEN rule.access_mode = 'profile' THEN NOT (
                            EXISTS (
                                SELECT 1 FROM access_profile_roles apr
                                JOIN app_user_roles ur ON ur.role_id = apr.role_id
                                JOIN access_profiles ap ON ap.id = apr.profile_id
                                    AND ap.is_active = TRUE
                                WHERE apr.profile_id = rule.access_profile_id
                                  AND ur.user_id = context.user_id
                            )
                            OR EXISTS (
                                SELECT 1 FROM access_profile_users apu
                                JOIN access_profiles ap ON ap.id = apu.profile_id
                                    AND ap.is_active = TRUE
                                WHERE apu.profile_id = rule.access_profile_id
                                  AND apu.user_id = context.user_id
                            )
                        )
                        WHEN rule.access_mode = 'users' THEN NOT EXISTS (
                            SELECT 1 FROM access_rule_users aru
                            WHERE aru.access_rule_id = rule.id
                              AND aru.user_id = context.user_id
                        )
                        ELSE TRUE
                    END
                ) AS denied
            FROM resource_chain chain
            JOIN access_rules rule ON rule.resource_id = chain.id
            CROSS JOIN context
            WHERE rule.access_mode IS NOT NULL
              AND rule.access_mode <> 'inherit'
            GROUP BY chain.requested_key
        )
        SELECT requested.resource_key,
               CASE
                   WHEN chain_status.requested_key IS NULL THEN FALSE
                   WHEN EXISTS (
                       SELECT 1
                       FROM app_user_roles owner_ur
                       JOIN app_roles owner_role ON owner_role.id = owner_ur.role_id
                       WHERE owner_ur.user_id = context.user_id
                         AND owner_role.role_key = 'owner'
                   ) THEN TRUE
                   WHEN NOT chain_status.all_active THEN FALSE
                   WHEN COALESCE(rule_summary.denied, FALSE) THEN FALSE
                   ELSE TRUE
               END AS allowed
        FROM requested
        CROSS JOIN context
        LEFT JOIN chain_status
          ON chain_status.requested_key = requested.resource_key
        LEFT JOIN rule_summary
          ON rule_summary.requested_key = requested.resource_key
        """,
        tuple(keys) + (user_id,),
    )

    allowed_keys = {
        result["resource_key"]
        for result in cursor.fetchall()
        if bool(result["allowed"])
    }

    return [
        row
        for row in rows
        if (resource_key_for_row(row) or "").strip() in allowed_keys
    ]



def annotate_resource_access_rows(cursor, rows, resource_key_for_row, user_id):
    """Annotate a catalog/list of resources using one batched SQL round trip.

    The previous implementation called ``get_resource_access_decision`` for
    every row. Each call performed a recursive hierarchy query and could also
    perform membership queries. On remote PostgreSQL this created an N+1
    latency problem for books with many volumes or chapters.

    Hidden resources are omitted, locked resources expose only the safe
    metadata selected by the caller, and active resources retain their full
    selected payload.
    """
    if not rows:
        return []

    row_keys = []
    for row in rows:
        key = resource_key_for_row(row)
        if isinstance(key, str) and key.strip():
            row_keys.append(key.strip())

    if not row_keys:
        return []

    # Keep first-seen order and avoid duplicate VALUES entries.
    keys = list(dict.fromkeys(row_keys))
    values_sql = ", ".join("(?)" for _ in keys)

    cursor.execute(
        f"""
        WITH RECURSIVE requested(resource_key) AS (
            VALUES {values_sql}
        ),
        context AS (
            SELECT
                ?::bigint AS user_id,
                EXISTS (
                    SELECT 1
                    FROM app_user_roles ur
                    JOIN app_roles role ON role.id = ur.role_id
                    WHERE ur.user_id = ? AND role.role_key = 'owner'
                ) AS is_owner
        ),
        resource_chain AS (
            SELECT requested.resource_key AS requested_key,
                   resource.id, resource.parent_resource_id,
                   resource.is_active, 0 AS depth,
                   ARRAY[resource.id] AS visited
            FROM requested
            JOIN access_resources resource
              ON resource.resource_key = requested.resource_key

            UNION ALL

            SELECT child.requested_key, parent.id,
                   parent.parent_resource_id, parent.is_active,
                   child.depth + 1, child.visited || parent.id
            FROM resource_chain child
            JOIN access_resources parent
              ON parent.id = child.parent_resource_id
            WHERE NOT parent.id = ANY(child.visited)
              AND child.depth < 50
        ),
        chain_status AS (
            SELECT requested_key,
                   BOOL_AND(is_active) AS all_active
            FROM resource_chain
            GROUP BY requested_key
        ),
        rule_membership AS (
            SELECT
                chain.requested_key,
                chain.depth,
                rule.id AS rule_id,
                rule.access_mode,
                rule.locked_message,
                rule.available_from,
                rule.available_until,
                rule.access_profile_id,
                context.user_id,
                CASE
                    WHEN rule.access_mode IN ('roles', 'hidden') THEN
                        EXISTS (
                            SELECT 1
                            FROM access_rule_roles arr
                            JOIN app_user_roles ur ON ur.role_id = arr.role_id
                            WHERE arr.access_rule_id = rule.id
                              AND ur.user_id = context.user_id
                        ) OR EXISTS (
                            SELECT 1
                            FROM access_rule_users aru
                            WHERE aru.access_rule_id = rule.id
                              AND aru.user_id = context.user_id
                        )
                    WHEN rule.access_mode = 'profile' THEN
                        EXISTS (
                            SELECT 1
                            FROM access_profiles ap
                            JOIN access_profile_roles apr ON apr.profile_id = ap.id
                            JOIN app_user_roles ur ON ur.role_id = apr.role_id
                            WHERE ap.id = rule.access_profile_id
                              AND ap.is_active = TRUE
                              AND ur.user_id = context.user_id
                        ) OR EXISTS (
                            SELECT 1
                            FROM access_profiles ap
                            JOIN access_profile_users apu ON apu.profile_id = ap.id
                            WHERE ap.id = rule.access_profile_id
                              AND ap.is_active = TRUE
                              AND apu.user_id = context.user_id
                        )
                    WHEN rule.access_mode = 'users' THEN
                        EXISTS (
                            SELECT 1
                            FROM access_rule_users aru
                            WHERE aru.access_rule_id = rule.id
                              AND aru.user_id = context.user_id
                        )
                    ELSE FALSE
                END AS member_allowed
            FROM resource_chain chain
            JOIN access_rules rule ON rule.resource_id = chain.id
            CROSS JOIN context
            WHERE rule.access_mode IS NOT NULL
              AND rule.access_mode <> 'inherit'
        ),
        evaluated_rules AS (
            SELECT
                requested_key,
                depth,
                rule_id,
                locked_message,
                CASE
                    WHEN NOT (
                        (available_from IS NULL OR NOW() >= available_from)
                        AND (available_until IS NULL OR NOW() < available_until)
                    ) THEN 'locked'
                    WHEN access_mode = 'public' THEN NULL
                    WHEN access_mode = 'authenticated' AND user_id IS NOT NULL THEN NULL
                    WHEN access_mode = 'authenticated' THEN 'locked'
                    WHEN access_mode = 'locked' THEN 'locked'
                    WHEN access_mode IN ('roles', 'profile', 'users') AND member_allowed THEN NULL
                    WHEN access_mode = 'hidden' AND member_allowed THEN NULL
                    WHEN access_mode = 'hidden' THEN 'hidden'
                    WHEN access_mode IN ('roles', 'profile', 'users') THEN 'locked'
                    ELSE 'hidden'
                END AS denial_status
            FROM rule_membership
        ),
        first_denial AS (
            SELECT requested_key, denial_status, locked_message
            FROM (
                SELECT requested_key, denial_status, locked_message,
                       ROW_NUMBER() OVER (
                           PARTITION BY requested_key
                           ORDER BY depth ASC, rule_id ASC
                       ) AS position
                FROM evaluated_rules
                WHERE denial_status IS NOT NULL
            ) denied
            WHERE position = 1
        )
        SELECT requested.resource_key,
               CASE
                   WHEN chain_status.requested_key IS NULL THEN 'hidden'
                   WHEN context.is_owner THEN 'active'
                   WHEN NOT chain_status.all_active THEN 'hidden'
                   WHEN first_denial.denial_status IS NOT NULL
                       THEN first_denial.denial_status
                   ELSE 'active'
               END AS access_status,
               CASE
                   WHEN chain_status.requested_key IS NULL
                     OR context.is_owner
                     OR NOT chain_status.all_active
                     OR first_denial.denial_status IS DISTINCT FROM 'locked'
                       THEN NULL
                   ELSE COALESCE(
                       first_denial.locked_message,
                       'Tento obsah je momentálně uzamčen.'
                   )
               END AS locked_message
        FROM requested
        CROSS JOIN context
        LEFT JOIN chain_status
          ON chain_status.requested_key = requested.resource_key
        LEFT JOIN first_denial
          ON first_denial.requested_key = requested.resource_key
        """,
        tuple(keys) + (user_id, user_id),
    )

    decisions = {
        result["resource_key"]: {
            "status": result["access_status"],
            "locked_message": result.get("locked_message"),
        }
        for result in cursor.fetchall()
    }

    visible = []
    for row in rows:
        key = resource_key_for_row(row)
        decision = decisions.get(key.strip() if isinstance(key, str) else "")
        if not decision or decision["status"] == "hidden":
            continue

        item = dict(row)
        item["access_status"] = decision["status"]
        item["locked_message"] = decision["locked_message"]
        visible.append(item)

    return visible


def resource_is_accessible(cursor, resource_key, user_id):
    return can_access_resource(cursor, user_id, resource_key)
