"""SQLite repository for Career Mind Map & Daily Targets."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from backend.db import get_db
from backend.utils import apply_daily_id_state, dump_val, load_val, validate_yyyy_mm_dd, wib_now

DEFAULT_CAREER_DAILY_TARGETS: List[Dict[str, str]] = [
    {
        "id": "dt_cpns",
        "title": "Belajar materi & latihan soal CPNS",
        "target_note": "1–2 jam fokus",
        "tag": "CPNS",
    },
    {
        "id": "dt_qa",
        "title": "Update portofolio QA / lamar lowongan Jr QA",
        "target_note": "Min. 1 aksi / hari",
        "tag": "QA",
    },
    {
        "id": "dt_dev",
        "title": "Asah skill coding / proyek backend-fullstack",
        "target_note": "45–60 menit",
        "tag": "Dev",
    },
]

DEFAULT_CAREER_ROADMAP: Dict[str, Any] = {
    "active_branch": "fase1",
    "eval_deadline": "Mei 2027",
    "daily_logs": {},
    "vision_3_5": [
        {
            "key": "career_fin",
            "icon": "💼",
            "title": "Karier & Finansial",
            "text": "Punya pekerjaan tetap dengan income stabil dan terus bertumbuh (baik jalur ASN IT maupun Senior QA / Developer di swasta).",
        },
        {
            "key": "lifestyle_mental",
            "icon": "🕌",
            "title": "Gaya Hidup & Mental",
            "text": "Pola ibadah dan habit harian stabil, bebas siklus relapse PMO, dan tidak lagi hidup dalam kecemasan status nganggur.",
        },
        {
            "key": "personal_target",
            "icon": "🚗",
            "title": "Target Personal",
            "text": "Dana darurat aman dan target konkret (Toyota 86 matic modif rapi ala Kanata) dieksekusi dengan hitungan finansial sehat.",
        },
    ],
    "phase1": {
        "title": "Fase 1: Fondasi & Target Harian",
        "period": "0–6 Bulan (Des 2026 – Mei 2027)",
        "focus": "Eksekusi target harian secara konsisten sebelum titik evaluasi 6 bulan (reset otomatis tiap hari).",
        "daily_targets": DEFAULT_CAREER_DAILY_TARGETS,
    },
    "branches": [
        {
            "id": "cabang_a",
            "icon": "🏛️",
            "badge": "Jalur Stabilitas",
            "title": "Cabang A — Lulus CPNS",
            "subtitle": "ASN IT / Pranata Komputer",
            "condition": "CPNS Lulus",
            "target_muara": "muara_pns",
            "is_pivot": False,
            "steps": [
                "Tahun 1: Fokus adaptasi di instansi (Pranata Komputer), selesaikan masa CPNS hingga 100% PNS, dan rapikan alur keuangan bulanan.",
                "Tahun 2: Cashflow aman — sisihkan tabungan khusus aset/mobil dan tetap asah skill teknis (atau freelance ringan yang legal di luar jam kerja) supaya kemampuan IT tidak tumpul.",
            ],
            "pros": [
                "Keamanan kerja sangat tinggi (risiko PHK nyaris nol).",
                "Penghasilan, tunjangan, & jaminan pensiun stabil tiap bulan.",
                "Pengajuan kredit bank & aset jangka panjang jauh lebih mudah.",
                "Jam kerja terstruktur sehingga lebih mudah menjaga ritme ibadah & keluarga.",
            ],
            "cons": [
                "Kenaikan gaji cenderung flat/terikat aturan (lebih lambat dibanding swasta).",
                "Birokrasi & ritme instansi bisa terasa kaku atau lambat.",
                "Skill teknis IT modern berisiko tumpul jika instansi minim proyek tech.",
                "Aturan kepegawaian ketat membatasi proyek sampingan.",
            ],
        },
        {
            "id": "cabang_b",
            "icon": "🧪",
            "badge": "Pertumbuhan Cepat",
            "title": "Cabang B — Swasta QA",
            "subtitle": "Junior Manual ➔ QA Automation",
            "condition": "CPNS Gagal, QA Masuk",
            "target_muara": "muara_swasta",
            "is_pivot": False,
            "steps": [
                "Tahun 1: Masuk sebagai Junior QA Manual. Kuasai alur kerja tim, test management, dan API testing pakai Postman sampai benar-benar matang.",
                "Tahun 2: Naik kelas ke QA Automation (Postman Scripts, Playwright, atau Cypress). Nilai jual & gajimu akan melompat jauh.",
            ],
            "pros": [
                "Pintu masuk paling realistis untuk bangkit dari gap nganggur >1 tahun.",
                "Persaingan pelamar lebih longgar dibanding posisi Developer murni.",
                "Lompatan gaji saat naik ke QA Automation bisa melampaui gaji awal ASN.",
                "Skill teknis industri terus terpakai & portofolio profesional terus bertumbuh.",
            ],
            "cons": [
                "Rentan masa probation, sistem kontrak, atau efisiensi/PHK perusahaan swasta.",
                "Potensi lembur dan tekanan mental saat jadwal rilis aplikasi mepet.",
                "Wajib konsisten belajar coding/automation di Tahun 2 agar karier tidak mentok di Manual.",
            ],
        },
        {
            "id": "cabang_c",
            "icon": "💻",
            "badge": "Emergency Pivot (6 Bln)",
            "title": "Cabang C — Pivot Developer",
            "subtitle": "Jr Backend / Full-Stack Dev + Freelance",
            "condition": "Keduanya Belum Tembus (6 Bln)",
            "target_muara": "muara_swasta",
            "secondary_muara": "muara_pns",
            "is_pivot": True,
            "steps": [
                "Jika dalam 6 bulan (s.d. Mei 2027) keduanya belum tembus: buka keran lamaran ke Junior Backend / Full-Stack Dev bermodal pengalaman 1,5 tahun (Next.js, Laravel, MySQL).",
                "Ambil proyek freelance kecil untuk jaga cashflow & ritme kerja sambil evaluasi tes sebelumnya. Setelah dapat kerja tetap, tetap bisa geser ke QA atau ikut CPNS lagi dengan mental tenang.",
            ],
            "pros": [
                "Langsung memutus status nganggur & memutar cashflow secepat mungkin.",
                "Memanfaatkan modal pengalaman 1,5 tahun yang sudah dimiliki (Next.js, Laravel, MySQL).",
                "Menjaga mental tetap stabil sambil tetap membuka pintu ke QA atau CPNS berikutnya.",
            ],
            "cons": [
                "Persaingan pelamar level Junior Developer saat ini sangat padat (crowded).",
                "Perlu pemanasan intensif lagi untuk live coding test, Git workflow, & logic backend.",
                "Pendapatan awal freelance atau software house kecil bisa fluktuatif.",
            ],
        },
    ],
    "phase3": {
        "title": "Fase 3: Akselerasi & Realisasi",
        "period": "Tahun 3 – Tahun 5",
        "paths": [
            {
                "id": "muara_pns",
                "icon": "🏛️",
                "label": "Di Jalur PNS",
                "subtitle": "Stabilitas & Kenaikan Pangkat",
                "text": "Pangkat & tunjangan kinerja naik stabil. Fokus menjaga integritas kerja, membangun aset/tabungan jangka panjang, dan menikmati hasil kedisiplinan sejak fase awal.",
            },
            {
                "id": "muara_swasta",
                "icon": "🚀",
                "label": "Di Jalur Swasta",
                "subtitle": "Mid–Senior QA / Software Engineer",
                "text": "Berada di level Mid–Senior (QA Automation / Software Engineer). Penghasilan kuat untuk membangun dana darurat, investasi, dan membeli Toyota 86 matic secara terencana.",
            },
        ],
    },
    "matrix": [
        {
            "condition": "CPNS Lulus",
            "branch": "Cabang A (ASN IT)",
            "focus": "Adaptasi instansi, amankan status 100%, atur tabungan aset",
        },
        {
            "condition": "CPNS Gagal, QA Masuk",
            "branch": "Cabang B (Swasta QA)",
            "focus": "Matangkan QA Manual (Thn 1) ➔ Upgrade ke QA Automation (Thn 2)",
        },
        {
            "condition": "Keduanya Belum Tembus (6 Bln)",
            "branch": "Cabang C (Pivot Dev)",
            "focus": "Lamar Jr Web/Backend Dev + freelance demi cashflow cepat",
        },
    ],
    "notes": "",
}


def _enrich_career_defaults(data: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure mind-map and daily-target metadata exist on stored career records."""
    if not isinstance(data.get("daily_logs"), dict):
        data["daily_logs"] = {}

    p1 = data.get("phase1")
    if not isinstance(p1, dict):
        p1 = json.loads(json.dumps(DEFAULT_CAREER_ROADMAP["phase1"]))
        data["phase1"] = p1
    if "daily_targets" not in p1 or not isinstance(p1.get("daily_targets"), list):
        p1["daily_targets"] = json.loads(json.dumps(DEFAULT_CAREER_DAILY_TARGETS))
    if p1.get("title") == "Fase 1: Fondasi & Pembuktian":
        p1["title"] = DEFAULT_CAREER_ROADMAP["phase1"]["title"]
    if p1.get("focus") == "Membangun daya tawar tanpa burnout sebelum titik evaluasi 6 bulan.":
        p1["focus"] = DEFAULT_CAREER_ROADMAP["phase1"]["focus"]

    default_branches = {b["id"]: b for b in DEFAULT_CAREER_ROADMAP["branches"]}
    raw_branches = data.get("branches")
    if not isinstance(raw_branches, list):
        data["branches"] = json.loads(json.dumps(DEFAULT_CAREER_ROADMAP["branches"]))
        raw_branches = data["branches"]
    clean_branches = []
    for br in raw_branches:
        if not isinstance(br, dict):
            continue
        bid = br.get("id")
        ref = default_branches.get(bid, {})
        if "target_muara" not in br:
            br["target_muara"] = ref.get("target_muara", "muara_swasta")
        if "is_pivot" not in br:
            br["is_pivot"] = ref.get("is_pivot", False)
        if "condition" not in br:
            br["condition"] = ref.get("condition", br.get("badge", ""))
        if "secondary_muara" not in br and "secondary_muara" in ref:
            br["secondary_muara"] = ref["secondary_muara"]
        clean_branches.append(br)
    data["branches"] = clean_branches

    p3 = data.get("phase3")
    if isinstance(p3, dict) and isinstance(p3.get("paths"), list):
        p3["paths"] = [p for p in p3["paths"] if isinstance(p, dict)]
        for idx, p in enumerate(p3["paths"]):
            label_lower = (p.get("label") or "").lower()
            if "id" not in p:
                p["id"] = "muara_pns" if "pns" in label_lower else (f"muara_swasta_{idx}" if idx > 0 else "muara_swasta")
            if "subtitle" not in p:
                p["subtitle"] = "Stabilitas & Kenaikan Pangkat" if p["id"] == "muara_pns" else "Mid–Senior QA / Engineer"
    return data


