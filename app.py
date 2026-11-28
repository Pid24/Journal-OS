from __future__ import annotations

import asyncio
import ipaddress
import math
import os
import re
import shutil
import socket
import sqlite3
import tempfile
import uuid
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse

import aiofiles
import httpx
import yaml
from bs4 import BeautifulSoup
from fastapi import BackgroundTasks, Body, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from database import (
    DB_PATH,
    add_comic_bt_db,
    clear_comic_bt_db,
    delete_comic_bt_db,
    delete_comic_db,
    delete_journal_db,
    delete_pmo_relapse_db,
    delete_schedule_block_db,
    get_career_roadmap_db,
    get_comic_bt_db,
    get_comics_db,
    get_health_roadmap_db,
    get_ibadah_db,
    get_journal_db,
    get_on_this_day_db,
    get_pmo_tracker_db,
    get_prayers_db,
    get_schedule_db,
    get_tasks_db,
    get_wishlist_db,
    init_db,
    list_journals_db,
    log_pmo_relapse_db,
    save_career_roadmap_db,
    save_comic_db,
    save_health_roadmap_db,
    save_ibadah_db,
    save_journal_db,
    save_prayers_db,
    save_schedule_notes_db,
    save_tasks_db,
    save_wishlist_db,
    search_journals_db,
    toggle_career_daily_target_db,
    toggle_health_item_db,
    toggle_schedule_completion_db,
    update_comic_chapter_db,
    update_health_weight_db,
    update_pmo_clean_since_db,
    update_prayer_single_db,
    upsert_schedule_block_db,
    validate_yyyy_mm_dd,
    wib_now,
    wib_today_str,
)

# ---------------------------------------------------------------------------
# App & paths
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
JOURNALS_DIR = DATA_DIR / "journals"
MEDIA_DIR = DATA_DIR / "media"
STATIC_DIR = BASE_DIR / "static"
TRASH_DIR = DATA_DIR / "trash"

# Auto-initialize SQLite database schema on startup
init_db()

app = FastAPI(title="Journaling OS API", version="2.0.0 (SQLite)")

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Static mounts & directory ensures
# ---------------------------------------------------------------------------

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)
JOURNALS_DIR.mkdir(parents=True, exist_ok=True)
TRASH_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# ---------------------------------------------------------------------------
# Helpers: Regex, Date validation, HTML stripping
# ---------------------------------------------------------------------------

ALLOWED_MEDIA_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
MAX_UPLOAD_SIZE = 10 * 1024 * 1024  # 10 MB
MAX_EMBED_BYTES = 2 * 1024 * 1024   # 2 MB


def validate_date(date: str) -> None:
    try:
        validate_yyyy_mm_dd(date, "Format tanggal")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _parse_optional_bool(raw: Any) -> Optional[bool]:
    """Parse optional boolean field cleanly without bool('false') -> True pitfall."""
    if raw is None:
        return None
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, (int, float)):
        return bool(raw)
    if isinstance(raw, str):
        low = raw.strip().lower()
        if low in ("true", "1", "yes"):
            return True
        if low in ("false", "0", "no"):
            return False
    raise HTTPException(status_code=400, detail="Nilai completed harus boolean (true/false)")


