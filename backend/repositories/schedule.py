"""SQLite repository for Schedule & Consistency Calendar."""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import apply_daily_id_state, dump_val, load_val, validate_yyyy_mm_dd, wib_now

SCHEDULE_WEEKDAYS: List[str] = ["sen", "sel", "rab", "kam", "jum", "sab", "min"]
SCHEDULE_CATEGORIES = {"ibadah", "karier", "kesehatan", "agenda", "santai", "pribadi"}

DEFAULT_SCHEDULE_BLOCKS: List[Dict[str, Any]] = [
    {
        "id": "sch_subuh",
        "start_time": "04:30",
        "end_time": "05:30",
        "title": "🕌 Bangun, Sholat Subuh & Udara Pagi",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Kena cahaya pagi & minum air putih, bantu stabilkan ritme sirkadian.",
    },
    {
        "id": "sch_nyetir_minggu",
        "start_time": "06:00",
        "end_time": "07:30",
        "title": "🚗 Latihan Nyetir Mobil",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["min"],
        "date": "",
        "notes": "Jadwal rutin tiap Minggu pagi (bahan bakar manifestasi 86).",
    },
    {
        "id": "sch_jalan_sen_sab",
        "start_time": "06:30",
        "end_time": "07:30",
        "title": "🚶 Jalan Pagi & Sarapan Tenang",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sab"],
        "date": "",
        "notes": "Kena matahari pagi (Vit D) & sarapan ramah lambung (telur/oat/protein).",
    },
    {
        "id": "sch_antar_pagi",
        "start_time": "06:45",
        "end_time": "07:45",
        "title": "🛵 Antar Sepupu Kerja",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["sel", "rab", "kam", "jum"],
        "date": "",
        "notes": "Rutin Selasa sampai Jumat pagi.",
    },
    {
        "id": "sch_cpns_pagi",
        "start_time": "08:00",
        "end_time": "09:45",
        "title": "📘 Fokus CPNS Sesi 1 (Latihan & Wajib Review)",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab"],
        "date": "",
        "notes": "Aturan 2 menit: mulai 10 soal + WAJIB baca review soal salah sebelum buka komik.",
    },
    {
        "id": "sch_tryout_minggu",
        "start_time": "09:00",
        "end_time": "11:00",
        "title": "📝 Try Out SKD Santai / Evaluasi Mingguan",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["min"],
        "date": "",
        "notes": "Latihan paket try out atau rekap pola kesalahan soal minggu ini.",
    },
    {
        "id": "sch_tugas_sen_sab",
        "start_time": "10:00",
        "end_time": "11:30",
        "title": "📋 Eksekusi Tugas Harian (P0/P1) & Baca Buku",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sab"],
        "date": "",
        "notes": "Cicil 1 tugas kecil (misal bereskan meja/debu) pakai aturan 5 menit.",
    },
    {
        "id": "sch_sepupu_siaga",
        "start_time": "10:00",
        "end_time": "11:30",
        "title": "🛵 Antar Sepupu (Jika Ada) / Tugas Ringan",
        "category": "agenda",
        "repeat_type": "weekly",
        "days": ["sel", "rab", "kam", "jum"],
        "date": "",
        "notes": "Jika tidak jadi nganter, pakai untuk cicil 1 tugas P0/P1 atau baca ringan.",
    },
    {
        "id": "sch_dzuhur",
        "start_time": "11:45",
        "end_time": "12:45",
        "title": "🕌 Dzuhur (Jumat) & Makan Siang",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Sholat tepat waktu & makan siang bergizi (hindari porsi gula berlebih biar tidak ngantuk berat).",
    },
    {
        "id": "sch_power_nap",
        "start_time": "12:45",
        "end_time": "13:30",
        "title": "🛌 Power Nap Resmi (30–45 Menit)",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Wajib pasang alarm & taruh HP agak jauh agar tidak ketiduran sampai Ashar–Maghrib.",
    },
    {
        "id": "sch_cpns_siang",
        "start_time": "13:45",
        "end_time": "14:45",
        "title": "📘 Fokus CPNS Sesi 2 (Review & Drill Lemah)",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "kam", "jum"],
        "date": "",
        "notes": "Khusus bedah soal salah & 10 soal cepat (TKP/TIU/TWK). Pindah dari kasur saat belajar.",
    },
    {
        "id": "sch_qa_coding",
        "start_time": "13:45",
        "end_time": "14:45",
        "title": "💼 Lamar QA / Portofolio & Coding Ringan",
        "category": "karier",
        "repeat_type": "weekly",
        "days": ["rab", "sab"],
        "date": "",
        "notes": "Versi realistis menuju CPNS Feb: cukup 1 aksi lamaran QA + 20–30 menit coding/portofolio.",
    },
    {
        "id": "sch_ashar",
        "start_time": "15:15",
        "end_time": "15:45",
        "title": "🕌 Sholat Ashar & Wall Push-up Ringan",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Fokus sholat Ashar dulu agar tidak terlewat; tambah wall push-up ringan jika sempat.",
    },
    {
        "id": "sch_olahraga_sore",
        "start_time": "16:00",
        "end_time": "17:00",
        "title": "🚶 Jalan Sore / Olahraga / Beres-beres",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Keluar kamar di jam rawan sore agar badan segar & tidur malam lebih nyenyak.",
    },
    {
        "id": "sch_maghrib",
        "start_time": "17:50",
        "end_time": "18:45",
        "title": "🕌 Sholat Maghrib & Makan Malam Awal",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Makan malam selesai sebelum Isya agar asam lambung aman. Hindari kopi/kafein.",
    },
    {
        "id": "sch_isya",
        "start_time": "19:00",
        "end_time": "19:30",
        "title": "🕌 Sholat Isya & Transisi Santai",
        "category": "ibadah",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Blok terpisah agar sholat Isya tetap terjaga 5/5 sebelum masuk waktu hiburan.",
    },
    {
        "id": "sch_santai_komik",
        "start_time": "19:30",
        "end_time": "21:00",
        "title": "📚 Waktu Santai Resmi (Komik, BT & Hiburan)",
        "category": "santai",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "Nikmati hobi tanpa rasa bersalah di slot resmi ini.",
    },
    {
        "id": "sch_winddown_tidur",
        "start_time": "21:00",
        "end_time": "22:00",
        "title": "📝 Jurnal, Wind Down & Tidur Jam 22:00",
        "category": "kesehatan",
        "repeat_type": "weekly",
        "days": ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
        "date": "",
        "notes": "21:00 tulis jurnal + afirmasi singkat & cek besok; 21:45 doa tidur & jauhkan HP dari kasur.",
    },
]

