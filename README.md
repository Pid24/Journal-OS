# Journal-OS

> A local-first, privacy-first personal sanctuary and daily life operating system combining guided journaling, consistency scheduling, career mind mapping, Islamic prayer & habit tracking, health/recovery hub, and comic reading logs.

---

## ✨ Core Modules

- **🏠 Dashboard (`Beranda`):** Daily command center featuring a live WIB clock (`24h`/`12h`), Gregorian & Hijri dates, diagnostic weather/location pill, daily schedule summary strip, synchronized ibadah checklist, priority tasks carousel, career target status, quick journal links, and live PMO-free streak pill.
- **✍️ Daily Journal (`Jurnal Harian`):** Distraction-free rich text editor with 5-star mood tracker, daily focus, gratitude log, brain dump, evening reflections, tag system, image uploads (`/media`), URL link embed previews (`/api/embed`), YAML frontmatter markdown archive + SQLite FTS5 full-text search (`Cmd+K`), keyboard save (`Cmd+S`), and *On This Day* flashbacks.
- **📅 Schedule & Consistency Calendar (`Jadwal & Kalender`):** Monthly consistency heatmap calendar, Daily execution list, and Weekly (`Sen–Min`) routine grid with inline edit & delete controls, recurring weekly or one-off dated blocks, free-time notes drawer, and automatic 2-way sync between Schedule blocks, Ibadah checklist, and Career daily targets.
- **🧭 Career Roadmap & Mind Map (`Roadmap Karier`):** Multi-column interactive SVG Mind Map linking Phase 1 daily goals with active and pivot career branches (`PNS` / `QA Engineer` / custom branches), 7-day consistency streak strip, Pros & Cons editor, and strategic notes.
- **🩺 Health & Recovery Hub (`Kesehatan & PMO`):** Target weight tracker, 4-phase action plan (`Roadmap 4 Fase`), 4 immunity pillars (`4 Pilar Imunitas Tubuh`), circadian rhythm guide (`Ritme Tidur & Sirkadian`), and live **Bebas PMO** recovery timer with emergency modal, relapse logging, history, and milestones.
- **📚 Comic & Barter Upvote Tracker (`Tracker Komik`):** Categorized tracker for Manhwa, Manhua, and Manga with status/search filters and chapter increment/decrement controls, plus a daily **Barter Upvote (BT)** partner log with duplicate guard, automatic daily WIB reset, copy summary, and `.txt` export.
- **🕌 Prayers & Ibadah (`Doa & Ibadah`):** Synchronized tracker for Wajib prayers (Subuh, Dzuhur, Ashar, Maghrib, Isya) and Sunnah prayers (Tahajud, Dhuha, Taubat, Hajat, Jumat), paired with a structured post-prayer Sunnah dzikir guide, editable personal prayers, and one-click clipboard copy.
- **✅ Tasks, Bank & Wishlist (`Tugas & Wishlist`):** Priority task board (`P0` / `P1` / `P2`) with a completed Task Bank archive (restore or permanently delete) and Wishlist tracker with pricing, photos, and acquired state.
- **🔒 Privacy, Location Diagnostics & Backup:** App Lock screen (`Ctrl`/`Cmd` shortcuts), Dark/Light themes, GPS + IP + manual Indonesian city weather diagnostics modal, and full ZIP export (`GET /api/backup/export`).

---

## 🛠️ Tech Stack

- **Backend:** Python 3, FastAPI, Uvicorn, SQLite (`WAL` journal mode + `FTS5`), `httpx`, `beautifulsoup4`, `aiofiles`, `PyYAML`, `python-multipart`
- **Frontend:** React 18, TypeScript 5, Vite 6 (pre-built to `frontend/dist/` so zero Node runtime is required in production)

---

## 📁 Project Architecture

```text
journaling/
├── app.py                   # FastAPI entrypoint (API routers + SPA dist / static fallback)
├── database.py              # Backwards-compatible database & repository facade
├── start.sh                 # One-command launcher (auto-checks deps & starts port 8000)
├── requirements.txt         # Python dependencies
├── migrate_to_sqlite.py     # Legacy JSON/Markdown -> SQLite migration helper
├── backend/
│   ├── db.py                # SQLite connection helper, WAL setup & schema init
│   ├── utils.py             # WIB timezone helpers, validators & sanitization utilities
│   ├── repositories/        # Domain persistence (journals, trackers, health, comics, career, schedule)
│   └── routers/             # Modular FastAPI routers mounted by app.py
├── frontend/
│   ├── package.json         # React + TypeScript + Vite scripts
│   ├── vite.config.ts       # Vite dev server (:5173 -> :8000 proxy) & dist build config
│   ├── dist/                # Pre-built production SPA bundle served by FastAPI
│   └── src/
│       ├── api/             # Typed REST client
│       ├── components/      # Layout shell, shared checklists & feature modals
│       ├── pages/           # All 9 application views
│       ├── state/           # AppContext global store, 2-way sync & shortcuts
│       ├── styles/          # Design system theme & React layout overrides
│       ├── types/           # TypeScript domain interfaces
│       └── utils/           # WIB dates, WebAudio haptic feedback, schedule/career helpers
├── static/                  # Legacy HTML/CSS/JS fallback
└── data/                    # SQLite DB, markdown journals & uploaded media (personal files gitignored)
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

### 2. Frontend Development (Optional)
If modifying files inside `frontend/src/`:
```bash
# Terminal 1: Start FastAPI backend on :8000
python3 app.py

# Terminal 2: Start Vite HMR dev server on :5173 (proxies /api, /media, /static to :8000)
cd frontend
npm install
npm run dev
```

When ready to bundle changes for `./start.sh` / `python3 app.py`:
```bash
npm run build --prefix frontend
```

---

## 📄 License

MIT License
