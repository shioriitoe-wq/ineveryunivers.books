"""Discovers application content and mirrors it into the central access catalog.

This is catalog synchronization only: it never changes access rules or grants.
"""
from database.database import get_connection

ROOTS = [
    ("section:books", "Knihy", "section"),
    ("section:filmoteka", "Videa / Filmotéka", "section"),
    ("section:soundtrack", "Soundtracky / Hudba", "section"),
    ("section:community", "Komunita", "section"),
]


def _upsert(cursor, key, label, resource_type, parent_id=None, source_type=None, source_id=None):
    cursor.execute(
        """INSERT INTO access_resources
             (resource_key, label, resource_type, parent_resource_id, is_active,
              source_type, source_id, discovered_at, last_synced_at, updated_at)
           VALUES (?, ?, ?, ?, TRUE, ?, ?, NOW(), NOW(), NOW())
           ON CONFLICT (resource_key) DO UPDATE SET
             label = EXCLUDED.label,
             resource_type = EXCLUDED.resource_type,
             parent_resource_id = EXCLUDED.parent_resource_id,
             is_active = TRUE,
             source_type = COALESCE(EXCLUDED.source_type, access_resources.source_type),
             source_id = COALESCE(EXCLUDED.source_id, access_resources.source_id),
             discovered_at = COALESCE(access_resources.discovered_at, NOW()),
             last_synced_at = NOW(), updated_at = NOW()
           RETURNING id""",
        (key, label, resource_type, parent_id, source_type, str(source_id) if source_id is not None else None),
    )
    return int(cursor.fetchone()["id"])
def sync_book_resource(cursor, book_id):
    """Synchronize one book and its section parent."""
    cursor.execute(
        "SELECT id, title FROM books WHERE id = ?",
        (book_id,),
    )
    book = cursor.fetchone()
    if book is None:
        return None

    root_id = _upsert(cursor, "section:books", "Knihy", "section")

    return _upsert(
        cursor,
        f"book:{book_id}",
        book["title"],
        "book",
        root_id,
        "book",
        book_id,
    )


def sync_volume_resource(cursor, book_id, volume_id):
    """Synchronize one volume and its book parent."""
    cursor.execute(
        """
        SELECT id, number, title
        FROM volumes
        WHERE id = ? AND book_id = ?
        """,
        (volume_id, book_id),
    )
    volume = cursor.fetchone()
    if volume is None:
        return None

    parent_id = sync_book_resource(cursor, book_id)
    if parent_id is None:
        raise ValueError("Nadřazená kniha nebyla nalezena.")

    label = volume["title"] or f"Svazek {volume['number'] or volume['id']}"

    return _upsert(
        cursor,
        f"volume:{volume_id}",
        label,
        "volume",
        parent_id,
        "volume",
        volume_id,
    )


def sync_part_resource(cursor, book_id, part_id):
    """Synchronize one part and its actual parent."""
    cursor.execute(
        """
        SELECT id, volume_id, number, title
        FROM parts
        WHERE id = ? AND book_id = ?
        """,
        (part_id, book_id),
    )
    part = cursor.fetchone()
    if part is None:
        return None

    parent_id = None
    if part["volume_id"] is not None:
        parent_id = sync_volume_resource(
            cursor, book_id, part["volume_id"]
        )
    if parent_id is None:
        parent_id = sync_book_resource(cursor, book_id)

    if parent_id is None:
        raise ValueError("Nadřazený zdroj části nebyl nalezen.")

    label = part["title"] or f"Část {part['number'] or part['id']}"

    return _upsert(
        cursor,
        f"part:{part_id}",
        label,
        "part",
        parent_id,
        "part",
        part_id,
    )


def sync_chapter_resource(cursor, book_id, chapter_id):
    """Synchronize one chapter and its actual parent."""
    cursor.execute(
        """
        SELECT id, volume_id, part_id, number, title
        FROM chapters
        WHERE id = ? AND book_id = ?
        """,
        (chapter_id, book_id),
    )
    chapter = cursor.fetchone()
    if chapter is None:
        return None

    parent_id = None
    if chapter["part_id"] is not None:
        parent_id = sync_part_resource(
            cursor, book_id, chapter["part_id"]
        )
    if parent_id is None and chapter["volume_id"] is not None:
        parent_id = sync_volume_resource(
            cursor, book_id, chapter["volume_id"]
        )
    if parent_id is None:
        parent_id = sync_book_resource(cursor, book_id)

    if parent_id is None:
        raise ValueError("Nadřazený zdroj kapitoly nebyl nalezen.")

    return _upsert(
        cursor,
        f"chapter:{chapter_id}",
        chapter["title"] or f"Kapitola {chapter['number']}",
        "chapter",
        parent_id,
        "chapter",
        chapter_id,
    )

