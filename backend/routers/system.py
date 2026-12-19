"""FastAPI router for Weather, Location/Geocoding Diagnostics, and Backup Export."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import re
import sqlite3
import sys
import tempfile
import zipfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, BackgroundTasks, Body, HTTPException, Query
from fastapi.responses import FileResponse

from backend.db import resolve_app_paths
from backend.repositories.prayer_times import (
    build_offline_prayer_response,
    calculate_prayer_times_offline,
    get_cached_prayer_times_db,
    make_prayer_cache_key,
    normalize_aladhan_timings,
    save_prayer_times_batch_db,
)
from backend.utils import validate_date, wib_now, wib_today_str

router = APIRouter(tags=["system"])

WMO_MAP: Dict[int, str] = {
    0: "Cerah",
    1: "Cerah Berawan",
    2: "Sebagian Berawan",
    3: "Berawan",
    45: "Berkabut",
    48: "Berkabut Tebal",
    51: "Gerimis Ringan",
    53: "Gerimis Sedang",
    55: "Gerimis Lebat",
    61: "Hujan Ringan",
    63: "Hujan Sedang",
    65: "Hujan Lebat",
    71: "Salju Ringan",
    73: "Salju Sedang",
    75: "Salju Lebat",
    80: "Hujan Rintik",
    81: "Hujan Deras",
    82: "Hujan Sangat Deras",
    95: "Badai Petir",
}

_ID_EN_MAP = {
    "east jakarta": "Jakarta Timur",
    "south jakarta": "Jakarta Selatan",
    "west jakarta": "Jakarta Barat",
    "north jakarta": "Jakarta Utara",
    "central jakarta": "Jakarta Pusat",
    "special capital region of jakarta": "Jakarta",
    "south tangerang": "Tangerang Selatan",
}

_JAKARTA_BOROUGHS = (
    "jakarta timur",
    "jakarta selatan",
    "jakarta barat",
    "jakarta pusat",
    "jakarta utara",
)


def _http_client_cls():
    app_mod = sys.modules.get("app")
    if app_mod is not None and hasattr(app_mod, "httpx"):
        return app_mod.httpx.AsyncClient
    return httpx.AsyncClient


def wmo_to_description(code: int) -> str:
    return WMO_MAP.get(code, f"Cuaca (kode {code})")


def _clean_id_admin_name(raw: Optional[str]) -> str:
    """Normalisasi nama wilayah Indonesia ke bentuk singkat (tanpa awalan Kota/Kab./Kec.)."""
    if not raw:
        return ""
    cleaned = str(raw).strip()
    cleaned = re.sub(
        r"^(Kota\s+Administrasi|Kota\s+Adm\.|Daerah\s+Khusus\s+Ibukota|Provinsi|Kota|Kabupaten|Kab\.|Kecamatan|Kec\.|Kelurahan)\s+",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\s+(City|Regency|Subdistrict|District)$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    ).strip()
    mapped = _ID_EN_MAP.get(cleaned.lower())
    return mapped if mapped else cleaned


def _combine_kecamatan_city(kec: str, kota: str) -> str:
    """Gabungkan kecamatan & kota mengikuti format 'Kecamatan, Kota'."""
    if kec and kota and kec.lower() != kota.lower():
        return f"{kec}, {kota}"
    return kec or kota or ""


def _extract_bigdatacloud_id(data: Dict[str, Any], allow_partial: bool = False) -> Optional[Dict[str, str]]:
    """Ekstrak kecamatan (adminLevel=6) & kota (adminLevel=5) dari response BigDataCloud."""
    admin_list = (data.get("localityInfo") or {}).get("administrative") or []
    lvl_map: Dict[int, str] = {}
    for entry in admin_list:
        lvl = entry.get("adminLevel")
        name = entry.get("name")
        if isinstance(lvl, int) and name and lvl not in lvl_map:
            lvl_map[lvl] = str(name)

    kec_raw = lvl_map.get(6)
    if not kec_raw:
        if not allow_partial:
            return None
        kec_raw = data.get("locality") or lvl_map.get(7) or ""

    kota_raw = lvl_map.get(5) or data.get("city") or lvl_map.get(4) or ""
    kec = _clean_id_admin_name(kec_raw)
    kota = _clean_id_admin_name(kota_raw)
    loc_name = _combine_kecamatan_city(kec, kota)
    if not loc_name:
        return None
    return {
        "kecamatan": kec,
        "city": kota,
        "location_name": loc_name,
        "source": "bigdatacloud",
    }


def _extract_nominatim_id(data: Dict[str, Any]) -> Optional[Dict[str, str]]:
    """Ekstrak kecamatan & kota dari response Nominatim (Indonesia admin hierarchy aware)."""
    addr = data.get("address") or {}
    if not addr:
        return None

    state_low = (addr.get("state") or "").lower()
    city_low = (addr.get("city") or "").lower()
    is_jakarta = "jakarta" in state_low or "jakarta" in city_low

    kota = ""
    if is_jakarta:
        for key in ("city_district", "county", "city"):
            cand = _clean_id_admin_name(addr.get(key))
            if cand.lower() in _JAKARTA_BOROUGHS:
                kota = cand
                break
        if not kota:
            kota = _clean_id_admin_name(addr.get("city") or addr.get("county") or "Jakarta")
    else:
        kota = _clean_id_admin_name(
            addr.get("city")
            or addr.get("town")
            or addr.get("county")
            or addr.get("state_district")
            or ""
        )

    explicit_keys = ("city_district", "municipality", "suburb", "district", "town", "quarter", "village")
    admin_dist_keys = ("city_district", "municipality", "suburb", "district")
    kec = ""
    for key in explicit_keys:
        val = str(addr.get(key) or "").strip()
        if re.match(r"^(Kecamatan|Kec\.)\s+", val, flags=re.IGNORECASE):
            cand = _clean_id_admin_name(val)
            if cand and cand.lower() != kota.lower():
                kec = cand
                break

    if not kec:
        for key in admin_dist_keys:
            cand = _clean_id_admin_name(addr.get(key))
            if not cand:
                continue
            if cand.lower() == kota.lower():
                continue
            if is_jakarta and cand.lower() in ("jakarta", *_JAKARTA_BOROUGHS):
                continue
            kec = cand
            break

    loc_name = _combine_kecamatan_city(kec, kota)
    if not loc_name:
        return None
    return {
        "kecamatan": kec,
        "city": kota,
        "location_name": loc_name,
        "source": "nominatim",
    }


@router.get("/api/weather")
async def get_weather(
    lat: float = Query(..., alias="lat", ge=-90.0, le=90.0),
    lon: float = Query(..., alias="lon", ge=-180.0, le=180.0),
):
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,weathercode",
        "timezone": "auto",
    }
    try:
        client_cls = _http_client_cls()
        async with client_cls(timeout=8) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Weather fetch failed: {exc}") from exc

    try:
        current = data["current"]
        temp_c = current["temperature_2m"]
        code = int(current["weathercode"])
        description = wmo_to_description(code)
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Unexpected weather response: {exc}") from exc

    return {"temp_c": temp_c, "weather_description": description}


@router.get("/api/prayer-times")
async def get_prayer_times(
    lat: float = Query(-6.4025, ge=-90.0, le=90.0),
    lon: float = Query(106.7942, ge=-180.0, le=180.0),
    date: Optional[str] = Query(None),
    city: Optional[str] = Query(""),
    force: bool = Query(False),
):
    """Fetch Indonesian (Kemenag RI) prayer times via SQLite monthly cache -> Aladhan API -> offline math."""
    target_date = str(date or "").strip() or wib_today_str()
    validate_date(target_date)
    clean_city = str(city or "").strip()

    if not force:
        cached = await asyncio.to_thread(get_cached_prayer_times_db, target_date, lat, lon)
        if cached:
            cached["city"] = clean_city
            return cached

    d_obj = datetime.strptime(target_date, "%Y-%m-%d").date()
    next_obj = d_obj + timedelta(days=1)
    next_str = next_obj.isoformat()
    now_iso = wib_now().isoformat(timespec="seconds")

    # Fetch entire month via Aladhan Method 20 (Kemenag RI) for 1-call caching
    client_cls = _http_client_cls()
    months_to_fetch = [(d_obj.year, d_obj.month)]
    if (next_obj.year, next_obj.month) != (d_obj.year, d_obj.month):
        months_to_fetch.append((next_obj.year, next_obj.month))

    parsed_entries: Dict[str, Dict[str, Any]] = {}
    try:
        async with client_cls(timeout=7) as client:
            for yr, mo in months_to_fetch:
                cal_url = f"https://api.aladhan.com/v1/calendar/{yr}/{mo}"
                resp = await client.get(
                    cal_url,
                    params={"latitude": lat, "longitude": lon, "method": 20},
                )
                if resp.status_code != 200:
                    continue
                payload = resp.json()
                days_list = payload.get("data") if isinstance(payload, dict) else None
                if not isinstance(days_list, list):
                    continue
                for day_item in days_list:
                    if not isinstance(day_item, dict):
                        continue
                    greg_date = ((day_item.get("date") or {}).get("gregorian") or {}).get("date")
                    if not greg_date or not re.match(r"^\d{2}-\d{2}-\d{4}$", str(greg_date)):
                        continue
                    dd, mm, yyyy = str(greg_date).split("-")
                    iso_d = f"{yyyy}-{mm}-{dd}"
                    norm = normalize_aladhan_timings(day_item.get("timings") or {})
                    if not norm:
                        continue
                    tz_name = str(((day_item.get("meta") or {}).get("timezone")) or "Asia/Jakarta")
                    parsed_entries[make_prayer_cache_key(iso_d, lat, lon)] = {
                        "timings": norm,
                        "timezone": tz_name,
                        "fetched_at": now_iso,
                    }
    except Exception:
        parsed_entries = {}

    today_key = make_prayer_cache_key(target_date, lat, lon)
    if today_key in parsed_entries:
        await asyncio.to_thread(save_prayer_times_batch_db, parsed_entries)
        today_entry = parsed_entries[today_key]
        next_key = make_prayer_cache_key(next_str, lat, lon)
        next_entry = parsed_entries.get(next_key)
        tomorrow_subuh = (
            next_entry["timings"]["subuh"]
            if next_entry
            else calculate_prayer_times_offline(next_obj, lat, lon)["timings"]["subuh"]
        )
        return {
            "date": target_date,
            "lat": float(lat),
            "lon": float(lon),
            "city": clean_city,
            "method": "Kemenag RI",
            "source": "aladhan_kemenag",
            "timezone": today_entry["timezone"],
            "timings": today_entry["timings"],
            "tomorrow_subuh": tomorrow_subuh,
            "fetched_at": today_entry["fetched_at"],
        }

    # Offline / blocked network astronomical fallback (always valid & accurate)
    return build_offline_prayer_response(target_date, lat, lon, city=clean_city)


@router.get("/api/detect-location")
async def detect_location():
    """Detect current location based on client's public network/IP."""
    client_cls = _http_client_cls()
    try:
        async with client_cls(timeout=4) as client:
            resp = await client.get("http://ip-api.com/json/")
            if resp.status_code == 200:
                data = resp.json()
                if data.get("status") == "success":
                    city = data.get("city") or "Depok"
                    return {
                        "city": city,
                        "lat": float(data.get("lat", -6.4025)),
                        "lon": float(data.get("lon", 106.7942)),
                        "region": data.get("regionName", "Jawa Barat"),
                        "country": data.get("country", "Indonesia"),
                        "source": "ip-api",
                    }
    except Exception:
        pass

    try:
        async with client_cls(timeout=4) as client:
            resp = await client.get("https://ipwho.is/")
            if resp.status_code == 200:
                data = resp.json()
                if data.get("success"):
                    city = data.get("city") or "Depok"
                    return {
                        "city": city,
                        "lat": float(data.get("latitude", -6.4025)),
                        "lon": float(data.get("longitude", 106.7942)),
                        "region": data.get("region", "Jawa Barat"),
                        "country": data.get("country", "Indonesia"),
                        "source": "ipwhois",
                    }
    except Exception:
        pass

    return {
        "city": "Depok",
        "lat": -6.4025,
        "lon": 106.7942,
        "region": "Jawa Barat",
        "country": "Indonesia",
        "source": "default",
    }


