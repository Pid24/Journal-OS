"""
database.py - SQLite Database Engine for Journaling OS
Embedded, zero-daemon, zero-configuration database with WAL mode and FTS5.
"""

from __future__ import annotations

import contextlib
import html as html_lib
import json
import re
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "journal_os.db"

try:
    WIB_TZ = ZoneInfo("Asia/Jakarta")
except Exception:
    WIB_TZ = timezone(timedelta(hours=7))

STRICT_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")


def wib_now() -> datetime:
    """Return timezone-aware current datetime in Asia/Jakarta (+07:00)."""
    return datetime.now(WIB_TZ)


def wib_today_str() -> str:
    """Return current YYYY-MM-DD date string in Asia/Jakarta."""
    return wib_now().strftime("%Y-%m-%d")


def validate_yyyy_mm_dd(date_str: Any, label: str = "Format tanggal") -> str:
    """Validate strict zero-padded YYYY-MM-DD calendar date."""
    s = str(date_str or "")
    if not STRICT_DATE_RE.match(s):
        raise ValueError(f"{label} harus berformat YYYY-MM-DD")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} tidak valid secara kalender") from exc
    return s


def _escape_like(value: str) -> str:
    """Escape SQLite LIKE wildcard characters using backslash escape."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


_SAFE_HTML_TAGS = {
    "p", "br", "b", "strong", "i", "em", "u", "s", "strike", "del",
    "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "pre", "code",
    "figure", "figcaption", "img", "div", "span", "a", "hr",
}
_SAFE_URL_RE = re.compile(r"^(?:/media/|https?://)", re.IGNORECASE)


def sanitize_journal_html(raw_html: str) -> str:
    """Remove executable tags, event handlers, and unsafe URLs from journal HTML."""
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "html.parser")
    for bad in soup.find_all(["script", "style", "iframe", "object", "embed", "svg", "math", "form", "input", "button", "textarea", "select", "meta", "link", "base"]):
        bad.decompose()

    for tag in list(soup.find_all(True)):
        if tag.name not in _SAFE_HTML_TAGS:
            tag.unwrap()
            continue
        cleaned_attrs: Dict[str, Any] = {}
        for attr, val in list(tag.attrs.items()):
            attr_low = attr.lower()
            if attr_low.startswith("on") or attr_low in ("srcdoc", "formaction"):
                continue
            if attr_low in ("href", "src"):
                sval = str(val or "").strip()
                if not _SAFE_URL_RE.match(sval):
                    continue
                cleaned_attrs[attr_low] = sval
            elif attr_low in ("class", "alt", "title", "target", "rel", "contenteditable"):
                cleaned_attrs[attr_low] = val
        if tag.name == "a":
            cleaned_attrs["rel"] = "noopener noreferrer"
            cleaned_attrs["target"] = "_blank"
        tag.attrs = cleaned_attrs

    return str(soup)


def strip_html(html_str: str) -> str:
    """Strip HTML tags (including script/style) and decode entities into clean plain text."""
    if not html_str:
        return ""
    clean = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html_str, flags=re.IGNORECASE | re.DOTALL)
    clean = re.sub(r"<[^>]+>", " ", clean)
    clean = html_lib.unescape(clean)
    clean = clean.replace("\xa0", " ")
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


@contextlib.contextmanager
def get_db(write: bool = True):
    """Context manager for SQLite connection with explicit immediate write transactions."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(DB_PATH), timeout=20.0, isolation_level=None)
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


def init_db():
    """Initialize database tables, WAL journal mode, indexes, and FTS5 triggers."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    wal_con = sqlite3.connect(str(DB_PATH), timeout=20.0, isolation_level=None)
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

        # 2. Journals FTS5 (Full-Text Search)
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

        # Triggers to keep journals_fts synchronized automatically (using stripped plain_body)
        con.execute("DROP TRIGGER IF EXISTS journals_ai;")
        con.execute("""
            CREATE TRIGGER journals_ai AFTER INSERT ON journals BEGIN
                INSERT INTO journals_fts(
                    date, title, focus, gratitude, plain_body, tags, reflection_good, reflection_better
                ) VALUES (
                    new.date,
                    new.title,
                    new.focus,
                    new.gratitude,
                    new.plain_body,
                    new.tags,
                    new.reflection_good,
                    new.reflection_better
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
                    new.date,
                    new.title,
                    new.focus,
                    new.gratitude,
                    new.plain_body,
                    new.tags,
                    new.reflection_good,
                    new.reflection_better
                );
            END;
        """)

        # Backfill plain_body only when NULL (do not wipe FTS on HTML-only image entries)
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
                completed INTEGER DEFAULT 0,
                completed_at TEXT,
                created_at TEXT,
                sort_order INTEGER DEFAULT 0
            );
        """)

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
        try:
            con.execute("ALTER TABLE wishlist ADD COLUMN image_url TEXT DEFAULT '';")
        except Exception:
            pass
        try:
            con.execute("ALTER TABLE wishlist ADD COLUMN acquired_at TEXT DEFAULT '';")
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

        # 11. Daily Comic Barter Upvote (BT) Logs Table (auto-purged on day rollover)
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

    # Seed default comics on init if table is empty
    seed_default_comics_if_empty()
    seed_default_pmo_if_empty()


# ===========================================================================
# JOURNALS REPOSITORY
# ===========================================================================

def _is_journal_meaningful(
    title: str,
    focus: str,
    plain_body: str,
    raw_body: str,
    gratitude: Any,
    refl_good: str,
    refl_better: str,
    tags: Any,
    images: Any,
    mood: Any,
) -> bool:
    """Return True if a journal row contains any user-authored field or inline media."""
    body_lower = (raw_body or "").lower()
    has_inline_media = "<img" in body_lower or "embed-card" in body_lower
    has_gratitude = isinstance(gratitude, list) and any(str(g or "").strip() for g in gratitude)
    has_tags = isinstance(tags, list) and any(str(t or "").strip() for t in tags)
    has_images = isinstance(images, list) and any(str(i or "").strip() for i in images)
    return bool(
        (title or "").strip()
        or (focus or "").strip()
        or (plain_body or "").strip()
        or has_inline_media
        or has_gratitude
        or (refl_good or "").strip()
        or (refl_better or "").strip()
        or has_tags
        or has_images
        or int(mood or 0)
    )


def _safe_json_list(raw: Any) -> List[Any]:
    """Decode JSON array safely, always returning a list."""
    if isinstance(raw, list):
        return raw
    try:
        parsed = json.loads(raw or "[]")
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def list_journals_db() -> List[Dict[str, Any]]:
    """Return all non-empty journal entries sorted by date descending."""
    results = []
    with get_db(write=False) as con:
        rows = con.execute("""
            SELECT date, title, focus, mood, tags, images, body, gratitude, reflection_good, reflection_better
            FROM journals
            ORDER BY date DESC
        """).fetchall()

        for r in rows:
            raw_body = r["body"] or ""
            plain_body = strip_html(raw_body)
            title = (r["title"] or "").strip()
            focus = (r["focus"] or "").strip()
            mood = r["mood"] or 0
            refl_good = (r["reflection_good"] or "").strip()
            refl_better = (r["reflection_better"] or "").strip()
            gratitude = _safe_json_list(r["gratitude"])
            tags = _safe_json_list(r["tags"])
            images = _safe_json_list(r["images"])

            if not _is_journal_meaningful(
                title, focus, plain_body, raw_body, gratitude,
                refl_good, refl_better, tags, images, mood,
            ):
                continue

            results.append(_journal_row_to_summary(r, plain_body=plain_body, tags=tags, images=images))
    return results


def get_journal_db(date: str) -> Optional[Dict[str, Any]]:
    """Retrieve a single journal entry by date."""
    with get_db(write=False) as con:
        row = con.execute("SELECT * FROM journals WHERE date = ?", (date,)).fetchone()
        if not row:
            return None

        body = row["body"] or ""
        plain = strip_html(body)
        word_count = len(plain.split()) if plain else 0

        gratitude = _safe_json_list(row["gratitude"])
        while len(gratitude) < 3:
            gratitude.append("")
        tags = _safe_json_list(row["tags"])
        images = _safe_json_list(row["images"])

        return {
            "date": row["date"],
            "title": row["title"] or "",
            "location": row["location"] or "",
            "weather": row["weather"] or "",
            "word_count": word_count,
            "updated_at": row["updated_at"] or "",
            "mood": row["mood"] or 0,
            "focus": row["focus"] or "",
            "gratitude": gratitude,
            "reflection_good": row["reflection_good"] or "",
            "reflection_better": row["reflection_better"] or "",
            "tags": tags,
            "images": images,
            "body": body,
        }


