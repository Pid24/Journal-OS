"""SQLite repositories for Ibadah, Tasks, Wishlist, and Prayers."""

from __future__ import annotations

import json
import uuid
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import dump_val, load_val, safe_json_list, wib_iso_week_str, wib_now, wib_today_str

VALID_TASK_TYPES = ("daily", "weekly", "once")
VALID_SHOLAT_KEYS = frozenset({
    "subuh",
    "dzuhur",
    "ashar",
    "maghrib",
    "isya",
    "dhuha",
    "tahajud",
    "taubat",
    "hajat",
    "jumat",
})


def _validate_sholat_key(raw_key: Any) -> str:
    key = str(raw_key or "").strip().lower()
    if key not in VALID_SHOLAT_KEYS:
        raise ValueError(f"Kunci sholat tidak valid: {raw_key}")
    return key


def normalize_task_type(raw: Any) -> str:
    """Normalize task recurrence type to one of daily, weekly, or once."""
    val = str(raw or "once").strip().lower()
    return val if val in VALID_TASK_TYPES else "once"


def current_task_period_key(task_type: str, today_str: Optional[str] = None, week_str: Optional[str] = None) -> str:
    """Return active WIB period key for daily/weekly tasks, or empty string for one-time tasks."""
    if task_type == "daily":
        return today_str or wib_today_str()
    if task_type == "weekly":
        return week_str or wib_iso_week_str()
    return ""


def is_task_completed_now(
    task_type: str,
    completed_flag: Any,
    last_completed_period: Any,
    today_str: Optional[str] = None,
    week_str: Optional[str] = None,
) -> bool:
    """Determine whether a task counts as completed in its current WIB period."""
    ttype = normalize_task_type(task_type)
    if ttype in ("daily", "weekly"):
        expected = current_task_period_key(ttype, today_str=today_str, week_str=week_str)
        return str(last_completed_period or "").strip() == expected
    return bool(completed_flag)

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
            now_iso,
        ))


def get_tasks_db() -> List[Dict[str, Any]]:
    """Retrieve all tasks sorted by sort_order and created_at, evaluating WIB daily/weekly resets."""
    today_key = wib_today_str()
    week_key = wib_iso_week_str()
    with get_db(write=False) as con:
        rows = con.execute("""
            SELECT id, text, priority, task_type, completed, completed_at, last_completed_period, created_at, sort_order
            FROM tasks
            ORDER BY sort_order ASC, created_at ASC
        """).fetchall()

        result: List[Dict[str, Any]] = []
        for r in rows:
            ttype = normalize_task_type(r["task_type"])
            last_period = str(r["last_completed_period"] or "").strip()
            is_done = is_task_completed_now(
                ttype,
                r["completed"],
                last_period,
                today_str=today_key,
                week_str=week_key,
            )
            result.append({
                "id": r["id"],
                "text": r["text"],
                "task_type": ttype,
                "priority": r["priority"] or "P1",
                "completed": is_done,
                "completed_at": r["completed_at"] if is_done else None,
                "last_completed_period": last_period if is_done else "",
                "created_at": r["created_at"],
            })
        return result