async def _validate_public_http_url(url: str) -> str:
    """Validate URL is public http/https and resolves only to global routable IPs."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Hanya URL http:// atau https:// yang valid yang diperbolehkan.")

    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Port URL tidak valid.") from exc

    hostname = parsed.hostname.lower()
    if hostname in ("localhost", "ip6-localhost"):
        raise HTTPException(status_code=400, detail="URL internal tidak dapat diakses.")

    def _check_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> None:
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
            or not ip_obj.is_global
        ):
            raise HTTPException(status_code=400, detail="URL internal atau CGNAT tidak dapat diakses.")

    try:
        ip_literal = ipaddress.ip_address(hostname)
        _check_ip(ip_literal)
    except ValueError:
        try:
            infos = await asyncio.to_thread(socket.getaddrinfo, hostname, port)
            for _, _, _, _, sockaddr in infos:
                _check_ip(ipaddress.ip_address(sockaddr[0]))
        except HTTPException:
            raise
        except socket.gaierror as exc:
            raise HTTPException(status_code=422, detail="Domain URL tidak dapat ditemukan.") from exc

    return parsed.hostname or url


# ---------------------------------------------------------------------------
# WMO weather code map
# ---------------------------------------------------------------------------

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


def wmo_to_description(code: int) -> str:
    return WMO_MAP.get(code, f"Cuaca (kode {code})")


# ---------------------------------------------------------------------------
# YAML frontmatter helpers
# ---------------------------------------------------------------------------

def build_md(
    title: str,
    location: str,
    weather: str,
    updated_at: str,
    body: str,
    mood: int = 0,
    focus: str = "",
    gratitude: Optional[List[str]] = None,
    reflection_good: str = "",
    reflection_better: str = "",
    tags: Optional[List[str]] = None,
    images: Optional[List[str]] = None,
) -> str:
    """Compose markdown file with YAML frontmatter."""
    front: Dict[str, Any] = {
        "title": title,
        "location": location,
        "weather": weather,
        "updated_at": updated_at,
    }
    if mood:
        front["mood"] = mood
    if focus:
        front["focus"] = focus
    if gratitude and any(str(g).strip() for g in gratitude):
        front["gratitude"] = [str(g).strip() for g in gratitude]
    if reflection_good or reflection_better:
        front["reflection"] = {
            "good_thing": reflection_good,
            "do_better": reflection_better,
        }
    if tags:
        front["tags"] = tags
    if images:
        front["images"] = images
    frontmatter = yaml.dump(front, allow_unicode=True, default_flow_style=False).strip()
    return f"---\n{frontmatter}\n---\n{body}"


# ---------------------------------------------------------------------------
# Root
# ---------------------------------------------------------------------------

@app.get("/", include_in_schema=False)
async def root():
    index = STATIC_DIR / "index.html"
    if index.exists():
        return FileResponse(str(index))
    return {"message": "Journaling OS API is running. Frontend not yet deployed."}


# ---------------------------------------------------------------------------
# Journal API
# ---------------------------------------------------------------------------

class JournalBody(BaseModel):
    title: str = ""
    location: str = ""
    weather: str = ""
    mood: int = 0
    focus: str = ""
    gratitude: List[str] = []
    body: str = ""
    reflection_good: str = ""
    reflection_better: str = ""
    tags: List[str] = []
    images: List[str] = []


@app.get("/api/journals")
async def list_journals():
    """List all meaningful journal entries sorted descending by date (SQLite powered)."""
    try:
        return list_journals_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/search")
async def search_journals(q: str = Query("", min_length=1)):
    """Full-text search powered by SQLite FTS5 (lightning fast)."""
    query = q.strip()
    if not query:
        return []
    try:
        return search_journals_db(query)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/journal/{date}")
async def get_journal(date: str):
    """Read a journal entry by date (YYYY-MM-DD) from SQLite."""
    validate_date(date)
    try:
        entry = get_journal_db(date)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    if not entry:
        raise HTTPException(status_code=404, detail=f"No journal for {date}")
    return entry


@app.post("/api/journal/{date}")
async def save_journal(date: str, payload: JournalBody):
    """Write/overwrite a journal entry to SQLite and keep dual markdown file synced."""
    validate_date(date)
    try:
        payload_dict = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
        res = save_journal_db(date, payload_dict)

        path = JOURNALS_DIR / f"{date}.md"

        # If empty entry was ignored/deleted in SQLite, clean up markdown file too
        if not res.get("saved"):
            if path.exists():
                trash_path = TRASH_DIR / f"{date}_{wib_now().strftime('%Y%m%d_%H%M%S')}.md"
                try:
                    shutil.move(str(path), str(trash_path))
                except Exception:
                    path.unlink(missing_ok=True)
            return res

        # Dual-write: Keep local .md file in sync for external markdown editors (Obsidian, etc.)
        now_str = res.get("updated_at") or wib_now().strftime("%H:%M:%S")
        md_content = build_md(
            title=payload.title,
            location=payload.location,
            weather=payload.weather,
            updated_at=now_str,
            body=res.get("body") if res.get("body") is not None else payload.body,
            mood=payload.mood or 0,
            focus=payload.focus,
            gratitude=payload.gratitude,
            reflection_good=payload.reflection_good,
            reflection_better=payload.reflection_better,
            tags=payload.tags or [],
            images=payload.images or [],
        )
        temp_path = path.with_suffix(f".tmp.{uuid.uuid4().hex[:8]}")
        try:
            async with aiofiles.open(temp_path, "w", encoding="utf-8") as f:
                await f.write(md_content)
            os.replace(temp_path, path)
        except Exception:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)

        return res
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/journal/{date}")
async def delete_journal(date: str):
    """Move markdown journal to trash (if present) and delete journal row from SQLite."""
    validate_date(date)
    try:
        deleted = delete_journal_db(date)
        path = JOURNALS_DIR / f"{date}.md"
        if path.exists():
            TRASH_DIR.mkdir(parents=True, exist_ok=True)
            trash_path = TRASH_DIR / f"{date}_{wib_now().strftime('%Y%m%d_%H%M%S')}.md"
            try:
                shutil.move(str(path), str(trash_path))
            except Exception:
                path.unlink(missing_ok=True)
        return {"deleted": bool(deleted), "date": date}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Media Upload (Sanitized, Extension & Size Checked)
# ---------------------------------------------------------------------------

@app.post("/api/upload")
async def upload_media(file: UploadFile = File(...)):
    """Accept multipart file upload, validate extension and size, save to /data/media/."""
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    raw_name = Path(file.filename or "upload").name
    ext = Path(raw_name).suffix.lower()

    if ext not in ALLOWED_MEDIA_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Tipe file '{ext}' tidak diizinkan. Hanya gambar ({', '.join(sorted(ALLOWED_MEDIA_EXTS))}).",
        )

    safe_stem = re.sub(r"[^a-zA-Z0-9_\-]", "_", Path(raw_name).stem) or "img"
    safe_filename = f"{wib_now().strftime('%Y%m%d_%H%M%S')}_{safe_stem[:20]}_{uuid.uuid4().hex[:6]}{ext}"
    dest = MEDIA_DIR / safe_filename

    total_bytes = 0
    try:
        async with aiofiles.open(dest, "wb") as f:
            while chunk := await file.read(1024 * 256):
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_SIZE:
                    raise HTTPException(status_code=400, detail="Ukuran file melebihi batas 10MB.")
                await f.write(chunk)
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(exc))
    return {"url": f"/media/{safe_filename}"}


# ---------------------------------------------------------------------------
# URL Embed Metadata (SSRF Protected)
# ---------------------------------------------------------------------------

class EmbedRequest(BaseModel):
    url: str


@app.post("/api/embed")
async def get_embed(payload: EmbedRequest):
    """Fetch URL and extract OpenGraph metadata safely with SSRF checks."""
    url = payload.url.strip()

    try:
        domain = await _validate_public_http_url(url)
        async with httpx.AsyncClient(timeout=8, follow_redirects=False) as client:
            current_url = url
            resp = None
            for _ in range(4):
                domain = await _validate_public_http_url(current_url)
                resp = await client.get(
                    current_url,
                    headers={"User-Agent": "Mozilla/5.0 (compatible; JournalingOS/1.0)"},
                )
                if resp.is_redirect and resp.headers.get("location"):
                    current_url = urljoin(current_url, resp.headers["location"])
                    continue
                break
            if resp is None:
                raise ValueError("Tidak ada respons dari URL")
            if resp.is_redirect:
                raise HTTPException(status_code=422, detail="Terlalu banyak redirect pada URL")
            resp.raise_for_status()
            ctype = (resp.headers.get("content-type") or "").lower()
            if ctype and "html" not in ctype and "text/" not in ctype:
                raise HTTPException(status_code=422, detail="URL bukan halaman HTML yang dapat dipratinjau")
            if len(resp.content) > MAX_EMBED_BYTES:
                raise HTTPException(status_code=422, detail="Ukuran halaman melebihi batas pratinjau 2MB")
            html = resp.text
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Gagal mengambil metadata URL: {exc}")

    try:
        soup = BeautifulSoup(html, "html.parser")

        def og(prop: str) -> str:
            tag = soup.find("meta", property=f"og:{prop}") or soup.find("meta", attrs={"name": f"og:{prop}"})
            if tag and tag.get("content"):
                return str(tag["content"]).strip()
            return ""

        title = og("title") or (soup.title.get_text(strip=True) if soup.title else "")
        description = og("description")
        raw_img = og("image")
        image_url = raw_img if re.match(r"^https?://", raw_img, re.IGNORECASE) else ""

        if not description:
            meta_desc = soup.find("meta", attrs={"name": "description"})
            if meta_desc and meta_desc.get("content"):
                description = str(meta_desc["content"]).strip()

    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Parse error: {exc}")

    return {
        "title": title,
        "description": description,
        "domain": domain,
        "image_url": image_url,
        "url": url,
    }


# ---------------------------------------------------------------------------
# Ibadah API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/ibadah/{date}")
async def get_ibadah(date: str):
    validate_date(date)
    try:
        return get_ibadah_db(date)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/ibadah/{date}")
async def save_ibadah(date: str, payload: Dict[str, Any] = Body(...)):
    validate_date(date)
    try:
        save_ibadah_db(date, payload)
        return {"saved": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Tasks API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/tasks")
async def get_tasks():
    try:
        return get_tasks_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/tasks")
async def save_tasks(payload: List[Dict[str, Any]] = Body(...)):
    try:
        save_tasks_db(payload)
        return {"saved": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Wishlist API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/wishlist")
async def get_wishlist():
    try:
        return get_wishlist_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/wishlist")
async def save_wishlist(payload: List[Dict[str, Any]] = Body(...)):
    try:
        save_wishlist_db(payload)
        return {"saved": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Comics Tracker API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/comics")
async def get_comics(
    type: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
):
    try:
        return get_comics_db(type_filter=type, status_filter=status, search=q)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/comics")
async def save_comic(payload: Dict[str, Any] = Body(...)):
    try:
        saved = save_comic_db(payload)
        return {"saved": True, "comic": saved}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.patch("/api/comics/{comic_id}/chapter")
async def update_comic_chapter(
    comic_id: str,
    payload: Dict[str, Any] = Body(...),
):
    delta = payload.get("delta")
    new_chapter = payload.get("new_chapter")
    try:
        updated = update_comic_chapter_db(comic_id, delta=delta, new_chapter=new_chapter)
        if not updated:
            raise HTTPException(status_code=404, detail="Komik tidak ditemukan")
        return {"saved": True, "comic": updated}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/comics/{comic_id}")
async def delete_comic(comic_id: str):
    try:
        ok = delete_comic_db(comic_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Komik tidak ditemukan")
        return {"deleted": True, "id": comic_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Comic Barter Upvote (BT) Daily Log API
# ---------------------------------------------------------------------------

@app.get("/api/comic-bt")
async def get_comic_bt(date: Optional[str] = Query(None)):
    """Ambil daftar nama BT hari ini (otomatis menghapus catatan tanggal sebelumnya)."""
    try:
        return get_comic_bt_db(today_str=date)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/comic-bt")
async def add_comic_bt(payload: Dict[str, Any] = Body(...)):
    """Catat nama partner BT untuk hari ini, atau beri tanda duplicate jika sudah tercatat."""
    name = str(payload.get("name") or "")
    date_str = payload.get("date")
    try:
        return add_comic_bt_db(name, today_str=date_str)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/comic-bt")
async def clear_comic_bt():
    """Kosongkan seluruh daftar catatan BT hari ini."""
    try:
        return clear_comic_bt_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/comic-bt/{bt_id}")
async def delete_comic_bt(bt_id: str, date: Optional[str] = Query(None)):
    """Hapus satu nama dari catatan BT hari ini."""
    try:
        res = delete_comic_bt_db(bt_id, today_str=date)
        if not res["deleted"]:
            raise HTTPException(status_code=404, detail="Catatan BT tidak ditemukan")
        return res
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))





# ---------------------------------------------------------------------------
# Prayers & Bacaan Sholat API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/prayers")
async def get_prayers():
    try:
        return get_prayers_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/prayers")
async def save_prayers(payload: Dict[str, Any] = Body(...)):
    try:
        save_prayers_db(payload)
        return {"saved": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/prayers/{sholat_key}")
async def update_prayer(sholat_key: str, payload: Dict[str, Any] = Body(...)):
    try:
        update_prayer_single_db(sholat_key, payload)
        return {"saved": True, "sholat_key": sholat_key}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Health Roadmap API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/health-roadmap")
async def get_health_roadmap():
    try:
        return get_health_roadmap_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/health-roadmap")
async def save_health_roadmap(payload: Dict[str, Any] = Body(...)):
    try:
        save_health_roadmap_db(payload)
        return {"saved": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/health-roadmap/toggle")
async def toggle_roadmap_item(payload: Dict[str, Any] = Body(...)):
    item_id = payload.get("item_id")
    if not item_id:
        raise HTTPException(status_code=400, detail="item_id required")
    try:
        ok = toggle_health_item_db(item_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Item roadmap tidak ditemukan")
        return {"saved": True, "item_id": item_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.patch("/api/health-roadmap/weight")
async def update_health_weight(payload: Dict[str, Any] = Body(...)):
    raw_weight = payload.get("current_weight")
    try:
        weight_val = float(raw_weight)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Berat badan harus berupa angka valid.")
    if not math.isfinite(weight_val) or weight_val < 30 or weight_val > 300:
        raise HTTPException(status_code=400, detail="Rentang berat badan harus antara 30–300 kg.")
    try:
        updated = update_health_weight_db(weight_val)
        return {"saved": True, "current_weight": updated.get("current_weight"), "data": updated}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Career & Life Roadmap API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/career-roadmap")
async def get_career_roadmap():
    try:
        return get_career_roadmap_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/career-roadmap")
async def save_career_roadmap(payload: Dict[str, Any] = Body(...)):
    try:
        saved = save_career_roadmap_db(payload)
        return {"saved": True, "data": saved}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/career-roadmap/daily-toggle")
async def toggle_career_daily_target(payload: Dict[str, Any] = Body(...)):
    target_id = str(payload.get("target_id") or "").strip()
    if not target_id:
        raise HTTPException(status_code=400, detail="target_id required")

    raw_date = str(payload.get("date") or "").strip()
    if raw_date:
        validate_date(raw_date)
        date_str = raw_date
    else:
        date_str = wib_today_str()

    completed_flag = _parse_optional_bool(payload.get("completed"))

    try:
        updated = toggle_career_daily_target_db(target_id, date_str, completed=completed_flag)
        return {"saved": True, "target_id": target_id, "date": date_str, "data": updated}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Schedule & Consistency Calendar API
# ---------------------------------------------------------------------------

@app.get("/api/schedule")
async def get_schedule():
    """Ambil template jadwal, catatan waktu kosong, dan riwayat penyelesaian."""
    try:
        return get_schedule_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/schedule/blocks")
async def save_schedule_block(payload: Dict[str, Any] = Body(...)):
    """Tambah atau perbarui 1 blok jadwal (rutin atau khusus tanggal)."""
    try:
        return upsert_schedule_block_db(payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/schedule/blocks/{block_id}")
async def delete_schedule_block(block_id: str):
    """Hapus blok jadwal berdasarkan ID."""
    try:
        res = delete_schedule_block_db(block_id)
        if not res["deleted"]:
            raise HTTPException(status_code=404, detail="Blok jadwal tidak ditemukan")
        return res
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/schedule/toggle")
async def toggle_schedule_completion(payload: Dict[str, Any] = Body(...)):
    """Toggle atau set status terlaksana suatu blok jadwal pada tanggal YYYY-MM-DD."""
    block_id = str(payload.get("block_id") or "").strip()
    if not block_id:
        raise HTTPException(status_code=400, detail="block_id wajib diisi")
    raw_date = str(payload.get("date") or "").strip()
    if raw_date:
        validate_date(raw_date)
        date_str = raw_date
    else:
        date_str = wib_today_str()
    completed_flag = _parse_optional_bool(payload.get("completed"))
    try:
        return toggle_schedule_completion_db(block_id, date_str, completed=completed_flag)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.patch("/api/schedule/notes")
async def update_schedule_notes(payload: Dict[str, Any] = Body(...)):
    """Simpan catatan pengisi waktu kosong."""
    try:
        notes = str(payload.get("free_time_notes") or "")
        return save_schedule_notes_db(notes)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# PMO Relapse & Recovery Tracker API (SQLite Powered)
# ---------------------------------------------------------------------------

@app.get("/api/pmo")
async def get_pmo_tracker():
    try:
        return get_pmo_tracker_db()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/pmo/relapse")
async def log_pmo_relapse(payload: Dict[str, Any] = Body(...)):
    try:
        new_record = log_pmo_relapse_db(payload)
        return {"saved": True, "record": new_record}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.delete("/api/pmo/relapse/{relapse_id}")
async def delete_pmo_relapse(relapse_id: str):
    try:
        ok = delete_pmo_relapse_db(relapse_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Relapse record not found")
        return {"deleted": True, "id": relapse_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/pmo/reset")
async def reset_pmo_clean_since(payload: Dict[str, Any] = Body(...)):
    clean_since = payload.get("clean_since")
    if not clean_since:
        raise HTTPException(status_code=400, detail="clean_since required")
    try:
        update_pmo_clean_since_db(clean_since)
        return {"saved": True, "clean_since": clean_since}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Weather API (Open-Meteo proxy)
# ---------------------------------------------------------------------------

@app.get("/api/weather")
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
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Weather fetch failed: {exc}")

    try:
        current = data["current"]
        temp_c = current["temperature_2m"]
        code = int(current["weathercode"])
        description = wmo_to_description(code)
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Unexpected weather response: {exc}")

    return {"temp_c": temp_c, "weather_description": description}


@app.get("/api/detect-location")
async def detect_location():
    """Detect current location based on client's public network/IP."""
    # 1. Try ip-api.com
    try:
        async with httpx.AsyncClient(timeout=4) as client:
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

    # 2. Try ipwho.is as fallback
    try:
        async with httpx.AsyncClient(timeout=4) as client:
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

    # 3. Default fallback
    return {
        "city": "Depok",
        "lat": -6.4025,
        "lon": 106.7942,
        "region": "Jawa Barat",
        "country": "Indonesia",
        "source": "default",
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
    """Gabungkan kecamatan & kota mengikuti format Opsi A: 'Kecamatan, Kota'."""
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
            # Tidak ada adminLevel 6 eksplisit — beri kesempatan Nominatim dulu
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

    # 1. Tentukan kota / kabupaten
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

    # 2. Cari kecamatan: prioritaskan field yang menyebut "Kecamatan"/"Kec." secara eksplisit;
    # fallback hanya ke level admin distrik (bukan quarter/village kampung seperti 'Markan')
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


@app.get("/api/reverse-geocode")
async def reverse_geocode(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
):
    """Reverse geocode koordinat GPS menjadi 'Kecamatan, Kota' (BigDataCloud + Nominatim)."""
    # 1. BigDataCloud: memetakan batas OSM adminLevel=6 (Kecamatan) & adminLevel=5 (Kota/Kabupaten) secara tepat
    bdc_partial: Optional[Dict[str, str]] = None
    try:
        async with httpx.AsyncClient(timeout=4) as client:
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

    # 2. Nominatim (OSM) fallback dengan User-Agent resmi
    try:
        async with httpx.AsyncClient(timeout=5) as client:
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


@app.get("/api/search-location")
async def search_location(q: str = Query(..., min_length=2, max_length=80)):
    """Search Indonesian districts/cities via Nominatim for manual weather pin override."""
    query = q.strip()
    if len(query) < 2:
        return []
    try:
        async with httpx.AsyncClient(timeout=6) as client:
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


# ---------------------------------------------------------------------------
# On This Day API (Strictly Previous Years Only, SQLite SQL Query)
# ---------------------------------------------------------------------------

@app.get("/api/onthisday")
async def on_this_day(
    month: str = Query(...),
    day: str = Query(...),
    current_year: Optional[int] = Query(None),
):
    """Return journal entries whose date matches MM/DD strictly from previous years."""
    now_year = current_year if current_year is not None else wib_now().year
    try:
        return get_on_this_day_db(month, day, now_year)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Backup & Export API
# ---------------------------------------------------------------------------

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


@app.get("/api/backup/export")
async def export_backup(background_tasks: BackgroundTasks):
    """Create a zip archive with consistent SQLite online backup, journals, and media."""
    timestamp = wib_now().strftime("%Y%m%d_%H%M%S")
    zip_filename = f"journal_os_backup_{timestamp}.zip"

    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp_zip:
        tmp_zip_path = Path(tmp_zip.name)

    try:
        await asyncio.to_thread(_build_clean_backup_zip_sync, tmp_zip_path, DATA_DIR, BASE_DIR, DB_PATH)
        background_tasks.add_task(_cleanup_temp_file, tmp_zip_path)
        return FileResponse(
            path=str(tmp_zip_path),
            filename=zip_filename,
            media_type="application/zip",
        )
    except Exception as exc:
        if tmp_zip_path.exists():
            tmp_zip_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Gagal membuat backup: {exc}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)
