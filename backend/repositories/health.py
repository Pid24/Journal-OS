"""SQLite repositories for Health Roadmap and PMO Recovery Tracker."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import WIB_TZ, wib_now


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
            valid_items = [it for it in items if isinstance(it, dict)]
            done_count = sum(1 for it in valid_items if bool(it.get("done")))
            if valid_items and done_count == len(valid_items):
                phase["status"] = "completed"
                phase["status_label"] = "Selesai"
            elif done_count > 0 or phase.get("status") == "completed":
                phase["status"] = "in_progress"
                phase["status_label"] = "Sedang Berjalan"
            elif phase.get("status") not in ("in_progress", "upcoming"):
                phase["status"] = "upcoming"
                phase["status_label"] = "Mendatang"
            now_iso = wib_now().isoformat()
            con.execute(
                "UPDATE health_roadmap SET data = ?, updated_at = ? WHERE key = 'main'",
                (json.dumps(data, ensure_ascii=False, allow_nan=False), now_iso),
            )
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


def _parse_iso_wib(raw_iso: Any) -> datetime:
    """Parse an ISO-8601 datetime string and normalize it to Asia/Jakarta (+07:00)."""
    if not isinstance(raw_iso, str) or not raw_iso.strip():
        raise ValueError("Format waktu ISO tidak valid")
    cleaned = raw_iso.strip()
    if cleaned.endswith(("Z", "z")):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=WIB_TZ)
    return dt.astimezone(WIB_TZ)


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
                created_at,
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
            "relapses": relapses,
        }


def log_pmo_relapse_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Log a validated PMO relapse event and update clean streak chronologically."""
    if not isinstance(payload, dict):
        raise ValueError("Payload relapse harus berupa objek")
    raw_relapse_at = payload.get("relapse_at")
    curr_dt = _parse_iso_wib(raw_relapse_at) if raw_relapse_at else wib_now()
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
            now_iso,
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
            "created_at": now_iso,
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
            now_iso = wib_now().isoformat(timespec="seconds")
            if valid_dates:
                latest_iso = max(valid_dates, key=lambda d: d.timestamp()).isoformat()
            else:
                # Reset clean baseline when all relapse records are deleted so stale deleted timestamp isn't kept.
                latest_iso = now_iso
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
