"""FastAPI router for Cross-Module Analytics & Insights."""

from __future__ import annotations

from fastapi import APIRouter, Query

from backend.repositories.analytics import get_analytics_db
from backend.utils import run_db_action

router = APIRouter(tags=["analytics"])


@router.get("/api/analytics")
async def get_analytics(range: str = Query("30d")):
    """Return cross-module analytics, heatmap, habit correlations, and insights."""
    return run_db_action(get_analytics_db, range)