DEFAULT_FREE_TIME_NOTES = (
    "• Kerjakan 5 soal + baca 3 pembahasan salah di Web CPNS (aturan 2 menit)\n"
    "• Cicil 1 tugas prioritas (P0/P1) selama 5 menit (misal bersihkan debu meja/kamar)\n"
    "• Minum air putih, buka jendela kamar, dan peregangan singkat\n"
    "• Cek 1 lowongan QA atau rapikan catatan portofolio (tanpa paksaan)\n"
    "• Hindari scroll medsos pemicu visual/komik di luar jam santai resmi"
)

DEFAULT_SCHEDULE_PLANNER: Dict[str, Any] = {
    "blocks": DEFAULT_SCHEDULE_BLOCKS,
    "completions": {},
    "free_time_notes": DEFAULT_FREE_TIME_NOTES,
}


def _validate_hhmm(val: str, field_label: str) -> str:
    """Validate and return HH:MM 24-hour time string."""
    s = str(val or "").strip()
    if not re.match(r"^([01]\d|2[0-3]):[0-5]\d$", s):
        raise ValueError(f"{field_label} harus berformat HH:MM (contoh 08:30)")
    return s


def _normalize_schedule_payload(raw_data: Any) -> Dict[str, Any]:
    """Normalize loaded schedule planner JSON or return deep copy of defaults."""
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("blocks"), list):
        return json.loads(json.dumps(DEFAULT_SCHEDULE_PLANNER))

    blocks: List[Dict[str, Any]] = []
    for item in raw_data.get("blocks", []):
        if not isinstance(item, dict) or not item.get("id") or not item.get("title"):
            continue
        repeat_type = "once" if item.get("repeat_type") == "once" else "weekly"
        days = [d for d in (item.get("days") or []) if d in SCHEDULE_WEEKDAYS]
        cat = str(item.get("category") or "pribadi").lower()
        if cat not in SCHEDULE_CATEGORIES:
            cat = "pribadi"
        blocks.append({
            "id": str(item["id"]),
            "start_time": str(item.get("start_time") or "08:00"),
            "end_time": str(item.get("end_time") or "09:00"),
            "title": str(item["title"]).strip(),
            "category": cat,
            "repeat_type": repeat_type,
            "days": days if repeat_type == "weekly" else [],
            "date": str(item.get("date") or "") if repeat_type == "once" else "",
            "notes": str(item.get("notes") or "").strip(),
        })

    blocks.sort(key=lambda b: (b["start_time"], b["end_time"], b["title"]))

    raw_comp = raw_data.get("completions")
    completions: Dict[str, List[str]] = {}
    if isinstance(raw_comp, dict):
        for k, v in raw_comp.items():
            if re.match(r"^\d{4}-\d{2}-\d{2}$", str(k)) and isinstance(v, list):
                cleaned = [str(bid) for bid in v if bid]
                if cleaned:
                    completions[str(k)] = list(dict.fromkeys(cleaned))

    notes = raw_data.get("free_time_notes")
    if notes is None:
        notes = DEFAULT_FREE_TIME_NOTES

    return {
        "blocks": blocks,
        "completions": completions,
        "free_time_notes": str(notes),
    }