@router.get("/api/reverse-geocode")
async def reverse_geocode(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
):
    """Reverse geocode koordinat GPS menjadi 'Kecamatan, Kota' (BigDataCloud + Nominatim)."""
    client_cls = _http_client_cls()
    bdc_partial: Optional[Dict[str, str]] = None
    try:
        async with client_cls(timeout=4) as client:
            resp = await client.get(
                "https://api.bigdatacloud.net/data/reverse-geocode-client",
                params={"latitude": lat, "longitude": lon, "localityLanguage": "id"},
            )
            if resp.status_code == 200:
                bdc_json = resp.json()
                parsed = _extract_bigdatacloud_id(bdc_json, allow_partial=False)
                if parsed:
                    return parsed
                bdc_partial = _extract_bigdatacloud_id(bdc_json, allow_partial=True)
    except Exception:
        pass

    try:
        async with client_cls(timeout=5) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={
                    "lat": lat,
                    "lon": lon,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "accept-language": "id",
                },
                headers={
                    "User-Agent": "JournalOS/1.0 (local personal journal)",
                    "Accept-Language": "id,en;q=0.8",
                },
            )
            if resp.status_code == 200:
                parsed = _extract_nominatim_id(resp.json())
                if parsed:
                    return parsed
    except Exception:
        pass

    if bdc_partial:
        return bdc_partial

    return {"kecamatan": "", "city": "", "location_name": "", "source": "none"}


