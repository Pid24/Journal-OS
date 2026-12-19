"""SQLite caching and Kemenag RI astronomical calculation for Indonesian Prayer Times."""

from __future__ import annotations

import json
import math
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, Optional, Tuple

from backend.db import get_db
from backend.utils import validate_yyyy_mm_dd, wib_now

TIMING_HHMM_RE = re.compile(r"(\d{2}:\d{2})")
CACHE_SETTING_KEY = "prayer_times_cache"
MAX_CACHED_KEYS = 90


def _julian_day(d: date) -> float:
    y, m, day = d.year, d.month, d.day
    if m <= 2:
        y -= 1
        m += 12
    a = y // 100
    b = 2 - a + a // 4
    return int(365.25 * (y + 4716)) + int(30.6001 * (m + 1)) + day + b - 1524.5


def infer_indonesia_tz_offset(lon: float) -> Tuple[float, str]:
    """Map longitude to Indonesian timezone offset & IANA zone (WIB/WITA/WIT fallback)."""
    if lon < 114.5:
        return 7.0, "Asia/Jakarta"
    if lon < 126.0:
        return 8.0, "Asia/Makassar"
    if lon <= 141.5:
        return 9.0, "Asia/Jayapura"
    offset = max(-12.0, min(14.0, round(lon / 15.0)))
    return float(offset), "UTC"


def _add_minutes_hhmm(hhmm: str, delta_min: int) -> str:
    h, m = map(int, hhmm.split(":"))
    tot = (h * 60 + m + delta_min) % (24 * 60)
    return f"{tot // 60:02d}:{tot % 60:02d}"


def calculate_prayer_times_offline(d_obj: date, lat: float, lon: float) -> Dict[str, Any]:
    """Calculate prayer times locally using solar geometry & Kemenag RI angles (Fajr 20°, Isha 18°)."""
    tz_hours, tz_name = infer_indonesia_tz_offset(lon)
    jd = _julian_day(d_obj) - lon / 360.0
    days_j2000 = jd - 2451545.0

    g = math.radians((357.529 + 0.98560028 * days_j2000) % 360.0)
    q = (280.459 + 0.98564736 * days_j2000) % 360.0
    sun_lon = math.radians((q + 1.915 * math.sin(g) + 0.020 * math.sin(2.0 * g)) % 360.0)
    obliquity = math.radians(23.439 - 0.00000036 * days_j2000)

    ra_hours = math.degrees(math.atan2(math.cos(obliquity) * math.sin(sun_lon), math.cos(sun_lon))) / 15.0
    ra_hours = (ra_hours + 24.0) % 24.0
    eqt = q / 15.0 - ra_hours
    if eqt > 12.0:
        eqt -= 24.0
    elif eqt < -12.0:
        eqt += 24.0

    decl = math.asin(math.sin(obliquity) * math.sin(sun_lon))
    solar_noon = 12.0 + tz_hours - lon / 15.0 - eqt
    lat_r = math.radians(lat)

    def _sun_angle_hour(depress_deg: float, morning: bool) -> float:
        denom = math.cos(lat_r) * math.cos(decl)
        if abs(denom) < 1e-9:
            return solar_noon
        cos_h = (-math.sin(math.radians(depress_deg)) - math.sin(lat_r) * math.sin(decl)) / denom
        cos_h = max(-1.0, min(1.0, cos_h))
        delta_h = math.degrees(math.acos(cos_h)) / 15.0
        return solar_noon - delta_h if morning else solar_noon + delta_h

    # Syafi'i Asr shadow length factor = 1 + tan(|lat - decl|)
    asr_elev_deg = math.degrees(math.atan(1.0 / (1.0 + math.tan(abs(lat_r - decl)))))
    cos_asr = (-math.sin(math.radians(-asr_elev_deg)) - math.sin(lat_r) * math.sin(decl)) / max(
        1e-9, math.cos(lat_r) * math.cos(decl)
    )
    cos_asr = max(-1.0, min(1.0, cos_asr))
    asr_h = solar_noon + math.degrees(math.acos(cos_asr)) / 15.0

    fajr_h = _sun_angle_hour(20.0, True)
    sunrise_h = _sun_angle_hour(0.833, True)
    maghrib_h = _sun_angle_hour(0.833, False)
    isha_h = _sun_angle_hour(18.0, False)

    def _fmt(hours_val: float, ihtiyat_min: int) -> str:
        tot = int(round(hours_val * 60.0)) + ihtiyat_min
        return f"{(tot // 60) % 24:02d}:{tot % 60:02d}"

    timings = {
        "imsak": _fmt(fajr_h, -8),
        "subuh": _fmt(fajr_h, 2),
        "terbit": _fmt(sunrise_h, -1),
        "dhuha": _fmt(sunrise_h, 26),
        "dzuhur": _fmt(solar_noon, 2),
        "ashar": _fmt(asr_h, 2),
        "maghrib": _fmt(maghrib_h, 2),
        "isya": _fmt(isha_h, 2),
    }
    return {"timezone": tz_name, "timings": timings}


