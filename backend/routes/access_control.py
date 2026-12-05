"""Owner-protected API for hierarchical access resources."""
from flask import Blueprint, jsonify, request

from database.database import get_connection
from routes.user_auth import _current_user_id
from routes.authorization import (
    filter_accessible_rows,
    get_resource_access_decision,
    require_permission,
)
from services.access_control_service import get_access_control_admin_data, save_access_resource
from services.access_catalog_service import get_synced_access_catalog

access_control_bp = Blueprint("access_control", __name__)

def _public_resource_decisions(cursor, user_id, resource_keys):
    """Resolve a bounded set of public resource states with one bulk access query.

    Existing resources are checked together first. Only denied resources need
    the detailed single-resource resolver to distinguish locked from hidden
    and to obtain the configured lock message.
    """
    keys = list(dict.fromkeys(resource_keys))
    if not keys:
        return {}

    cursor.execute(
        "SELECT resource_key FROM access_resources WHERE resource_key = ANY(?)",
        (keys,),
    )
    existing = {row["resource_key"] for row in cursor.fetchall()}
    if not existing:
        return {}

    rows = [{"resource_key": key} for key in keys if key in existing]
    accessible_rows = filter_accessible_rows(
        cursor, rows, lambda row: row["resource_key"], user_id
    )
    accessible = {row["resource_key"] for row in accessible_rows}

    decisions = {}
    for key in keys:
        if key not in existing:
            continue
        if key in accessible:
            decisions[key] = {"status": "active", "locked_message": None}
            continue
        decision = get_resource_access_decision(cursor, user_id, key)
        if decision["status"] != "hidden":
            decisions[key] = {
                "status": decision["status"],
                "locked_message": decision.get("locked_message"),
            }
    return decisions



@access_control_bp.get("/api/admin/access-control")
@require_permission("settings.manage")
def admin_access_control():
    return jsonify(get_access_control_admin_data())


@access_control_bp.post("/api/admin/access-control/resources")
@require_permission("settings.manage")
def create_or_update_access_resource():
    payload = request.get_json(silent=True) or {}
    try:
        resource = save_access_resource(payload, getattr(request, "user_id", None))
        return jsonify({"message": "Přístupové pravidlo bylo uloženo.", "resource": resource})
    except ValueError as error:
        return jsonify({"message": str(error)}), 400


@access_control_bp.get("/api/admin/access-control/catalog")
@require_permission("settings.manage")
def admin_access_control_catalog():
    try:
        return jsonify(get_synced_access_catalog())
    except Exception:
        # Keep internal database details out of the API response.
        return jsonify({"message": "Katalog obsahu se nepodařilo načíst. Zkontroluj migrace databáze."}), 500


# Public, fixed allow-list of top-level sections. The client cannot submit
# arbitrary resource keys, so this endpoint cannot be used to enumerate the
# private access catalog.
_PUBLIC_SECTION_RESOURCES = {
    "books": "section:books",
    "videos": "section:filmoteka",
    "music": "section:soundtrack",
    "community": "section:community",
}


@access_control_bp.get("/api/access-control/public-sections")
def public_access_sections():
    # Resolve the bearer session before holding a second database connection.
    user_id = _current_user_id()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        decisions = _public_resource_decisions(
            cursor, user_id, list(_PUBLIC_SECTION_RESOURCES.values())
        )
        sections = {}
        for section_key, resource_key in _PUBLIC_SECTION_RESOURCES.items():
            decision = decisions.get(resource_key)
            # Hidden and unknown resources are deliberately omitted entirely.
            if not decision:
                continue
            sections[section_key] = {
                "access_status": decision["status"],
                "locked_message": decision.get("locked_message"),
            }
        return jsonify({"sections": sections})
    finally:
        connection.close()


# Public allow-list for book landing-page panels.
# Only known book IDs and panel keys are accepted; arbitrary catalog resources
# cannot be enumerated through this endpoint.
_PUBLIC_BOOK_PANELS = {
    1: ("characters", "chapters", "videos", "soundtrack"),
    2: ("characters", "chapters", "soundtrack", "videos", "map", "dictionary", "races"),
    3: ("characters", "chapters", "soundtrack", "videos", "map", "dictionary", "documents"),
}


@access_control_bp.get("/api/access-control/public-panels/<int:book_id>")
def public_book_panels(book_id):
    panel_keys = _PUBLIC_BOOK_PANELS.get(book_id)
    if panel_keys is None:
        return jsonify({"message": "Neznámá kniha."}), 404

    user_id = _current_user_id()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        resource_keys = [
            (panel_key, f"panel:book:{book_id}:{panel_key}")
            for panel_key in panel_keys
        ]
        decisions = _public_resource_decisions(
            cursor, user_id, [resource_key for _, resource_key in resource_keys]
        )
        panels = {
            panel_key: {
                "access_status": decisions.get(resource_key, {}).get("status", "hidden"),
                "locked_message": decisions.get(resource_key, {}).get("locked_message"),
            }
            for panel_key, resource_key in resource_keys
        }
        return jsonify({"panels": panels})
    finally:
        connection.close()
