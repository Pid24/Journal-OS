"""FastAPI router for Comics Tracker and Barter Upvote (BT) daily logs."""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Query

from backend.repositories.comics import (
    add_comic_bt_db,
    clear_comic_bt_db,
    delete_comic_bt_db,
    delete_comic_db,
    get_comic_bt_db,
    get_comics_db,
    save_comic_db,
    update_comic_chapter_db,
)
from backend.utils import run_db_action

router = APIRouter(tags=["comics"])


@router.get("/api/comics")
async def get_comics(
    type: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
):
    return run_db_action(get_comics_db, type_filter=type, status_filter=status, search=q)


@router.post("/api/comics")
async def save_comic(payload: Dict[str, Any] = Body(...)):
    saved = run_db_action(save_comic_db, payload)
    return {"saved": True, "comic": saved}


@router.patch("/api/comics/{comic_id}/chapter")
async def update_comic_chapter(
    comic_id: str,
    payload: Dict[str, Any] = Body(...),
):
    delta = payload.get("delta")
    new_chapter = payload.get("new_chapter")
    updated = run_db_action(update_comic_chapter_db, comic_id, delta=delta, new_chapter=new_chapter)
    if not updated:
        raise HTTPException(status_code=404, detail="Komik tidak ditemukan")
    return {"saved": True, "comic": updated}


@router.delete("/api/comics/{comic_id}")
async def delete_comic(comic_id: str):
    ok = run_db_action(delete_comic_db, comic_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Komik tidak ditemukan")
    return {"deleted": True, "id": comic_id}


@router.get("/api/comic-bt")
async def get_comic_bt(date: Optional[str] = Query(None)):
    """Ambil daftar nama BT hari ini (otomatis menghapus catatan tanggal sebelumnya)."""
    return run_db_action(get_comic_bt_db, today_str=date)


@router.post("/api/comic-bt")
async def add_comic_bt(payload: Dict[str, Any] = Body(...)):
    """Catat nama partner BT untuk hari ini, atau beri tanda duplicate jika sudah tercatat."""
    name = str(payload.get("name") or "")
    date_str = payload.get("date")
    return run_db_action(add_comic_bt_db, name, today_str=date_str)


@router.delete("/api/comic-bt")
async def clear_comic_bt(date: Optional[str] = Query(None)):
    """Kosongkan daftar catatan BT untuk tanggal target (default hari ini)."""
    return run_db_action(clear_comic_bt_db, today_str=date)


@router.delete("/api/comic-bt/{bt_id}")
async def delete_comic_bt(bt_id: str, date: Optional[str] = Query(None)):
    """Hapus satu nama dari catatan BT hari ini."""
    res = run_db_action(delete_comic_bt_db, bt_id, today_str=date)
    if not res["deleted"]:
        raise HTTPException(status_code=404, detail="Catatan BT tidak ditemukan")
    return res
