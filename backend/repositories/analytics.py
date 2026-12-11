"""SQLite repository for cross-module Analytics, Consistency Heatmap, and Correlations."""

from __future__ import annotations

import json
import math
import sqlite3
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from backend.db import get_db
from backend.repositories.career import _normalize_career_payload
from backend.repositories.compass import _normalize_compass_payload
from backend.repositories.health import _parse_iso_wib
from backend.repositories.journals import _is_journal_meaningful
from backend.repositories.schedule import SCHEDULE_WEEKDAYS, _normalize_schedule_payload
from backend.repositories.trackers import DEFAULT_IBADAH, is_task_completed_now, normalize_task_type
from backend.utils import load_val, safe_json_list, strip_html, wib_iso_week_str, wib_now

VALID_ANALYTICS_RANGES = ("7d", "30d", "90d", "all")

WEEKDAY_NAMES_ID = ("Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu")
WEEKDAY_SHORT_ID = ("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min")


def _safe_date(raw: str) -> Optional[date]:
    try:
        return datetime.strptime(str(raw), "%Y-%m-%d").date()
    except Exception:
        return None


def _pearson_r(xs: List[float], ys: List[float]) -> Optional[float]:
    """Compute sample Pearson correlation coefficient r, returning None when variance/samples are insufficient."""
    n = len(xs)
    if n < 4 or n != len(ys):
        return None
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    den_x = sum((x - mean_x) ** 2 for x in xs)
    den_y = sum((y - mean_y) ** 2 for y in ys)
    if den_x <= 1e-9 or den_y <= 1e-9:
        return None
    r = num / math.sqrt(den_x * den_y)
    return round(max(-1.0, min(1.0, r)), 2)


def _avg_or_none(vals: List[float], digits: int = 2) -> Optional[float]:
    if not vals:
        return None
    return round(sum(vals) / len(vals), digits)


def _schedule_total_for_date(blocks: List[Dict[str, Any]], d_obj: date) -> int:
    """Count scheduled blocks active on d_obj using the exact weekday/once semantics of SchedulePage."""
    wcode = SCHEDULE_WEEKDAYS[d_obj.weekday()]
    d_str = d_obj.isoformat()
    count = 0
    for b in blocks:
        if b.get("repeat_type") == "once":
            if b.get("date") == d_str:
                count += 1
        elif wcode in (b.get("days") or []):
            count += 1
    return count


def _time_slot_label(hour_wib: int) -> Tuple[str, str]:
    """Map hour (0..23 WIB) to a clear behavioral risk window."""
    if 5 <= hour_wib <= 11:
        return ("pagi", "Pagi (05:00–11:59)")
    if 12 <= hour_wib <= 16:
        return ("siang", "Siang (12:00–16:59)")
    if 17 <= hour_wib <= 20:
        return ("sore", "Sore (17:00–20:59)")
    return ("malam", "Malam / Dini Hari (21:00–04:59)")


def _compute_heatmap_level(score: int, has_activity: bool) -> int:
    if not has_activity or score <= 0:
        return 0
    if score < 35:
        return 1
    if score < 65:
        return 2
    if score < 85:
        return 3
    return 4


def _build_comparison(
    comp_id: str,
    title: str,
    subtitle: str,
    unit: str,
    label_a: str,
    vals_a: List[float],
    label_b: str,
    vals_b: List[float],
    pearson_r: Optional[float] = None,
) -> Dict[str, Any]:
    """Construct a structured A vs B cross-module comparison card."""
    avg_a = _avg_or_none(vals_a, 2)
    avg_b = _avg_or_none(vals_b, 2)
    diff = round(avg_a - avg_b, 2) if (avg_a is not None and avg_b is not None) else None
    ready = len(vals_a) >= 2 and len(vals_b) >= 2
    return {
        "id": comp_id,
        "title": title,
        "subtitle": subtitle,
        "unit": unit,
        "group_a": {"label": label_a, "avg": avg_a, "count": len(vals_a)},
        "group_b": {"label": label_b, "avg": avg_b, "count": len(vals_b)},
        "diff": diff,
        "pearson_r": pearson_r,
        "ready": ready,
    }


def _collect_snapshots(con: sqlite3.Connection) -> Dict[str, Any]:
    """Read all domain tables inside a single read-only SQLite connection."""
    journal_rows = con.execute("""
        SELECT date, title, mood, focus, gratitude, body, reflection_good, reflection_better, tags, images, word_count
        FROM journals
        ORDER BY date ASC
    """).fetchall()

    ibadah_rows = con.execute("""
        SELECT date, sholat_wajib, sholat_sunnah
        FROM ibadah
        ORDER BY date ASC
    """).fetchall()

    settings_rows = con.execute("SELECT key, value FROM app_settings").fetchall()
    settings_map = {str(r["key"]): r["value"] for r in settings_rows}

    pmo_rows = con.execute("""
        SELECT id, relapse_at, trigger, mood_before, streak_before_hours
        FROM pmo_relapses
        ORDER BY relapse_at DESC
    """).fetchall()

    task_rows = con.execute("""
        SELECT id, priority, task_type, completed, completed_at, last_completed_period, created_at
        FROM tasks
    """).fetchall()
    wishlist_rows = con.execute("SELECT id, acquired, acquired_at, cost FROM wishlist").fetchall()
    health_row = con.execute("SELECT data FROM health_roadmap WHERE key = 'main'").fetchone()
    comic_rows = con.execute("SELECT id, type, status, last_chapter FROM comics").fetchall()

    return {
        "journals": journal_rows,
        "ibadah": ibadah_rows,
        "settings": settings_map,
        "pmo_relapses": pmo_rows,
        "tasks": task_rows,
        "wishlist": wishlist_rows,
        "health_raw": health_row["data"] if health_row else "{}",
        "comics": comic_rows,
    }


