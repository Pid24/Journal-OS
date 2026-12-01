"""FastAPI routers package for Journaling OS."""

from backend.routers.analytics import router as analytics_router
from backend.routers.career_schedule import router as career_schedule_router
from backend.routers.comics import router as comics_router
from backend.routers.health import router as health_router
from backend.routers.journals import router as journals_router
from backend.routers.system import router as system_router
from backend.routers.trackers import router as trackers_router

ALL_ROUTERS = [
    journals_router,
    trackers_router,
    health_router,
    comics_router,
    career_schedule_router,
    analytics_router,
    system_router,
]

__all__ = [
    "ALL_ROUTERS",
    "analytics_router",
    "career_schedule_router",
    "comics_router",
    "health_router",
    "journals_router",
    "system_router",
    "trackers_router",
]