def _journal_row_to_summary(
    r: sqlite3.Row,
    plain_body: Optional[str] = None,
    tags: Optional[List[Any]] = None,
    images: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """Convert a journal query row into a list/search summary dictionary."""
    if plain_body is None:
        plain_body = strip_html(r["body"] or "")
    if tags is None:
        tags = _safe_json_list(r["tags"])
    if images is None:
        images = _safe_json_list(r["images"])

    return {
        "date": r["date"],
        "title": r["title"] or r["focus"] or r["date"],
        "snippet": plain_body[:120] or r["focus"] or "",
        "mood": r["mood"] or 0,
        "focus": r["focus"] or "",
        "tags": tags,
        "images": images,
    }


def save_journal_db(date: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Insert or update a sanitized journal entry. If completely blank, delete it."""
    validate_yyyy_mm_dd(date, "Tanggal jurnal")
    title = str(payload.get("title") or "").strip()
    focus = str(payload.get("focus") or "").strip()
    location = str(payload.get("location") or "").strip()
    weather = str(payload.get("weather") or "").strip()
    try:
        mood = max(0, min(5, int(payload.get("mood") or 0)))
    except (TypeError, ValueError):
        mood = 0

    body = sanitize_journal_html(str(payload.get("body") or ""))
    plain = strip_html(body)
    refl_good = str(payload.get("reflection_good") or "").strip()
    refl_better = str(payload.get("reflection_better") or "").strip()

    raw_grat = payload.get("gratitude") or []
    if not isinstance(raw_grat, list):
        raw_grat = []
    gratitude = [str(g or "").strip() for g in raw_grat]
    while len(gratitude) < 3:
        gratitude.append("")

    raw_tags = payload.get("tags") or []
    tags = [str(t).strip() for t in raw_tags if str(t or "").strip()] if isinstance(raw_tags, list) else []
    raw_imgs = payload.get("images") or []
    images = [
        str(im).strip()
        for im in raw_imgs
        if isinstance(im, str) and _SAFE_URL_RE.match(im.strip())
    ] if isinstance(raw_imgs, list) else []

    if not _is_journal_meaningful(
        title, focus, plain, body, gratitude, refl_good, refl_better, tags, images, mood
    ):
        delete_journal_db(date)
        return {"saved": False, "message": "Ignored empty journal"}

    now_dt = wib_now()
    now_time = now_dt.strftime("%H:%M:%S")
    now_iso = now_dt.isoformat()
    word_count = len(plain.split()) if plain else 0

    with get_db() as con:
        con.execute("""
            INSERT INTO journals (
                date, title, location, weather, mood, focus,
                gratitude, body, plain_body, reflection_good, reflection_better,
                tags, images, word_count, updated_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(date) DO UPDATE SET
                title = excluded.title,
                location = excluded.location,
                weather = excluded.weather,
                mood = excluded.mood,
                focus = excluded.focus,
                gratitude = excluded.gratitude,
                body = excluded.body,
                plain_body = excluded.plain_body,
                reflection_good = excluded.reflection_good,
                reflection_better = excluded.reflection_better,
                tags = excluded.tags,
                images = excluded.images,
                word_count = excluded.word_count,
                updated_at = excluded.updated_at;
        """, (
            date,
            title,
            location,
            weather,
            mood,
            focus,
            json.dumps(gratitude, ensure_ascii=False),
            body,
            plain,
            refl_good,
            refl_better,
            json.dumps(tags, ensure_ascii=False),
            json.dumps(images, ensure_ascii=False),
            word_count,
            now_time,
            now_iso
        ))

    return {"saved": True, "updated_at": now_time, "body": body}


def delete_journal_db(date: str) -> bool:
    """Delete journal entry from SQLite."""
    with get_db() as con:
        cur = con.execute("DELETE FROM journals WHERE date = ?", (date,))
        return cur.rowcount > 0


def search_journals_db(query_str: str) -> List[Dict[str, Any]]:
    """Full-text search using FTS5 primarily, with LIKE fallback for partial/date substrings."""
    q = query_str.strip()
    if not q:
        return []

    results: List[Dict[str, Any]] = []
    seen_dates = set()
    fts_failed = False

    with get_db() as con:
        clean_q = re.sub(r'[^\w\s]', ' ', q).strip()
        tokens = [f'"{tok}"*' for tok in clean_q.split() if tok]
        if tokens:
            match_expression = " AND ".join(tokens)
            try:
                rows = con.execute("""
                    SELECT j.date, j.title, j.focus, j.mood, j.tags, j.images, j.body
                    FROM journals j
                    JOIN journals_fts fts ON fts.date = j.date
                    WHERE journals_fts MATCH ?
                    ORDER BY rank, j.date DESC
                """, (match_expression,)).fetchall()

                for r in rows:
                    seen_dates.add(r["date"])
                    results.append(_journal_row_to_summary(r))
            except Exception:
                fts_failed = True

        # Run LIKE fallback only when FTS didn't yield results, failed, or query looks like a date/punctuation substring
        needs_like = fts_failed or not results or any(ch in q for ch in ("-", "/", "#", "@", "."))
        if needs_like:
            like_pattern = f"%{_escape_like(q.lower())}%"
            like_rows = con.execute("""
                SELECT date, title, focus, mood, gratitude, reflection_good, reflection_better, tags, images, body
                FROM journals
                WHERE (
                    lower(date) LIKE ? ESCAPE '\\' OR
                    lower(title) LIKE ? ESCAPE '\\' OR
                    lower(focus) LIKE ? ESCAPE '\\' OR
                    lower(plain_body) LIKE ? ESCAPE '\\' OR
                    lower(tags) LIKE ? ESCAPE '\\' OR
                    lower(gratitude) LIKE ? ESCAPE '\\' OR
                    lower(reflection_good) LIKE ? ESCAPE '\\' OR
                    lower(reflection_better) LIKE ? ESCAPE '\\'
                )
                ORDER BY date DESC
            """, (like_pattern,) * 8).fetchall()

            for r in like_rows:
                if r["date"] in seen_dates:
                    continue
                plain_body = strip_html(r["body"] or "")
                grat = _safe_json_list(r["gratitude"])
                tags = _safe_json_list(r["tags"])
                imgs = _safe_json_list(r["images"])
                if not _is_journal_meaningful(
                    r["title"] or "", r["focus"] or "", plain_body, r["body"] or "",
                    grat, r["reflection_good"] or "", r["reflection_better"] or "",
                    tags, imgs, r["mood"] or 0,
                ):
                    continue
                seen_dates.add(r["date"])
                results.append(_journal_row_to_summary(r, plain_body=plain_body, tags=tags, images=imgs))

    return results


def get_on_this_day_db(month: str, day: str, current_year: int) -> List[Dict[str, Any]]:
    """Fetch journal entries on month/day strictly from prior years."""
    m_str = str(month).strip().zfill(2)
    d_str = str(day).strip().zfill(2)
    if not (m_str.isdigit() and 1 <= int(m_str) <= 12 and d_str.isdigit() and 1 <= int(d_str) <= 31):
        raise ValueError("Parameter bulan/tanggal tidak valid")
    results = []

    with get_db(write=False) as con:
        rows = con.execute("""
            SELECT date, title, focus, mood, gratitude, reflection_good, reflection_better, tags, images, body
            FROM journals
            WHERE strftime('%m', date) = ?
              AND strftime('%d', date) = ?
              AND cast(strftime('%Y', date) as integer) < ?
            ORDER BY date DESC
        """, (m_str, d_str, current_year)).fetchall()

        for r in rows:
            raw_body = r["body"] or ""
            plain_body = strip_html(raw_body)
            title = (r["title"] or "").strip()
            focus = (r["focus"] or "").strip()
            grat = _safe_json_list(r["gratitude"])
            tags = _safe_json_list(r["tags"])
            imgs = _safe_json_list(r["images"])
            if not _is_journal_meaningful(
                title, focus, plain_body, raw_body, grat,
                r["reflection_good"] or "", r["reflection_better"] or "",
                tags, imgs, r["mood"] or 0,
            ):
                continue

            results.append({
                "date": r["date"],
                "title": title or focus or r["date"],
                "snippet": plain_body[:100] or focus or (r["reflection_good"] or "")[:100],
            })

    return results


# ===========================================================================
# IBADAH REPOSITORY
# ===========================================================================

DEFAULT_IBADAH = {
    "sholat_wajib": {
        "subuh": False,
        "dzuhur": False,
        "ashar": False,
        "maghrib": False,
        "isya": False,
    },
    "sholat_sunnah": {
        "tahajud": False,
        "taubat": False,
        "hajat": False,
        "dhuha": False,
        "jumat": False,
    },
}

def get_ibadah_db(date: str) -> Dict[str, Any]:
    """Retrieve ibadah record for a date with normalized wajib and sunnah keys."""
    with get_db(write=False) as con:
        row = con.execute("SELECT sholat_wajib, sholat_sunnah FROM ibadah WHERE date = ?", (date,)).fetchone()
        wajib = dict(DEFAULT_IBADAH["sholat_wajib"])
        sunnah = dict(DEFAULT_IBADAH["sholat_sunnah"])
        if row:
            try:
                loaded_w = json.loads(row["sholat_wajib"] or "{}")
                if isinstance(loaded_w, dict):
                    for k, v in loaded_w.items():
                        wajib[str(k)] = bool(v)
            except Exception:
                pass
            try:
                loaded_s = json.loads(row["sholat_sunnah"] or "{}")
                if isinstance(loaded_s, dict):
                    for k, v in loaded_s.items():
                        sunnah[str(k)] = bool(v)
            except Exception:
                pass

        if sunnah.get("jumat"):
            wajib["dzuhur"] = True

        return {"sholat_wajib": wajib, "sholat_sunnah": sunnah}


def save_ibadah_db(date: str, payload: Dict[str, Any]) -> None:
    """Save validated ibadah record for a date."""
    if not isinstance(payload, dict):
        raise ValueError("Payload ibadah harus berupa objek JSON")
    raw_wajib = payload.get("sholat_wajib") if payload.get("sholat_wajib") is not None else {}
    raw_sunnah = payload.get("sholat_sunnah") if payload.get("sholat_sunnah") is not None else {}
    if not isinstance(raw_wajib, dict) or not isinstance(raw_sunnah, dict):
        raise ValueError("sholat_wajib dan sholat_sunnah harus berupa objek")

    wajib = dict(DEFAULT_IBADAH["sholat_wajib"])
    for k, v in raw_wajib.items():
        wajib[str(k)] = bool(v)
    sunnah = dict(DEFAULT_IBADAH["sholat_sunnah"])
    for k, v in raw_sunnah.items():
        sunnah[str(k)] = bool(v)

    if sunnah.get("jumat"):
        wajib["dzuhur"] = True

    now_iso = wib_now().isoformat()
    with get_db() as con:
        con.execute("""
            INSERT INTO ibadah (date, sholat_wajib, sholat_sunnah, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(date) DO UPDATE SET
                sholat_wajib = excluded.sholat_wajib,
                sholat_sunnah = excluded.sholat_sunnah,
                updated_at = excluded.updated_at;
        """, (
            date,
            json.dumps(wajib, ensure_ascii=False),
            json.dumps(sunnah, ensure_ascii=False),
            now_iso
        ))


# ===========================================================================
# TASKS REPOSITORY
# ===========================================================================

def get_tasks_db() -> List[Dict[str, Any]]:
    """Retrieve all tasks sorted by priority and sort_order."""
    with get_db() as con:
        rows = con.execute("""
            SELECT id, text, priority, completed, completed_at, created_at, sort_order
            FROM tasks
            ORDER BY sort_order ASC, created_at ASC
        """).fetchall()

        return [
            {
                "id": r["id"],
                "text": r["text"],
                "priority": r["priority"] or "P1",
                "completed": bool(r["completed"]),
                "completed_at": r["completed_at"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]


def save_tasks_db(tasks_list: List[Dict[str, Any]]) -> None:
    """Replace all tasks atomically with the validated updated list."""
    if not isinstance(tasks_list, list):
        raise ValueError("tasks_list must be a list")
    now_iso = wib_now().isoformat()
    seen_ids = set()
    rows = []
    for idx, t in enumerate(tasks_list):
        if not isinstance(t, dict):
            raise ValueError("Setiap item tugas harus berupa objek")
        tid = str(t.get("id") or "").strip() or f"task_{idx}_{uuid.uuid4().hex[:8]}"
        if tid in seen_ids:
            tid = f"{tid}_{uuid.uuid4().hex[:4]}"
        seen_ids.add(tid)
        prio = str(t.get("priority") or "P1").strip() or "P1"
        if prio not in ("P0", "P1", "P2"):
            prio = "P1"
        comp_at = t.get("completed_at")
        rows.append((
            tid,
            str(t.get("text") or "").strip(),
            prio,
            1 if t.get("completed") else 0,
            str(comp_at) if comp_at else None,
            str(t.get("created_at") or now_iso),
            idx,
        ))
    with get_db() as con:
        con.execute("DELETE FROM tasks;")
        con.executemany("""
            INSERT INTO tasks (id, text, priority, completed, completed_at, created_at, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, rows)


# ===========================================================================
# WISHLIST REPOSITORY
# ===========================================================================

def get_wishlist_db() -> List[Dict[str, Any]]:
    """Retrieve all wishlist items."""
    with get_db() as con:
        rows = con.execute("""
            SELECT id, name, category, target_link, cost, image_url, acquired, acquired_at, notes, created_at, sort_order
            FROM wishlist
            ORDER BY acquired ASC, sort_order ASC, created_at DESC
        """).fetchall()

        return [
            {
                "id": r["id"],
                "name": r["name"],
                "category": r["category"] or "",
                "target_link": r["target_link"] or "",
                "cost": r["cost"] or "",
                "image_url": r["image_url"] or "",
                "acquired": bool(r["acquired"]),
                "acquired_at": r["acquired_at"] or "",
                "notes": r["notes"] or "",
                "created_at": r["created_at"],
            }
            for r in rows
        ]


def save_wishlist_db(wishlist_list: List[Dict[str, Any]]) -> None:
    """Replace all wishlist items atomically with validation."""
    if not isinstance(wishlist_list, list):
        raise ValueError("wishlist_list must be a list")
    now_iso = wib_now().isoformat()
    seen_ids = set()
    rows = []
    for idx, w in enumerate(wishlist_list):
        if not isinstance(w, dict):
            raise ValueError("Setiap item wishlist harus berupa objek")
        wid = str(w.get("id") or "").strip() or f"wish_{idx}_{uuid.uuid4().hex[:8]}"
        if wid in seen_ids:
            wid = f"{wid}_{uuid.uuid4().hex[:4]}"
        seen_ids.add(wid)
        rows.append((
            wid,
            str(w.get("name") or "").strip(),
            str(w.get("category") or "").strip(),
            str(w.get("target_link") or "").strip(),
            str(w.get("cost") or "").strip(),
            str(w.get("image_url") or "").strip(),
            1 if w.get("acquired") else 0,
            str(w.get("acquired_at") or ""),
            str(w.get("notes") or "").strip(),
            str(w.get("created_at") or now_iso),
            idx,
        ))
    with get_db() as con:
        con.execute("DELETE FROM wishlist;")
        con.executemany("""
            INSERT INTO wishlist (id, name, category, target_link, cost, image_url, acquired, acquired_at, notes, created_at, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, rows)


# ===========================================================================
# PRAYERS REPOSITORY
# ===========================================================================

def _dump_val(val: Any) -> str:
    """Serialize dict or list to JSON string, or return string."""
    if val is None:
        return ""
    if isinstance(val, (dict, list)):
        return json.dumps(val, ensure_ascii=False)
    return str(val)


def _load_val(val: Any) -> Any:
    """Deserialize JSON string if applicable, or return string."""
    if not val:
        return ""
    if isinstance(val, (dict, list)):
        return val
    s = str(val).strip()
    if (s.startswith("{") and s.endswith("}")) or (s.startswith("[") and s.endswith("]")):
        try:
            return json.loads(s)
        except Exception:
            return s
    return s


def get_prayers_db() -> Dict[str, Any]:
    """Retrieve all prayer guides as a dictionary keyed by sholat_key."""
    with get_db(write=False) as con:
        rows = con.execute("""
            SELECT sholat_key, name, icon, theme, bacaan_sunnah, pembuka_doa, doa_khusus, doa_penutup
            FROM prayers
        """).fetchall()

        result = {}
        for r in rows:
            bacaan = _safe_json_list(r["bacaan_sunnah"])
            result[r["sholat_key"]] = {
                "name": r["name"] or r["sholat_key"],
                "icon": r["icon"] or "",
                "theme": r["theme"] or "",
                "bacaan_sunnah": bacaan,
                "pembuka_doa": _load_val(r["pembuka_doa"]),
                "doa_khusus": _load_val(r["doa_khusus"]),
                "doa_penutup": _load_val(r["doa_penutup"]),
            }
        return result


def save_prayers_db(prayers_dict: Dict[str, Any]) -> None:
    """Save or update full prayers collection with type validation."""
    if not isinstance(prayers_dict, dict):
        raise ValueError("Payload prayers harus berupa objek")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        for key, p in prayers_dict.items():
            if not isinstance(p, dict):
                raise ValueError(f"Item doa '{key}' harus berupa objek")
            bacaan = p.get("bacaan_sunnah") if isinstance(p.get("bacaan_sunnah"), list) else []
            con.execute("""
                INSERT INTO prayers (
                    sholat_key, name, icon, theme, bacaan_sunnah, pembuka_doa, doa_khusus, doa_penutup, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sholat_key) DO UPDATE SET
                    name = excluded.name,
                    icon = excluded.icon,
                    theme = excluded.theme,
                    bacaan_sunnah = excluded.bacaan_sunnah,
                    pembuka_doa = excluded.pembuka_doa,
                    doa_khusus = excluded.doa_khusus,
                    doa_penutup = excluded.doa_penutup,
                    updated_at = excluded.updated_at;
            """, (
                str(key),
                str(p.get("name") or str(key).capitalize()),
                str(p.get("icon") or "🕌"),
                str(p.get("theme") or ""),
                json.dumps(bacaan, ensure_ascii=False),
                _dump_val(p.get("pembuka_doa")),
                _dump_val(p.get("doa_khusus")),
                _dump_val(p.get("doa_penutup")),
                now_iso
            ))


def update_prayer_single_db(sholat_key: str, payload: Dict[str, Any]) -> None:
    """Update custom prayer or sunnah reading for a single sholat."""
    if not isinstance(payload, dict):
        raise ValueError("Payload doa harus berupa objek")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        existing = con.execute("SELECT * FROM prayers WHERE sholat_key = ?", (sholat_key,)).fetchone()
        if existing:
            new_name = str(payload.get("name") or existing["name"] or sholat_key.capitalize()) if "name" in payload else existing["name"]
            new_icon = str(payload.get("icon") or existing["icon"] or "🕌") if "icon" in payload else existing["icon"]
            new_doa = _dump_val(payload.get("doa_khusus")) if "doa_khusus" in payload else existing["doa_khusus"]
            if "bacaan_sunnah" in payload:
                raw_bac = payload.get("bacaan_sunnah")
                new_bacaan = json.dumps(raw_bac if isinstance(raw_bac, list) else [], ensure_ascii=False)
            else:
                new_bacaan = existing["bacaan_sunnah"]
            new_pembuka = _dump_val(payload.get("pembuka_doa")) if "pembuka_doa" in payload else existing["pembuka_doa"]
            new_penutup = _dump_val(payload.get("doa_penutup")) if "doa_penutup" in payload else existing["doa_penutup"]
            new_theme = str(payload.get("theme") or "") if "theme" in payload else existing["theme"]

            con.execute("""
                UPDATE prayers SET
                    name = ?,
                    icon = ?,
                    doa_khusus = ?,
                    bacaan_sunnah = ?,
                    pembuka_doa = ?,
                    doa_penutup = ?,
                    theme = ?,
                    updated_at = ?
                WHERE sholat_key = ?;
            """, (new_name, new_icon, new_doa, new_bacaan, new_pembuka, new_penutup, new_theme, now_iso, sholat_key))
        else:
            raw_bac = payload.get("bacaan_sunnah")
            con.execute("""
                INSERT INTO prayers (
                    sholat_key, name, icon, theme, bacaan_sunnah, pembuka_doa, doa_khusus, doa_penutup, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                sholat_key,
                str(payload.get("name") or sholat_key.capitalize()),
                str(payload.get("icon") or "🕌"),
                str(payload.get("theme") or ""),
                json.dumps(raw_bac if isinstance(raw_bac, list) else [], ensure_ascii=False),
                _dump_val(payload.get("pembuka_doa")),
                _dump_val(payload.get("doa_khusus")),
                _dump_val(payload.get("doa_penutup")),
                now_iso
            ))


# ===========================================================================
# HEALTH ROADMAP REPOSITORY
# ===========================================================================

def get_health_roadmap_db() -> Dict[str, Any]:
    """Retrieve full health roadmap document."""
    with get_db(write=False) as con:
        row = con.execute("SELECT data FROM health_roadmap WHERE key = 'main'").fetchone()
        if not row:
            return {}
        try:
            parsed = json.loads(row["data"] or "{}")
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}


def save_health_roadmap_db(data: Dict[str, Any]) -> None:
    """Save validated full health roadmap document."""
    if not isinstance(data, dict):
        raise ValueError("Payload health roadmap harus berupa objek")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        con.execute("""
            INSERT INTO health_roadmap (key, data, updated_at)
            VALUES ('main', ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                data = excluded.data,
                updated_at = excluded.updated_at;
        """, (json.dumps(data, ensure_ascii=False, allow_nan=False), now_iso))


def toggle_health_item_db(item_id: str) -> bool:
    """Toggle completion status of an action item inside health roadmap."""
    with get_db() as con:
        row = con.execute("SELECT data FROM health_roadmap WHERE key = 'main'").fetchone()
        if not row:
            return False
        try:
            data = json.loads(row["data"] or "{}")
        except Exception:
            return False
        if not isinstance(data, dict):
            return False

        phases = data.get("phases")
        if not isinstance(phases, list):
            return False

        found = False
        for phase in phases:
            if not isinstance(phase, dict):
                continue
            items = phase.get("action_items")
            if not isinstance(items, list):
                continue
            for item in items:
                if isinstance(item, dict) and item.get("id") == item_id:
                    item["done"] = not item.get("done", False)
                    found = True
                    break
            if found:
                break

        if found:
            now_iso = wib_now().isoformat()
            con.execute("UPDATE health_roadmap SET data = ?, updated_at = ? WHERE key = 'main'", (
                json.dumps(data, ensure_ascii=False, allow_nan=False),
                now_iso
            ))
            return True
    return False


def update_health_weight_db(current_weight: float) -> Dict[str, Any]:
    """Update the user's current weight inside the health roadmap document."""
    with get_db() as con:
        row = con.execute("SELECT data FROM health_roadmap WHERE key = 'main'").fetchone()
        data: Dict[str, Any] = {}
        if row:
            try:
                loaded = json.loads(row["data"] or "{}")
                if isinstance(loaded, dict):
                    data = loaded
            except Exception:
                data = {}
        val = int(current_weight) if float(current_weight).is_integer() else round(float(current_weight), 1)
        data["current_weight"] = val
        now_iso = wib_now().isoformat()
        con.execute("""
            INSERT INTO health_roadmap (key, data, updated_at)
            VALUES ('main', ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                data = excluded.data,
                updated_at = excluded.updated_at;
        """, (json.dumps(data, ensure_ascii=False, allow_nan=False), now_iso))
        return data


# ===========================================================================
# COMICS REPOSITORY
# ===========================================================================

INITIAL_COMICS = [
    # MANHWA (51)
    {"title": "A Mercenary’s Rebirth Among Nobles", "type": "Manhwa", "last_chapter": 57},
    {"title": "A Painter Who Draws Dungeons", "type": "Manhwa", "last_chapter": 26},
    {"title": "Bad Born Blood", "type": "Manhwa", "last_chapter": 79},
    {"title": "Barbarian’s Adventure In A Fantasy World", "type": "Manhwa", "last_chapter": 74},
    {"title": "Became The Patron Of Villains", "type": "Manhwa", "last_chapter": 62},
    {"title": "Chronicles Of The Demon Faction", "type": "Manhwa", "last_chapter": 196},
    {"title": "Chronicles Of The Lazy Sovereign", "type": "Manhwa", "last_chapter": 64},
    {"title": "Divine Beast Kindergarten", "type": "Manhwa", "last_chapter": 88},
    {"title": "Damn Reincarnation 2", "type": "Manhwa", "last_chapter": 1},
    {"title": "Dungeon Odyssey", "type": "Manhwa", "last_chapter": 174},
    {"title": "Eleceed", "type": "Manhwa", "last_chapter": 425},
    {"title": "Feasting Lord in Another World", "type": "Manhwa", "last_chapter": 28},
    {"title": "Genius Blacksmith’s Game", "type": "Manhwa", "last_chapter": 74},
    {"title": "Goblin Inc", "type": "Manhwa", "last_chapter": 15},
    {"title": "Heavenly Demon Cultivation Simulation", "type": "Manhwa", "last_chapter": 204},
    {"title": "Helmut: The Forsaken Child", "type": "Manhwa", "last_chapter": 122},
    {"title": "Hiding a Logistics Center in the Apocalypse", "type": "Manhwa", "last_chapter": 97},
    {"title": "How To Live As The Vampire Lord", "type": "Manhwa", "last_chapter": 67},
    {"title": "Hunter World’s Gardener", "type": "Manhwa", "last_chapter": 105},
    {"title": "I Became The Tyrant Of A Defense Game", "type": "Manhwa", "last_chapter": 195},
    {"title": "I Married The Dragon I Killed", "type": "Manhwa", "last_chapter": 20},
    {"title": "I Start With 13 Hidden Traits", "type": "Manhwa", "last_chapter": 53},
    {"title": "I’m Being Misunderstood as a Soccer Genius", "type": "Manhwa", "last_chapter": 100},
    {"title": "Murim Login", "type": "Manhwa", "last_chapter": 253},
    {"title": "My Exclusive Tower Guide", "type": "Manhwa", "last_chapter": 145},
    {"title": "My Lucky Encounter From the Game Turned Into Reality", "type": "Manhwa", "last_chapter": 102},
    {"title": "Ode Of The Brave", "type": "Manhwa", "last_chapter": 16},
    {"title": "Return Of The Mount Hua Sect", "type": "Manhwa", "last_chapter": 181},
    {"title": "Regressor Of The Fallen Family", "type": "Manhwa", "last_chapter": 160},
    {"title": "Resurrection Boy", "type": "Manhwa", "last_chapter": 46},
    {"title": "Sandmancer Of The Scorched Desert", "type": "Manhwa", "last_chapter": 28},
    {"title": "Shamoneyism", "type": "Manhwa", "last_chapter": 69},
    {"title": "Solo Farming In The Tower", "type": "Manhwa", "last_chapter": 151},
    {"title": "Solo Leveling : Ragnarok", "type": "Manhwa", "last_chapter": 71},
    {"title": "Solo Swordmaster", "type": "Manhwa", "last_chapter": 22},
    {"title": "Survival Supremacy", "type": "Manhwa", "last_chapter": 19},
    {"title": "Sword Devouring Swordmaster", "type": "Manhwa", "last_chapter": 55},
    {"title": "Sword God's Livestream", "type": "Manhwa", "last_chapter": 44},
    {"title": "Ticket Hero", "type": "Manhwa", "last_chapter": 208},
    {"title": "The Demon King Overrun By Heroes", "type": "Manhwa", "last_chapter": 56},
    {"title": "The Genius Midfielder's Pass Is Special", "type": "Manhwa", "last_chapter": 79},
    {"title": "The Lord Who Levels Up By Devouring", "type": "Manhwa", "last_chapter": 30},
    {"title": "The Martial God Who Regressed To Level 2", "type": "Manhwa", "last_chapter": 131},
    {"title": "The Rebirth of the Hero’s Party’s Archmage", "type": "Manhwa", "last_chapter": 160},
    {"title": "The Regressed Mercenary’s Machinations", "type": "Manhwa", "last_chapter": 108},
    {"title": "The Tutorial Is Too Hard", "type": "Manhwa", "last_chapter": 138},
    {"title": "The Ultimate Shut-In", "type": "Manhwa", "last_chapter": 104},
    {"title": "The Unbeatable Dungeon’s Lazy Boss Monster", "type": "Manhwa", "last_chapter": 150},
    {"title": "The Wandering Knight’s Survival Manual", "type": "Manhwa", "last_chapter": 68},
    {"title": "Unrivaled Spear Demon", "type": "Manhwa", "last_chapter": 58},
    {"title": "World Extinction War", "type": "Manhwa", "last_chapter": 18},
    # MANHUA (4)
    {"title": "Evolution Begins With A Big Tree", "type": "Manhua", "last_chapter": 537},
    {"title": "From Goblin To Goblin God", "type": "Manhua", "last_chapter": 129},
    {"title": "God-level Assassin, I’m the Shadow", "type": "Manhua", "last_chapter": 151},
    {"title": "Leveling In The Future", "type": "Manhua", "last_chapter": 364},
    # MANGA (1)
    {"title": "My Gift LVL 9999 Unlimited Gacha", "type": "Manga", "last_chapter": 217},
]


def seed_default_comics_if_empty() -> None:
    """Populate starter 56 comics into SQLite only on first initialization."""
    now_iso = wib_now().isoformat()
    with get_db() as con:
        seeded = con.execute("SELECT value FROM app_settings WHERE key = 'comics_seeded'").fetchone()
        if seeded:
            return
        count = con.execute("SELECT COUNT(*) as c FROM comics").fetchone()["c"]
        if count == 0:
            for idx, c in enumerate(INITIAL_COMICS):
                safe_slug = re.sub(r'[^a-zA-Z0-9]', '_', c["title"].lower()).strip('_')[:30]
                cid = f"comic_{safe_slug}_{idx+1}"
                con.execute("""
                    INSERT INTO comics (
                        id, title, type, last_chapter, status, url, notes, sort_order, updated_at, created_at
                    ) VALUES (?, ?, ?, ?, 'reading', '', '', ?, ?, ?)
                """, (
                    cid,
                    c["title"],
                    c["type"],
                    c["last_chapter"],
                    idx,
                    now_iso,
                    now_iso
                ))
        con.execute(
            "INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('comics_seeded', '1', ?)",
            (now_iso,),
        )


def _row_to_comic_dict(r: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": r["id"],
        "title": r["title"],
        "type": r["type"] or "Manhwa",
        "last_chapter": max(1, int(r["last_chapter"] or 1)),
        "status": r["status"] or "reading",
        "url": r["url"] or "",
        "notes": r["notes"] or "",
        "sort_order": r["sort_order"] or 0,
        "updated_at": r["updated_at"] or "",
        "created_at": r["created_at"] or "",
    }


def get_comics_db(
    type_filter: Optional[str] = None,
    status_filter: Optional[str] = None,
    search: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Retrieve comics with optional filtering and search."""
    with get_db(write=False) as con:
        query = "SELECT * FROM comics WHERE 1=1"
        params: List[Any] = []

        if type_filter and type_filter.lower() != 'all':
            query += " AND lower(type) = ?"
            params.append(type_filter.lower())

        if status_filter and status_filter.lower() != 'all':
            query += " AND lower(status) = ?"
            params.append(status_filter.lower())

        if search and search.strip():
            query += " AND (lower(title) LIKE ? ESCAPE '\\' OR lower(notes) LIKE ? ESCAPE '\\')"
            pat = f"%{_escape_like(search.strip().lower())}%"
            params.extend([pat, pat])

        query += """ ORDER BY 
            CASE lower(type)
                WHEN 'manhwa' THEN 1
                WHEN 'manhua' THEN 2
                WHEN 'manga' THEN 3
                ELSE 4
            END ASC,
            lower(title) ASC"""
        rows = con.execute(query, params).fetchall()
        return [_row_to_comic_dict(r) for r in rows]


def save_comic_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Create or update a validated comic record with consistent response fields."""
    if not isinstance(payload, dict):
        raise ValueError("Payload komik harus berupa objek")
    cid = str(payload.get("id") or "").strip()
    title = str(payload.get("title") or "").strip()
    if not title:
        raise ValueError("Judul komik wajib diisi")

    now_iso = wib_now().isoformat()
    if not cid:
        safe_slug = re.sub(r'[^a-zA-Z0-9]', '_', title.lower()).strip('_')[:24] or "entry"
        cid = f"comic_{safe_slug}_{uuid.uuid4().hex[:8]}"

    ctype = str(payload.get("type") or "Manhwa").strip() or "Manhwa"
    raw_ch = payload.get("last_chapter")
    try:
        chapter = max(1, int(raw_ch)) if raw_ch not in (None, "") else 1
    except (TypeError, ValueError) as exc:
        raise ValueError("Nomor chapter harus berupa angka valid") from exc
    status = str(payload.get("status") or "reading").strip() or "reading"
    url = str(payload.get("url") or "").strip()
    notes = str(payload.get("notes") or "").strip()

    with get_db() as con:
        existing = con.execute("SELECT id FROM comics WHERE id = ?", (cid,)).fetchone()
        if existing:
            con.execute("""
                UPDATE comics SET
                    title = ?,
                    type = ?,
                    last_chapter = ?,
                    status = ?,
                    url = ?,
                    notes = ?,
                    updated_at = ?
                WHERE id = ?;
            """, (title, ctype, chapter, status, url, notes, now_iso, cid))
        else:
            max_order_row = con.execute("SELECT MAX(sort_order) as m FROM comics").fetchone()
            next_order = (max_order_row["m"] or 0) + 1
            con.execute("""
                INSERT INTO comics (
                    id, title, type, last_chapter, status, url, notes, sort_order, updated_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (cid, title, ctype, chapter, status, url, notes, next_order, now_iso, now_iso))
        saved_row = con.execute("SELECT * FROM comics WHERE id = ?", (cid,)).fetchone()
        return _row_to_comic_dict(saved_row)


def update_comic_chapter_db(
    comic_id: str,
    delta: Optional[int] = None,
    new_chapter: Optional[int] = None
) -> Optional[Dict[str, Any]]:
    """Increment/decrement or set exact chapter for a comic."""
    now_iso = wib_now().isoformat()
    with get_db() as con:
        row = con.execute("SELECT * FROM comics WHERE id = ?", (comic_id,)).fetchone()
        if not row:
            return None

        curr = max(1, int(row["last_chapter"] or 1))
        try:
            if new_chapter is not None:
                updated_ch = max(1, int(new_chapter))
            elif delta is not None:
                updated_ch = max(1, curr + int(delta))
            else:
                updated_ch = curr
        except (TypeError, ValueError) as exc:
            raise ValueError("Nilai chapter atau delta harus berupa bilangan bulat") from exc

        con.execute("UPDATE comics SET last_chapter = ?, updated_at = ? WHERE id = ?", (
            updated_ch, now_iso, comic_id
        ))
        saved_row = con.execute("SELECT * FROM comics WHERE id = ?", (comic_id,)).fetchone()
        return _row_to_comic_dict(saved_row)


def delete_comic_db(comic_id: str) -> bool:
    """Delete a comic by ID."""
    with get_db() as con:
        cur = con.execute("DELETE FROM comics WHERE id = ?", (comic_id,))
        return cur.rowcount > 0


# ===========================================================================
# COMIC BARTER UPVOTE (BT) DAILY LOG REPOSITORY
# ===========================================================================

def _bt_today_str(today_str: Optional[str] = None) -> str:
    """Return validated YYYY-MM-DD WIB date string for BT daily logs."""
    if not today_str:
        return wib_today_str()
    return validate_yyyy_mm_dd(today_str, "Format tanggal")


def _normalize_bt_name(raw_name: str) -> str:
    """Normalize BT username for case-insensitive, '@'–agnostic matching."""
    collapsed = re.sub(r"\s+", " ", str(raw_name or "").strip())
    return collapsed.lstrip("@").strip().lower()


def _row_to_bt_dict(row: sqlite3.Row) -> Dict[str, Any]:
    """Serialize a comic_bt_logs SQLite row for JSON API output."""
    created_at = str(row["created_at"] or "")
    return {
        "id": row["id"],
        "name": row["name"],
        "normalized_name": row["normalized_name"],
        "log_date": row["log_date"],
        "created_at": created_at,
        "time": created_at[11:16] if len(created_at) >= 16 else "",
    }


def _fetch_today_bt_rows(con: sqlite3.Connection, target_date: str) -> List[Dict[str, Any]]:
    """Return today's BT entries ordered oldest-first (#1 onwards)."""
    rows = con.execute(
        """
        SELECT id, name, normalized_name, log_date, created_at
        FROM comic_bt_logs
        WHERE log_date = ?
        ORDER BY created_at ASC, rowid ASC
        """,
        (target_date,),
    ).fetchall()
    return [_row_to_bt_dict(r) for r in rows]


def _purge_stale_bt_rows_if_current(con: sqlite3.Connection, target_date: str) -> None:
    """Only auto-reset prior-day BT logs when target_date is near current WIB today (within +/-1 day)."""
    target_d = datetime.strptime(target_date, "%Y-%m-%d").date()
    today_d = wib_now().date()
    if abs((target_d - today_d).days) <= 1:
        con.execute("DELETE FROM comic_bt_logs WHERE log_date < ?", (target_date,))


def get_comic_bt_db(today_str: Optional[str] = None) -> Dict[str, Any]:
    """Retrieve today's BT partner list (auto-resetting stale prior-day entries on day change)."""
    target_date = _bt_today_str(today_str)
    should_purge = abs((datetime.strptime(target_date, "%Y-%m-%d").date() - wib_now().date()).days) <= 1
    with get_db(write=should_purge) as con:
        if should_purge:
            _purge_stale_bt_rows_if_current(con, target_date)
        items = _fetch_today_bt_rows(con, target_date)
    return {"date": target_date, "items": items}


def add_comic_bt_db(name: str, today_str: Optional[str] = None) -> Dict[str, Any]:
    """Record a new BT partner for today, or report duplicate if already logged today."""
    display_name = re.sub(r"\s+", " ", str(name or "").strip())[:120]
    norm = _normalize_bt_name(display_name)
    if not norm:
        raise ValueError("Nama partner BT tidak boleh kosong")

    target_date = _bt_today_str(today_str)
    now_iso = wib_now().isoformat(timespec="seconds")
    bt_id = f"bt_{uuid.uuid4().hex[:10]}"

    with get_db() as con:
        _purge_stale_bt_rows_if_current(con, target_date)
        try:
            con.execute(
                """
                INSERT INTO comic_bt_logs (id, name, normalized_name, log_date, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (bt_id, display_name, norm, target_date, now_iso),
            )
            items = _fetch_today_bt_rows(con, target_date)
            added_item = next((x for x in items if x["id"] == bt_id), None)
            return {
                "added": True,
                "duplicate": False,
                "item": added_item,
                "date": target_date,
                "items": items,
            }
        except sqlite3.IntegrityError:
            items = _fetch_today_bt_rows(con, target_date)
            dup = next((x for x in items if x["normalized_name"] == norm), None)
            return {
                "added": False,
                "duplicate": True,
                "existing": dup,
                "date": target_date,
                "items": items,
            }


def delete_comic_bt_db(bt_id: str, today_str: Optional[str] = None) -> Dict[str, Any]:
    """Delete a single BT log entry by ID without triggering destructive cross-day purges."""
    target_date = _bt_today_str(today_str) if today_str else wib_today_str()
    with get_db() as con:
        if today_str:
            cur = con.execute("DELETE FROM comic_bt_logs WHERE id = ? AND log_date = ?", (bt_id, target_date))
        else:
            row = con.execute("SELECT log_date FROM comic_bt_logs WHERE id = ?", (bt_id,)).fetchone()
            if row:
                target_date = row["log_date"]
            cur = con.execute("DELETE FROM comic_bt_logs WHERE id = ?", (bt_id,))
        items = _fetch_today_bt_rows(con, target_date)
    return {"deleted": cur.rowcount > 0, "date": target_date, "items": items}


def clear_comic_bt_db(today_str: Optional[str] = None) -> Dict[str, Any]:
    """Remove all BT log entries."""
    target_date = _bt_today_str(today_str)
    with get_db() as con:
        con.execute("DELETE FROM comic_bt_logs")
    return {"cleared": True, "date": target_date, "items": []}


# ===========================================================================
# PMO RELAPSE & RECOVERY TRACKER REPOSITORY
# ===========================================================================

def _parse_iso_wib(raw_iso: Any) -> datetime:
    """Parse an ISO-8601 datetime string and normalize naive values to Asia/Jakarta."""
    if not isinstance(raw_iso, str) or not raw_iso.strip():
        raise ValueError("Format waktu ISO tidak valid")
    cleaned = raw_iso.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=WIB_TZ)
    return dt


def seed_default_pmo_if_empty() -> None:
    """Seed initial PMO clean state only once during initial database setup."""
    with get_db() as con:
        seeded = con.execute("SELECT value FROM app_settings WHERE key = 'pmo_seeded'").fetchone()
        if seeded:
            return
        row = con.execute("SELECT COUNT(*) FROM pmo_relapses").fetchone()
        now_iso = wib_now().isoformat()
        if row and row[0] == 0:
            initial_id = "pmo_init_20261121"
            relapse_at = "2026-11-21T09:30:00+07:00"
            created_at = "2026-11-21T09:30:42+07:00"
            con.execute("""
                INSERT INTO pmo_relapses (id, relapse_at, trigger, mood_before, notes, streak_before_hours, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                initial_id,
                relapse_at,
                "Dorongan pagi / rutinitas rentan",
                "Gelisah / Kelelahan",
                "Relapse awal pencatatan sistem Journal OS No-PMO Tracker. Titik balik untuk bangkit, evaluasi pemicu, dan pulih total secara permanen.",
                0.0,
                created_at
            ))
            con.execute("""
                INSERT OR REPLACE INTO app_settings (key, value, updated_at)
                VALUES ('pmo_clean_since', ?, ?)
            """, (relapse_at, created_at))
        con.execute(
            "INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('pmo_seeded', '1', ?)",
            (now_iso,),
        )


def get_pmo_tracker_db() -> Dict[str, Any]:
    """Return PMO clean state, chronologically sorted relapses history, and recovery stats."""
    with get_db(write=False) as con:
        clean_row = con.execute("SELECT value FROM app_settings WHERE key = 'pmo_clean_since'").fetchone()
        clean_since = clean_row[0] if clean_row else "2026-11-21T09:30:00+07:00"

        cur = con.execute("""
            SELECT id, relapse_at, trigger, mood_before, notes, streak_before_hours, created_at
            FROM pmo_relapses
        """)
        relapses = [dict(r) for r in cur.fetchall()]
        relapses.sort(
            key=lambda r: _parse_iso_wib(r["relapse_at"]).timestamp() if r.get("relapse_at") else 0.0,
            reverse=True,
        )

        longest_hours = 0.0
        for r in relapses:
            sb = float(r.get("streak_before_hours") or 0.0)
            if sb > longest_hours:
                longest_hours = sb

        try:
            clean_dt = _parse_iso_wib(clean_since)
            current_streak_hours = max(0.0, (wib_now() - clean_dt).total_seconds() / 3600.0)
        except Exception:
            current_streak_hours = 0.0

        if current_streak_hours > longest_hours:
            longest_hours = current_streak_hours

        return {
            "clean_since": clean_since,
            "current_streak_hours": round(current_streak_hours, 2),
            "longest_streak_hours": round(longest_hours, 2),
            "total_relapses": len(relapses),
            "relapses": relapses
        }


def log_pmo_relapse_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Log a validated PMO relapse event and update clean streak chronologically."""
    if not isinstance(payload, dict):
        raise ValueError("Payload relapse harus berupa objek")
    raw_relapse_at = payload.get("relapse_at")
    if raw_relapse_at:
        curr_dt = _parse_iso_wib(raw_relapse_at)
    else:
        curr_dt = wib_now()
    relapse_at = curr_dt.isoformat()

    trigger = str(payload.get("trigger") or "").strip()
    mood_before = str(payload.get("mood_before") or "").strip()
    notes = str(payload.get("notes") or "").strip()

    with get_db() as con:
        clean_row = con.execute("SELECT value FROM app_settings WHERE key = 'pmo_clean_since'").fetchone()
        streak_before_hours = 0.0
        prev_clean_dt: Optional[datetime] = None
        if clean_row and clean_row[0]:
            try:
                prev_clean_dt = _parse_iso_wib(clean_row[0])
                diff_sec = (curr_dt - prev_clean_dt).total_seconds()
                if diff_sec > 0:
                    streak_before_hours = round(diff_sec / 3600.0, 2)
            except Exception:
                prev_clean_dt = None

        relapse_id = f"pmo_{uuid.uuid4().hex[:10]}"
        now_iso = wib_now().isoformat()

        con.execute("""
            INSERT INTO pmo_relapses (id, relapse_at, trigger, mood_before, notes, streak_before_hours, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            relapse_id,
            relapse_at,
            trigger,
            mood_before,
            notes,
            streak_before_hours,
            now_iso
        ))

        if prev_clean_dt is None or curr_dt >= prev_clean_dt:
            con.execute("""
                INSERT OR REPLACE INTO app_settings (key, value, updated_at)
                VALUES ('pmo_clean_since', ?, ?)
            """, (relapse_at, now_iso))

        return {
            "id": relapse_id,
            "relapse_at": relapse_at,
            "trigger": trigger,
            "mood_before": mood_before,
            "notes": notes,
            "streak_before_hours": streak_before_hours,
            "created_at": now_iso
        }


def delete_pmo_relapse_db(relapse_id: str) -> bool:
    """Delete a PMO relapse record and recompute pmo_clean_since chronologically."""
    with get_db() as con:
        cur = con.execute("DELETE FROM pmo_relapses WHERE id = ?", (relapse_id,))
        ok = cur.rowcount > 0
        if ok:
            rows = con.execute("SELECT relapse_at FROM pmo_relapses").fetchall()
            valid_dates: List[datetime] = []
            for r in rows:
                try:
                    valid_dates.append(_parse_iso_wib(r[0]))
                except Exception:
                    pass
            if valid_dates:
                latest_iso = max(valid_dates, key=lambda d: d.timestamp()).isoformat()
                now_iso = wib_now().isoformat()
                con.execute("""
                    INSERT OR REPLACE INTO app_settings (key, value, updated_at)
                    VALUES ('pmo_clean_since', ?, ?)
                """, (latest_iso, now_iso))
        return ok


def update_pmo_clean_since_db(clean_since_iso: str) -> None:
    """Manually update the clean start timestamp after validating ISO datetime."""
    parsed_dt = _parse_iso_wib(clean_since_iso)
    normalized_iso = parsed_dt.isoformat()
    now_iso = wib_now().isoformat()
    with get_db() as con:
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('pmo_clean_since', ?, ?)
        """, (normalized_iso, now_iso))


# ===========================================================================
# CAREER & LIFE ROADMAP REPOSITORY
# ===========================================================================

DEFAULT_CAREER_DAILY_TARGETS: List[Dict[str, str]] = [
    {
        "id": "dt_cpns",
        "title": "Belajar materi & latihan soal CPNS",
        "target_note": "1–2 jam fokus",
        "tag": "CPNS",
    },
    {
        "id": "dt_qa",
        "title": "Update portofolio QA / lamar lowongan Jr QA",
        "target_note": "Min. 1 aksi / hari",
        "tag": "QA",
    },
    {
        "id": "dt_dev",
        "title": "Asah skill coding / proyek backend-fullstack",
        "target_note": "45–60 menit",
        "tag": "Dev",
    },
]


DEFAULT_CAREER_ROADMAP: Dict[str, Any] = {
    "active_branch": "fase1",
    "eval_deadline": "Mei 2027",
    "daily_logs": {},
    "vision_3_5": [
        {
            "key": "career_fin",
            "icon": "💼",
            "title": "Karier & Finansial",
            "text": "Punya pekerjaan tetap dengan income stabil dan terus bertumbuh (baik jalur ASN IT maupun Senior QA / Developer di swasta)."
        },
        {
            "key": "lifestyle_mental",
            "icon": "🕌",
            "title": "Gaya Hidup & Mental",
            "text": "Pola ibadah dan habit harian stabil, bebas siklus relapse PMO, dan tidak lagi hidup dalam kecemasan status nganggur."
        },
        {
            "key": "personal_target",
            "icon": "🚗",
            "title": "Target Personal",
            "text": "Dana darurat aman dan target konkret (Toyota 86 matic modif rapi ala Kanata) dieksekusi dengan hitungan finansial sehat."
        }
    ],
    "phase1": {
        "title": "Fase 1: Fondasi & Target Harian",
        "period": "0–6 Bulan (Des 2026 – Mei 2027)",
        "focus": "Eksekusi target harian secara konsisten sebelum titik evaluasi 6 bulan (reset otomatis tiap hari).",
        "daily_targets": DEFAULT_CAREER_DAILY_TARGETS,
    },
    "branches": [
        {
            "id": "cabang_a",
            "icon": "🏛️",
            "badge": "Jalur Stabilitas",
            "title": "Cabang A — Lulus CPNS",
            "subtitle": "ASN IT / Pranata Komputer",
            "condition": "CPNS Lulus",
            "target_muara": "muara_pns",
            "is_pivot": False,
            "steps": [
                "Tahun 1: Fokus adaptasi di instansi (Pranata Komputer), selesaikan masa CPNS hingga 100% PNS, dan rapikan alur keuangan bulanan.",
                "Tahun 2: Cashflow aman — sisihkan tabungan khusus aset/mobil dan tetap asah skill teknis (atau freelance ringan yang legal di luar jam kerja) supaya kemampuan IT tidak tumpul."
            ],
            "pros": [
                "Keamanan kerja sangat tinggi (risiko PHK nyaris nol).",
                "Penghasilan, tunjangan, & jaminan pensiun stabil tiap bulan.",
                "Pengajuan kredit bank & aset jangka panjang jauh lebih mudah.",
                "Jam kerja terstruktur sehingga lebih mudah menjaga ritme ibadah & keluarga."
            ],
            "cons": [
                "Kenaikan gaji cenderung flat/terikat aturan (lebih lambat dibanding swasta).",
                "Birokrasi & ritme instansi bisa terasa kaku atau lambat.",
                "Skill teknis IT modern berisiko tumpul jika instansi minim proyek tech.",
                "Aturan kepegawaian ketat membatasi proyek sampingan."
            ]
        },
        {
            "id": "cabang_b",
            "icon": "🧪",
            "badge": "Pertumbuhan Cepat",
            "title": "Cabang B — Swasta QA",
            "subtitle": "Junior Manual ➔ QA Automation",
            "condition": "CPNS Gagal, QA Masuk",
            "target_muara": "muara_swasta",
            "is_pivot": False,
            "steps": [
                "Tahun 1: Masuk sebagai Junior QA Manual. Kuasai alur kerja tim, test management, dan API testing pakai Postman sampai benar-benar matang.",
                "Tahun 2: Naik kelas ke QA Automation (Postman Scripts, Playwright, atau Cypress). Nilai jual & gajimu akan melompat jauh."
            ],
            "pros": [
                "Pintu masuk paling realistis untuk bangkit dari gap nganggur >1 tahun.",
                "Persaingan pelamar lebih longgar dibanding posisi Developer murni.",
                "Lompatan gaji saat naik ke QA Automation bisa melampaui gaji awal ASN.",
                "Skill teknis industri terus terpakai & portofolio profesional terus bertumbuh."
            ],
            "cons": [
                "Rentan masa probation, sistem kontrak, atau efisiensi/PHK perusahaan swasta.",
                "Potensi lembur dan tekanan mental saat jadwal rilis aplikasi mepet.",
                "Wajib konsisten belajar coding/automation di Tahun 2 agar karier tidak mentok di Manual."
            ]
        },
        {
            "id": "cabang_c",
            "icon": "💻",
            "badge": "Emergency Pivot (6 Bln)",
            "title": "Cabang C — Pivot Developer",
            "subtitle": "Jr Backend / Full-Stack Dev + Freelance",
            "condition": "Keduanya Belum Tembus (6 Bln)",
            "target_muara": "muara_swasta",
            "secondary_muara": "muara_pns",
            "is_pivot": True,
            "steps": [
                "Jika dalam 6 bulan (s.d. Mei 2027) keduanya belum tembus: buka keran lamaran ke Junior Backend / Full-Stack Dev bermodal pengalaman 1,5 tahun (Next.js, Laravel, MySQL).",
                "Ambil proyek freelance kecil untuk jaga cashflow & ritme kerja sambil evaluasi tes sebelumnya. Setelah dapat kerja tetap, tetap bisa geser ke QA atau ikut CPNS lagi dengan mental tenang."
            ],
            "pros": [
                "Langsung memutus status nganggur & memutar cashflow secepat mungkin.",
                "Memanfaatkan modal pengalaman 1,5 tahun yang sudah dimiliki (Next.js, Laravel, MySQL).",
                "Menjaga mental tetap stabil sambil tetap membuka pintu ke QA atau CPNS berikutnya."
            ],
            "cons": [
                "Persaingan pelamar level Junior Developer saat ini sangat padat (crowded).",
                "Perlu pemanasan intensif lagi untuk live coding test, Git workflow, & logic backend.",
                "Pendapatan awal freelance atau software house kecil bisa fluktuatif."
            ]
        }
    ],
    "phase3": {
        "title": "Fase 3: Akselerasi & Realisasi",
        "period": "Tahun 3 – Tahun 5",
        "paths": [
            {
                "id": "muara_pns",
                "icon": "🏛️",
                "label": "Di Jalur PNS",
                "subtitle": "Stabilitas & Kenaikan Pangkat",
                "text": "Pangkat & tunjangan kinerja naik stabil. Fokus menjaga integritas kerja, membangun aset/tabungan jangka panjang, dan menikmati hasil kedisiplinan sejak fase awal."
            },
            {
                "id": "muara_swasta",
                "icon": "🚀",
                "label": "Di Jalur Swasta",
                "subtitle": "Mid–Senior QA / Software Engineer",
                "text": "Berada di level Mid–Senior (QA Automation / Software Engineer). Penghasilan kuat untuk membangun dana darurat, investasi, dan membeli Toyota 86 matic secara terencana."
            }
        ]
    },
    "matrix": [
        {
            "condition": "CPNS Lulus",
            "branch": "Cabang A (ASN IT)",
            "focus": "Adaptasi instansi, amankan status 100%, atur tabungan aset"
        },
        {
            "condition": "CPNS Gagal, QA Masuk",
            "branch": "Cabang B (Swasta QA)",
            "focus": "Matangkan QA Manual (Thn 1) ➔ Upgrade ke QA Automation (Thn 2)"
        },
        {
            "condition": "Keduanya Belum Tembus (6 Bln)",
            "branch": "Cabang C (Pivot Dev)",
            "focus": "Lamar Jr Web/Backend Dev + freelance demi cashflow cepat"
        }
    ],
    "notes": ""
}


def _enrich_career_defaults(data: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure mind-map and daily-target metadata exist on stored career records."""
    if not isinstance(data.get("daily_logs"), dict):
        data["daily_logs"] = {}

    p1 = data.get("phase1")
    if not isinstance(p1, dict):
        p1 = json.loads(json.dumps(DEFAULT_CAREER_ROADMAP["phase1"]))
        data["phase1"] = p1
    if "daily_targets" not in p1 or not isinstance(p1.get("daily_targets"), list):
        p1["daily_targets"] = json.loads(json.dumps(DEFAULT_CAREER_DAILY_TARGETS))
    if p1.get("title") == "Fase 1: Fondasi & Pembuktian":
        p1["title"] = DEFAULT_CAREER_ROADMAP["phase1"]["title"]
    if p1.get("focus") == "Membangun daya tawar tanpa burnout sebelum titik evaluasi 6 bulan.":
        p1["focus"] = DEFAULT_CAREER_ROADMAP["phase1"]["focus"]

    default_branches = {b["id"]: b for b in DEFAULT_CAREER_ROADMAP["branches"]}
    raw_branches = data.get("branches")
    if not isinstance(raw_branches, list):
        data["branches"] = json.loads(json.dumps(DEFAULT_CAREER_ROADMAP["branches"]))
        raw_branches = data["branches"]
    clean_branches = []
    for br in raw_branches:
        if not isinstance(br, dict):
            continue
        bid = br.get("id")
        ref = default_branches.get(bid, {})
        if "target_muara" not in br:
            br["target_muara"] = ref.get("target_muara", "muara_swasta")
        if "is_pivot" not in br:
            br["is_pivot"] = ref.get("is_pivot", False)
        if "condition" not in br:
            br["condition"] = ref.get("condition", br.get("badge", ""))
        if "secondary_muara" not in br and "secondary_muara" in ref:
            br["secondary_muara"] = ref["secondary_muara"]
        clean_branches.append(br)
    data["branches"] = clean_branches

    p3 = data.get("phase3")
    if isinstance(p3, dict) and isinstance(p3.get("paths"), list):
        p3["paths"] = [p for p in p3["paths"] if isinstance(p, dict)]
        for idx, p in enumerate(p3["paths"]):
            label_lower = (p.get("label") or "").lower()
            if "id" not in p:
                p["id"] = "muara_pns" if "pns" in label_lower else (f"muara_swasta_{idx}" if idx > 0 else "muara_swasta")
            if "subtitle" not in p:
                p["subtitle"] = "Stabilitas & Kenaikan Pangkat" if p["id"] == "muara_pns" else "Mid–Senior QA / Engineer"
    return data


def _normalize_career_payload(raw_data: Any) -> Dict[str, Any]:
    """Normalize loaded career roadmap JSON or fall back to defaults."""
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("branches"), list) or not raw_data.get("branches"):
        return json.loads(json.dumps(DEFAULT_CAREER_ROADMAP))
    for k, v in DEFAULT_CAREER_ROADMAP.items():
        if k not in raw_data:
            raw_data[k] = json.loads(json.dumps(v))
    return _enrich_career_defaults(raw_data)


def get_career_roadmap_db() -> Dict[str, Any]:
    """Retrieve career roadmap from app_settings, seeding default if missing."""
    now_iso = wib_now().isoformat()
    with get_db() as con:
        row = con.execute("SELECT value FROM app_settings WHERE key = 'career_roadmap'").fetchone()
        if not row:
            con.execute("""
                INSERT OR REPLACE INTO app_settings (key, value, updated_at)
                VALUES ('career_roadmap', ?, ?)
            """, (_dump_val(DEFAULT_CAREER_ROADMAP), now_iso))
            return json.loads(json.dumps(DEFAULT_CAREER_ROADMAP))
        return _normalize_career_payload(_load_val(row[0]))


def save_career_roadmap_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate, normalize, and save career roadmap atomically to app_settings."""
    if not isinstance(payload, dict):
        raise ValueError("Payload career roadmap harus berupa objek")
    normalized = _normalize_career_payload(payload)
    now_iso = wib_now().isoformat()
    with get_db() as con:
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('career_roadmap', ?, ?)
        """, (_dump_val(normalized), now_iso))
    return normalized


def _apply_daily_id_state(day_done: List[str], item_id: str, completed: Optional[bool] = None) -> List[str]:
    """Add, remove, or toggle item_id inside a per-date list of completed IDs."""
    items = [str(x) for x in day_done]
    exists = item_id in items
    should_complete = (not exists) if completed is None else bool(completed)
    if should_complete and not exists:
        items.append(item_id)
    elif not should_complete and exists:
        items = [x for x in items if x != item_id]
    return items


def toggle_career_daily_target_db(
    target_id: str,
    date_str: str,
    completed: Optional[bool] = None,
) -> Dict[str, Any]:
    """Atomically set or toggle a Phase 1 daily target for a specific YYYY-MM-DD date."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        row = con.execute("SELECT value FROM app_settings WHERE key = 'career_roadmap'").fetchone()
        data = _normalize_career_payload(_load_val(row[0]) if row else None)
        valid_ids = {t.get("id") for t in (data.get("phase1") or {}).get("daily_targets", []) if isinstance(t, dict)}
        if valid_ids and target_id not in valid_ids:
            raise ValueError("Target karier harian tidak ditemukan")
        daily_logs = data.setdefault("daily_logs", {})
        day_done = _apply_daily_id_state(daily_logs.get(date_str) or [], target_id, completed)
        if day_done:
            daily_logs[date_str] = day_done
        else:
            daily_logs.pop(date_str, None)
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('career_roadmap', ?, ?)
        """, (_dump_val(data), now_iso))
        return data


# ===========================================================================
# SCHEDULE & CONSISTENCY CALENDAR REPOSITORY
# ===========================================================================

SCHEDULE_WEEKDAYS: List[str] = ["sen", "sel", "rab", "kam", "jum", "sab", "min"]
SCHEDULE_CATEGORIES = {"ibadah", "karier", "kesehatan", "agenda", "santai", "pribadi"}

DEFAULT_SCHEDULE_BLOCKS: List[Dict[str, Any]] = [
    {
        "id": "sch_subuh",
        "start_time": "04:30",
        "end_time": "05:30",
        "title": "🕌 Bangun, Sholat Subuh & Udara Pagi",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Kunci jam rawan pagi & kena cahaya pagi bantu ritme sirkadian.",
    },
    {
        "id": "sch_nyetir_minggu",
        "start_time": "06:00",
        "end_time": "07:30",
        "title": "🚗 Latihan Nyetir Mobil",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["min"],
        "date": "",
        "notes": "Jadwal rutin tiap Minggu pagi.",
    },
    {
        "id": "sch_jalan_sen_sab",
        "start_time": "06:30",
        "end_time": "07:30",
        "title": "🚶 Jalan Pagi & Sarapan Tenang",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sab"],
        "date": "",
        "notes": "Jaga kebugaran & pastikan tidak kembali tidur setelah Subuh.",
    },
    {
        "id": "sch_antar_pagi",
        "start_time": "06:45",
        "end_time": "07:45",
        "title": "🛵 Antar Sepupu Kerja",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["sel", "rab", "kam", "jum"],
        "date": "",
        "notes": "Rutin Selasa sampai Jumat pagi.",
    },
    {
        "id": "sch_cpns_pagi",
        "start_time": "08:00",
        "end_time": "09:45",
        "title": "📘 Fokus CPNS (Materi & Soal SKD)",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab"],
        "date": "",
        "notes": "Jendela fokus terbaik sebelum potensi antar sepupu jam 10:00.",
    },
    {
        "id": "sch_tryout_minggu",
        "start_time": "09:00",
        "end_time": "11:00",
        "title": "📝 Try Out SKD / Istirahat Habis Nyetir",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["min"],
        "date": "",
        "notes": "Latihan paket try out santai atau evaluasi belajar minggu ini.",
    },
    {
        "id": "sch_sepupu_siaga",
        "start_time": "10:00",
        "end_time": "11:30",
        "title": "🛵 Antar Sepupu (Jika Ada) / Baca Buku & Tugas",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["sel", "rab", "kam", "jum"],
        "date": "",
        "notes": "Kalau tidak jadi nganter, langsung pakai untuk baca buku atau cicil tugas.",
    },
    {
        "id": "sch_tugas_sen_sab",
        "start_time": "10:00",
        "end_time": "11:30",
        "title": "📋 Eksekusi Tugas Harian & Baca Buku",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sab"],
        "date": "",
        "notes": "Selesaikan to-do prioritas P0/P1 atau upgrade wawasan.",
    },
    {
        "id": "sch_dzuhur",
        "start_time": "11:45",
        "end_time": "13:00",
        "title": "🕌 Dzuhur (Jumat), Makan Siang & Rehat",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Jeda istirahat siang secukupnya.",
    },
    {
        "id": "sch_qa_coding",
        "start_time": "13:00",
        "end_time": "14:30",
        "title": "💼 Lamar QA / Portofolio & Asah Coding",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab"],
        "date": "",
        "notes": "Min. 1 aksi lamaran/portofolio QA + latihan coding 45 menit.",
    },
    {
        "id": "sch_ashar_gerak",
        "start_time": "15:15",
        "end_time": "16:45",
        "title": "🕌 Ashar + Olahraga / Jalan Sore",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Keluar kamar di jam rawan sore & bantu tidur malam lebih nyenyak.",
    },
    {
        "id": "sch_maghrib_isya",
        "start_time": "17:50",
        "end_time": "19:30",
        "title": "🕌 Maghrib, Makan Malam Awal & Isya",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Makan malam selesai sebelum Isya agar asam lambung aman saat tidur.",
    },
    {
        "id": "sch_santai_komik",
        "start_time": "19:30",
        "end_time": "21:00",
        "title": "📚 Waktu Santai Resmi (Komik, BT & Hiburan)",
        "category": "santai",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Nikmati waktu santai dengan tenang di slot ini tanpa nyita jam tidur.",
    },
    {
        "id": "sch_winddown",
        "start_time": "21:00",
        "end_time": "21:45",
        "title": "📝 Tulis Jurnal, Cek Besok & Wind Down",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Redupkan layar, tulis evaluasi singkat hari ini & siapkan target esok.",
    },
    {
        "id": "sch_tidur",
        "start_time": "21:45",
        "end_time": "22:00",
        "title": "😴 Doa Tidur & Tidur Jam 22:00",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Target tidur konsisten jam 10 malam, jauhkan HP dari jangkauan kasur.",
    },
]

DEFAULT_FREE_TIME_NOTES = (
    "• Baca buku atau artikel teknis / pengembangan diri (15–30 menit)\n"
    "• Cicil 1 tugas prioritas (P0/P1) dari Daftar Tugas & Prioritas\n"
    "• Review catatan CPNS, CBT TOAFL, atau rapikan portofolio QA\n"
    "• Jalan kaki ringan / kena matahari pagi & bereskan meja kamar\n"
    "• Minum air putih, peregangan leher/sinus — hindari scroll medsos tanpa arah"
)

DEFAULT_SCHEDULE_PLANNER: Dict[str, Any] = {
    "blocks": DEFAULT_SCHEDULE_BLOCKS,
    "completions": {},
    "free_time_notes": DEFAULT_FREE_TIME_NOTES,
}


def _validate_hhmm(val: str, field_label: str) -> str:
    """Validate and return HH:MM 24-hour time string."""
    s = str(val or "").strip()
    if not re.match(r"^([01]\d|2[0-3]):[0-5]\d$", s):
        raise ValueError(f"{field_label} harus berformat HH:MM (contoh 08:30)")
    return s


def _normalize_schedule_payload(raw_data: Any) -> Dict[str, Any]:
    """Normalize loaded schedule planner JSON or return deep copy of defaults."""
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("blocks"), list):
        return json.loads(json.dumps(DEFAULT_SCHEDULE_PLANNER))

    blocks: List[Dict[str, Any]] = []
    for item in raw_data.get("blocks", []):
        if not isinstance(item, dict) or not item.get("id") or not item.get("title"):
            continue
        repeat_type = "once" if item.get("repeat_type") == "once" else "weekly"
        days = [d for d in (item.get("days") or []) if d in SCHEDULE_WEEKDAYS]
        cat = str(item.get("category") or "pribadi").lower()
        if cat not in SCHEDULE_CATEGORIES:
            cat = "pribadi"
        blocks.append({
            "id": str(item["id"]),
            "start_time": str(item.get("start_time") or "08:00"),
            "end_time": str(item.get("end_time") or "09:00"),
            "title": str(item["title"]).strip(),
            "category": cat,
            "repeat_type": repeat_type,
            "days": days if repeat_type == "weekly" else [],
            "date": str(item.get("date") or "") if repeat_type == "once" else "",
            "notes": str(item.get("notes") or "").strip(),
        })

    blocks.sort(key=lambda b: (b["start_time"], b["end_time"], b["title"]))

    raw_comp = raw_data.get("completions")
    completions: Dict[str, List[str]] = {}
    if isinstance(raw_comp, dict):
        for k, v in raw_comp.items():
            if re.match(r"^\d{4}-\d{2}-\d{2}$", str(k)) and isinstance(v, list):
                cleaned = [str(bid) for bid in v if bid]
                if cleaned:
                    completions[str(k)] = list(dict.fromkeys(cleaned))

    notes = raw_data.get("free_time_notes")
    if notes is None:
        notes = DEFAULT_FREE_TIME_NOTES

    return {
        "blocks": blocks,
        "completions": completions,
        "free_time_notes": str(notes),
    }