def sync_character_resource(cursor, book_id, character_id):
    """Synchronize one character and its book parent in the access catalog."""
    cursor.execute(
        "SELECT id, book_id, name FROM characters WHERE id = ? AND book_id = ?",
        (character_id, book_id),
    )
    character = cursor.fetchone()
    if character is None:
        return None

    parent_id = sync_book_resource(cursor, book_id)
    if parent_id is None:
        raise ValueError("Nadřazený zdroj postavy nebyl nalezen.")

    return _upsert(
        cursor,
        f"character:{character_id}",
        character["name"],
        "character",
        parent_id,
        "character",
        character_id,
    )



def _bulk_upsert_resources(cursor, resources, batch_size=100):
    """Upsert catalog resources in batches to avoid one network round trip per row."""
    if not resources:
        return {}

    resource_ids = {}
    # Keep batches comfortably below SQLite's traditional bind-parameter limit.
    for start in range(0, len(resources), batch_size):
        batch = resources[start:start + batch_size]
        values_sql = ", ".join("(?, ?, ?, ?, TRUE, ?, ?, NOW(), NOW(), NOW())" for _ in batch)
        params = []
        for key, label, resource_type, parent_id, source_type, source_id in batch:
            params.extend((key, label, resource_type, parent_id, source_type,
                           str(source_id) if source_id is not None else None))
        cursor.execute(
            f"""INSERT INTO access_resources
                (resource_key, label, resource_type, parent_resource_id, is_active,
                 source_type, source_id, discovered_at, last_synced_at, updated_at)
                VALUES {values_sql}
                ON CONFLICT (resource_key) DO UPDATE SET
                    label = EXCLUDED.label,
                    resource_type = EXCLUDED.resource_type,
                    parent_resource_id = EXCLUDED.parent_resource_id,
                    is_active = TRUE,
                    source_type = COALESCE(EXCLUDED.source_type, access_resources.source_type),
                    source_id = COALESCE(EXCLUDED.source_id, access_resources.source_id),
                    discovered_at = COALESCE(access_resources.discovered_at, NOW()),
                    last_synced_at = NOW(), updated_at = NOW()
                RETURNING id, resource_key""",
            tuple(params),
        )
        resource_ids.update({row["resource_key"]: int(row["id"]) for row in cursor.fetchall()})
    return resource_ids


def sync_chapter_resources(cursor, book_id, chapter_rows):
    """Synchronize a book's chapter catalog with batched parent and chapter upserts."""
    if not chapter_rows:
        return

    book_resource_id = sync_book_resource(cursor, book_id)
    if book_resource_id is None:
        return

    part_ids = list(dict.fromkeys(
        int(row["part_id"]) for row in chapter_rows if row["part_id"] is not None
    ))
    part_rows = []
    if part_ids:
        placeholders = ", ".join("?" for _ in part_ids)
        cursor.execute(
            f"SELECT id, volume_id, number, title FROM parts WHERE book_id = ? AND id IN ({placeholders})",
            (book_id, *part_ids),
        )
        part_rows = cursor.fetchall()

    volume_ids = list(dict.fromkeys(
        [int(row["volume_id"]) for row in chapter_rows if row["volume_id"] is not None]
        + [int(row["volume_id"]) for row in part_rows if row["volume_id"] is not None]
    ))
    volume_resource_ids = {}
    if volume_ids:
        placeholders = ", ".join("?" for _ in volume_ids)
        cursor.execute(
            f"SELECT id, number, title FROM volumes WHERE book_id = ? AND id IN ({placeholders})",
            (book_id, *volume_ids),
        )
        volume_rows = cursor.fetchall()
        synced_volumes = _bulk_upsert_resources(cursor, [
            (f"volume:{int(row['id'])}", row["title"] or f"Svazek {row['number'] or row['id']}",
             "volume", book_resource_id, "volume", int(row["id"]))
            for row in volume_rows
        ])
        volume_resource_ids = {
            int(key.split(":", 1)[1]): resource_id
            for key, resource_id in synced_volumes.items()
        }

    part_resource_ids = {}
    if part_rows:
        synced_parts = _bulk_upsert_resources(cursor, [
            (f"part:{int(row['id'])}", row["title"] or f"Část {row['number'] or row['id']}",
             "part", (volume_resource_ids.get(int(row["volume_id"]))
                      if row["volume_id"] is not None else None) or book_resource_id,
             "part", int(row["id"]))
            for row in part_rows
        ])
        part_resource_ids = {
            int(key.split(":", 1)[1]): resource_id
            for key, resource_id in synced_parts.items()
        }

    chapter_resources = []
    for chapter in chapter_rows:
        chapter_id = int(chapter["id"])
        parent_id = (part_resource_ids.get(int(chapter["part_id"]))
                     if chapter["part_id"] is not None else None)
        if parent_id is None and chapter["volume_id"] is not None:
            parent_id = volume_resource_ids.get(int(chapter["volume_id"]))
        chapter_resources.append((
            f"chapter:{chapter_id}", chapter["title"] or f"Kapitola {chapter['number']}",
            "chapter", parent_id or book_resource_id, "chapter", chapter_id,
        ))
    _bulk_upsert_resources(cursor, chapter_resources)


