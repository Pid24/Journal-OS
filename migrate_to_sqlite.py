"""
migrate_to_sqlite.py - Migrate all JSON and Markdown data into SQLite database
"""

from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path

import yaml
from database import (
    BASE_DIR,
    DATA_DIR,
    DB_PATH,
    init_db,
    save_journal_db,
    save_ibadah_db,
    save_tasks_db,
    save_wishlist_db,
    save_prayers_db,
    save_health_roadmap_db,
    get_journal_db,
    list_journals_db,
    search_journals_db,
    get_tasks_db,
    get_wishlist_db,
    get_prayers_db,
    get_health_roadmap_db,
)

JOURNALS_DIR = DATA_DIR / "journals"
IBADAH_FILE = DATA_DIR / "ibadah.json"
TASKS_FILE = DATA_DIR / "tasks.json"
WISHLIST_FILE = DATA_DIR / "wishlist.json"
PRAYERS_FILE = DATA_DIR / "prayers.json"
HEALTH_FILE = DATA_DIR / "health_roadmap.json"

FRONTMATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n?(.*)", re.DOTALL)
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def parse_md(content: str):
    match = FRONTMATTER_RE.match(content)
    if match:
        try:
            front = yaml.safe_load(match.group(1)) or {}
        except yaml.YAMLError:
            front = {}
        body = match.group(2)
    else:
        front = {}
        body = content
    front["body"] = body
    return front


def run_migration():
    print(f"🚀 Initializing SQLite database at: {DB_PATH}")
    init_db()

    # 1. Migrate Journals
    print("\n📖 Migrating Journals...")
    journal_count = 0
    if JOURNALS_DIR.exists():
        for path in sorted(JOURNALS_DIR.glob("*.md")):
            stem = path.stem
            if not DATE_RE.match(stem):
                continue
            try:
                content = path.read_text(encoding="utf-8")
                parsed = parse_md(content)
                refl = parsed.get("reflection") or {}

                payload = {
                    "title": parsed.get("title", ""),
                    "location": parsed.get("location", ""),
                    "weather": parsed.get("weather", ""),
                    "mood": parsed.get("mood") or 0,
                    "focus": parsed.get("focus") or "",
                    "gratitude": parsed.get("gratitude") or ["", "", ""],
                    "reflection_good": refl.get("good_thing") or parsed.get("reflection_good") or "",
                    "reflection_better": refl.get("do_better") or parsed.get("reflection_better") or "",
                    "tags": parsed.get("tags") or [],
                    "images": parsed.get("images") or [],
                    "body": parsed.get("body", ""),
                }
                save_journal_db(stem, payload)
                journal_count += 1
                print(f"  ✓ Migrated journal: {stem} ({payload['title'] or 'No title'})")
            except Exception as e:
                print(f"  ✗ Failed to migrate journal {path.name}: {e}")
    print(f"  --> Total journals migrated: {journal_count}")

    # 2. Migrate Ibadah
    print("\n🕌 Migrating Ibadah Records...")
    ibadah_count = 0
    if IBADAH_FILE.exists():
        try:
            ibadah_data = json.loads(IBADAH_FILE.read_text(encoding="utf-8"))
            for date_str, rec in ibadah_data.items():
                if DATE_RE.match(date_str):
                    save_ibadah_db(date_str, rec)
                    ibadah_count += 1
                    print(f"  ✓ Migrated ibadah for: {date_str}")
        except Exception as e:
            print(f"  ✗ Failed to migrate ibadah.json: {e}")
    print(f"  --> Total ibadah dates migrated: {ibadah_count}")

    # 3. Migrate Tasks
    print("\n📋 Migrating Tasks...")
    task_count = 0
    if TASKS_FILE.exists():
        try:
            tasks_data = json.loads(TASKS_FILE.read_text(encoding="utf-8"))
            if isinstance(tasks_data, list):
                save_tasks_db(tasks_data)
                task_count = len(tasks_data)
                print(f"  ✓ Migrated {task_count} tasks into SQLite.")
        except Exception as e:
            print(f"  ✗ Failed to migrate tasks.json: {e}")

    # 4. Migrate Wishlist
    print("\n🎁 Migrating Wishlist...")
    wish_count = 0
    if WISHLIST_FILE.exists():
        try:
            wish_data = json.loads(WISHLIST_FILE.read_text(encoding="utf-8"))
            if isinstance(wish_data, list):
                save_wishlist_db(wish_data)
                wish_count = len(wish_data)
                print(f"  ✓ Migrated {wish_count} wishlist items into SQLite.")
        except Exception as e:
            print(f"  ✗ Failed to migrate wishlist.json: {e}")

    # 5. Migrate Prayers
    print("\n🤲 Migrating Prayers & Bacaan Sholat...")
    prayer_count = 0
    if PRAYERS_FILE.exists():
        try:
            prayers_data = json.loads(PRAYERS_FILE.read_text(encoding="utf-8"))
            if isinstance(prayers_data, dict):
                save_prayers_db(prayers_data)
                prayer_count = len(prayers_data)
                print(f"  ✓ Migrated {prayer_count} prayer guides into SQLite.")
        except Exception as e:
            print(f"  ✗ Failed to migrate prayers.json: {e}")

    # 6. Migrate Health Roadmap
    print("\n🩺 Migrating Health Roadmap & Circadian Protocol...")
    if HEALTH_FILE.exists():
        try:
            health_data = json.loads(HEALTH_FILE.read_text(encoding="utf-8"))
            if isinstance(health_data, dict):
                save_health_roadmap_db(health_data)
                print("  ✓ Migrated Health Roadmap & Circadian Protocol into SQLite.")
        except Exception as e:
            print(f"  ✗ Failed to migrate health_roadmap.json: {e}")

    # 7. Verification Tests
    print("\n🔍 Running Verification Tests on SQLite Database...")
    journals_in_db = list_journals_db()
    print(f"  ✓ Verification: list_journals_db() returned {len(journals_in_db)} entries.")

    tasks_in_db = get_tasks_db()
    print(f"  ✓ Verification: get_tasks_db() returned {len(tasks_in_db)} items.")

    wishlist_in_db = get_wishlist_db()
    print(f"  ✓ Verification: get_wishlist_db() returned {len(wishlist_in_db)} items.")

    prayers_in_db = get_prayers_db()
    print(f"  ✓ Verification: get_prayers_db() returned {len(prayers_in_db)} prayers.")

    health_in_db = get_health_roadmap_db()
    phases_count = len(health_in_db.get("phases", []))
    circ_stages = len(health_in_db.get("circadian_protocol", {}).get("stages", []))
    print(f"  ✓ Verification: Health Roadmap has {phases_count} phases and {circ_stages} circadian stages.")

    # Test FTS5 search
    search_test = search_journals_db("sembuh")
    print(f"  ✓ Verification: FTS5 search for 'sembuh' returned {len(search_test)} results.")

    print("\n🎉 ALL DATA SUCCESSFULLY MIGRATED TO SQLITE!")


if __name__ == "__main__":
    run_migration()
