"""FastAPI router for Journals, FTS5 Search, On This Day, Media Upload, and URL Embeds."""

from __future__ import annotations

import asyncio
import ipaddress
import os
import re
import shutil
import socket
import sys
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse

import aiofiles
import httpx
import yaml
from bs4 import BeautifulSoup
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from backend.db import resolve_app_paths
from backend.repositories.journals import (
    delete_journal_db,
    get_journal_db,
    get_on_this_day_db,
    list_journals_db,
    save_journal_db,
    search_journals_db,
)
from backend.utils import run_db_action, validate_date, wib_now

router = APIRouter(tags=["journals"])

ALLOWED_MEDIA_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
MAX_UPLOAD_SIZE = 10 * 1024 * 1024  # 10 MB
MAX_EMBED_BYTES = 2 * 1024 * 1024   # 2 MB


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


class EmbedRequest(BaseModel):
    url: str


def _http_client_cls():
    app_mod = sys.modules.get("app")
    if app_mod is not None and hasattr(app_mod, "httpx"):
        return app_mod.httpx.AsyncClient
    return httpx.AsyncClient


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


@router.get("/api/journals")
async def list_journals():
    """List all meaningful journal entries sorted descending by date (SQLite powered)."""
    return run_db_action(list_journals_db)


@router.get("/api/search")
async def search_journals(q: str = Query("", min_length=1)):
    """Full-text search powered by SQLite FTS5."""
    query = q.strip()
    if not query:
        return []
    return run_db_action(search_journals_db, query)


@router.get("/api/journal/{date}")
async def get_journal(date: str):
    """Read a journal entry by date (YYYY-MM-DD) from SQLite."""
    validate_date(date)
    entry = run_db_action(get_journal_db, date)
    if not entry:
        raise HTTPException(status_code=404, detail=f"No journal for {date}")
    return entry


@router.post("/api/journal/{date}")
async def save_journal(date: str, payload: JournalBody):
    """Write/overwrite a journal entry to SQLite and keep dual markdown file synced."""
    validate_date(date)
    _, _, _, journals_dir, _, trash_dir = resolve_app_paths()
    journals_dir.mkdir(parents=True, exist_ok=True)
    trash_dir.mkdir(parents=True, exist_ok=True)

    payload_dict = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
    res = run_db_action(save_journal_db, date, payload_dict)

    path = journals_dir / f"{date}.md"
    if not res.get("saved"):
        if path.exists():
            trash_path = trash_dir / f"{date}_{wib_now().strftime('%Y%m%d_%H%M%S')}.md"
            try:
                shutil.move(str(path), str(trash_path))
            except Exception:
                path.unlink(missing_ok=True)
        return res

    now_str = res.get("updated_at") or wib_now().strftime("%H:%M:%S")
    md_content = build_md(
        title=res.get("title", payload.title),
        location=res.get("location", payload.location),
        weather=res.get("weather", payload.weather),
        updated_at=now_str,
        body=res.get("body") if res.get("body") is not None else payload.body,
        mood=res.get("mood") if res.get("mood") is not None else (payload.mood or 0),
        focus=res.get("focus", payload.focus),
        gratitude=res.get("gratitude", payload.gratitude),
        reflection_good=res.get("reflection_good", payload.reflection_good),
        reflection_better=res.get("reflection_better", payload.reflection_better),
        tags=res.get("tags") if res.get("tags") is not None else (payload.tags or []),
        images=res.get("images") if res.get("images") is not None else (payload.images or []),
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


@router.delete("/api/journal/{date}")
async def delete_journal(date: str):
    """Move markdown journal to trash (if present) and delete journal row from SQLite."""
    validate_date(date)
    _, _, _, journals_dir, _, trash_dir = resolve_app_paths()
    deleted = run_db_action(delete_journal_db, date)
    path = journals_dir / f"{date}.md"
    if path.exists():
        trash_dir.mkdir(parents=True, exist_ok=True)
        trash_path = trash_dir / f"{date}_{wib_now().strftime('%Y%m%d_%H%M%S')}.md"
        try:
            shutil.move(str(path), str(trash_path))
        except Exception:
            path.unlink(missing_ok=True)
    return {"deleted": bool(deleted), "date": date}


@router.post("/api/upload")
async def upload_media(file: UploadFile = File(...)):
    """Accept multipart file upload, validate extension and size, save to /data/media/."""
    _, _, _, _, media_dir, _ = resolve_app_paths()
    media_dir.mkdir(parents=True, exist_ok=True)
    raw_name = Path(file.filename or "upload").name
    ext = Path(raw_name).suffix.lower()

    if ext not in ALLOWED_MEDIA_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Tipe file '{ext}' tidak diizinkan. Hanya gambar ({', '.join(sorted(ALLOWED_MEDIA_EXTS))}).",
        )

    safe_stem = re.sub(r"[^a-zA-Z0-9_\-]", "_", Path(raw_name).stem) or "img"
    safe_filename = f"{wib_now().strftime('%Y%m%d_%H%M%S')}_{safe_stem[:20]}_{uuid.uuid4().hex[:6]}{ext}"
    dest = media_dir / safe_filename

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
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return {"url": f"/media/{safe_filename}"}