def _load_schedule_in_tx(con: sqlite3.Connection) -> Dict[str, Any]:
    """Read and normalize schedule_planner inside an active SQLite transaction."""
    row = con.execute("SELECT value FROM app_settings WHERE key = 'schedule_planner'").fetchone()
    if not row:
        now_iso = datetime.now().isoformat()
        fresh = json.loads(json.dumps(DEFAULT_SCHEDULE_PLANNER))
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('schedule_planner', ?, ?)
        """, (_dump_val(fresh), now_iso))
        return fresh
    return _normalize_schedule_payload(_load_val(row[0]))


def _save_schedule_in_tx(con: sqlite3.Connection, data: Dict[str, Any]) -> Dict[str, Any]:
    """Persist normalized schedule_planner inside an active SQLite transaction."""
    normalized = _normalize_schedule_payload(data)
    now_iso = datetime.now().isoformat()
    con.execute("""
        INSERT OR REPLACE INTO app_settings (key, value, updated_at)
        VALUES ('schedule_planner', ?, ?)
    """, (_dump_val(normalized), now_iso))
    return normalized


def get_schedule_db() -> Dict[str, Any]:
    """Retrieve schedule planner state, seeding starter blocks if missing."""
    with get_db() as con:
        return _load_schedule_in_tx(con)


def upsert_schedule_block_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Create or update a schedule block atomically."""
    if not isinstance(payload, dict):
        raise ValueError("Payload jadwal harus berupa objek")
    title = str(payload.get("title") or "").strip()[:120]
    if not title:
        raise ValueError("Judul jadwal tidak boleh kosong")

    start_time = _validate_hhmm(payload.get("start_time"), "Jam mulai")
    end_time = _validate_hhmm(payload.get("end_time"), "Jam selesai")
    if end_time <= start_time:
        raise ValueError("Jam selesai harus lebih akhir dari jam mulai")

    cat = str(payload.get("category") or "pribadi").strip().lower()
    if cat not in SCHEDULE_CATEGORIES:
        cat = "pribadi"

    repeat_type = "once" if payload.get("repeat_type") == "once" else "weekly"
    days: List[str] = []
    date_str = ""
    if repeat_type == "weekly":
        raw_days = payload.get("days")
        if not isinstance(raw_days, list):
            raise ValueError("Daftar hari pengulangan harus berupa array")
        days = [d for d in raw_days if d in SCHEDULE_WEEKDAYS]
        if not days:
            raise ValueError("Pilih minimal 1 hari pengulangan")
    else:
        date_str = validate_yyyy_mm_dd(payload.get("date") or "", "Tanggal khusus")

    block_id = str(payload.get("id") or "").strip() or f"sch_{uuid.uuid4().hex[:10]}"
    block_obj = {
        "id": block_id,
        "start_time": start_time,
        "end_time": end_time,
        "title": title,
        "category": cat,
        "repeat_type": repeat_type,
        "days": days,
        "date": date_str,
        "notes": str(payload.get("notes") or "").strip()[:300],
    }

    with get_db() as con:
        data = _load_schedule_in_tx(con)
        blocks = data["blocks"]
        idx = next((i for i, b in enumerate(blocks) if b["id"] == block_id), None)
        if idx is not None:
            blocks[idx] = block_obj
        else:
            blocks.append(block_obj)
        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "block": block_obj, "data": saved}


