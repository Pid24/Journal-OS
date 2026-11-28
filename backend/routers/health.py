"""FastAPI router for Health Roadmap and PMO Recovery Tracker."""

from __future__ import annotations

import math
from typing import Any, Dict

from fastapi import APIRouter, Body, HTTPException

from backend.repositories.health import (
    delete_pmo_relapse_db,
    get_health_roadmap_db,
    get_pmo_tracker_db,
    log_pmo_relapse_db,
    save_health_roadmap_db,
    toggle_health_item_db,
    update_health_weight_db,
    update_pmo_clean_since_db,
)
from backend.utils import run_db_action

router = APIRouter(tags=["health"])


@router.get("/api/health-roadmap")
async def get_health_roadmap():
    return run_db_action(get_health_roadmap_db)


@router.post("/api/health-roadmap")
async def save_health_roadmap(payload: Dict[str, Any] = Body(...)):
    run_db_action(save_health_roadmap_db, payload)
    return {"saved": True}


@router.post("/api/health-roadmap/toggle")
async def toggle_roadmap_item(payload: Dict[str, Any] = Body(...)):
    item_id = payload.get("item_id")
    if not item_id:
        raise HTTPException(status_code=400, detail="item_id required")
    ok = run_db_action(toggle_health_item_db, item_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Item roadmap tidak ditemukan")
    return {"saved": True, "item_id": item_id}


@router.patch("/api/health-roadmap/weight")
async def update_health_weight(payload: Dict[str, Any] = Body(...)):
    raw_weight = payload.get("current_weight")
    try:
        weight_val = float(raw_weight)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Berat badan harus berupa angka valid.") from exc
    if not math.isfinite(weight_val) or weight_val < 30 or weight_val > 300:
        raise HTTPException(status_code=400, detail="Rentang berat badan harus antara 30–300 kg.")
    updated = run_db_action(update_health_weight_db, weight_val)
    return {"saved": True, "current_weight": updated.get("current_weight"), "data": updated}


@router.get("/api/pmo")
async def get_pmo_tracker():
    return run_db_action(get_pmo_tracker_db)


@router.post("/api/pmo/relapse")
async def log_pmo_relapse(payload: Dict[str, Any] = Body(...)):
    new_record = run_db_action(log_pmo_relapse_db, payload)
    return {"saved": True, "record": new_record}


@router.delete("/api/pmo/relapse/{relapse_id}")
async def delete_pmo_relapse(relapse_id: str):
    ok = run_db_action(delete_pmo_relapse_db, relapse_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Relapse record not found")
    return {"deleted": True, "id": relapse_id}


@router.post("/api/pmo/reset")
async def reset_pmo_clean_since(payload: Dict[str, Any] = Body(...)):
    clean_since = payload.get("clean_since")
    if not clean_since:
        raise HTTPException(status_code=400, detail="clean_since required")
    run_db_action(update_pmo_clean_since_db, clean_since)
    return {"saved": True, "clean_since": clean_since}