def save_tasks_db(tasks_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Replace all tasks atomically with the validated updated list and return normalized rows."""
    if not isinstance(tasks_list, list):
        raise ValueError("tasks_list must be a list")
    now_dt = wib_now()
    now_iso = now_dt.isoformat()
    today_key = now_dt.strftime("%Y-%m-%d")
    week_key = wib_iso_week_str(now_dt)

    seen_ids = set()
    rows = []
    for idx, t in enumerate(tasks_list):
        if not isinstance(t, dict):
            raise ValueError("Setiap item tugas harus berupa objek")
        text = str(t.get("text") or "").strip()
        if not text:
            continue
        tid = str(t.get("id") or "").strip() or f"task_{idx}_{uuid.uuid4().hex[:8]}"
        if tid in seen_ids:
            tid = f"{tid}_{uuid.uuid4().hex[:4]}"
        seen_ids.add(tid)

        ttype = normalize_task_type(t.get("task_type"))
        prio = str(t.get("priority") or "P1").strip() or "P1"
        if prio not in ("P0", "P1", "P2"):
            prio = "P1"

        completed_flag = bool(t.get("completed"))
        if ttype in ("daily", "weekly"):
            expected_period = current_task_period_key(ttype, today_str=today_key, week_str=week_key)
            raw_period = str(t.get("last_completed_period") or "").strip()
            if completed_flag:
                last_period = raw_period if raw_period == expected_period else expected_period
                comp_int = 1
                comp_at = str(t.get("completed_at") or now_iso)
            else:
                last_period = ""
                comp_int = 0
                comp_at = None
        else:
            last_period = ""
            comp_int = 1 if completed_flag else 0
            raw_comp_at = t.get("completed_at")
            comp_at = str(raw_comp_at) if (completed_flag and raw_comp_at) else (now_iso if completed_flag else None)

        rows.append((
            tid,
            text,
            prio,
            ttype,
            comp_int,
            comp_at,
            last_period,
            str(t.get("created_at") or now_iso),
            idx,
        ))
    with get_db() as con:
        con.execute("DELETE FROM tasks;")
        con.executemany("""
            INSERT INTO tasks (
                id, text, priority, task_type, completed, completed_at, last_completed_period, created_at, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, rows)
    return get_tasks_db()


def get_wishlist_db() -> List[Dict[str, Any]]:
    """Retrieve all wishlist items."""
    with get_db(write=False) as con:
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


def get_prayers_db() -> Dict[str, Any]:
    """Retrieve all prayer guides as a dictionary keyed by sholat_key."""
    with get_db(write=False) as con:
        rows = con.execute("""
            SELECT sholat_key, name, icon, theme, bacaan_sunnah, pembuka_doa, doa_khusus, doa_penutup
            FROM prayers
        """).fetchall()

        result = {}
        for r in rows:
            bacaan = safe_json_list(r["bacaan_sunnah"])
            result[r["sholat_key"]] = {
                "name": r["name"] or r["sholat_key"],
                "icon": r["icon"] or "",
                "theme": r["theme"] or "",
                "bacaan_sunnah": bacaan,
                "pembuka_doa": load_val(r["pembuka_doa"]),
                "doa_khusus": load_val(r["doa_khusus"]),
                "doa_penutup": load_val(r["doa_penutup"]),
            }
        return result


def save_prayers_db(prayers_dict: Dict[str, Any]) -> None:
    """Save or update full prayers collection with type validation."""
    if not isinstance(prayers_dict, dict):
        raise ValueError("Payload prayers harus berupa objek")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        for key, p in prayers_dict.items():
            clean_key = _validate_sholat_key(key)
            if not isinstance(p, dict):
                raise ValueError(f"Item doa '{clean_key}' harus berupa objek")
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
                clean_key,
                str(p.get("name") or clean_key.capitalize()),
                str(p.get("icon") or "🕌"),
                str(p.get("theme") or ""),
                json.dumps(bacaan, ensure_ascii=False),
                dump_val(p.get("pembuka_doa")),
                dump_val(p.get("doa_khusus")),
                dump_val(p.get("doa_penutup")),
                now_iso,
            ))


def update_prayer_single_db(sholat_key: str, payload: Dict[str, Any]) -> None:
    """Update custom prayer or sunnah reading for a single sholat."""
    clean_key = _validate_sholat_key(sholat_key)
    if not isinstance(payload, dict):
        raise ValueError("Payload doa harus berupa objek")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        existing = con.execute("SELECT * FROM prayers WHERE sholat_key = ?", (clean_key,)).fetchone()
        if existing:
            new_name = str(payload.get("name") or existing["name"] or clean_key.capitalize()) if "name" in payload else existing["name"]
            new_icon = str(payload.get("icon") or existing["icon"] or "🕌") if "icon" in payload else existing["icon"]
            new_doa = dump_val(payload.get("doa_khusus")) if "doa_khusus" in payload else existing["doa_khusus"]
            if "bacaan_sunnah" in payload:
                raw_bac = payload.get("bacaan_sunnah")
                new_bacaan = json.dumps(raw_bac if isinstance(raw_bac, list) else [], ensure_ascii=False)
            else:
                new_bacaan = existing["bacaan_sunnah"]
            new_pembuka = dump_val(payload.get("pembuka_doa")) if "pembuka_doa" in payload else existing["pembuka_doa"]
            new_penutup = dump_val(payload.get("doa_penutup")) if "doa_penutup" in payload else existing["doa_penutup"]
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
            """, (new_name, new_icon, new_doa, new_bacaan, new_pembuka, new_penutup, new_theme, now_iso, clean_key))
        else:
            raw_bac = payload.get("bacaan_sunnah")
            con.execute("""
                INSERT INTO prayers (
                    sholat_key, name, icon, theme, bacaan_sunnah, pembuka_doa, doa_khusus, doa_penutup, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                clean_key,
                str(payload.get("name") or clean_key.capitalize()),
                str(payload.get("icon") or "🕌"),
                str(payload.get("theme") or ""),
                json.dumps(raw_bac if isinstance(raw_bac, list) else [], ensure_ascii=False),
                dump_val(payload.get("pembuka_doa")),
                dump_val(payload.get("doa_khusus")),
                dump_val(payload.get("doa_penutup")),
                now_iso,
            ))


