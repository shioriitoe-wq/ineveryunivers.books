from flask import Blueprint, jsonify, request, current_app
from datetime import datetime

from database.database import get_connection
from routes.authorization import (
    annotate_resource_access_rows, filter_accessible_rows, resource_is_accessible,
    get_resource_access_decision,
    require_permission, has_permission,
)
from routes.user_auth import _current_user_id
from services.access_catalog_service import (
    sync_book_resource,
    sync_volume_resource,
    sync_part_resource,
    sync_chapter_resource,
    sync_chapter_resources,
    deactivate_access_resource_subtree,
)


books_bp = Blueprint("books", __name__)


# =========================================================
# POMOCNÉ FUNKCE – KNIHY
# =========================================================

def book_from_row(row):

    return {
        "id": row["id"],
        "title": row["title"],
        "status": row["status"],
        "type": row["type"],
        "parent_id": row["parent_id"],
        # The field is present after the cover migration. .get keeps this
        # serializer compatible with older local SQLite databases as well.
        "cover_url": (row.get("cover_url") or ""),
        "cover_position_x": float(row.get("cover_position_x") or 0),
        "cover_position_y": float(row.get("cover_position_y") or 0),
        "cover_scale": float(row.get("cover_scale") or 1),

        "uses_volumes": bool(
            row["uses_volumes"]
        ),

        "uses_parts": bool(
            row["uses_parts"]
        ),
        "access_status": row.get("access_status", "active"),
        "locked_message": row.get("locked_message"),
    }


def clean_cover_url(value):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError("Adresa obálky musí být text.")
    value = value.strip()
    if len(value) > 2048:
        raise ValueError("Adresa obálky je příliš dlouhá.")
    return value


def book_exists(cursor, book_id):

    cursor.execute(
        "SELECT id FROM books WHERE id = ?",
        (book_id,)
    )

    return cursor.fetchone() is not None


def _load_book_children_with_access(cursor, book_id, table_name, resource_type, order_by, user_id):
    """Load a book's child rows and evaluate book + child access in one batch.

    The book row is included as a LEFT JOIN anchor so an empty child collection
    is distinguishable from a missing book. Access evaluation includes the
    book marker and every child key in one recursive SQL round trip.
    """
    # table_name and order_by are internal constants supplied by the two callers.
    cursor.execute(
        f"""
        SELECT child.*
        FROM books book
        LEFT JOIN {table_name} child ON child.book_id = book.id
        WHERE book.id = ?
        ORDER BY {order_by}
        """,
        (book_id,),
    )
    joined_rows = cursor.fetchall()

    if not joined_rows:
        # Preserve the existing response precedence for a stale access-catalog
        # entry whose book row no longer exists: inaccessible => 403, otherwise 404.
        return False, resource_is_accessible(cursor, f"book:{book_id}", user_id), []

    child_rows = [row for row in joined_rows if row["id"] is not None]
    book_key = f"book:{book_id}"
    access_rows = [{"resource_key": book_key}, *child_rows]

    annotated = annotate_resource_access_rows(
        cursor,
        access_rows,
        lambda row: row.get("resource_key") or f"{resource_type}:{row['id']}",
        user_id,
    )

    book_access = next(
        (row for row in annotated if row.get("resource_key") == book_key),
        None,
    )
    if not book_access or book_access["access_status"] != "active":
        return True, False, []

    child_access_rows = [
        row for row in annotated if row.get("resource_key") != book_key
    ]
    return True, True, child_access_rows


# =========================================================
# KNIHY
# =========================================================

@books_bp.route(
    "/api/books",
    methods=["GET"]
)
def get_books():

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        "SELECT * FROM books ORDER BY id"
    )

    rows = cursor.fetchall()
    rows = annotate_resource_access_rows(
        cursor, rows, lambda row: "book:" + str(row["id"]), _current_user_id()
    )

    connection.close()

    return jsonify([book_from_row(row) for row in rows])


@books_bp.route(
    "/api/books/<int:book_id>",
    methods=["GET"]
)
def get_book(book_id):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        """
        SELECT *
        FROM books
        WHERE id = ?
        """,
        (book_id,)
    )

    row = cursor.fetchone()
    allowed = row is not None and resource_is_accessible(
        cursor, "book:" + str(book_id), _current_user_id()
    )

    connection.close()

    if row is None or not allowed:
        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    return jsonify(
        book_from_row(row)
    )