@router.get("/api/search-location")
async def search_location(q: str = Query(..., min_length=2, max_length=80)):
    """Search Indonesian districts/cities via Nominatim for manual weather pin override."""
    query = q.strip()
    if len(query) < 2:
        return []
    client_cls = _http_client_cls()
    try:
        async with client_cls(timeout=6) as client:
            resp = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": query,
                    "countrycodes": "id",
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "accept-language": "id",
                    "limit": 6,
                },
                headers={
                    "User-Agent": "JournalOS/1.0 (local personal journal)",
                    "Accept-Language": "id,en;q=0.8",
                },
            )
            if resp.status_code != 200:
                return []
            items = resp.json()
            results = []
            seen = set()
            for it in items if isinstance(items, list) else []:
                parsed = _extract_nominatim_id(it)
                loc_name = (parsed or {}).get("location_name") or _clean_id_admin_name(it.get("name"))
                if not loc_name:
                    continue
                key = loc_name.lower()
                if key in seen:
                    continue
                seen.add(key)
                results.append({
                    "location_name": loc_name,
                    "lat": float(it["lat"]),
                    "lon": float(it["lon"]),
                    "display_name": str(it.get("display_name") or loc_name),
                })
            return results
    except Exception:
        return []


def _cleanup_temp_file(path: Path) -> None:
    try:
        if path.exists():
            path.unlink(missing_ok=True)
    except Exception:
        pass