DEFAULT_PARTNER_VISION: Dict[str, Any] = {
    "affirmation": "Alhamdulillah, aku semakin tenang, jujur, dan siap dipertemukan dengan pasangan yang tepat serta menerima diriku seutuhnya.",
    "core_values": "• Menjaga ibadah & punya niat bertumbuh bersama\n• Jujur, dewasa secara emosional, komunikasi tenang saat ada masalah\n• Punya empati & menghargai keluarga",
    "daily_fit": "• Nyambung diajak ngobrol santai hingga serius\n• Saling dukung tujuan karier, kesehatan, dan hidup sederhana yang berkah\n• Suka suasana rumah yang hangat",
    "physical_pref": "• Rapi, bersih, menjaga kesehatan diri\n• Pembawaan lembut dan menenangkan saat dilihat",
    "self_readiness": "• Jaga sholat 5 waktu, bebas PMO, sehat secara medis (cauter & imun)\n• Terbuka soal masa lalu di momen serius dengan kepala tegak & bertanggung jawab",
    "updated_at": "",
}


def _normalize_partner_vision(raw: Any) -> Dict[str, Any]:
    """Normalize partner vision payload with safe defaults and bounded text fields."""
    if not isinstance(raw, dict):
        return dict(DEFAULT_PARTNER_VISION)
    return {
        "affirmation": str(raw.get("affirmation") if raw.get("affirmation") is not None else DEFAULT_PARTNER_VISION["affirmation"]).strip()[:400],
        "core_values": str(raw.get("core_values") if raw.get("core_values") is not None else DEFAULT_PARTNER_VISION["core_values"]).strip()[:3000],
        "daily_fit": str(raw.get("daily_fit") if raw.get("daily_fit") is not None else DEFAULT_PARTNER_VISION["daily_fit"]).strip()[:3000],
        "physical_pref": str(raw.get("physical_pref") if raw.get("physical_pref") is not None else DEFAULT_PARTNER_VISION["physical_pref"]).strip()[:3000],
        "self_readiness": str(raw.get("self_readiness") if raw.get("self_readiness") is not None else DEFAULT_PARTNER_VISION["self_readiness"]).strip()[:3000],
        "updated_at": str(raw.get("updated_at") or ""),
    }


def get_partner_vision_db() -> Dict[str, Any]:
    """Retrieve the partner vision document from app_settings, or defaults if unset."""
    with get_db(write=False) as con:
        row = con.execute("SELECT value, updated_at FROM app_settings WHERE key = 'partner_vision'").fetchone()
        if not row:
            return dict(DEFAULT_PARTNER_VISION)
        loaded = load_val(row["value"])
        normalized = _normalize_partner_vision(loaded)
        if not normalized["updated_at"] and row["updated_at"]:
            normalized["updated_at"] = str(row["updated_at"])
        return normalized


def save_partner_vision_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Persist validated partner vision document to app_settings."""
    if not isinstance(payload, dict):
        raise ValueError("Payload visi pasangan harus berupa objek")
    now_iso = wib_now().isoformat(timespec="seconds")
    normalized = _normalize_partner_vision(payload)
    normalized["updated_at"] = now_iso
    with get_db() as con:
        con.execute("""
            INSERT INTO app_settings (key, value, updated_at)
            VALUES ('partner_vision', ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value = excluded.value,
                updated_at = excluded.updated_at;
        """, (dump_val(normalized), now_iso))
    return normalized