@books_bp.route(
    "/api/books",
    methods=["POST"]
)
@require_permission("content.manage")
def add_book():

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:
        return jsonify({
            "message": "Název knihy je povinný."
        }), 400

    try:
        cover_url = clean_cover_url(data.get("cover_url", ""))
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    status = data.get(
        "status",
        "Rozpracováno"
    )

    book_type = data.get(
        "type",
        "standalone"
    )

    parent_id = data.get(
        "parent_id"
    )

    uses_volumes = (
        1
        if data.get("uses_volumes")
        else 0
    )

    uses_parts = (
        1
        if data.get("uses_parts")
        else 0
    )

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        """
        INSERT INTO books
            (
                title,
                status,
                type,
                parent_id,
                uses_volumes,
                uses_parts,
                cover_url
            )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            title,
            status,
            book_type,
            parent_id,
            uses_volumes,
            uses_parts,
            cover_url
        )
    )

    book_id = cursor.lastrowid

    sync_book_resource(cursor, book_id)

    connection.commit()
    connection.close()

    return jsonify({
        "id": book_id,
        "message": "Kniha byla přidána."
    }), 201


@books_bp.route(
    "/api/books/<int:book_id>",
    methods=["PUT"]
)
@require_permission("content.manage")
def update_book(book_id):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:
        return jsonify({
            "message": "Název knihy je povinný."
        }), 400

    cover_url_supplied = "cover_url" in data
    try:
        cover_url = clean_cover_url(data.get("cover_url", "")) if cover_url_supplied else ""
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    crop_supplied = any(k in data for k in ("cover_position_x", "cover_position_y", "cover_scale"))
    crop_x = max(-100.0, min(100.0, float(data.get("cover_position_x", 0))))
    crop_y = max(-100.0, min(100.0, float(data.get("cover_position_y", 0))))
    crop_scale = max(1.0, min(4.0, float(data.get("cover_scale", 1))))

    status = data.get(
        "status",
        "Rozpracováno"
    )

    book_type = data.get(
        "type",
        "standalone"
    )

    parent_id = data.get(
        "parent_id"
    )

    uses_volumes = (
        1
        if data.get("uses_volumes")
        else 0
    )

    uses_parts = (
        1
        if data.get("uses_parts")
        else 0
    )

    connection = get_connection()
    cursor = connection.cursor()

    if cover_url_supplied:
        cursor.execute(
            """
            UPDATE books
            SET
                title = ?,
                status = ?,
                type = ?,
                parent_id = ?,
                uses_volumes = ?,
                uses_parts = ?,
                cover_url = ?,
                cover_position_x = ?,
                cover_position_y = ?,
                cover_scale = ?
            WHERE id = ?
            """,
            (
                title,
                status,
                book_type,
                parent_id,
                uses_volumes,
                uses_parts,
                cover_url,
                crop_x,
                crop_y,
                crop_scale,
                book_id,
            ),
        )
    else:
        cursor.execute(
            """
            UPDATE books
            SET
                title = ?,
                status = ?,
                type = ?,
                parent_id = ?,
                uses_volumes = ?,
                uses_parts = ?
            WHERE id = ?
            """,
            (
                title,
                status,
                book_type,
                parent_id,
                uses_volumes,
                uses_parts,
                book_id,
            ),
        )

    if crop_supplied and not cover_url_supplied:
        cursor.execute(
            "UPDATE books SET cover_position_x = ?, cover_position_y = ?, cover_scale = ? WHERE id = ?",
            (crop_x, crop_y, crop_scale, book_id),
        )

    if cursor.rowcount == 0:

        connection.close()

        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    sync_book_resource(cursor, book_id)

    connection.commit()
    connection.close()

    return jsonify({
        "message": "Kniha byla upravena."
    })


@books_bp.route(
    "/api/books/<int:book_id>",
    methods=["DELETE"]
)
@require_permission("content.manage")
def delete_book(book_id):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        """
        DELETE FROM books
        WHERE id = ?
        """,
        (book_id,)
    )

    deleted = cursor.rowcount

    if deleted:
        deactivate_access_resource_subtree(cursor, f"book:{book_id}")

    connection.commit()
    connection.close()

    if deleted == 0:

        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    return jsonify({
        "message": "Kniha byla smazána."
    })


# =========================================================
# DÍLY
# =========================================================

@books_bp.route(
    "/api/books/<int:book_id>/volumes",
    methods=["GET"]
)
def get_volumes(book_id):

    connection = get_connection()
    cursor = connection.cursor()
    user_id = _current_user_id()

    exists, accessible, rows = _load_book_children_with_access(
        cursor,
        book_id,
        "volumes",
        "volume",
        "child.number IS NULL, child.number, child.id",
        user_id,
    )
    if not accessible:
        connection.close()
        return jsonify({"message": "K tomuto obsahu nemáš přístup."}), 403
    if not exists:
        connection.close()
        return jsonify({"message": "Kniha nebyla nalezena."}), 404

    connection.close()

    return jsonify([
        (dict(row) if row["access_status"] == "active" else {
            "id": row["id"], "book_id": row["book_id"],
            "number": row.get("number"), "title": row.get("title"),
            "access_status": row["access_status"],
            "locked_message": row.get("locked_message"),
        })
        for row in rows
    ])


@books_bp.route(
    "/api/books/<int:book_id>/volumes",
    methods=["POST"]
)
@require_permission("content.manage")
def add_volume(book_id):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:

        return jsonify({
            "message": "Název dílu je povinný."
        }), 400

    try:
        cover_url = clean_cover_url(data.get("cover_url", ""))
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    connection = get_connection()
    cursor = connection.cursor()

    if not book_exists(
        cursor,
        book_id
    ):

        connection.close()

        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    cursor.execute(
        """
        INSERT INTO volumes
            (
                book_id,
                number,
                title,
                cover_url
            )
        VALUES (?, ?, ?, ?)
        """,
        (
            book_id,
            data.get("number"),
            title,
            cover_url,
        )
    )

    volume_id = cursor.lastrowid

    sync_volume_resource(cursor, book_id, volume_id)

    connection.commit()

    cursor.execute(
        """
        SELECT *
        FROM volumes
        WHERE id = ?
        """,
        (volume_id,)
    )

    row = cursor.fetchone()

    connection.close()

    return jsonify(
        dict(row)
    ), 201


@books_bp.route(
    "/api/books/<int:book_id>/volumes/<int:volume_id>",
    methods=["PUT"]
)
@require_permission("content.manage")
def update_volume(
    book_id,
    volume_id
):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:

        return jsonify({
            "message": "Název dílu je povinný."
        }), 400

    cover_url_supplied = "cover_url" in data
    try:
        cover_url = clean_cover_url(data.get("cover_url", "")) if cover_url_supplied else ""
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    crop_supplied = any(k in data for k in ("cover_position_x", "cover_position_y", "cover_scale"))
    crop_x = max(-100.0, min(100.0, float(data.get("cover_position_x", 0))))
    crop_y = max(-100.0, min(100.0, float(data.get("cover_position_y", 0))))
    crop_scale = max(1.0, min(4.0, float(data.get("cover_scale", 1))))

    connection = get_connection()
    cursor = connection.cursor()

    if cover_url_supplied:
        cursor.execute(
            """
            UPDATE volumes
            SET
                number = ?,
                title = ?,
                cover_url = ?,
                cover_position_x = ?,
                cover_position_y = ?,
                cover_scale = ?
            WHERE id = ? AND book_id = ?
            """,
            (
                data.get("number"),
                title,
                cover_url,
                crop_x,
                crop_y,
                crop_scale,
                volume_id,
                book_id,
            ),
        )
    else:
        cursor.execute(
            """
            UPDATE volumes
            SET number = ?, title = ?
            WHERE id = ? AND book_id = ?
            """,
            (
                data.get("number"),
                title,
                volume_id,
                book_id,
            ),
        )

    if crop_supplied and not cover_url_supplied:
        cursor.execute(
            "UPDATE volumes SET cover_position_x = ?, cover_position_y = ?, cover_scale = ? WHERE id = ? AND book_id = ?",
            (crop_x, crop_y, crop_scale, volume_id, book_id),
        )

    if cursor.rowcount == 0:

        connection.close()

        return jsonify({
            "message": "Díl nebyl nalezen."
        }), 404

    sync_volume_resource(cursor, book_id, volume_id)

    connection.commit()
    connection.close()

    return jsonify({
        "message": "Díl byl upraven."
    })


@books_bp.route(
    "/api/books/<int:book_id>/volumes/<int:volume_id>",
    methods=["DELETE"]
)
@require_permission("content.manage")
def delete_volume(
    book_id,
    volume_id
):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        """
        DELETE FROM volumes

        WHERE
            id = ?
            AND book_id = ?
        """,
        (
            volume_id,
            book_id
        )
    )

    deleted = cursor.rowcount

    if deleted:
        deactivate_access_resource_subtree(cursor, f"volume:{volume_id}")

        cursor.execute(
            "SELECT id FROM parts WHERE book_id = ? ORDER BY id",
            (book_id,),
        )
        for row in cursor.fetchall():
            sync_part_resource(cursor, book_id, row["id"])

        cursor.execute(
            "SELECT id FROM chapters WHERE book_id = ? ORDER BY id",
            (book_id,),
        )
        for row in cursor.fetchall():
            sync_chapter_resource(cursor, book_id, row["id"])

    connection.commit()
    connection.close()

    if deleted == 0:

        return jsonify({
            "message": "Díl nebyl nalezen."
        }), 404

    return jsonify({
        "message": "Díl byl smazán."
    })


# =========================================================
# ČÁSTI
# =========================================================

def normalize_theme(theme):

    allowed_themes = {
        "summer",
        "autumn",
        "winter",
        "spring",
    }

    if theme in allowed_themes:
        return theme

    return "summer"


def part_from_row(row):

    return {
        "id": row["id"],
        "book_id": row["book_id"],
        "volume_id": row["volume_id"],
        "number": row["number"],
        "title": row["title"],

        # NOVÉ
        "theme": normalize_theme(
            row["theme"]
        ),
    }


@books_bp.route(
    "/api/books/<int:book_id>/parts",
    methods=["GET"]
)
def get_parts(book_id):

    connection = get_connection()
    cursor = connection.cursor()
    user_id = _current_user_id()

    exists, accessible, rows = _load_book_children_with_access(
        cursor,
        book_id,
        "parts",
        "part",
        "child.number IS NULL, child.number, child.id",
        user_id,
    )
    if not accessible:
        connection.close()
        return jsonify({"message": "K tomuto obsahu nemáš přístup."}), 403
    if not exists:
        connection.close()
        return jsonify({"message": "Kniha nebyla nalezena."}), 404

    connection.close()

    # Keep only safe structural metadata for every part, including locked ones.
    # The theme is required by the reader to select the seasonal page design;
    # it is not chapter content and is safe to return for locked resources.
    return jsonify([
        part_from_row(row) | {
            "access_status": row["access_status"],
            "locked_message": row.get("locked_message"),
        }
        for row in rows
    ])


@books_bp.route(
    "/api/books/<int:book_id>/parts",
    methods=["POST"]
)
@require_permission("content.manage")
def add_part(book_id):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:

        return jsonify({
            "message": "Název části je povinný."
        }), 400

    connection = get_connection()
    cursor = connection.cursor()

    if not book_exists(
        cursor,
        book_id
    ):

        connection.close()

        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    volume_id = data.get(
        "volume_id"
    )

    if volume_id in (
        "",
        None
    ):

        volume_id = None

    else:

        try:
            volume_id = int(
                volume_id
            )

        except (
            TypeError,
            ValueError
        ):

            connection.close()

            return jsonify({
                "message": "Neplatný díl."
            }), 400

    if volume_id is not None:

        cursor.execute(
            """
            SELECT id
            FROM volumes

            WHERE
                id = ?
                AND book_id = ?
            """,
            (
                volume_id,
                book_id
            )
        )

        if cursor.fetchone() is None:

            connection.close()

            return jsonify({
                "message":
                    "Díl nepatří k této knize."
            }), 400

    theme = normalize_theme(
        data.get("theme")
    )

    cursor.execute(
        """
        INSERT INTO parts
            (
                book_id,
                volume_id,
                number,
                title,
                theme
            )

        VALUES (?, ?, ?, ?, ?)
        """,
        (
            book_id,
            volume_id,
            data.get("number"),
            title,
            theme
        )
    )

    part_id = cursor.lastrowid

    sync_part_resource(cursor, book_id, part_id)

    connection.commit()

    cursor.execute(
        """
        SELECT *
        FROM parts
        WHERE id = ?
        """,
        (part_id,)
    )

    row = cursor.fetchone()

    connection.close()

    return jsonify(
        part_from_row(row)
    ), 201


@books_bp.route(
    "/api/books/<int:book_id>/parts/<int:part_id>",
    methods=["PUT"]
)
@require_permission("content.manage")
def update_part(
    book_id,
    part_id
):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    if not title:

        return jsonify({
            "message": "Název části je povinný."
        }), 400

    volume_id = data.get(
        "volume_id"
    )

    if volume_id in (
        "",
        None
    ):

        volume_id = None

    else:

        try:
            volume_id = int(
                volume_id
            )

        except (
            TypeError,
            ValueError
        ):

            return jsonify({
                "message": "Neplatný díl."
            }), 400

    theme = normalize_theme(
        data.get("theme")
    )

    connection = get_connection()
    cursor = connection.cursor()

    if volume_id is not None:

        cursor.execute(
            """
            SELECT id
            FROM volumes

            WHERE
                id = ?
                AND book_id = ?
            """,
            (
                volume_id,
                book_id
            )
        )

        if cursor.fetchone() is None:

            connection.close()

            return jsonify({
                "message":
                    "Díl nepatří k této knize."
            }), 400

    cursor.execute(
        """
        UPDATE parts

        SET
            volume_id = ?,
            number = ?,
            title = ?,
            theme = ?

        WHERE
            id = ?
            AND book_id = ?
        """,
        (
            volume_id,
            data.get("number"),
            title,
            theme,
            part_id,
            book_id
        )
    )

    if cursor.rowcount == 0:

        connection.close()

        return jsonify({
            "message": "Část nebyla nalezena."
        }), 404

    sync_part_resource(cursor, book_id, part_id)

    connection.commit()

    cursor.execute(
        """
        SELECT *
        FROM parts
        WHERE id = ?
        """,
        (part_id,)
    )

    row = cursor.fetchone()

    connection.close()

    return jsonify(
        part_from_row(row)
    )


@books_bp.route(
    "/api/books/<int:book_id>/parts/<int:part_id>",
    methods=["DELETE"]
)
@require_permission("content.manage")
def delete_part(
    book_id,
    part_id
):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        """
        DELETE FROM parts

        WHERE
            id = ?
            AND book_id = ?
        """,
        (
            part_id,
            book_id
        )
    )

    deleted = cursor.rowcount

    if deleted:
        deactivate_access_resource_subtree(cursor, f"part:{part_id}")

        cursor.execute(
            "SELECT id FROM chapters WHERE book_id = ? ORDER BY id",
            (book_id,),
        )
        for row in cursor.fetchall():
            sync_chapter_resource(cursor, book_id, row["id"])

    connection.commit()
    connection.close()

    if deleted == 0:

        return jsonify({
            "message": "Část nebyla nalezena."
        }), 404

    return jsonify({
        "message": "Část byla smazána."
    })




# =========================================================
# KAPITOLY
# =========================================================

def _chapter_payload(row):

    return {
        "id": row["id"],
        "book_id": row["book_id"],
        "volume_id": row["volume_id"],
        "part_id": row["part_id"],
        "number": row["number"],
        "title": row["title"],
        "content_html": row["content_html"],
        "status": row["status"],
        "scheduled_at": row.get("scheduled_at"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _validate_chapter_structure(
    cursor,
    book_id,
    volume_id,
    part_id
):

    if volume_id is not None:

        cursor.execute(
            """
            SELECT id
            FROM volumes

            WHERE
                id = ?
                AND book_id = ?
            """,
            (
                volume_id,
                book_id
            )
        )

        if cursor.fetchone() is None:

            return (
                "Díl nepatří k této knize."
            )


    if part_id is not None:

        cursor.execute(
            """
            SELECT
                id,
                volume_id

            FROM parts

            WHERE
                id = ?
                AND book_id = ?
            """,
            (
                part_id,
                book_id
            )
        )

        part = cursor.fetchone()

        if part is None:

            return (
                "Část nepatří k této knize."
            )


        if (
            volume_id is not None
            and part["volume_id"] is not None
            and part["volume_id"] != volume_id
        ):

            return (
                "Vybraná část nepatří "
                "do vybraného dílu."
            )


    return None


def _published_chapter_ids(cursor, book_id):
    cursor.execute(
        "SELECT id FROM chapters WHERE book_id = ? AND status = 'published' ORDER BY number, id",
        (book_id,)
    )
    return [row["id"] for row in cursor.fetchall()]


def _resequence_published_chapters(cursor, book_id, ordered_ids):
    """Persist a contiguous, book-wide sequence for published chapters only."""
    # Move through temporary negative values first so swaps never collide with
    # a possible future uniqueness constraint on (book_id, number).
    for index, chapter_id in enumerate(ordered_ids, start=1):
        cursor.execute(
            "UPDATE chapters SET number = ? WHERE id = ? AND book_id = ?",
            (-index, chapter_id, book_id)
        )
    for index, chapter_id in enumerate(ordered_ids, start=1):
        cursor.execute(
            "UPDATE chapters SET number = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND book_id = ?",
            (index, chapter_id, book_id)
        )


def _ordered_after_manual_move(ids, chapter_id, requested_number):
    ids = [item for item in ids if item != chapter_id]
    target = max(1, min(int(requested_number or 1), len(ids) + 1))
    ids.insert(target - 1, chapter_id)
    return ids


def _parse_chapter_schedule(value):
    """Validate an ISO timestamp supplied by the editor; browser sends UTC."""
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ValueError("Neplatné datum zveřejnění kapitoly.")
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("Neplatné datum zveřejnění kapitoly.")
    return value


def _schedule_is_future(cursor, scheduled_at):
    if not scheduled_at:
        return False
    cursor.execute("SELECT ?::timestamptz > NOW() AS is_future", (scheduled_at,))
    return bool(cursor.fetchone()["is_future"])


def _activate_due_chapters(cursor, book_id=None):
    """Publish due scheduled chapters and assign their public sequence numbers."""
    query = """
        SELECT id, book_id
        FROM chapters
        WHERE status = 'concept'
          AND scheduled_at IS NOT NULL
          AND scheduled_at <= NOW()
    """
    params = ()
    if book_id is not None:
        query += " AND book_id = ?"
        params = (book_id,)
    query += " ORDER BY book_id, scheduled_at, id FOR UPDATE"
    cursor.execute(query, params)
    due = cursor.fetchall()
    if not due:
        return False

    due_by_book = {}
    for row in due:
        due_by_book.setdefault(row["book_id"], []).append(row["id"])

    for due_book_id, due_ids in due_by_book.items():
        ordered_ids = _published_chapter_ids(cursor, due_book_id)
        for chapter_id in due_ids:
            cursor.execute(
                """UPDATE chapters
                   SET status = 'published', scheduled_at = NULL, updated_at = NOW()
                   WHERE id = ? AND book_id = ? AND status = 'concept'""",
                (chapter_id, due_book_id),
            )
            if cursor.rowcount:
                ordered_ids.append(chapter_id)
        _resequence_published_chapters(cursor, due_book_id, ordered_ids)
    return True




@books_bp.route("/api/books/<int:book_id>/chapters/<int:chapter_id>/complete", methods=["POST"])
def complete_chapter_read(book_id, chapter_id):
    """Record a reading completion only after a minimum active time and 80% progress."""
    user_id = _current_user_id()
    if not user_id:
        return jsonify({"message": "Pro zaznamenání přečtení se přihlas."}), 401
    data = request.get_json(silent=True) or {}
    try:
        active_seconds = max(0, min(86400, int(data.get("active_seconds", 0))))
        scroll_percent = max(0, min(100, float(data.get("scroll_percent", 0))))
    except (TypeError, ValueError):
        return jsonify({"message": "Neplatné údaje o čtení."}), 400
    if active_seconds < 20 or scroll_percent < 80:
        return jsonify({"message": "Kapitola zatím není dočtená."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, book_id, status, number FROM chapters WHERE id = ? AND book_id = ?", (chapter_id, book_id))
        chapter = cursor.fetchone()
        if not chapter or chapter["status"] != "published":
            return jsonify({"message": "Kapitola nebyla nalezena."}), 404
        book_decision = get_resource_access_decision(cursor, user_id, "book:" + str(book_id))
        cursor.execute("SELECT EXISTS (SELECT 1 FROM access_resources WHERE resource_key = ?) AS exists", ("chapter:" + str(chapter_id),))
        has_chapter_rule = bool(cursor.fetchone()["exists"])
        chapter_decision = get_resource_access_decision(cursor, user_id, "chapter:" + str(chapter_id)) if has_chapter_rule else None
        if not book_decision.get("allowed") or (chapter_decision is not None and not chapter_decision.get("allowed")):
            return jsonify({"message": "K této kapitole nemáš přístup."}), 403
        from services.badge_awards import record_badge_event
        from datetime import datetime
        from zoneinfo import ZoneInfo
        local_day = datetime.now(ZoneInfo("Europe/Prague")).date().isoformat()
        awarded = record_badge_event(
            cursor, user_id, "chapter_read",
            reference_key=f"chapter-read:{chapter_id}:{local_day}",
            subject_key=chapter_id,
            event_data={"book_id": book_id, "chapter_id": chapter_id, "chapter_number": chapter.get("number"), "active_seconds": active_seconds, "scroll_percent": scroll_percent},
        )
        connection.commit()
        return jsonify({"recorded": True, "awarded": awarded}), 200
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@books_bp.route(
    "/api/books/<int:book_id>/chapters",
    methods=["GET"]
)
def get_chapters(book_id):

    connection = get_connection()
    cursor = connection.cursor()
    user_id = _current_user_id()
    if not resource_is_accessible(cursor, "book:" + str(book_id), user_id):
        connection.close()
        return jsonify({"message": "K tomuto obsahu nemáš přístup."}), 403

    if not book_exists(
        cursor,
        book_id
    ):

        connection.close()

        return jsonify({
            "message": "Kniha nebyla nalezena."
        }), 404

    if _activate_due_chapters(cursor, book_id):
        connection.commit()

    cursor.execute(
        """
        SELECT *
        FROM chapters

        WHERE book_id = ?

        ORDER BY
            CASE WHEN status = 'published' THEN 0 ELSE 1 END,
            CASE WHEN status = 'published' THEN number ELSE 0 END,
            updated_at DESC,
            id
        """,
        (book_id,)
    )

    rows = cursor.fetchall()

    # The catalog is synchronized by chapter create/update operations. Keep a
    # lightweight repair path for legacy or partially migrated data, but do not
    # rewrite every chapter resource on every ordinary GET request.
    if rows:
        cursor.execute(
            """
            SELECT chapter.id
            FROM chapters chapter
            LEFT JOIN access_resources resource
              ON resource.resource_key = 'chapter:' || chapter.id::text
            WHERE chapter.book_id = ?
              AND resource.id IS NULL
            """,
            (book_id,),
        )
        missing_chapter_ids = {int(row["id"]) for row in cursor.fetchall()}
        if missing_chapter_ids:
            missing_rows = [
                row for row in rows if int(row["id"]) in missing_chapter_ids
            ]
            sync_chapter_resources(cursor, book_id, missing_rows)
            connection.commit()

    rows = annotate_resource_access_rows(
        cursor, rows, lambda row: "chapter:" + str(row["id"]), user_id
    )

    include_concepts = (
        request.args.get("include_concepts") == "1"
        and has_permission(cursor, user_id, "content.manage")
    )
    if not include_concepts:
        rows = [row for row in rows if row["status"] == "published"]

    connection.close()

    return jsonify([
        (_chapter_payload(row) | {
            "access_status": row["access_status"],
            "locked_message": row.get("locked_message"),
        }) if row["access_status"] == "active" else {
            "id": row["id"], "book_id": row["book_id"],
            "volume_id": row.get("volume_id"), "part_id": row.get("part_id"),
            "number": row.get("number"), "title": row.get("title"),
            "status": row.get("status"),
            "access_status": row["access_status"],
            "locked_message": row.get("locked_message"),
        }
        for row in rows
    ])


@books_bp.route(
    "/api/books/<int:book_id>/chapters/<int:chapter_id>/read",
    methods=["POST"]
)
def record_chapter_read(book_id, chapter_id):
    """Record that the authenticated user opened an accessible published chapter.

    One event per chapter per local calendar day avoids duplicate React effects
    and refreshes while still allowing distinct-day badge rules.
    """
    user_id = _current_user_id()
    if not user_id:
        return jsonify({"message": "Pro zaznamenání přečtení se přihlas."}), 401

    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "SELECT id, book_id, status FROM chapters WHERE id = ? AND book_id = ?",
            (chapter_id, book_id),
        )
        chapter = cursor.fetchone()
        if chapter is None or chapter["status"] != "published":
            return jsonify({"message": "Kapitola nebyla nalezena."}), 404

        # The book is always the required access boundary. A chapter may not
        # yet have its own access-catalog row (for example, older AEIL chapters
        # created before catalog synchronization). In that case it inherits
        # the book decision; do not treat a missing child catalog row as an
        # explicit denial. If a chapter row exists, its own rule and all of its
        # ancestors remain enforced by resource_is_accessible().
        book_key = "book:" + str(book_id)
        chapter_key = "chapter:" + str(chapter_id)
        book_decision = get_resource_access_decision(cursor, user_id, book_key)

        cursor.execute(
            "SELECT EXISTS (SELECT 1 FROM access_resources WHERE resource_key = ?) AS exists",
            (chapter_key,),
        )
        chapter_resource_exists = bool(cursor.fetchone()["exists"])
        chapter_decision = (
            get_resource_access_decision(cursor, user_id, chapter_key)
            if chapter_resource_exists else None
        )

        # Keep the existing security boundary: the book must be accessible;
        # when a chapter resource exists, its own rule and its ancestors must
        # also allow access. Emit only non-sensitive decision metadata so a
        # 403 can be diagnosed from Render logs without exposing access rules.
        current_app.logger.warning(
            "[CHAPTER-READ-ACCESS] book=%s allowed=%s status=%s chapter=%s exists=%s allowed=%s status=%s",
            book_key,
            bool(book_decision.get("allowed")),
            book_decision.get("status"),
            chapter_key,
            chapter_resource_exists,
            bool(chapter_decision.get("allowed")) if chapter_decision else None,
            chapter_decision.get("status") if chapter_decision else "inherits-book",
        )

        if not book_decision.get("allowed"):
            return jsonify({"message": "K této kapitole nemáš přístup."}), 403

        if chapter_decision is not None and not chapter_decision.get("allowed"):
            return jsonify({"message": "K této kapitole nemáš přístup."}), 403

        from services.badge_awards import record_badge_event
        from datetime import datetime
        from zoneinfo import ZoneInfo
        local_day = datetime.now(ZoneInfo("Europe/Prague")).date().isoformat()
        awarded = record_badge_event(
            cursor, user_id, "chapter_opened",
            reference_key=f"chapter-opened:{chapter_id}:{local_day}",
            subject_key=chapter_id,
            event_data={"book_id": book_id, "chapter_id": chapter_id, "chapter_number": chapter.get("number")},
        )
        connection.commit()
        return jsonify({"recorded": True, "awarded": awarded}), 200
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@books_bp.route(
    "/api/books/<int:book_id>/chapters",
    methods=["POST"]
)
@require_permission("content.manage")
def add_chapter(book_id):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    content_html = (
        data.get("content_html")
        or ""
    )

    status = data.get(
        "status",
        "concept"
    )

    if not title:

        return jsonify({
            "message":
                "Název kapitoly je povinný."
        }), 400

    # Drafts have no public chapter number. Publishing a new chapter appends
    # it to the end of the book-wide published sequence.
    requested_number = data.get("number")

    volume_id = data.get(
        "volume_id"
    )

    part_id = data.get(
        "part_id"
    )

    if volume_id in (
        "",
        None
    ):

        volume_id = None

    else:

        volume_id = int(
            volume_id
        )


    if part_id in (
        "",
        None
    ):

        part_id = None

    else:

        part_id = int(
            part_id
        )


    if status not in {
        "concept",
        "published"
    }:

        status = "concept"

    try:
        scheduled_at = _parse_chapter_schedule(data.get("scheduled_at"))
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    connection = get_connection()
    cursor = connection.cursor()

    if not book_exists(
        cursor,
        book_id
    ):

        connection.close()

        return jsonify({
            "message":
                "Kniha nebyla nalezena."
        }), 404


    structure_error = (
        _validate_chapter_structure(
            cursor,
            book_id,
            volume_id,
            part_id
        )
    )

    if structure_error:

        connection.close()

        return jsonify({
            "message": structure_error
        }), 400


    is_scheduled = status == "published" and _schedule_is_future(cursor, scheduled_at)
    stored_status = "concept" if is_scheduled else status
    if stored_status != "published":
        scheduled_at = scheduled_at if is_scheduled else None

    existing_published_ids = _published_chapter_ids(cursor, book_id)
    if stored_status == "published":
        number = len(existing_published_ids) + 1
    else:
        number = 0

    cursor.execute(
        """
        INSERT INTO chapters
            (
                book_id,
                volume_id,
                part_id,
                number,
                title,
                content_html,
                status,
                scheduled_at
            )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?::timestamptz)
        """,
        (
            book_id,
            volume_id,
            part_id,
            number,
            title,
            content_html,
            stored_status,
            scheduled_at
        )
    )

    chapter_id = cursor.lastrowid

    if stored_status == "published":
        existing_published_ids.append(chapter_id)
        _resequence_published_chapters(cursor, book_id, existing_published_ids)

    sync_chapter_resource(cursor, book_id, chapter_id)

    connection.commit()

    cursor.execute(
        """
        SELECT *
        FROM chapters
        WHERE id = ?
        """,
        (chapter_id,)
    )

    row = cursor.fetchone()

    connection.close()

    return jsonify(
        _chapter_payload(row)
    ), 201


@books_bp.route(
    "/api/books/<int:book_id>/chapters/<int:chapter_id>",
    methods=["PUT"]
)
@require_permission("content.manage")
def update_chapter(
    book_id,
    chapter_id
):

    data = request.get_json() or {}

    title = (
        data.get("title") or ""
    ).strip()

    content_html = (
        data.get("content_html")
        or ""
    )

    status = data.get(
        "status",
        "concept"
    )

    if not title:

        return jsonify({
            "message":
                "Název kapitoly je povinný."
        }), 400

    requested_number = data.get("number")


    volume_id = data.get(
        "volume_id"
    )

    part_id = data.get(
        "part_id"
    )


    if volume_id in (
        "",
        None
    ):

        volume_id = None

    else:

        volume_id = int(
            volume_id
        )


    if part_id in (
        "",
        None
    ):

        part_id = None

    else:

        part_id = int(
            part_id
        )


    if status not in {
        "concept",
        "published"
    }:

        status = "concept"

    try:
        scheduled_at = _parse_chapter_schedule(data.get("scheduled_at"))
    except ValueError as error:
        return jsonify({"message": str(error)}), 400

    connection = get_connection()
    cursor = connection.cursor()


    structure_error = (
        _validate_chapter_structure(
            cursor,
            book_id,
            volume_id,
            part_id
        )
    )

    if structure_error:

        connection.close()

        return jsonify({
            "message": structure_error
        }), 400


    cursor.execute(
        "SELECT id, status, number FROM chapters WHERE id = ? AND book_id = ?",
        (chapter_id, book_id)
    )
    existing_chapter = cursor.fetchone()
    if existing_chapter is None:
        connection.close()
        return jsonify({"message": "Kapitola nebyla nalezena."}), 404

    old_status = existing_chapter["status"]
    is_scheduled = status == "published" and _schedule_is_future(cursor, scheduled_at)
    stored_status = "concept" if is_scheduled else status
    if not is_scheduled:
        scheduled_at = None
    ordered_ids = _published_chapter_ids(cursor, book_id)

    if stored_status == "published":
        if old_status == "published":
            try:
                target_number = int(requested_number or existing_chapter["number"] or 1)
            except (TypeError, ValueError):
                target_number = int(existing_chapter["number"] or 1)
            ordered_ids = _ordered_after_manual_move(ordered_ids, chapter_id, target_number)
            number = target_number
        else:
            # Concepts acquire a number only when published, at the end.
            ordered_ids.append(chapter_id)
            number = len(ordered_ids)
    else:
        ordered_ids = [item for item in ordered_ids if item != chapter_id]
        number = 0

    cursor.execute(
        """
        UPDATE chapters

        SET
            volume_id = ?,
            part_id = ?,
            number = ?,
            title = ?,
            content_html = ?,
            status = ?,
            scheduled_at = ?::timestamptz,
            updated_at = CURRENT_TIMESTAMP

        WHERE
            id = ?
            AND book_id = ?
        """,
        (
            volume_id,
            part_id,
            number,
            title,
            content_html,
            stored_status,
            scheduled_at,
            chapter_id,
            book_id
        )
    )


    if cursor.rowcount == 0:

        connection.close()

        return jsonify({
            "message":
                "Kapitola nebyla nalezena."
        }), 404


    _resequence_published_chapters(cursor, book_id, ordered_ids)
    sync_chapter_resource(cursor, book_id, chapter_id)
    connection.commit()


    cursor.execute(
        """
        SELECT *
        FROM chapters
        WHERE id = ?
        """,
        (chapter_id,)
    )

    row = cursor.fetchone()

    connection.close()


    return jsonify(
        _chapter_payload(row)
    )


@books_bp.route(
    "/api/books/<int:book_id>/chapters/<int:chapter_id>",
    methods=["DELETE"]
)
@require_permission("content.manage")
def delete_chapter(book_id, chapter_id):
    """Delete a chapter, its narrator assignment and its access-catalog entry.

    Keep the delete and the book-wide published numbering update in one
    transaction so the UI never sees a half-completed operation.
    """
    connection = get_connection()
    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT id, status FROM chapters WHERE id = ? AND book_id = ?",
            (chapter_id, book_id),
        )
        chapter = cursor.fetchone()
        if chapter is None:
            connection.close()
            return jsonify({"message": "Kapitola nebyla nalezena."}), 404

        # The narrator table is created by the AEIL module. Explicit cleanup
        # also handles databases where its FK was created without CASCADE.
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS aeil_chapter_settings (
                chapter_id INTEGER PRIMARY KEY,
                character_id INTEGER NOT NULL,
                FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
                FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
            )
        """)
        cursor.execute(
            "DELETE FROM aeil_chapter_settings WHERE chapter_id = ?",
            (chapter_id,),
        )

        cursor.execute(
            "DELETE FROM chapters WHERE id = ? AND book_id = ?",
            (chapter_id, book_id),
        )
        if cursor.rowcount != 1:
            connection.rollback()
            connection.close()
            return jsonify({"message": "Kapitolu se nepodařilo najít ke smazání."}), 404

        deactivate_access_resource_subtree(
            cursor, f"chapter:{chapter_id}"
        )

        remaining_ids = _published_chapter_ids(cursor, book_id)
        _resequence_published_chapters(cursor, book_id, remaining_ids)
        connection.commit()

        return jsonify({
            "message": "Kapitola byla smazána.",
            "deleted_chapter_id": chapter_id,
            "remaining_published_chapters": len(remaining_ids),
        })
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
