"""
app.py - FastAPI entry point wiring modular API routers, SQLite init, and SPA frontend assets.
"""

from __future__ import annotations

import httpx  # noqa: F401 - exported for test monkeypatching compatibility
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.db import init_db, resolve_db_paths
from backend.routers import ALL_ROUTERS

BASE_DIR, DATA_DIR, DB_PATH = resolve_db_paths()
JOURNALS_DIR = DATA_DIR / "journals"
MEDIA_DIR = DATA_DIR / "media"
TRASH_DIR = DATA_DIR / "trash"
STATIC_DIR = BASE_DIR / "static"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
FRONTEND_ASSETS_DIR = FRONTEND_DIST_DIR / "assets"

# Auto-initialize SQLite database schema on startup
init_db()

app = FastAPI(title="Journaling OS API", version="3.0.0 (Modular SQLite)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)
JOURNALS_DIR.mkdir(parents=True, exist_ok=True)
TRASH_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
if FRONTEND_ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_ASSETS_DIR)), name="assets")

for router in ALL_ROUTERS:
    app.include_router(router)


@app.get("/", include_in_schema=False)
async def root():
    """Serve built React/Vite SPA bundle when available, otherwise fallback to legacy static page."""
    spa_index = FRONTEND_DIST_DIR / "index.html"
    if spa_index.exists():
        return FileResponse(str(spa_index))
    legacy_index = STATIC_DIR / "index.html"
    if legacy_index.exists():
        return FileResponse(str(legacy_index))
    return {"message": "Journaling OS API is running. Frontend not yet deployed."}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)
