"""Safely migrate existing public audio/video objects to private Supabase Storage.

Default mode is a read-only dry run. To copy and update database references:
    python scripts_migrate_private_media.py --apply

Source objects are NEVER deleted. Each database reference is updated only after
an authenticated read-back confirms that the private copy exists.
"""
import argparse
import os
import sys
from pathlib import Path
from urllib.parse import quote, unquote

import requests
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))
load_dotenv(BACKEND_DIR / ".env")
from database.database import get_connection  # noqa: E402

PUBLIC_BUCKET = "ineveryunivers-media"
PRIVATE_BUCKET = "ineveryunivers-private-media"
TIMEOUT = (30, 600)


def credentials():
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SECRET_KEY", "")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

    if not base or not key or not service_role_key:
        raise RuntimeError(
            "Chybí SUPABASE_URL, SUPABASE_SECRET_KEY "
            "nebo SUPABASE_SERVICE_ROLE_KEY."
        )

    return base, key, service_role_key


def extract_path(value):
    value = str(value or "").strip()
    if not value or value.startswith("private://"):
        return None
    marker = f"/storage/v1/object/public/{PUBLIC_BUCKET}/"
    if marker in value:
        value = value.split(marker, 1)[1].split("?", 1)[0]
    elif value.startswith(("http://", "https://")):
        return None
    value = unquote(value).lstrip("/")
    # Only accept the expected media roots and reject traversal/control chars.
    if not value.startswith(("music/", "videos/")):
        return None
    if any(part in ("", ".", "..") for part in value.split("/")):
        return None
    if any(ord(ch) < 32 for ch in value):
        return None
    return value


def object_url(base, bucket, path, *, private=False):
    encoded_path = quote(path, safe="/")
    kind = "" if private else "/public"
    return f"{base}/storage/v1/object{kind}/{bucket}/{encoded_path}"



def copy_and_verify(session, base, key, service_role_key, path):
    source = object_url(base, PUBLIC_BUCKET, path)
    target = object_url(base, PRIVATE_BUCKET, path, private=True)
    headers = {
    "apikey": key,
    "Authorization": f"Bearer {service_role_key}",
}

    with session.get(source, timeout=TIMEOUT, stream=True) as response:
        if response.status_code != 200:
            raise RuntimeError(
                f"Zdrojový soubor {path} nelze načíst: HTTP "
                f"{response.status_code} – {response.text[:1000]}"
            )
        content_type = response.headers.get(
            "Content-Type", "application/octet-stream"
        )
        data = response.content

    uploaded = session.post(
        target,
        headers={
            **headers,
            "Content-Type": content_type,
            "x-upsert": "true",
        },
        data=data,
        timeout=TIMEOUT,
    )

    if uploaded.status_code not in (200, 201):
        raise RuntimeError(
            f"Nelze uložit soukromý objekt {path}: "
            f"HTTP {uploaded.status_code} – {uploaded.text[:1000]}"
        )

    check = session.get(
        target,
        headers={**headers, "Range": "bytes=0-0"},
        stream=True,
        timeout=TIMEOUT,
    )

    try:
        if check.status_code not in (200, 206):
            raise RuntimeError(
                f"Ověření soukromé kopie {path} selhalo: "
                f"HTTP {check.status_code} – {check.text[:1000]}"
            )

        first_byte = next(check.iter_content(chunk_size=1), b"")
        if data and not first_byte:
            raise RuntimeError(
                f"Soukromá kopie {path} je prázdná nebo nečitelná."
            )
    finally:
        check.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply", action="store_true",
        help="Provede kopírování a aktualizaci databáze. Bez tohoto přepínače pouze kontroluje.",
    )
    args = parser.parse_args()

    base, key, service_role_key = credentials()
    session = requests.Session()
    conn = get_connection()
    stats = {"audio_done": 0, "video_done": 0, "audio_skip": 0, "video_skip": 0, "errors": 0}
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT id, audio_url FROM music_tracks "
            "WHERE audio_url IS NOT NULL AND audio_url <> '' ORDER BY id"
        )
        audio_rows = cur.fetchall()
        cur.execute("SELECT id, storage_path FROM media_videos ORDER BY id")
        video_rows = cur.fetchall()

        mode = "OSTRÁ MIGRACE" if args.apply else "KONTROLNÍ REŽIM – BEZ ZÁPISU"
        print(f"\n{mode}")
        print(f"Skladby: {len(audio_rows)} | Videa: {len(video_rows)}")
        print(f"Cíl: soukromý bucket {PRIVATE_BUCKET}\n")

        for kind, rows, field, prefix in (
            ("audio", audio_rows, "audio_url", "music/"),
            ("video", video_rows, "storage_path", "videos/"),
        ):
            for row in rows:
                item_id = row["id"]
                original = row[field]
                path = extract_path(original)
                if not path:
                    stats[f"{kind}_skip"] += 1
                    print(f"PŘESKOČENO {kind} ID {item_id}: adresa není veřejná/rozpoznaná nebo už je private://")
                    continue
                if not path.startswith(prefix):
                    stats[f"{kind}_skip"] += 1
                    print(f"PŘESKOČENO {kind} ID {item_id}: neočekávaná cesta")
                    continue
                if not args.apply:
                    print(f"PŘIPRAVENO {kind} ID {item_id}: {path}")
                    continue
                try:
                    copy_and_verify(session, base, key, service_role_key, path)
                    marker = f"private://{path}"
                    if kind == "audio":
                        cur.execute(
                            "UPDATE music_tracks SET audio_url=? WHERE id=? AND audio_url=?",
                            (marker, item_id, original),
                        )
                    else:
                        cur.execute(
                            "UPDATE media_videos SET storage_path=?, public_url=? "
                            "WHERE id=? AND storage_path=?",
                            (marker, marker, item_id, original),
                        )
                    if cur.rowcount != 1:
                        conn.rollback()
                        raise RuntimeError("Databázový záznam se mezitím změnil; reference nebyla upravena.")
                    conn.commit()
                    stats[f"{kind}_done"] += 1
                    print(f"OK {kind} ID {item_id}: zkopírováno, ověřeno a databáze aktualizována.")
                except Exception as exc:
                    conn.rollback()
                    stats["errors"] += 1
                    print(f"CHYBA {kind} ID {item_id}: {exc}")

        print("\nSouhrn:")
        print(f"Audio: {stats['audio_done']} převedeno, {stats['audio_skip']} přeskočeno")
        print(f"Video: {stats['video_done']} převedeno, {stats['video_skip']} přeskočeno")
        print(f"Chyby: {stats['errors']}")
        print("Původní veřejné soubory nebyly mazány.")
        if not args.apply:
            print("\nNic nebylo změněno. Pro skutečné kopírování použijte až po kontrole: python scripts_migrate_private_media.py --apply")
    finally:
        session.close()
        conn.close()


if __name__ == "__main__":
    main()