def _load_schedule_in_tx(con: sqlite3.Connection) -> Dict[str, Any]:
    """Read and normalize schedule_planner inside an active SQLite transaction."""
    row = con.execute("SELECT value FROM app_settings WHERE key = 'schedule_planner'").fetchone()
    if not row:
        now_iso = wib_now().isoformat()
        fresh = json.loads(json.dumps(DEFAULT_SCHEDULE_PLANNER))
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('schedule_planner', ?, ?)
        """, (dump_val(fresh), now_iso))
        return fresh
    return _normalize_schedule_payload(load_val(row[0]))


def _save_schedule_in_tx(con: sqlite3.Connection, data: Dict[str, Any]) -> Dict[str, Any]:
    """Persist normalized schedule_planner inside an active SQLite transaction."""
    normalized = _normalize_schedule_payload(data)
    now_iso = wib_now().isoformat()
    con.execute("""
        INSERT OR REPLACE INTO app_settings (key, value, updated_at)
        VALUES ('schedule_planner', ?, ?)
    """, (dump_val(normalized), now_iso))
    return normalized


def get_schedule_db() -> Dict[str, Any]:
    """Retrieve schedule planner state, seeding starter blocks if missing."""
    with get_db() as con:
        return _load_schedule_in_tx(con)


def upsert_schedule_block_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Create or update a schedule block atomically."""
    if not isinstance(payload, dict):
        raise ValueError("Payload jadwal harus berupa objek")
    title = str(payload.get("title") or "").strip()[:120]
    if not title:
        raise ValueError("Judul jadwal tidak boleh kosong")

    start_time = _validate_hhmm(payload.get("start_time"), "Jam mulai")
    end_time = _validate_hhmm(payload.get("end_time"), "Jam selesai")
    if end_time <= start_time:
        raise ValueError("Jam selesai harus lebih akhir dari jam mulai")

    cat = str(payload.get("category") or "pribadi").strip().lower()
    if cat not in SCHEDULE_CATEGORIES:
        cat = "pribadi"

    repeat_type = "once" if payload.get("repeat_type") == "once" else "weekly"
    days: List[str] = []
    date_str = ""
    if repeat_type == "weekly":
        raw_days = payload.get("days")
        if not isinstance(raw_days, list):
            raise ValueError("Daftar hari pengulangan harus berupa array")
        days = [d for d in raw_days if d in SCHEDULE_WEEKDAYS]
        if not days:
            raise ValueError("Pilih minimal 1 hari pengulangan")
    else:
        date_str = validate_yyyy_mm_dd(payload.get("date") or "", "Tanggal khusus")

    block_id = str(payload.get("id") or "").strip() or f"sch_{uuid.uuid4().hex[:10]}"
    block_obj = {
        "id": block_id,
        "start_time": start_time,
        "end_time": end_time,
        "title": title,
        "category": cat,
        "repeat_type": repeat_type,
        "days": days,
        "date": date_str,
        "notes": str(payload.get("notes") or "").strip()[:300],
    }

    with get_db() as con:
        data = _load_schedule_in_tx(con)
        blocks = data["blocks"]
        idx = next((i for i, b in enumerate(blocks) if b["id"] == block_id), None)
        if idx is not None:
            blocks[idx] = block_obj
        else:
            blocks.append(block_obj)
        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "block": block_obj, "data": saved}


def delete_schedule_block_db(block_id: str) -> Dict[str, Any]:
    """Delete a schedule block by ID and prune completion references."""
    with get_db() as con:
        data = _load_schedule_in_tx(con)
        before = len(data["blocks"])
        data["blocks"] = [b for b in data["blocks"] if b["id"] != block_id]
        if len(data["blocks"]) == before:
            return {"deleted": False, "data": data}

        for dkey in list(data["completions"].keys()):
            filtered = [x for x in data["completions"][dkey] if x != block_id]
            if filtered:
                data["completions"][dkey] = filtered
            else:
                data["completions"].pop(dkey, None)

        saved = _save_schedule_in_tx(con, data)
    return {"deleted": True, "id": block_id, "data": saved}


def toggle_schedule_completion_db(
    block_id: str,
    date_str: str,
    completed: Optional[bool] = None,
) -> Dict[str, Any]:
    """Atomically set or toggle completion of a schedule block on a YYYY-MM-DD date."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")

    with get_db() as con:
        data = _load_schedule_in_tx(con)
        if not any(b["id"] == block_id for b in data["blocks"]):
            raise ValueError("Blok jadwal tidak ditemukan")

        comp = data.setdefault("completions", {})
        day_done = apply_daily_id_state(comp.get(date_str) or [], block_id, completed)
        if day_done:
            comp[date_str] = day_done
        else:
            comp.pop(date_str, None)

        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "block_id": block_id, "date": date_str, "data": saved}


def save_schedule_notes_db(notes: str) -> Dict[str, Any]:
    """Atomically update free-time beneficial activity notes."""
    with get_db() as con:
        data = _load_schedule_in_tx(con)
        data["free_time_notes"] = str(notes or "")
        saved = _save_schedule_in_tx(con, data)
    return {"saved": True, "data": saved}
