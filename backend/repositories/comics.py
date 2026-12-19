"""SQLite repositories for Comics Reading Tracker and Barter Upvote (BT) daily logs."""

from __future__ import annotations

import re
import sqlite3
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import _escape_like, validate_yyyy_mm_dd, wib_now, wib_today_str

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
                safe_slug = re.sub(r"[^a-zA-Z0-9]", "_", c["title"].lower()).strip("_")[:30]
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
                    now_iso,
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

        if type_filter and type_filter.lower() != "all":
            query += " AND lower(type) = ?"
            params.append(type_filter.lower())

        if status_filter and status_filter.lower() != "all":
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
        safe_slug = re.sub(r"[^a-zA-Z0-9]", "_", title.lower()).strip("_")[:24] or "entry"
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
    new_chapter: Optional[int] = None,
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

        con.execute("UPDATE comics SET last_chapter = ?, updated_at = ? WHERE id = ?", (updated_ch, now_iso, comic_id))
        saved_row = con.execute("SELECT * FROM comics WHERE id = ?", (comic_id,)).fetchone()
        return _row_to_comic_dict(saved_row)


def delete_comic_db(comic_id: str) -> bool:
    """Delete a comic by ID."""
    with get_db() as con:
        cur = con.execute("DELETE FROM comics WHERE id = ?", (comic_id,))
        return cur.rowcount > 0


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
    should_check_purge = abs((datetime.strptime(target_date, "%Y-%m-%d").date() - wib_now().date()).days) <= 1
    has_stale = False
    with get_db(write=False) as con:
        if should_check_purge:
            has_stale = con.execute(
                "SELECT 1 FROM comic_bt_logs WHERE log_date < ? LIMIT 1",
                (target_date,),
            ).fetchone() is not None
        if not has_stale:
            items = _fetch_today_bt_rows(con, target_date)
            return {"date": target_date, "items": items}
    with get_db(write=True) as con:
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
    """Remove BT log entries for target_date only."""
    target_date = _bt_today_str(today_str)
    with get_db() as con:
        con.execute("DELETE FROM comic_bt_logs WHERE log_date = ?", (target_date,))
        remaining = _fetch_today_bt_rows(con, target_date)
    return {"cleared": True, "date": target_date, "items": remaining}
