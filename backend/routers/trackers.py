"""FastAPI router for Ibadah, Tasks, Wishlist, and Prayers."""

from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Body, HTTPException

from backend.repositories.compass import (
    add_sacral_check_db,
    delete_sacral_check_db,
    get_self_compass_db,
    save_self_compass_db,
    set_compass_mode_db,
)
from backend.repositories.trackers import (
    get_ibadah_db,
    get_partner_vision_db,
    get_prayers_db,
    get_tasks_db,
    get_wishlist_db,
    save_ibadah_db,
    save_partner_vision_db,
    save_prayers_db,
    save_tasks_db,
    save_wishlist_db,
    update_prayer_single_db,
)
from backend.utils import run_db_action, validate_date

router = APIRouter(tags=["trackers"])


@router.get("/api/ibadah/{date}")
async def get_ibadah(date: str):
    validate_date(date)
    return run_db_action(get_ibadah_db, date)


@router.post("/api/ibadah/{date}")
async def save_ibadah(date: str, payload: Dict[str, Any] = Body(...)):
    validate_date(date)
    run_db_action(save_ibadah_db, date, payload)
    return {"saved": True}


@router.get("/api/tasks")
async def get_tasks():
    return run_db_action(get_tasks_db)


@router.post("/api/tasks")
async def save_tasks(payload: List[Dict[str, Any]] = Body(...)):
    saved_tasks = run_db_action(save_tasks_db, payload)
    return {"saved": True, "tasks": saved_tasks}


@router.get("/api/wishlist")
async def get_wishlist():
    return run_db_action(get_wishlist_db)


@router.post("/api/wishlist")
async def save_wishlist(payload: List[Dict[str, Any]] = Body(...)):
    run_db_action(save_wishlist_db, payload)
    return {"saved": True}


@router.get("/api/prayers")
async def get_prayers():
    return run_db_action(get_prayers_db)


@router.post("/api/prayers")
async def save_prayers(payload: Dict[str, Any] = Body(...)):
    run_db_action(save_prayers_db, payload)
    return {"saved": True}


@router.post("/api/prayers/{sholat_key}")
async def update_prayer(sholat_key: str, payload: Dict[str, Any] = Body(...)):
    run_db_action(update_prayer_single_db, sholat_key, payload)
    return {"saved": True, "sholat_key": sholat_key}


@router.get("/api/partner-vision")
async def get_partner_vision():
    """Retrieve Visi Pasangan & daily gratitude affirmation block."""
    return run_db_action(get_partner_vision_db)


@router.post("/api/partner-vision")
async def save_partner_vision(payload: Dict[str, Any] = Body(...)):
    """Save Visi Pasangan & daily gratitude affirmation block."""
    saved = run_db_action(save_partner_vision_db, payload)
    return {"saved": True, "data": saved}


@router.get("/api/self-compass")
async def get_self_compass():
    """Retrieve Kompas Diri blueprint, operating manual, and Sacral checks."""
    return run_db_action(get_self_compass_db)


@router.post("/api/self-compass")
async def save_self_compass(payload: Dict[str, Any] = Body(...)):
    """Update Kompas Diri blueprint and operating manual."""
    saved = run_db_action(save_self_compass_db, payload)
    return {"saved": True, "data": saved}


@router.post("/api/self-compass/mode")
async def update_self_compass_mode(payload: Dict[str, Any] = Body(...)):
    """Update the active Kompas Diri energy/mindset state."""
    mode = str(payload.get("mode") or "").strip()
    saved = run_db_action(set_compass_mode_db, mode)
    return {"saved": True, "data": saved}


@router.post("/api/self-compass/sacral")
async def create_sacral_check(payload: Dict[str, Any] = Body(...)):
    """Log a concrete Sacral Authority gut-check ('gas' vs 'berat')."""
    question = str(payload.get("question") or "").strip()
    response = str(payload.get("response") or "").strip()
    note = str(payload.get("note") or "").strip()
    return run_db_action(add_sacral_check_db, question, response, note)


@router.delete("/api/self-compass/sacral/{check_id}")
async def remove_sacral_check(check_id: str):
    """Remove a Sacral Authority check entry."""
    res = run_db_action(delete_sacral_check_db, check_id)
    if not res["deleted"]:
        raise HTTPException(status_code=404, detail="Catatan Sacral Check tidak ditemukan")
    return res