def delete_schedule_block_db(block_id: str) -> Dict[str, Any]:
    """Delete a schedule block by ID and prune completion references."""
    with get_db() as con:
        data = _load_schedule_in_tx(con)
        before = len(data["blocks"])
        data["blocks"] = [b for b in data["blocks"] if b["id"] != block_id]
        if len(data["blocks"]) == before:
            return {"deleted": False, "data": data}

        for dkey in list(data["completions"].keys()):
            filtered = [x for x in data["completions"][dkey] if x != block_id]
            if filtered:
                data["completions"][dkey] = filtered
            else:
                data["completions"].pop(dkey, None)

        saved = _save_schedule_in_tx(con, data)
    return {"deleted": True, "id": block_id, "data": saved}


def toggle_schedule_completion_db(
    block_id: str,
    date_str: str,
    completed: Optional[bool] = None,
) -> Dict[str, Any]:
    """Atomically set or toggle completion of a schedule block on a YYYY-MM-DD date."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")

    with get_db() as con:
        data = _load_schedule_in_tx(con)
        if not any(b["id"] == block_id for b in data["blocks"]):
            raise ValueError("Blok jadwal tidak ditemukan")

        comp = data.setdefault("completions", {})
        day_done = _apply_daily_id_state(comp.get(date_str) or [], block_id, completed)
        if day_done:
            comp[date_str] = day_done
        else:
            comp.pop(date_str, None)

        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "block_id": block_id, "date": date_str, "data": saved}


def save_schedule_notes_db(notes: str) -> Dict[str, Any]:
    """Atomically update free-time beneficial activity notes."""
    with get_db() as con:
        data = _load_schedule_in_tx(con)
        data["free_time_notes"] = str(notes or "")
        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "data": saved}