@router.post("/api/embed")
async def get_embed(payload: EmbedRequest):
    """Fetch URL and extract OpenGraph metadata safely with SSRF checks."""
    url = payload.url.strip()

    try:
        domain = await _validate_public_http_url(url)
        client_cls = _http_client_cls()
        async with client_cls(timeout=8, follow_redirects=False) as client:
            current_url = url
            html = ""
            fetched = False
            too_many_redirects = False
            for _ in range(4):
                domain = await _validate_public_http_url(current_url)
                async with client.stream(
                    "GET",
                    current_url,
                    headers={"User-Agent": "Mozilla/5.0 (compatible; JournalingOS/1.0)"},
                ) as resp:
                    if resp.is_redirect and resp.headers.get("location"):
                        current_url = urljoin(current_url, resp.headers["location"])
                        continue
                    if resp.is_redirect:
                        too_many_redirects = True
                        break
                    resp.raise_for_status()
                    ctype = (resp.headers.get("content-type") or "").lower()
                    if ctype and "html" not in ctype and "text/" not in ctype:
                        raise HTTPException(status_code=422, detail="URL bukan halaman HTML yang dapat dipratinjau")
                    cl_header = resp.headers.get("content-length")
                    if cl_header and cl_header.isdigit() and int(cl_header) > MAX_EMBED_BYTES:
                        raise HTTPException(status_code=422, detail="Ukuran halaman melebihi batas pratinjau 2MB")
                    chunks = bytearray()
                    async for chunk in resp.aiter_bytes():
                        chunks.extend(chunk)
                        if len(chunks) > MAX_EMBED_BYTES:
                            raise HTTPException(status_code=422, detail="Ukuran halaman melebihi batas pratinjau 2MB")
                    encoding = resp.encoding or "utf-8"
                    html = bytes(chunks).decode(encoding, errors="replace")
                    fetched = True
                    break
            else:
                too_many_redirects = True
            if too_many_redirects:
                raise HTTPException(status_code=422, detail="Terlalu banyak redirect pada URL")
            if not fetched:
                raise ValueError("Tidak ada respons dari URL")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Gagal mengambil metadata URL: {exc}") from exc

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
        raise HTTPException(status_code=500, detail=f"Parse error: {exc}") from exc

    return {
        "title": title,
        "description": description,
        "domain": domain,
        "image_url": image_url,
        "url": url,
    }


@router.get("/api/onthisday")
async def on_this_day(
    month: str = Query(...),
    day: str = Query(...),
    current_year: Optional[int] = Query(None),
):
    """Return journal entries whose date matches MM/DD strictly from previous years."""
    now_year = current_year if current_year is not None else wib_now().year
    return run_db_action(get_on_this_day_db, month, day, now_year)
