"""FastAPI router for Career Roadmap and Schedule & Consistency Calendar."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Body, HTTPException

from backend.repositories.career import (
    get_career_roadmap_db,
    save_career_roadmap_db,
    toggle_career_daily_target_db,
)
from backend.repositories.schedule import (
    delete_schedule_block_db,
    get_schedule_db,
    save_schedule_notes_db,
    toggle_schedule_completion_db,
    upsert_schedule_block_db,
)
from backend.utils import parse_optional_bool, run_db_action, validate_date, wib_today_str

router = APIRouter(tags=["career-schedule"])


@router.get("/api/career-roadmap")
async def get_career_roadmap():
    return run_db_action(get_career_roadmap_db)


@router.post("/api/career-roadmap")
async def save_career_roadmap(payload: Dict[str, Any] = Body(...)):
    saved = run_db_action(save_career_roadmap_db, payload)
    return {"saved": True, "data": saved}


@router.post("/api/career-roadmap/daily-toggle")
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

    completed_flag = parse_optional_bool(payload.get("completed"))
    updated = run_db_action(toggle_career_daily_target_db, target_id, date_str, completed=completed_flag)
    return {"saved": True, "target_id": target_id, "date": date_str, "data": updated}


@router.get("/api/schedule")
async def get_schedule():
    """Ambil template jadwal, catatan waktu kosong, dan riwayat penyelesaian."""
    return run_db_action(get_schedule_db)


@router.post("/api/schedule/blocks")
async def save_schedule_block(payload: Dict[str, Any] = Body(...)):
    """Tambah atau perbarui 1 blok jadwal (rutin atau khusus tanggal)."""
    return run_db_action(upsert_schedule_block_db, payload)


@router.delete("/api/schedule/blocks/{block_id}")
async def delete_schedule_block(block_id: str):
    """Hapus blok jadwal berdasarkan ID."""
    res = run_db_action(delete_schedule_block_db, block_id)
    if not res["deleted"]:
        raise HTTPException(status_code=404, detail="Blok jadwal tidak ditemukan")
    return res


@router.post("/api/schedule/toggle")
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
    completed_flag = parse_optional_bool(payload.get("completed"))
    return run_db_action(toggle_schedule_completion_db, block_id, date_str, completed=completed_flag)


@router.patch("/api/schedule/notes")
async def update_schedule_notes(payload: Dict[str, Any] = Body(...)):
    """Simpan catatan pengisi waktu kosong."""
    notes = str(payload.get("free_time_notes") or "")
    return run_db_action(save_schedule_notes_db, notes)
