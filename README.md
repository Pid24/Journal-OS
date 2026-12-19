# Journal-OS

> A local-first, privacy-first personal sanctuary and daily life operating system combining guided journaling, consistency scheduling, career mind mapping, Islamic prayer & habit tracking, health/recovery hub, comic reading logs, personal blueprint reference, and cross-module analytics.

---

## ✨ Core Modules (11 Views)

- **🏠 Dashboard (`Beranda`):** Daily command center featuring a live WIB clock (`24h`/`12h`), Gregorian & Hijri dates, compact weather/location status, live schedule progress strip & next-prayer countdown, synchronized Ibadah checklist, quick Tasks (`Daily` / `Weekly` / `Sekali Kelar`) switcher, Career daily targets & streak, Health roadmap summary, latest journal card, and live PMO-free streak pill.
- **📊 Analytics & Insights (`Analitik & Insight`):** Cross-module telemetry across `7d`, `30d`, `90d`, or `all` ranges with an interactive multi-series SVG chart (*Consistency*, *Mood*, *Sholat Wajib*, *Jadwal*), consistency heatmap calendar, automated Pearson correlation insights, weekday profile, top journal tags, PMO risk window/trigger breakdown, and one-click report copy.
- **🧭 Personal Compass (`Kompas Diri`):** Static personal personality blueprint & operating manual with editable profile fields, Bodygraph image upload (`/media`), and a one-click *Salin Konteks AI* Markdown snapshot generator.
- **✍️ Daily Journal (`Jurnal Harian`):** Distraction-free rich text editor (`Bold`, `Italic`, `Underline`, `H1`, `H2`, `Quote`, `List`) with 5-star mood tracker, daily focus, 3 gratitude lines (plus Partner Affirmation insertion), reflections, tags, image uploads & drag-and-drop (`/media`), SSRF-protected OpenGraph link previews (`/api/embed`), dual YAML-frontmatter Markdown files (`data/journals/YYYY-MM-DD.md`) + SQLite `FTS5` search (`Cmd/Ctrl+K`), `Cmd/Ctrl+S` save, local draft + `sendBeacon` recovery, and *On This Day* flashbacks.
- **📅 Schedule & Consistency Calendar (`Jadwal`):** Monthly consistency heatmap calendar, daily timeline, and 7-day (`Sen–Min`) weekly routine grid with recurring (`weekly`) or one-off (`once`) blocks, inline edit/delete modal, auto-saved free-time notes, and automatic 2-way sync (`SCH_SYNC_LINKS`) between Schedule blocks, Ibadah checklist, and Career daily targets.
- **🕌 Prayers & Ibadah (`Doa & Ibadah`):** Synchronized tracker for 5 Wajib prayers (`Subuh`, `Dzuhur`, `Ashar`, `Maghrib`, `Isya`) and 5 Sunnah prayers (`Tahajud`, `Dhuha`, `Taubat`, `Hajat`, `Jumat`), Kemenag RI (`Method 20`) monthly cached prayer times with offline astronomical calculation fallback, next-adzan countdown & browser notification toggle, editable custom prayers & sunnah dzikir guides, and Partner Vision & Affirmation modal.
- **✅ Tasks & Completed Bank (`Tugas`):** Frictionless 3-cadence task system (`daily` auto-resetting per WIB day, `weekly` auto-resetting per ISO week, and `once` moving cleanly to the Completed Bank archive upon completion) with inline editing, search/date filters, restore, and permanent delete.
- **🧭 Career Roadmap & Mind Map (`Karier`):** Interactive 4-column SVG Mind Map connecting Phase 1 daily targets with active/pivot career branches (`ASN/CPNS`, `Swasta QA/Support/Dev`, custom branches), 7-day target consistency strip, Pros & Cons editor, decision matrix, and auto-saved strategic notes.
- **🩺 Health & Recovery Hub (`Kesehatan & PMO`):** Target weight tracker, 4-phase action plan (`Roadmap 4 Fase`) with automatic phase status progression, `4 Pilar Imunitas Tubuh`, `Ritme Sirkadian & Jam Biologis`, and live **Bebas PMO** timer with animated 4-7-8 breathing SOS Urge modal, relapse logging (WIB-normalized), milestone progression, history management, and clean-baseline reset.
- **🎯 Wishlist (`Wishlist`):** Visual target board with cost estimates, uploaded product photos (`/media`), `All` / `Pending` / `Acquired` filters, and acquisition timestamps.
- **📚 Comic & Barter Upvote Tracker (`Komik & BT`):** Grouped tracker for Manhwa, Manhua, Manga, and Western Comics with search/status filters and quick chapter steppers, plus a daily **Barter Upvote (BT)** partner log with live duplicate guard, automatic daily WIB reset, clipboard copy, and `.txt` export.
- **🔒 Privacy, Diagnostics & Utilities:** Server-verified App Lock overlay (`POST /api/lock/verify`, configurable via `JOURNAL_LOCK_PASSWORD`), Light/Dark themes, GPS + IP + manual Indonesian city weather & prayer-time diagnostics modal, WebAudio haptic feedback, keyboard shortcuts (`Cmd/Ctrl+S`, `Cmd/Ctrl+K`, `Escape`), and crash-consistent `.ZIP` backup export (`GET /api/backup/export`).