def sync_character_resources(cursor, book_id, character_rows):
    """Synchronize a book's character catalog using one batched upsert."""
    if not character_rows:
        return
    book_resource_id = sync_book_resource(cursor, book_id)
    if book_resource_id is None:
        return
    resources = [
        (f"character:{int(row['id'])}", row["name"], "character",
         book_resource_id, "character", int(row["id"]))
        for row in character_rows
    ]
    _bulk_upsert_resources(cursor, resources)

def deactivate_access_resource_subtree(cursor, resource_key):
    """Deactivate a deleted content resource and its catalog descendants.

    Access rules are retained for audit/history. If live descendants remain
    after a database delete, their CRUD handlers can synchronize them again.
    """
    cursor.execute(
        """
        WITH RECURSIVE resource_tree AS (
            SELECT id
            FROM access_resources
            WHERE resource_key = ?

            UNION ALL

            SELECT child.id
            FROM access_resources child
            JOIN resource_tree parent
              ON child.parent_resource_id = parent.id
        )
        UPDATE access_resources
        SET is_active = FALSE, updated_at = NOW()
        WHERE id IN (SELECT id FROM resource_tree)
        """,
        (resource_key,),
    )


def sync_access_catalog(cursor):
    root_ids = {}
    for key, label, kind in ROOTS:
        root_ids[key] = _upsert(cursor, key, label, kind)

    # Independent download permissions live below their media sections.
    # Track/video playback resources remain siblings, so download rules do not
    # accidentally restrict ordinary playback.
    _upsert(
        cursor, "media:download:soundtrack", "Stahování skladeb", "other",
        root_ids["section:soundtrack"],
    )
    _upsert(
        cursor, "media:download:videos", "Stahování videí", "other",
        root_ids["section:filmoteka"],
    )

    # Community capabilities are stable application areas rather than rows in one content table.
    community_items = [
        ("community:fans", "Fanoušci"),
        ("community:member_directory", "Adresář členů"),
        ("community:profiles", "Veřejné profily"),
        ("community:private_messages", "Soukromé zprávy"),
        ("community:comments", "Komentáře a reakce"),
    ]
    for key, label in community_items:
        _upsert(cursor, key, label, "community_item", root_ids["section:community"])

    # Books and their structural descendants.
    cursor.execute("SELECT id, title FROM books ORDER BY title, id")
    book_ids = {}
    for row in cursor.fetchall():
        rid = _upsert(cursor, f"book:{row['id']}", row["title"], "book", root_ids["section:books"], "book", row["id"])
        book_ids[int(row["id"])] = rid

    # Stable, individually manageable panels shown on each book landing page.
    # These are real catalog resources, not UI-only flags; their rules therefore
    # participate in the same hierarchical access decision as books/chapters.
    book_panels = {
        1: [
            ("characters", "Postavy"),
            ("chapters", "Kapitoly"),
            ("videos", "Videa"),
            ("soundtrack", "Soundtrack"),
        ],
        2: [
            ("characters", "Postavy"),
            ("chapters", "Kapitoly"),
            ("soundtrack", "Soundtrack"),
            ("videos", "Videa"),
            ("map", "Mapa"),
            ("dictionary", "Slovník"),
            ("races", "Rasy"),
        ],
        3: [
            ("characters", "Postavy"),
            ("chapters", "Kapitoly"),
            ("soundtrack", "Soundtrack"),
            ("videos", "Videa"),
            ("map", "Mapa"),
            ("dictionary", "Slovník"),
            ("documents", "Dokumenty"),
        ],
    }
    for book_id, panels in book_panels.items():
        parent_id = book_ids.get(book_id)
        if parent_id is None:
            continue
        for panel_key, panel_label in panels:
            _upsert(
                cursor,
                f"panel:book:{book_id}:{panel_key}",
                panel_label,
                "panel",
                parent_id,
                "book_panel",
                f"{book_id}:{panel_key}",
            )


    cursor.execute("SELECT id, book_id, number, title FROM volumes ORDER BY book_id, number NULLS LAST, id")
    volume_ids = {}
    for row in cursor.fetchall():
        parent = book_ids.get(int(row["book_id"]))
        if parent is None:
            continue
        label = row["title"] or f"Svazek {row['number'] or row['id']}"
        volume_ids[int(row["id"])] = _upsert(cursor, f"volume:{row['id']}", label, "volume", parent, "volume", row["id"])

    cursor.execute("SELECT id, book_id, volume_id, number, title FROM parts ORDER BY book_id, volume_id NULLS FIRST, number NULLS LAST, id")
    for row in cursor.fetchall():
        parent = volume_ids.get(int(row["volume_id"])) if row["volume_id"] is not None else book_ids.get(int(row["book_id"]))
        if parent is None:
            continue
        label = row["title"] or f"Část {row['number'] or row['id']}"
        _upsert(cursor, f"part:{row['id']}", label, "part", parent, "part", row["id"])

    cursor.execute("SELECT id, book_id, volume_id, part_id, number, title FROM chapters ORDER BY book_id, number, id")
    for row in cursor.fetchall():
        parent = None
        if row["part_id"] is not None:
            cursor.execute("SELECT id FROM access_resources WHERE source_type = 'part' AND source_id = ?", (str(row["part_id"]),))
            found = cursor.fetchone()
            parent = int(found["id"]) if found else None
        if parent is None and row["volume_id"] is not None:
            parent = volume_ids.get(int(row["volume_id"]))
        if parent is None:
            parent = book_ids.get(int(row["book_id"]))
        if parent is not None:
            _upsert(cursor, f"chapter:{row['id']}", row["title"] or f"Kapitola {row['number']}", "chapter", parent, "chapter", row["id"])

    cursor.execute("SELECT id, book_id, name FROM characters ORDER BY book_id, sort_order, name, id")
    character_ids = {}
    for row in cursor.fetchall():
        parent = book_ids.get(int(row["book_id"]))
        if parent is not None:
            character_ids[int(row["id"])] = _upsert(cursor, f"character:{row['id']}", row["name"], "character", parent, "character", row["id"])

    # Vespera uses its own character table; create its established schema before discovery.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS vespera_characters (
            id SERIAL PRIMARY KEY, book_id INTEGER NOT NULL DEFAULT 3,
            case_number TEXT, name TEXT NOT NULL, age INTEGER, location TEXT,
            nexis_level NUMERIC, classification TEXT, operational_assignment TEXT,
            available_information TEXT, status TEXT, last_record TEXT, case_manager TEXT,
            image_1 TEXT, image_2 TEXT, image_3 TEXT, media TEXT, media_type TEXT,
            published BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("SELECT id, name FROM vespera_characters WHERE book_id = 3 ORDER BY id")
    for row in cursor.fetchall():
        _upsert(cursor, f"vespera_character:{row['id']}", row["name"], "character",
                book_ids.get(3), "vespera_character", row["id"])

    # Tracks are listed under Soundtracks, with contextual links to their book.
    cursor.execute("SELECT id, title, book_id FROM music_tracks ORDER BY sort_order, title, id")
    track_ids = {}
    for row in cursor.fetchall():
        rid = _upsert(cursor, f"track:{row['id']}", row["title"], "track", root_ids["section:soundtrack"], "track", row["id"])
        track_ids[int(row["id"])] = rid
        if row["book_id"] is not None and int(row["book_id"]) in book_ids:
            cursor.execute("""INSERT INTO access_resource_links (resource_id, linked_resource_id, relation_type, is_primary)
                              VALUES (?, ?, 'book_context', TRUE) ON CONFLICT DO NOTHING""", (rid, book_ids[int(row["book_id"]) ]))

    # Videos are listed under Filmotéka, with links to all their related entities.
    cursor.execute("SELECT id, title FROM media_videos ORDER BY sort_order, title, id")
    video_ids = {}
    for row in cursor.fetchall():
        video_ids[int(row["id"])] = _upsert(cursor, f"video:{row['id']}", row["title"], "video", root_ids["section:filmoteka"], "video", row["id"])

    cursor.execute("SELECT video_id, book_id, volume_id FROM media_video_books")
    for row in cursor.fetchall():
        video = video_ids.get(int(row["video_id"]))
        target = volume_ids.get(int(row["volume_id"])) if row["volume_id"] is not None else book_ids.get(int(row["book_id"]))
        if video and target:
            cursor.execute("""INSERT INTO access_resource_links (resource_id, linked_resource_id, relation_type)
                              VALUES (?, ?, 'book_context') ON CONFLICT DO NOTHING""", (video, target))

    cursor.execute("SELECT video_id, track_id FROM media_video_tracks")
    for row in cursor.fetchall():
        video, target = video_ids.get(int(row["video_id"])), track_ids.get(int(row["track_id"]))
        if video and target:
            cursor.execute("""INSERT INTO access_resource_links (resource_id, linked_resource_id, relation_type)
                              VALUES (?, ?, 'track_context') ON CONFLICT DO NOTHING""", (video, target))

    cursor.execute("SELECT video_id, character_id FROM media_video_characters")
    for row in cursor.fetchall():
        video, target = video_ids.get(int(row["video_id"])), character_ids.get(int(row["character_id"]))
        if video and target:
            cursor.execute("""INSERT INTO access_resource_links (resource_id, linked_resource_id, relation_type)
                              VALUES (?, ?, 'character_context') ON CONFLICT DO NOTHING""", (video, target))

    cursor.execute("""SELECT r.id, r.resource_key, r.label, r.resource_type, r.parent_resource_id,
                             r.source_type, r.source_id, r.is_active,
                             COALESCE(ar.access_mode, 'inherit') AS access_mode,
                             ar.locked_message,
                             ap.profile_key AS access_profile_key,
                             COALESCE((
                               SELECT array_agg(role.role_key ORDER BY role.role_key)
                               FROM access_rule_roles rr
                               JOIN app_roles role ON role.id = rr.role_id
                               WHERE rr.access_rule_id = ar.id
                             ), ARRAY[]::text[]) AS allowed_roles
                      FROM access_resources r
                      LEFT JOIN access_rules ar ON ar.resource_id = r.id
                      LEFT JOIN access_profiles ap ON ap.id = ar.access_profile_id
                      WHERE r.is_active = TRUE
                      ORDER BY r.resource_type, r.label, r.id""")
    rows = cursor.fetchall()
    by_id = {int(r["id"]): {"id": int(r["id"]), "key": r["resource_key"], "label": r["label"],
             "type": r["resource_type"], "source_type": r["source_type"], "source_id": r["source_id"],
             "access_mode": r["access_mode"], "locked_message": r["locked_message"] or "Tento obsah je momentálně uzamčen.",
             "access_profile_key": r["access_profile_key"], "allowed_roles": list(r["allowed_roles"] or []),
             "parent_key": None, "children": []} for r in rows}
    roots = []
    for r in rows:
        node = by_id[int(r["id"])]
        parent_id = int(r["parent_resource_id"]) if r["parent_resource_id"] is not None else None
        if parent_id in by_id:
            node["parent_key"] = by_id[parent_id]["key"]
            by_id[parent_id]["children"].append(node)
        elif node["key"] in root_ids:
            roots.append(node)
    return roots


def get_synced_access_catalog():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        tree = sync_access_catalog(cursor)
        connection.commit()
        return {"roots": tree, "synced": True}
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
