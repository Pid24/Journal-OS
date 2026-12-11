"""SQLite connection management, transaction safety, and schema initialization."""

from __future__ import annotations

import contextlib
import sqlite3
import sys
from pathlib import Path
from typing import Tuple

from backend.utils import strip_html

DEFAULT_BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = DEFAULT_BASE_DIR / "data"
DEFAULT_DB_PATH = DEFAULT_DATA_DIR / "journal_os.db"

BASE_DIR = DEFAULT_BASE_DIR
DATA_DIR = DEFAULT_DATA_DIR
DB_PATH = DEFAULT_DB_PATH


def resolve_db_paths() -> Tuple[Path, Path, Path]:
    """Resolve current (BASE_DIR, DATA_DIR, DB_PATH), honoring test monkeypatches."""
    base_dir = BASE_DIR
    data_dir = DATA_DIR
    db_path = DB_PATH

    db_mod = sys.modules.get("database")
    if db_mod is not None:
        m_base = getattr(db_mod, "BASE_DIR", DEFAULT_BASE_DIR)
        m_data = getattr(db_mod, "DATA_DIR", DEFAULT_DATA_DIR)
        m_db = getattr(db_mod, "DB_PATH", DEFAULT_DB_PATH)
        if m_base != DEFAULT_BASE_DIR and base_dir == DEFAULT_BASE_DIR:
            base_dir = m_base
        if m_data != DEFAULT_DATA_DIR and data_dir == DEFAULT_DATA_DIR:
            data_dir = m_data
        if m_db != DEFAULT_DB_PATH and db_path == DEFAULT_DB_PATH:
            db_path = m_db

    return Path(base_dir), Path(data_dir), Path(db_path)


def resolve_app_paths() -> Tuple[Path, Path, Path, Path, Path, Path]:
    """Resolve (BASE_DIR, DATA_DIR, DB_PATH, JOURNALS_DIR, MEDIA_DIR, TRASH_DIR)."""
    base_dir, data_dir, db_path = resolve_db_paths()
    journals_dir = data_dir / "journals"
    media_dir = data_dir / "media"
    trash_dir = data_dir / "trash"

    app_mod = sys.modules.get("app")
    if app_mod is not None:
        m_base = getattr(app_mod, "BASE_DIR", DEFAULT_BASE_DIR)
        m_data = getattr(app_mod, "DATA_DIR", DEFAULT_DATA_DIR)
        m_db = getattr(app_mod, "DB_PATH", DEFAULT_DB_PATH)
        m_j = getattr(app_mod, "JOURNALS_DIR", DEFAULT_DATA_DIR / "journals")
        m_m = getattr(app_mod, "MEDIA_DIR", DEFAULT_DATA_DIR / "media")
        m_t = getattr(app_mod, "TRASH_DIR", DEFAULT_DATA_DIR / "trash")
        if m_base != DEFAULT_BASE_DIR:
            base_dir = Path(m_base)
        if m_data != DEFAULT_DATA_DIR:
            data_dir = Path(m_data)
        if m_db != DEFAULT_DB_PATH:
            db_path = Path(m_db)
        if m_j != DEFAULT_DATA_DIR / "journals":
            journals_dir = Path(m_j)
        if m_m != DEFAULT_DATA_DIR / "media":
            media_dir = Path(m_m)
        if m_t != DEFAULT_DATA_DIR / "trash":
            trash_dir = Path(m_t)

    return base_dir, data_dir, db_path, journals_dir, media_dir, trash_dir


@contextlib.contextmanager
def get_db(write: bool = True):
    """Context manager for SQLite connection with explicit immediate write transactions."""
    _, data_dir, db_path = resolve_db_paths()
    data_dir.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(db_path), timeout=20.0, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA synchronous = NORMAL;")
    con.execute("PRAGMA foreign_keys = ON;")
    try:
        if write:
            con.execute("BEGIN IMMEDIATE;")
        yield con
        if write and con.in_transaction:
            con.execute("COMMIT;")
    except Exception:
        if con.in_transaction:
            con.execute("ROLLBACK;")
        raise
    finally:
        con.close()