def _normalize_career_payload(raw_data: Any) -> Dict[str, Any]:
    """Normalize loaded career roadmap JSON or fall back to defaults."""
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("branches"), list) or not raw_data.get("branches"):
        return json.loads(json.dumps(DEFAULT_CAREER_ROADMAP))
    for k, v in DEFAULT_CAREER_ROADMAP.items():
        if k not in raw_data:
            raw_data[k] = json.loads(json.dumps(v))
    return _enrich_career_defaults(raw_data)


def get_career_roadmap_db() -> Dict[str, Any]:
    """Retrieve career roadmap from app_settings, seeding default if missing."""
    now_iso = wib_now().isoformat()
    with get_db() as con:
        row = con.execute("SELECT value FROM app_settings WHERE key = 'career_roadmap'").fetchone()
        if not row:
            con.execute("""
                INSERT OR REPLACE INTO app_settings (key, value, updated_at)
                VALUES ('career_roadmap', ?, ?)
            """, (dump_val(DEFAULT_CAREER_ROADMAP), now_iso))
            return json.loads(json.dumps(DEFAULT_CAREER_ROADMAP))
        return _normalize_career_payload(load_val(row[0]))


def save_career_roadmap_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate, normalize, and save career roadmap atomically to app_settings."""
    if not isinstance(payload, dict):
        raise ValueError("Payload career roadmap harus berupa objek")
    normalized = _normalize_career_payload(payload)
    now_iso = wib_now().isoformat()
    with get_db() as con:
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('career_roadmap', ?, ?)
        """, (dump_val(normalized), now_iso))
    return normalized


def toggle_career_daily_target_db(
    target_id: str,
    date_str: str,
    completed: Optional[bool] = None,
) -> Dict[str, Any]:
    """Atomically set or toggle a Phase 1 daily target for a specific YYYY-MM-DD date."""
    validate_yyyy_mm_dd(date_str, "Format tanggal")
    now_iso = wib_now().isoformat()
    with get_db() as con:
        row = con.execute("SELECT value FROM app_settings WHERE key = 'career_roadmap'").fetchone()
        data = _normalize_career_payload(load_val(row[0]) if row else None)
        valid_ids = {t.get("id") for t in (data.get("phase1") or {}).get("daily_targets", []) if isinstance(t, dict)}
        if valid_ids and target_id not in valid_ids:
            raise ValueError("Target karier harian tidak ditemukan")
        daily_logs = data.setdefault("daily_logs", {})
        day_done = apply_daily_id_state(daily_logs.get(date_str) or [], target_id, completed)
        if day_done:
            daily_logs[date_str] = day_done
        else:
            daily_logs.pop(date_str, None)
        con.execute("""
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('career_roadmap', ?, ?)
        """, (dump_val(data), now_iso))
        return data