def get_analytics_db(range_key: str = "30d") -> Dict[str, Any]:
    """Compute cross-module analytics, heatmap, habit correlations, and insights from SQLite."""
    normalized_range = str(range_key or "30d").strip().lower()
    if normalized_range not in VALID_ANALYTICS_RANGES:
        raise ValueError("Parameter range harus salah satu dari: 7d, 30d, 90d, all")

    with get_db(write=False) as con:
        snap = _collect_snapshots(con)

    today_dt = wib_now().date()
    today_str = today_dt.isoformat()

    # 1. Index Journals
    journals_by_date: Dict[str, Dict[str, Any]] = {}
    for r in snap["journals"]:
        d_str = str(r["date"] or "")
        if not _safe_date(d_str):
            continue
        raw_body = r["body"] or ""
        plain_body = strip_html(raw_body)
        title = (r["title"] or "").strip()
        focus = (r["focus"] or "").strip()
        mood = max(0, min(5, int(r["mood"] or 0)))
        refl_good = (r["reflection_good"] or "").strip()
        refl_better = (r["reflection_better"] or "").strip()
        grat = safe_json_list(r["gratitude"])
        tags = [str(t).strip() for t in safe_json_list(r["tags"]) if str(t or "").strip()]
        images = [str(im).strip() for im in safe_json_list(r["images"]) if str(im or "").strip()]
        meaningful = _is_journal_meaningful(
            title, focus, plain_body, raw_body, grat, refl_good, refl_better, tags, images, mood
        )
        if not meaningful:
            continue
        wc = int(r["word_count"] or (len(plain_body.split()) if plain_body else 0))
        journals_by_date[d_str] = {
            "title": title or focus or d_str,
            "mood": mood,
            "word_count": wc,
            "has_gratitude": any(str(g or "").strip() for g in grat),
            "has_reflection": bool(refl_good or refl_better),
            "tags": tags,
        }

    # 2. Index Ibadah
    ibadah_by_date: Dict[str, Dict[str, Any]] = {}
    for r in snap["ibadah"]:
        d_str = str(r["date"] or "")
        if not _safe_date(d_str):
            continue
        wajib = dict(DEFAULT_IBADAH["sholat_wajib"])
        sunnah = dict(DEFAULT_IBADAH["sholat_sunnah"])
        try:
            lw = json.loads(r["sholat_wajib"] or "{}")
            if isinstance(lw, dict):
                for k, v in lw.items():
                    wajib[str(k)] = bool(v)
        except Exception:
            pass
        try:
            ls = json.loads(r["sholat_sunnah"] or "{}")
            if isinstance(ls, dict):
                for k, v in ls.items():
                    sunnah[str(k)] = bool(v)
        except Exception:
            pass
        if sunnah.get("jumat"):
            wajib["dzuhur"] = True
        wajib_done = sum(1 for k in DEFAULT_IBADAH["sholat_wajib"] if wajib.get(k))
        sunnah_done = sum(1 for k in DEFAULT_IBADAH["sholat_sunnah"] if sunnah.get(k))
        ibadah_by_date[d_str] = {
            "wajib_done": wajib_done,
            "sunnah_done": sunnah_done,
            "subuh": bool(wajib.get("subuh")),
            "has_any": (wajib_done > 0 or sunnah_done > 0),
        }

    # 3. Parse Career & Schedule from app_settings (safe fallback without write)
    settings_map = snap["settings"]
    career_data = _normalize_career_payload(load_val(settings_map.get("career_roadmap")))
    career_targets = (career_data.get("phase1") or {}).get("daily_targets") or []
    career_valid_ids = {str(t.get("id")) for t in career_targets if isinstance(t, dict) and t.get("id")}
    career_logs_raw = career_data.get("daily_logs") or {}
    career_logs: Dict[str, int] = {}
    for d_str, done_ids in career_logs_raw.items():
        if _safe_date(d_str) and isinstance(done_ids, list):
            if career_valid_ids:
                cnt = len({str(x) for x in done_ids if str(x) in career_valid_ids})
            else:
                cnt = len({str(x) for x in done_ids if x})
            if cnt > 0:
                career_logs[d_str] = cnt

    schedule_data = _normalize_schedule_payload(load_val(settings_map.get("schedule_planner")))
    schedule_blocks = schedule_data.get("blocks") or []
    schedule_valid_ids = {str(b.get("id")) for b in schedule_blocks if b.get("id")}
    schedule_comp_raw = schedule_data.get("completions") or {}
    schedule_done_by_date: Dict[str, int] = {}
    for d_str, done_ids in schedule_comp_raw.items():
        if _safe_date(d_str) and isinstance(done_ids, list):
            cnt = len({str(x) for x in done_ids if str(x) in schedule_valid_ids})
            if cnt > 0:
                schedule_done_by_date[d_str] = cnt

    # 4. Parse PMO Relapses & Clean Streak
    pmo_clean_since = str(settings_map.get("pmo_clean_since") or "2026-11-21T09:30:00+07:00")
    try:
        clean_dt = _parse_iso_wib(pmo_clean_since)
        current_pmo_hours = max(0.0, (wib_now() - clean_dt).total_seconds() / 3600.0)
    except Exception:
        current_pmo_hours = 0.0

    longest_pmo_hours = current_pmo_hours
    pmo_relapses_by_date: Dict[str, int] = defaultdict(int)
    pmo_events: List[Dict[str, Any]] = []
    for r in snap["pmo_relapses"]:
        sb = float(r["streak_before_hours"] or 0.0)
        if sb > longest_pmo_hours:
            longest_pmo_hours = sb
        rel_at = str(r["relapse_at"] or "")
        d_str = ""
        hour_wib = None
        try:
            dt = _parse_iso_wib(rel_at)
            d_str = dt.date().isoformat()
            hour_wib = dt.hour
            pmo_relapses_by_date[d_str] += 1
        except Exception:
            pass
        pmo_events.append({
            "date": d_str,
            "hour": hour_wib,
            "trigger": str(r["trigger"] or "").strip(),
            "mood_before": str(r["mood_before"] or "").strip(),
            "streak_before_hours": sb,
        })

    # 5. Determine date span boundaries
    all_dates: List[date] = []
    for d_map in (journals_by_date, ibadah_by_date, career_logs, schedule_done_by_date, pmo_relapses_by_date):
        for k in d_map:
            parsed_d = _safe_date(k)
            if parsed_d and parsed_d <= today_dt:
                all_dates.append(parsed_d)

    first_tracked_dt = min(all_dates) if all_dates else today_dt
    earliest_schedule_dt = min(
        (_safe_date(k) for k in schedule_done_by_date if _safe_date(k) is not None),
        default=None,
    )
    earliest_career_dt = min(
        (_safe_date(k) for k in career_logs if _safe_date(k) is not None),
        default=None,
    )

    # Heatmap spans 26 weeks (aligned Mon->Sun ending current Sunday/today), or 52 weeks if history > 180 days
    days_since_first = (today_dt - first_tracked_dt).days
    heatmap_weeks = 52 if days_since_first > 180 else 26
    # Start on Monday (heatmap_weeks - 1) weeks before this week's Monday
    this_monday = today_dt - timedelta(days=today_dt.weekday())
    heatmap_start_dt = this_monday - timedelta(weeks=heatmap_weeks - 1)

    if normalized_range == "7d":
        range_start_dt = today_dt - timedelta(days=6)
    elif normalized_range == "30d":
        range_start_dt = today_dt - timedelta(days=29)
    elif normalized_range == "90d":
        range_start_dt = today_dt - timedelta(days=89)
    else:
        span_days = max(13, (today_dt - first_tracked_dt).days)
        range_start_dt = today_dt - timedelta(days=min(364, span_days))

    build_start = min(heatmap_start_dt, range_start_dt, first_tracked_dt)

    def build_day_record(d_obj: date) -> Dict[str, Any]:
        d_str = d_obj.isoformat()
        j = journals_by_date.get(d_str)
        ib = ibadah_by_date.get(d_str)
        sch_total = _schedule_total_for_date(schedule_blocks, d_obj)
        sch_done = min(sch_total, schedule_done_by_date.get(d_str, 0)) if sch_total > 0 else 0
        sch_pct = round((sch_done / sch_total) * 100) if sch_total > 0 else 0

        car_total = len(career_targets)
        car_done = min(car_total, career_logs.get(d_str, 0)) if car_total > 0 else 0
        car_pct = round((car_done / car_total) * 100) if car_total > 0 else 0

        has_j = j is not None
        wajib_done = ib["wajib_done"] if ib else 0
        sunnah_done = ib["sunnah_done"] if ib else 0
        has_ib_row = ib is not None and ib["has_any"]
        rel_cnt = pmo_relapses_by_date.get(d_str, 0)

        has_activity = bool(has_j or has_ib_row or sch_done > 0 or car_done > 0 or rel_cnt > 0)
        if has_activity:
            # Fairly weight pillars active by d_obj so newly adopted modules don't penalize earlier dates
            earned = (wajib_done / 5.0) * 35.0 + (25.0 if has_j else 0.0)
            possible = 60.0
            if sch_total > 0 and earliest_schedule_dt is not None and d_obj >= earliest_schedule_dt:
                earned += (sch_done / sch_total) * 25.0
                possible += 25.0
            if car_total > 0 and earliest_career_dt is not None and d_obj >= earliest_career_dt:
                earned += (car_done / car_total) * 15.0
                possible += 15.0
            score = int(round(max(0.0, min(100.0, (earned / possible) * 100.0))))
        else:
            score = 0

        return {
            "date": d_str,
            "weekday_idx": d_obj.weekday(),
            "has_journal": has_j,
            "journal_title": j["title"] if j else "",
            "mood": j["mood"] if j else 0,
            "word_count": j["word_count"] if j else 0,
            "has_gratitude": j["has_gratitude"] if j else False,
            "has_reflection": j["has_reflection"] if j else False,
            "tags": j["tags"] if j else [],
            "has_ibadah_row": ib is not None,
            "wajib_done": wajib_done,
            "sunnah_done": sunnah_done,
            "subuh": ib["subuh"] if ib else False,
            "schedule_done": sch_done,
            "schedule_total": sch_total,
            "schedule_pct": sch_pct,
            "career_done": car_done,
            "career_total": car_total,
            "career_pct": car_pct,
            "pmo_relapses": rel_cnt,
            "has_activity": has_activity,
            "consistency_score": score,
            "heatmap_level": _compute_heatmap_level(score, has_activity),
        }

    records_by_date: Dict[str, Dict[str, Any]] = {}
    cur_dt = build_start
    while cur_dt <= today_dt:
        rec = build_day_record(cur_dt)
        records_by_date[rec["date"]] = rec
        cur_dt += timedelta(days=1)

    # 6. Build series & heatmap slices
    daily_series: List[Dict[str, Any]] = []
    cur_dt = range_start_dt
    while cur_dt <= today_dt:
        rec = records_by_date[cur_dt.isoformat()]
        daily_series.append({
            "date": rec["date"],
            "consistency_score": rec["consistency_score"],
            "mood": rec["mood"],
            "wajib_done": rec["wajib_done"],
            "sunnah_done": rec["sunnah_done"],
            "schedule_pct": rec["schedule_pct"],
            "career_pct": rec["career_pct"],
            "word_count": rec["word_count"],
            "has_journal": rec["has_journal"],
            "has_activity": rec["has_activity"],
            "pmo_relapses": rec["pmo_relapses"],
        })
        cur_dt += timedelta(days=1)

    heatmap_days: List[Dict[str, Any]] = []
    cur_dt = heatmap_start_dt
    while cur_dt <= today_dt:
        rec = records_by_date[cur_dt.isoformat()]
        heatmap_days.append({
            "date": rec["date"],
            "weekday_idx": rec["weekday_idx"],
            "score": rec["consistency_score"],
            "level": rec["heatmap_level"],
            "has_journal": rec["has_journal"],
            "mood": rec["mood"],
            "wajib_done": rec["wajib_done"],
            "sunnah_done": rec["sunnah_done"],
            "schedule_done": rec["schedule_done"],
            "schedule_total": rec["schedule_total"],
            "career_done": rec["career_done"],
            "career_total": rec["career_total"],
            "pmo_relapses": rec["pmo_relapses"],
        })
        cur_dt += timedelta(days=1)

    # 7. Evaluate summary & correlation cohorts over tracked window inside selected range
    eval_start_dt = max(range_start_dt, first_tracked_dt)
    if eval_start_dt > today_dt:
        eval_start_dt = today_dt
    eval_records = [
        records_by_date[d_str]
        for d_str in sorted(records_by_date.keys())
        if eval_start_dt.isoformat() <= d_str <= today_str
    ]

    active_records = [r for r in eval_records if r["has_activity"]]
    mood_records = [r for r in eval_records if r["mood"] > 0]
    ibadah_records = [r for r in eval_records if r["has_ibadah_row"]]
    journal_records = [r for r in eval_records if r["has_journal"]]
    relapses_in_range = sum(r["pmo_relapses"] for r in eval_records)

    avg_consistency = round(sum(r["consistency_score"] for r in eval_records) / len(eval_records)) if eval_records else 0
    avg_mood = _avg_or_none([float(r["mood"]) for r in mood_records], 2)
    wajib_pct = (
        round((sum(r["wajib_done"] for r in ibadah_records) / (len(ibadah_records) * 5)) * 100)
        if ibadah_records
        else 0
    )
    total_sunnah = sum(r["sunnah_done"] for r in eval_records)

    sch_eval_records = [
        r for r in eval_records
        if r["schedule_total"] > 0
        and earliest_schedule_dt is not None
        and r["date"] >= earliest_schedule_dt.isoformat()
    ]
    if not sch_eval_records:
        sch_eval_records = [r for r in eval_records if r["schedule_done"] > 0]
    sch_total_sum = sum(r["schedule_total"] for r in sch_eval_records)
    schedule_pct_avg = (
        round((sum(r["schedule_done"] for r in sch_eval_records) / sch_total_sum) * 100)
        if sch_total_sum > 0
        else 0
    )

    car_earliest = min((_safe_date(k) for k in career_logs if _safe_date(k) is not None), default=None)
    car_eval_records = [
        r for r in eval_records
        if r["career_total"] > 0
        and car_earliest is not None
        and r["date"] >= car_earliest.isoformat()
    ]
    car_total_sum = sum(r["career_total"] for r in car_eval_records)
    career_pct_avg = (
        round((sum(r["career_done"] for r in car_eval_records) / car_total_sum) * 100)
        if car_total_sum > 0
        else 0
    )

    summary = {
        "range": normalized_range,
        "range_days": len(daily_series),
        "tracked_days": len(eval_records),
        "active_days": len(active_records),
        "first_tracked_date": first_tracked_dt.isoformat() if all_dates else None,
        "avg_consistency": avg_consistency,
        "avg_mood": avg_mood,
        "mood_days": len(mood_records),
        "journal_count": len(journal_records),
        "total_words": sum(r["word_count"] for r in journal_records),
        "wajib_completion_pct": wajib_pct,
        "ibadah_days": len(ibadah_records),
        "total_sunnah": total_sunnah,
        "schedule_completion_pct": schedule_pct_avg,
        "career_completion_pct": career_pct_avg,
        "current_pmo_streak_hours": round(current_pmo_hours, 1),
        "longest_pmo_streak_hours": round(longest_pmo_hours, 1),
        "current_pmo_streak_days": round(current_pmo_hours / 24.0, 1),
        "longest_pmo_streak_days": round(longest_pmo_hours / 24.0, 1),
        "relapses_in_range": relapses_in_range,
    }

    # 8. Cross-Module Habit Correlations (computed over evaluated records in selected range)
    mood_and_ibadah = [r for r in eval_records if r["mood"] > 0 and r["has_ibadah_row"]]
    r_wajib_mood = _pearson_r(
        [float(r["wajib_done"]) for r in mood_and_ibadah],
        [float(r["mood"]) for r in mood_and_ibadah],
    )
    comp_wajib = _build_comparison(
        comp_id="wajib_to_mood",
        title="Sholat Wajib vs Suasana Hati",
        subtitle="Membandingkan rata-rata mood saat sholat wajib hampir penuh/penuh (4–5/5) vs <= 3/5",
        unit="/5",
        label_a="Sholat Wajib 4–5/5",
        vals_a=[float(r["mood"]) for r in mood_and_ibadah if r["wajib_done"] >= 4],
        label_b="Sholat Wajib <= 3/5",
        vals_b=[float(r["mood"]) for r in mood_and_ibadah if r["wajib_done"] <= 3],
        pearson_r=r_wajib_mood,
    )

    r_sunnah_mood = _pearson_r(
        [float(r["sunnah_done"]) for r in mood_and_ibadah],
        [float(r["mood"]) for r in mood_and_ibadah],
    )
    comp_sunnah = _build_comparison(
        comp_id="sunnah_to_mood",
        title="Sholat Sunnah vs Suasana Hati",
        subtitle="Efek menjalankan minimal 1 sholat sunnah (Tahajud/Dhuha/Taubat/Hajat) terhadap mood harian",
        unit="/5",
        label_a="Ada Sholat Sunnah (>=1)",
        vals_a=[float(r["mood"]) for r in mood_and_ibadah if r["sunnah_done"] >= 1],
        label_b="Tanpa Sunnah (0)",
        vals_b=[float(r["mood"]) for r in mood_and_ibadah if r["sunnah_done"] == 0],
        pearson_r=r_sunnah_mood,
    )

    comp_subuh = _build_comparison(
        comp_id="subuh_to_ibadah",
        title="Efek Sholat Subuh ke Total Ibadah",
        subtitle="Apakah menjaga sholat Subuh memengaruhi kelengkapan total sholat wajib seharian",
        unit="/5",
        label_a="Subuh Terjaga",
        vals_a=[float(r["wajib_done"]) for r in ibadah_records if r["subuh"]],
        label_b="Subuh Terlewat",
        vals_b=[float(r["wajib_done"]) for r in ibadah_records if not r["subuh"]],
    )

    comp_gratitude = _build_comparison(
        comp_id="gratitude_to_mood",
        title="Refleksi & Syukur vs Suasana Hati",
        subtitle="Perbandingan mood pada hari mengisi gratitude/refleksi vs menulis catatan singkat saja",
        unit="/5",
        label_a="Isi Syukur / Refleksi",
        vals_a=[float(r["mood"]) for r in mood_records if r["has_gratitude"] or r["has_reflection"]],
        label_b="Tanpa Syukur & Refleksi",
        vals_b=[float(r["mood"]) for r in mood_records if not (r["has_gratitude"] or r["has_reflection"])],
    )

    # Also compare clean vs relapse day mood when relapses happened inside eval window
    comp_pmo_mood = _build_comparison(
        comp_id="clean_vs_relapse_mood",
        title="Hari Bersih PMO vs Hari Relapse",
        subtitle="Perbandingan rata-rata suasana hati pada hari bersih vs hari terjadi relapse PMO",
        unit="/5",
        label_a="Hari Bersih PMO",
        vals_a=[float(r["mood"]) for r in mood_records if r["pmo_relapses"] == 0],
        label_b="Hari Terjadi Relapse",
        vals_b=[float(r["mood"]) for r in mood_records if r["pmo_relapses"] > 0],
    )

    habit_impacts = [comp_wajib, comp_sunnah, comp_subuh, comp_gratitude, comp_pmo_mood]

    # 9. Weekday profile (Mon -> Sun)
    weekday_profile: List[Dict[str, Any]] = []
    for wd_idx in range(7):
        wd_recs = [r for r in eval_records if r["weekday_idx"] == wd_idx]
        wd_moods = [float(r["mood"]) for r in wd_recs if r["mood"] > 0]
        wd_ib = [float(r["wajib_done"]) for r in wd_recs if r["has_ibadah_row"]]
        wd_scores = [float(r["consistency_score"]) for r in wd_recs]
        weekday_profile.append({
            "weekday_idx": wd_idx,
            "name": WEEKDAY_NAMES_ID[wd_idx],
            "short": WEEKDAY_SHORT_ID[wd_idx],
            "days": len(wd_recs),
            "avg_consistency": round(sum(wd_scores) / len(wd_scores)) if wd_scores else 0,
            "avg_mood": _avg_or_none(wd_moods, 2),
            "avg_wajib": _avg_or_none(wd_ib, 2),
        })

    # 10. Mood distribution & Tag -> Mood correlations
    mood_dist_counter = Counter(r["mood"] for r in mood_records)
    mood_distribution = [
        {"rating": star, "count": int(mood_dist_counter.get(star, 0))}
        for star in (5, 4, 3, 2, 1)
    ]

    tag_stats: Dict[str, Dict[str, Any]] = {}
    for r in journal_records:
        seen_tags_today = set()
        for raw_tag in r["tags"]:
            t_clean = raw_tag.lstrip("#").strip()
            t_key = t_clean.lower()
            if not t_key or t_key in seen_tags_today:
                continue
            seen_tags_today.add(t_key)
            entry = tag_stats.setdefault(t_key, {"tag": t_clean, "count": 0, "moods": []})
            entry["count"] += 1
            if r["mood"] > 0:
                entry["moods"].append(float(r["mood"]))

    top_tags = sorted(
        [
            {
                "tag": v["tag"],
                "count": v["count"],
                "avg_mood": _avg_or_none(v["moods"], 2),
            }
            for v in tag_stats.values()
        ],
        key=lambda x: (-x["count"], -(x["avg_mood"] or 0.0), x["tag"].lower()),
    )[:10]

    # 11. PMO Trigger & Risk Time-of-Day Pattern Analysis (all historical relapses)
    slot_counts = {
        "pagi": {"key": "pagi", "label": "Pagi (05:00–11:59)", "count": 0},
        "siang": {"key": "siang", "label": "Siang (12:00–16:59)", "count": 0},
        "sore": {"key": "sore", "label": "Sore (17:00–20:59)", "count": 0},
        "malam": {"key": "malam", "label": "Malam / Dini Hari (21:00–04:59)", "count": 0},
    }
    trigger_counter: Counter[str] = Counter()
    mood_before_counter: Counter[str] = Counter()
    nonzero_streaks: List[float] = []
    for ev in pmo_events:
        if ev["hour"] is not None:
            skey, _ = _time_slot_label(int(ev["hour"]))
            slot_counts[skey]["count"] += 1
        if ev["trigger"]:
            trigger_counter[ev["trigger"]] += 1
        if ev["mood_before"]:
            mood_before_counter[ev["mood_before"]] += 1
        if ev["streak_before_hours"] > 0:
            nonzero_streaks.append(ev["streak_before_hours"])

    total_pmo = len(pmo_events)
    time_windows = []
    for skey in ("pagi", "siang", "sore", "malam"):
        sc = slot_counts[skey]
        pct = round((sc["count"] / total_pmo) * 100) if total_pmo > 0 else 0
        time_windows.append({**sc, "pct": pct})

    peak_window = max(time_windows, key=lambda w: w["count"]) if total_pmo > 0 else None
    pmo_patterns = {
        "total_relapses": total_pmo,
        "current_streak_hours": round(current_pmo_hours, 1),
        "longest_streak_hours": round(longest_pmo_hours, 1),
        "avg_streak_before_relapse_hours": _avg_or_none(nonzero_streaks, 1) or 0.0,
        "peak_window": peak_window if (peak_window and peak_window["count"] > 0) else None,
        "time_windows": time_windows,
        "top_triggers": [{"label": k, "count": int(v)} for k, v in trigger_counter.most_common(5)],
        "top_moods_before": [{"label": k, "count": int(v)} for k, v in mood_before_counter.most_common(5)],
    }

    # 12. Pillars Snapshot (Tasks, Health, Comics, Wishlist, Career)
    t_rows = snap["tasks"]
    week_str = wib_iso_week_str(wib_now())
    daily_total = 0
    daily_done = 0
    weekly_total = 0
    weekly_done = 0
    once_total = 0
    once_done = 0
    for t in t_rows:
        ttype = normalize_task_type(t["task_type"])
        is_done = is_task_completed_now(
            ttype,
            t["completed"],
            t["last_completed_period"],
            today_str=today_str,
            week_str=week_str,
        )
        if ttype == "daily":
            daily_total += 1
            if is_done:
                daily_done += 1
        elif ttype == "weekly":
            weekly_total += 1
            if is_done:
                weekly_done += 1
        else:
            once_total += 1
            if is_done:
                once_done += 1
    tasks_done = daily_done + weekly_done + once_done
    tasks_active = len(t_rows) - tasks_done
    p0_active = 0

    try:
        health_data = json.loads(snap["health_raw"] or "{}")
        if not isinstance(health_data, dict):
            health_data = {}
    except Exception:
        health_data = {}
    h_phases = health_data.get("phases") if isinstance(health_data.get("phases"), list) else []
    h_items_total = 0
    h_items_done = 0
    for ph in h_phases:
        if isinstance(ph, dict) and isinstance(ph.get("action_items"), list):
            for it in ph["action_items"]:
                if isinstance(it, dict):
                    h_items_total += 1
                    if it.get("done"):
                        h_items_done += 1

    c_rows = snap["comics"]
    comics_by_status = Counter(str(c["status"] or "reading") for c in c_rows)
    comics_chapters = sum(max(0, int(c["last_chapter"] or 0)) for c in c_rows)

    w_rows = snap["wishlist"]
    wish_acquired = sum(1 for w in w_rows if int(w["acquired"] or 0) == 1)

    pillars_snapshot = {
        "tasks": {
            "total": len(t_rows),
            "done": tasks_done,
            "active": tasks_active,
            "p0_active": p0_active,
            "daily_total": daily_total,
            "daily_done": daily_done,
            "weekly_total": weekly_total,
            "weekly_done": weekly_done,
            "once_active": once_total - once_done,
            "once_done": once_done,
        },
        "health": {
            "starting_weight": health_data.get("starting_weight", 104),
            "current_weight": health_data.get("current_weight", health_data.get("starting_weight", 104)),
            "target_weight": health_data.get("target_weight", 70),
            "items_done": h_items_done,
            "items_total": h_items_total,
        },
        "comics": {
            "total": len(c_rows),
            "reading": int(comics_by_status.get("reading", 0)),
            "completed": int(comics_by_status.get("completed", 0)),
            "hiatus": int(comics_by_status.get("hiatus", 0)),
            "planned": int(comics_by_status.get("planned", 0)),
            "total_chapters": comics_chapters,
        },
        "wishlist": {
            "total": len(w_rows),
            "acquired": wish_acquired,
            "pending": len(w_rows) - wish_acquired,
        },
        "career": {
            "active_branch": career_data.get("active_branch") or "",
            "daily_targets_count": len(career_targets),
            "logged_days": len(career_logs),
        },
    }

    # 13. Synthesize strictly data-backed Insight Cards
    insights: List[Dict[str, Any]] = []

    if comp_pmo_mood["ready"] and comp_pmo_mood["diff"] is not None and comp_pmo_mood["diff"] >= 0.35:
        insights.append({
            "tone": "positive",
            "icon": "⚔️",
            "title": "Hari Bersih PMO Menjaga Kestabilan Mood",
            "text": (
                f"Pada {comp_pmo_mood['group_a']['count']} hari bersih PMO, rata-rata mood-mu "
                f"{comp_pmo_mood['group_a']['avg']}/5 vs {comp_pmo_mood['group_b']['avg']}/5 "
                f"saat hari relapse (+{comp_pmo_mood['diff']:.2f} poin)."
            ),
        })

    if comp_wajib["ready"] and comp_wajib["diff"] is not None:
        d = comp_wajib["diff"]
        pr_w = comp_wajib.get("pearson_r")
        if d >= 0.2 or (pr_w is not None and pr_w >= 0.25):
            r_note = f" (korelasi r = +{pr_w:.2f})" if pr_w is not None and pr_w > 0 else ""
            insights.append({
                "tone": "positive",
                "icon": "🕌",
                "title": "Ibadah Wajib Berkaitan Positif dengan Mood",
                "text": (
                    f"Saat sholat wajib 4–5/5 ({comp_wajib['group_a']['count']} hari), rata-rata mood "
                    f"{comp_wajib['group_a']['avg']}/5 vs {comp_wajib['group_b']['avg']}/5 saat <=3/5{r_note}."
                ),
            })

    if comp_subuh["ready"] and comp_subuh["diff"] is not None and comp_subuh["diff"] >= 0.4:
        insights.append({
            "tone": "positive",
            "icon": "🌅",
            "title": "Efek Domino Sholat Subuh",
            "text": (
                f"Saat Subuh terjaga ({comp_subuh['group_a']['count']} hari), rata-rata total wajibmu mencapai "
                f"{comp_subuh['group_a']['avg']}/5 — lebih tinggi +{comp_subuh['diff']:.2f} waktu dibanding hari Subuh terlewat."
            ),
        })

    if pmo_patterns["peak_window"]:
        pw = pmo_patterns["peak_window"]
        top_trig = pmo_patterns["top_triggers"][0]["label"] if pmo_patterns["top_triggers"] else "Belum tercatat"
        insights.append({
            "tone": "warning",
            "icon": "🛡️",
            "title": f"Zona Paling Rawan Relapse: {pw['label']}",
            "text": (
                f"{pw['pct']}% ({pw['count']} dari {total_pmo} catatan) terjadi pada waktu ini. "
                f"Pemicu tersering: \"{top_trig}\"."
            ),
        })

    # Strongest vs weakest weekday (only if at least 4 distinct weekdays have >= 1 active day)
    active_wd = [w for w in weekday_profile if w["days"] > 0 and w["avg_consistency"] > 0]
    if len(active_wd) >= 4:
        best_wd = max(active_wd, key=lambda w: (w["avg_consistency"], w["avg_mood"] or 0.0))
        low_wd = min(active_wd, key=lambda w: (w["avg_consistency"], w["avg_mood"] or 0.0))
        if best_wd["weekday_idx"] != low_wd["weekday_idx"] and best_wd["avg_consistency"] - low_wd["avg_consistency"] >= 10:
            insights.append({
                "tone": "info",
                "icon": "📅",
                "title": f"Ritme Mingguan: Puncak di Hari {best_wd['name']}",
                "text": (
                    f"Skor disiplin tertinggi ada di hari {best_wd['name']} ({best_wd['avg_consistency']}%), "
                    f"sedangkan yang paling rawan turun adalah hari {low_wd['name']} ({low_wd['avg_consistency']}%)."
                ),
            })

    tags_with_mood = [t for t in top_tags if t["count"] >= 2 and t["avg_mood"] is not None]
    if len(tags_with_mood) >= 2:
        best_tag = max(tags_with_mood, key=lambda t: t["avg_mood"])
        low_tag = min(tags_with_mood, key=lambda t: t["avg_mood"])
        if best_tag["tag"] != low_tag["tag"] and best_tag["avg_mood"] - low_tag["avg_mood"] >= 0.5:
            insights.append({
                "tone": "info",
                "icon": "🏷️",
                "title": "Korelasi Tema Tag Jurnal vs Suasana Hati",
                "text": (
                    f"Catatan bertag #{best_tag['tag']} memiliki rata-rata mood {best_tag['avg_mood']}/5 "
                    f"({best_tag['count']} hari), lebih tinggi dibanding #{low_tag['tag']} ({low_tag['avg_mood']}/5)."
                ),
            })

    if not insights:
        insights.append({
            "tone": "info",
            "icon": "🌱",
            "title": "Terus Kumpulkan Data Harian",
            "text": (
                "Pola korelasi otomatis akan semakin tajam setelah tercatat lebih banyak hari "
                "yang menggabungkan jurnal, mood, ibadah, jadwal, dan target karier."
            ),
        })

    # 14. Kompas Diri (Self-Blueprint + Live Telemetry Synthesis)
    compass_data = _normalize_compass_payload(load_val(settings_map.get("self_compass")))
    sacral_checks = compass_data.get("sacral_checks") or []
    sacral_gas = sum(1 for c in sacral_checks if c.get("response") == "gas")
    sacral_berat = sum(1 for c in sacral_checks if c.get("response") == "berat")
    compass_insights: List[Dict[str, Any]] = []

    if career_pct_avg >= 60 or schedule_pct_avg >= 60:
        compass_insights.append({
            "tone": "positive",
            "icon": "🪵",
            "title": "Elemen Kayu & Generator Satisfaction Aktif",
            "text": (
                f"Eksekusi jadwal ({schedule_pct_avg}%) dan target karier ({career_pct_avg}%) menunjukkan pola Elemen Kayu "
                "berjalan konkret—menjaga ritme Gate 15–5 dan memuaskan mesin energi Generator-mu."
            ),
        })
    else:
        compass_insights.append({
            "tone": "info",
            "icon": "🪵",
            "title": "Jembatan Split Definition: Butuh Output Kayu Kecil",
            "text": (
                f"Dengan capaian jadwal {schedule_pct_avg}% dan karier {career_pct_avg}%, waspadai jeda antara kepala yang ramai "
                "(Ajna 17–62 / Double 7) dan aksi tubuh. Mulai dari 1 aksi 5 menit atau pindah suasana agar energi Split menyambung."
            ),
        })

    if pmo_patterns["peak_window"]:
        pw = pmo_patterns["peak_window"]
        compass_insights.append({
            "tone": "warning",
            "icon": "⚡",
            "title": "Radar Wu–Wu Self-Penalty & Moon Sagitarius",
            "text": (
                f"Catatan PMO terbanyak ada di {pw['label']} ({pw['pct']}%). Sesuai peta BaZi (Wu–Wu) dan Moon Sagitarius, "
                "fase gelisah/bosan sering memicu pencarian lega instan—kunci dengan gerak fisik ringan & jadwal hiburan tetap 19:30."
            ),
        })
    else:
        compass_insights.append({
            "tone": "positive",
            "icon": "🛡️",
            "title": "Kendali Energi Sacral & Air Terjaga",
            "text": (
                f"Streak bersih PMO saat ini {round(current_pmo_hours / 24.0, 1)} hari. "
                "Saat energi Sacral diarahkan ke karya nyata (Kayu) dan ritme tidur terjaga, dorongan impulsif Wu–Wu jauh lebih jinak."
            ),
        })

    if len(journal_records) > 0:
        compass_insights.append({
            "tone": "positive",
            "icon": "🌊",
            "title": "Katup Open Solar Plexus & Double 7",
            "text": (
                f"Kamu telah menuliskan {len(journal_records)} jurnal ({summary['total_words']:,} kata). "
                "Menulis rutin berfungsi sebagai katup aman agar emosi Open Solar Plexus dan pikiran Double 7 tidak menumpuk diam-diam."
            ).replace(",", "."),
        })

    if sacral_checks:
        compass_insights.append({
            "tone": "info",
            "icon": "🔥",
            "title": "Latihan Sacral Authority (Wait to Respond)",
            "text": (
                f"Sudah tercatat {len(sacral_checks)} Sacral Check ({sacral_gas} Gas vs {sacral_berat} Berat). "
                "Teruskan memutus overthinking Ajna dengan respons perut spontan pada opsi nyata."
            ),
        })
    else:
        compass_insights.append({
            "tone": "info",
            "icon": "🔥",
            "title": "Sacral Authority Belum Dipakai di Log",
            "text": (
                "Saat ragu soal lowongan, tugas, atau keputusan harian, catat di Sacral Check (Gas vs Berat) agar tidak terjebak Analysis Paralysis Double 7."
            ),
        })

    return {
        "range": normalized_range,
        "generated_at": wib_now().isoformat(timespec="seconds"),
        "summary": summary,
        "daily_series": daily_series,
        "heatmap": {
            "weeks": heatmap_weeks,
            "start_date": heatmap_start_dt.isoformat(),
            "end_date": today_str,
            "days": heatmap_days,
        },
        "correlations": {
            "habit_impacts": habit_impacts,
            "weekday_profile": weekday_profile,
            "mood_distribution": mood_distribution,
            "top_tags": top_tags,
        },
        "pmo_patterns": pmo_patterns,
        "pillars_snapshot": pillars_snapshot,
        "insights": insights,
        "compass_insights": compass_insights,
    }