def init_db() -> None:
    """Initialize database tables, WAL journal mode, indexes, and FTS5 triggers."""
    _, data_dir, db_path = resolve_db_paths()
    data_dir.mkdir(parents=True, exist_ok=True)
    wal_con = sqlite3.connect(str(db_path), timeout=20.0, isolation_level=None)
    try:
        wal_con.execute("PRAGMA journal_mode = WAL;")
    finally:
        wal_con.close()

    with get_db() as con:
        # 1. Journals Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS journals (
                date TEXT PRIMARY KEY,
                title TEXT DEFAULT '',
                location TEXT DEFAULT '',
                weather TEXT DEFAULT '',
                mood INTEGER DEFAULT 0,
                focus TEXT DEFAULT '',
                gratitude TEXT DEFAULT '[]',
                body TEXT DEFAULT '',
                plain_body TEXT DEFAULT '',
                reflection_good TEXT DEFAULT '',
                reflection_better TEXT DEFAULT '',
                tags TEXT DEFAULT '[]',
                images TEXT DEFAULT '[]',
                word_count INTEGER DEFAULT 0,
                updated_at TEXT,
                created_at TEXT
            );
        """)
        try:
            con.execute("ALTER TABLE journals ADD COLUMN plain_body TEXT DEFAULT '';")
        except Exception:
            pass

        # 2. Journals FTS5
        con.execute("""
            CREATE VIRTUAL TABLE IF NOT EXISTS journals_fts USING fts5(
                date UNINDEXED,
                title,
                focus,
                gratitude,
                plain_body,
                tags,
                reflection_good,
                reflection_better,
                tokenize = 'unicode61'
            );
        """)

        con.execute("DROP TRIGGER IF EXISTS journals_ai;")
        con.execute("""
            CREATE TRIGGER journals_ai AFTER INSERT ON journals BEGIN
                INSERT INTO journals_fts(
                    date, title, focus, gratitude, plain_body, tags, reflection_good, reflection_better
                ) VALUES (
                    new.date, new.title, new.focus, new.gratitude, new.plain_body,
                    new.tags, new.reflection_good, new.reflection_better
                );
            END;
        """)

        con.execute("DROP TRIGGER IF EXISTS journals_ad;")
        con.execute("""
            CREATE TRIGGER journals_ad AFTER DELETE ON journals BEGIN
                DELETE FROM journals_fts WHERE date = old.date;
            END;
        """)

        con.execute("DROP TRIGGER IF EXISTS journals_au;")
        con.execute("""
            CREATE TRIGGER journals_au AFTER UPDATE ON journals BEGIN
                DELETE FROM journals_fts WHERE date = old.date;
                INSERT INTO journals_fts(
                    date, title, focus, gratitude, plain_body, tags, reflection_good, reflection_better
                ) VALUES (
                    new.date, new.title, new.focus, new.gratitude, new.plain_body,
                    new.tags, new.reflection_good, new.reflection_better
                );
            END;
        """)

        # Backfill plain_body only when NULL
        rows_to_sync = con.execute("""
            SELECT date, body FROM journals
            WHERE plain_body IS NULL
        """).fetchall()
        for r in rows_to_sync:
            con.execute("UPDATE journals SET plain_body = ? WHERE date = ?", (strip_html(r["body"] or ""), r["date"]))
        if rows_to_sync:
            con.execute("DELETE FROM journals_fts;")
            con.execute("""
                INSERT INTO journals_fts(
                    date, title, focus, gratitude, plain_body, tags, reflection_good, reflection_better
                )
                SELECT date, title, focus, gratitude, plain_body, tags, reflection_good, reflection_better
                FROM journals;
            """)

        # 3. Ibadah Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS ibadah (
                date TEXT PRIMARY KEY,
                sholat_wajib TEXT DEFAULT '{}',
                sholat_sunnah TEXT DEFAULT '{}',
                updated_at TEXT
            );
        """)

        # 4. Tasks Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                text TEXT NOT NULL,
                priority TEXT DEFAULT 'P1',
                task_type TEXT DEFAULT 'once',
                completed INTEGER DEFAULT 0,
                completed_at TEXT,
                last_completed_period TEXT DEFAULT '',
                created_at TEXT,
                sort_order INTEGER DEFAULT 0
            );
        """)
        for alter_sql in (
            "ALTER TABLE tasks ADD COLUMN task_type TEXT DEFAULT 'once';",
            "ALTER TABLE tasks ADD COLUMN last_completed_period TEXT DEFAULT '';",
        ):
            try:
                con.execute(alter_sql)
            except Exception:
                pass

        # 5. Wishlist Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS wishlist (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT DEFAULT '',
                target_link TEXT DEFAULT '',
                cost TEXT DEFAULT '',
                image_url TEXT DEFAULT '',
                acquired INTEGER DEFAULT 0,
                acquired_at TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                created_at TEXT,
                sort_order INTEGER DEFAULT 0
            );
        """)
        for alter_sql in (
            "ALTER TABLE wishlist ADD COLUMN image_url TEXT DEFAULT '';",
            "ALTER TABLE wishlist ADD COLUMN acquired_at TEXT DEFAULT '';",
        ):
            try:
                con.execute(alter_sql)
            except Exception:
                pass

        # 6. Prayers Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS prayers (
                sholat_key TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT DEFAULT '',
                theme TEXT DEFAULT '',
                bacaan_sunnah TEXT DEFAULT '[]',
                pembuka_doa TEXT DEFAULT '',
                doa_khusus TEXT DEFAULT '',
                doa_penutup TEXT DEFAULT '',
                updated_at TEXT
            );
        """)

        # 7. Health Roadmap Document Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS health_roadmap (
                key TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT
            );
        """)

        # 8. Generic App Settings Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT
            );
        """)

        # 9. Comics Tracker Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS comics (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                type TEXT DEFAULT 'Manhwa',
                last_chapter INTEGER DEFAULT 1,
                status TEXT DEFAULT 'reading',
                url TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                sort_order INTEGER DEFAULT 0,
                updated_at TEXT,
                created_at TEXT
            );
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_comics_type ON comics(type);")
        con.execute("CREATE INDEX IF NOT EXISTS idx_comics_status ON comics(status);")

        # 10. PMO Relapse & Recovery Tracker Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS pmo_relapses (
                id TEXT PRIMARY KEY,
                relapse_at TEXT NOT NULL,
                trigger TEXT DEFAULT '',
                mood_before TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                streak_before_hours REAL DEFAULT 0,
                created_at TEXT NOT NULL
            );
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_pmo_relapse_at ON pmo_relapses(relapse_at);")

        # 11. Daily Comic Barter Upvote (BT) Logs Table
        con.execute("""
            CREATE TABLE IF NOT EXISTS comic_bt_logs (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                normalized_name TEXT NOT NULL,
                log_date TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)
        con.execute("CREATE INDEX IF NOT EXISTS idx_comic_bt_date ON comic_bt_logs(log_date);")
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_comic_bt_date_norm ON comic_bt_logs(log_date, normalized_name);")

    from backend.repositories.comics import seed_default_comics_if_empty
    from backend.repositories.health import seed_default_pmo_if_empty

    seed_default_comics_if_empty()
    seed_default_pmo_if_empty()