---

## 🛠️ Tech Stack

- **Backend:** Python 3, FastAPI, Uvicorn (`uvicorn[standard]`), SQLite (`WAL` mode + `FTS5`), `httpx`, `beautifulsoup4`, `aiofiles`, `PyYAML`, `python-multipart`
- **Frontend:** React 18, TypeScript 5, Vite 6 (pre-built to `frontend/dist/` so zero Node runtime is required when running `./start.sh` or `python3 app.py`)

---

## 📁 Project Architecture

```text
journaling/
├── app.py                   # FastAPI entrypoint (API routers, CORS, media/static/assets & SPA dist)
├── database.py              # Backwards-compatible database & repository facade
├── start.sh                 # One-command launcher (checks Python deps, clears :8000, starts Uvicorn)
├── requirements.txt         # Python dependencies
├── migrate_to_sqlite.py     # Legacy JSON/Markdown -> SQLite migration helper
├── backend/
│   ├── db.py                # SQLite WAL + FTS5 schema init, triggers & path resolvers
│   ├── utils.py             # Asia/Jakarta (WIB) helpers, HTML/XSS sanitization & validators
│   ├── repositories/        # 9 domain modules (analytics, career, comics, compass, health, journals, prayer_times, schedule, trackers)
│   └── routers/             # 7 modular FastAPI routers mounted by app.py (52 API routes)
├── frontend/
│   ├── package.json         # React + TypeScript + Vite scripts
│   ├── vite.config.ts       # Vite dev server (:5173 -> :8000 proxy) & dist build config
│   ├── dist/                # Pre-built production SPA bundle served by FastAPI
│   └── src/
│       ├── api/             # Typed REST client covering all backend endpoints
│       ├── components/      # Layout shell (Header, Sidebar, RightDrawer, AppLock) & 9 modals
│       ├── hooks/           # Live clock & real-time PMO counter hooks
│       ├── pages/           # All 11 application views
│       ├── state/           # AppContext global store, 2-way sync, midnight rollover & shortcuts
│       ├── styles/          # Design system theme & React layout overrides
│       ├── types/           # TypeScript domain interfaces
│       └── utils/           # WIB date formatting, WebAudio haptics, prayer times, schedule & career helpers
├── static/                  # Legacy HTML/CSS/JS fallback
└── data/                    # Personal SQLite DB, markdown journals & uploaded media (gitignored)
```

---

## 🚀 Quick Start

### 1. Run Locally (Zero Node Required)
```bash
git clone https://github.com/Pid24/Journal-OS.git
cd Journal-OS

# Start immediately (installs Python deps if missing and runs on :8000)
./start.sh
```

Or run manually:
```bash
pip3 install -r requirements.txt
python3 app.py
```

Open `http://127.0.0.1:8000` in your browser.

*(Optional)* Customize the App Lock password server-side before launching:
```bash
export JOURNAL_LOCK_PASSWORD="your-custom-password"
python3 app.py
```

### 2. Frontend Development & Verification
If modifying files inside `frontend/src/`:
```bash
# Terminal 1: Start FastAPI backend on :8000
python3 app.py

# Terminal 2: Start Vite HMR dev server on :5173 (proxies /api, /media, /static to :8000)
cd frontend
npm install
npm run dev
```

Typecheck, bundle for production (`frontend/dist/`), and syntax-check Python backend:
```bash
npm run typecheck --prefix frontend
npm run build --prefix frontend
python3 -m py_compile app.py database.py backend/__init__.py backend/db.py backend/utils.py backend/repositories/*.py backend/routers/*.py
```

---

## 📄 License

MIT License
