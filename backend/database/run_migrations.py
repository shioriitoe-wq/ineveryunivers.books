"""Run ordered, repeat-safe PostgreSQL schema migrations."""
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).resolve().parents[1] / "migrations"


def run_migrations(connection):
    """Apply unrecorded migrations without assuming a tracker column name."""
    raw = connection._connection
    cursor = raw.cursor()
    try:
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS public.schema_migrations ("
            "migration_name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
            ")"
        )
        raw.commit()
        cursor.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='schema_migrations'"
        )
        columns = {row[0] if not isinstance(row, dict) else row["column_name"] for row in cursor.fetchall()}
        tracker_column = "migration_name" if "migration_name" in columns else "version" if "version" in columns else None
        if tracker_column is None:
            raise RuntimeError("Tabulka public.schema_migrations nemá sloupec migration_name ani version.")
        for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
            cursor.execute(
                f"SELECT 1 FROM public.schema_migrations WHERE {tracker_column} = %s",
                (path.name,),
            )
            if cursor.fetchone():
                continue
            sql = path.read_text(encoding="utf-8-sig")
            try:
                cursor.execute(sql)
                cursor.execute(
                    f"INSERT INTO public.schema_migrations ({tracker_column}) VALUES (%s)",
                    (path.name,),
                )
                raw.commit()
                print(f"Databázová migrace provedena: {path.name}")
            except Exception:
                raw.rollback()
                raise
    finally:
        cursor.close()