def _build_clean_backup_zip_sync(tmp_zip_path: Path, data_dir: Path, base_dir: Path, db_path: Path) -> None:
    """Create crash-consistent SQLite backup + media/journal archive synchronously."""
    legacy_json_files = {"ibadah.json", "tasks.json", "wishlist.json", "prayers.json", "health_roadmap.json"}
    db_files_skip = {db_path.name, f"{db_path.name}-wal", f"{db_path.name}-shm"}

    with tempfile.TemporaryDirectory() as snap_dir:
        snap_db_path = Path(snap_dir) / db_path.name
        if db_path.exists():
            src_con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
            dst_con = sqlite3.connect(str(snap_db_path))
            try:
                src_con.backup(dst_con)
            finally:
                dst_con.close()
                src_con.close()

        with zipfile.ZipFile(tmp_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            if snap_db_path.exists():
                zf.write(snap_db_path, Path("data") / db_path.name)

            for root, dirs, files in os.walk(data_dir):
                dirs[:] = [d for d in dirs if not d.startswith("backup_pre_sqlite_")]
                rel_dir = Path(root).relative_to(data_dir)
                is_data_root = rel_dir == Path(".")
                for file in files:
                    full_path = Path(root) / file
                    if file.startswith(".tmp") or file.endswith(".tmp") or ".tmp." in file:
                        continue
                    if is_data_root and (file in legacy_json_files or file in db_files_skip):
                        continue
                    arcname = full_path.relative_to(base_dir)
                    zf.write(full_path, arcname)


@router.get("/api/backup/export")
async def export_backup(background_tasks: BackgroundTasks):
    """Create a zip archive with consistent SQLite online backup, journals, and media."""
    base_dir, data_dir, db_path, _, _, _ = resolve_app_paths()
    timestamp = wib_now().strftime("%Y%m%d_%H%M%S")
    zip_filename = f"journal_os_backup_{timestamp}.zip"

    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp_zip:
        tmp_zip_path = Path(tmp_zip.name)

    try:
        await asyncio.to_thread(_build_clean_backup_zip_sync, tmp_zip_path, data_dir, base_dir, db_path)
        background_tasks.add_task(_cleanup_temp_file, tmp_zip_path)
        return FileResponse(
            path=str(tmp_zip_path),
            filename=zip_filename,
            media_type="application/zip",
        )
    except Exception as exc:
        if tmp_zip_path.exists():
            tmp_zip_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Gagal membuat backup: {exc}") from exc


_DEFAULT_LOCK_SHA256 = "276661ecec843f1e2edcc1b74423405dc96feed88e023dbb5c7b2d31324916a3"


@router.post("/api/lock/verify")
async def verify_app_lock(payload: Dict[str, Any] = Body(...)):
    """Verify personal app lock password server-side (configurable via JOURNAL_LOCK_PASSWORD)."""
    candidate = str(payload.get("password") or "").strip()
    env_pw = os.environ.get("JOURNAL_LOCK_PASSWORD")
    if env_pw is not None and env_pw.strip():
        ok = hmac.compare_digest(candidate, env_pw.strip())
    else:
        digest = hashlib.sha256(candidate.encode("utf-8")).hexdigest()
        ok = hmac.compare_digest(digest, _DEFAULT_LOCK_SHA256)
    return {"unlocked": ok}
