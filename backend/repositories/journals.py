"""SQLite repository for journals, FTS5 search, and On This Day queries."""

from __future__ import annotations

import json
import re
import sqlite3
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import (
    SAFE_URL_RE,
    _escape_like,
    safe_json_list,
    sanitize_journal_html,
    strip_html,
    validate_yyyy_mm_dd,
    wib_now,
)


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
        tags = safe_json_list(r["tags"])
    if images is None:
        images = safe_json_list(r["images"])

    return {
        "date": r["date"],
        "title": r["title"] or r["focus"] or r["date"],
        "snippet": plain_body[:120] or r["focus"] or "",
        "mood": r["mood"] or 0,
        "focus": r["focus"] or "",
        "tags": tags,
        "images": images,
    }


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
            gratitude = safe_json_list(r["gratitude"])
            tags = safe_json_list(r["tags"])
            images = safe_json_list(r["images"])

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

        gratitude = safe_json_list(row["gratitude"])
        while len(gratitude) < 3:
            gratitude.append("")
        tags = safe_json_list(row["tags"])
        images = safe_json_list(row["images"])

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
        if isinstance(im, str) and SAFE_URL_RE.match(im.strip())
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
            now_iso,
        ))

    return {
        "saved": True,
        "updated_at": now_time,
        "title": title,
        "location": location,
        "weather": weather,
        "mood": mood,
        "focus": focus,
        "gratitude": gratitude,
        "reflection_good": refl_good,
        "reflection_better": refl_better,
        "tags": tags,
        "images": images,
        "body": body,
    }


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

    with get_db(write=False) as con:
        clean_q = re.sub(r"[^\w\s]", " ", q).strip()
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
                grat = safe_json_list(r["gratitude"])
                tags = safe_json_list(r["tags"])
                imgs = safe_json_list(r["images"])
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
            grat = safe_json_list(r["gratitude"])
            tags = safe_json_list(r["tags"])
            imgs = safe_json_list(r["images"])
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