def normalize_aladhan_timings(raw_timings: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """Extract clean HH:MM timings from an Aladhan timings dictionary."""
    def _pick(key: str) -> Optional[str]:
        val = str(raw_timings.get(key) or "")
        m = TIMING_HHMM_RE.search(val)
        return m.group(1) if m else None

    subuh = _pick("Fajr")
    terbit = _pick("Sunrise")
    dzuhur = _pick("Dhuhr")
    ashar = _pick("Asr")
    maghrib = _pick("Maghrib")
    isya = _pick("Isha")
    imsak = _pick("Imsak")
    if not (subuh and terbit and dzuhur and ashar and maghrib and isya):
        return None
    return {
        "imsak": imsak or _add_minutes_hhmm(subuh, -10),
        "subuh": subuh,
        "terbit": terbit,
        "dhuha": _add_minutes_hhmm(terbit, 28),
        "dzuhur": dzuhur,
        "ashar": ashar,
        "maghrib": maghrib,
        "isya": isya,
    }


def make_prayer_cache_key(date_str: str, lat: float, lon: float) -> str:
    return f"{date_str}|{round(lat, 2):.2f}|{round(lon, 2):.2f}"


def _read_cache_map(con) -> Dict[str, Any]:
    row = con.execute("SELECT value FROM app_settings WHERE key = ?", (CACHE_SETTING_KEY,)).fetchone()
    if not row:
        return {}
    try:
        parsed = json.loads(row["value"] or "{}")
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def get_cached_prayer_times_db(date_str: str, lat: float, lon: float) -> Optional[Dict[str, Any]]:
    """Return cached Kemenag prayer timings + tomorrow's Subuh if present in SQLite."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")
    d_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
    next_str = (d_obj + timedelta(days=1)).isoformat()
    key = make_prayer_cache_key(date_str, lat, lon)
    next_key = make_prayer_cache_key(next_str, lat, lon)

    with get_db(write=False) as con:
        cache = _read_cache_map(con)
        entry = cache.get(key)
        if not isinstance(entry, dict) or not isinstance(entry.get("timings"), dict):
            return None
        next_entry = cache.get(next_key)
        tomorrow_subuh = (
            next_entry.get("timings", {}).get("subuh")
            if isinstance(next_entry, dict)
            else None
        ) or calculate_prayer_times_offline(d_obj + timedelta(days=1), lat, lon)["timings"]["subuh"]

        return {
            "date": date_str,
            "lat": float(lat),
            "lon": float(lon),
            "method": "Kemenag RI",
            "source": "cache",
            "timezone": str(entry.get("timezone") or infer_indonesia_tz_offset(lon)[1]),
            "timings": entry["timings"],
            "tomorrow_subuh": tomorrow_subuh,
            "fetched_at": str(entry.get("fetched_at") or ""),
        }


def save_prayer_times_batch_db(entries: Dict[str, Dict[str, Any]]) -> None:
    """Persist fetched date->timings entries into app_settings cache, pruning old dates."""
    if not entries:
        return
    now_dt = wib_now()
    now_iso = now_dt.isoformat(timespec="seconds")
    today_str = now_dt.date().isoformat()
    cutoff = (now_dt.date() - timedelta(days=7)).isoformat()
    with get_db() as con:
        cache = _read_cache_map(con)
        for k, v in entries.items():
            cache[k] = {
                "timings": v["timings"],
                "timezone": v.get("timezone") or "Asia/Jakarta",
                "fetched_at": v.get("fetched_at") or now_iso,
            }
        # Prune stale keys older than 7 days, preserving today & upcoming dates first.
        valid_items = [
            (k, v)
            for k, v in cache.items()
            if isinstance(v, dict) and k.split("|", 1)[0] >= cutoff
        ]
        future_and_today = sorted(
            (kv for kv in valid_items if kv[0].split("|", 1)[0] >= today_str),
            key=lambda kv: kv[0],
        )
        recent_past = sorted(
            (kv for kv in valid_items if kv[0].split("|", 1)[0] < today_str),
            key=lambda kv: kv[0],
            reverse=True,
        )
        kept_items = (future_and_today + recent_past)[:MAX_CACHED_KEYS]
        pruned = dict(kept_items)
        con.execute(
            """
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            """,
            (CACHE_SETTING_KEY, json.dumps(pruned, ensure_ascii=False), now_iso),
        )


def build_offline_prayer_response(date_str: str, lat: float, lon: float, city: str = "") -> Dict[str, Any]:
    """Generate immediate offline astronomical fallback response for a YYYY-MM-DD date."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")
    d_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
    today_calc = calculate_prayer_times_offline(d_obj, lat, lon)
    next_calc = calculate_prayer_times_offline(d_obj + timedelta(days=1), lat, lon)
    return {
        "date": date_str,
        "lat": float(lat),
        "lon": float(lon),
        "city": city.strip(),
        "method": "Kemenag RI (Astronomis Lokal)",
        "source": "offline_calc",
        "timezone": today_calc["timezone"],
        "timings": today_calc["timings"],
        "tomorrow_subuh": next_calc["timings"]["subuh"],
        "fetched_at": wib_now().isoformat(timespec="seconds"),
    }
