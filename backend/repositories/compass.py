"""SQLite repository for Kompas Diri (Personal Blueprint, Sacral Checks & Adaptive Protocols)."""

from __future__ import annotations

import json
import sqlite3
import uuid
from typing import Any, Dict, List

from backend.db import get_db
from backend.utils import SAFE_URL_RE, dump_val, load_val, wib_now

VALID_COMPASS_MODES = (
    "flow",
    "paralysis",
    "impulsive",
    "emotional_wall",
    "safe_vs_free",
)

VALID_SACRAL_RESPONSES = ("gas", "berat")

DEFAULT_SELF_COMPASS: Dict[str, Any] = {
    "current_mode": "flow",
    "updated_at": "",
    "identity": {
        "full_name": "Rofid Nasif Annafie",
        "birth_date": "24 Juni 2002",
        "birth_time": "00:00–01:00 WIB (Chart HD: 00:30 WIB)",
        "birth_place": "Bengkulu Kota (102,26° BT)",
        "blood_type": "O",
        "hd_chart_image": "/media/hd_chart_rofid.jpg",
        "core_contrast": (
            "Kontras antara otak dingin yang sangat analitis (Double 7 / Gui Water / Channel 17–62) "
            "dengan batin yang punya dorongan besar untuk bebas dan bergerak cepat (Soul Urge 5 / Sagitarius Moon / Kuda Air). "
            "Dari luar terlihat tenang, diplomatis, dan minim drama—padahal di dalam kepala, mesin berpikir hampir tidak pernah mati."
        ),
        "golden_rule": (
            "Jadikan sistem kecil harian sebagai Elemen Kayu: jangan tunggu mood sempurna atau rencana besar selesai baru bergerak—"
            "begitu kepala terlalu ramai, alihkan segera menjadi 1 aksi nyata yang terlihat bentuknya hari ini juga."
        ),
    },
    "operating_manual": {
        "decision_rule": (
            "Kembalikan kendali ke Sacral Authority: lihat objek nyata (lowongan, tugas, opsi) lalu rasakan respons perut "
            "('oke gas / bergairah' vs 'berat / enggan'). Jangan ambil keputusan hidup lewat debat berhari-hari di Ajna."
        ),
        "work_style": (
            "Generator 5/1 + Cross of Prevention (15/10 | 17/18): punya energi tahan lama jika merespons stimulus nyata, "
            "kuat mendeteksi celah/bug dan merancang sistem (QA / analisis / arsitektur TI), bekerja paling tajam dengan ritme otonom (Gate 15) "
            "dan menuntaskan satu siklus penuh (Channel 53–42)."
        ),
        "money_channel": (
            "Jupiter Eksaltasi Cancer di House 4 + Api Kuat di Bulan BaZi: rezeki paling lancar dari basis yang kamu kendalikan "
            "(remote/hybrid, membangun aset digital/sistem sendiri), bidang proteksi/kualitas/keamanan/riset, serta reputasi dapat diandalkan "
            "di lingkar kepercayaan. Pikiran (Air) baru jadi hasil (Api) jika disalurkan lewat karya nyata (Kayu)."
        ),
        "energy_bridge": (
            "Split Definition (Ajna–Throat terpisah dari G–Sacral–Root): kalau otak penuh rencana tapi badan susah gerak, "
            "keluar dari kamar sebentar, pindah suasana (kafe / jalan sore / ngobrol), atau pakai aturan mulai 5 menit."
        ),
        "relationship_rule": (
            "Open Solar Plexus + Cancer Sun + Triple 2: peka menangkap emosi sekitar dan cenderung menghindari konflik lalu menutup diri senyap. "
            "Latih bicara jujur meski sedikit tidak nyaman sebelum memendam terlalu lama."
        ),
        "custom_notes": "",
    },
    "systems_overview": [
        {
            "key": "numerology",
            "icon": "🔢",
            "name": "Numerologi (Double 7)",
            "result": "Life Path 7 (16/7) • Expression 7 (Nasif 22) • Soul Urge 5 • Personality 11/2",
            "keywords": "Analis murni, benci mikromanajemen, kesan luar kalem & peka",
            "details": [
                "Life Path 24/06/2002 = 6 + 6 + 4 = 16/7 (tema pembaruan diri setelah membongkar zona nyaman lama).",
                "Expression ROFID (7) + NASIF (Master Builder 22) + ANNAFIE (5) = 88 -> 16/7: perancang sistem & pencari pola logis yang tidak mudah percaya sebelum membedah sendiri.",
                "Soul Urge 5 (Vokal = 41): dorongan terdalam akan otonomi, variasi, dan kebebasan — cepat mati gaya jika terlalu dikekang.",
                "Personality 11/2 (Konsonan = 47): kesan pertama sopan, peka, tenang, dan mudah membaca suasana.",
            ],
        },
        {
            "key": "bazi",
            "icon": "🌊",
            "name": "BaZi (Four Pillars)",
            "result": "Day Master Gui Water (Air Yin) • Gui Hai • Air Kuat vs Api Kuat",
            "keywords": "Magnet materi besar, butuh karya nyata (Elemen Kayu) sebagai jembatan",
            "details": [
                "Tahun Ren Wu (Kuda Air), Bulan Bing Wu (Kekayaan/Api sangat terang di sektor karier), Hari Gui Hai (Day Master Air embun/hujan cerdas & jeli), Jam Ren Zi (Tikus Air).",
                "Zi–Wu Clash (Tikus vs Kuda) & Wu–Wu Self-Penalty: sumber panas-dingin antara otak dingin penuh kalkulasi dan dorongan gelisah ingin cepat dapat hasil.",
                "Kunci Rezeki = Elemen Kayu (Output/Ekspresi): Air menyirami Kayu lalu Kayu menyalakan Api. Pikiran baru berubah jadi uang lewat output konkret (alat, portofolio, kode, tulisan).",
            ],
        },
        {
            "key": "natal",
            "icon": "🪐",
            "name": "Natal Chart & Jalur Duit",
            "result": "Sun Cancer (H4) • Moon Sagitarius (H9) • Rising Aries • MC Capricorn • Jupiter Cancer (H4)",
            "keywords": "Protektif tapi haus eksplorasi; rezeki mengalir lewat otonomi & kualitas",
            "details": [
                "Sun Cancer (H4): butuh ruang aman dan lingkar kecil tepercaya; protektif terhadap orang terdekat.",
                "Moon Sagitarius (H9): secara emosional butuh eksplorasi, target besar, dan kebebasan belajar — mood turun jika hidup terasa stagnan.",
                "Rising Aries & MC Capricorn: memulai sesuatu cepat/tegas tanpa bertele-tele, sementara puncak karier makin kokoh lewat reputasi, disiplin, dan struktur.",
                "Jalur Duit Jupiter di Cancer (~21°–22°, Eksaltasi) di House 4: posisi hoki; rezeki lancar dari otonomi/remote, proteksi/kualitas/keamanan/QA/riset, dan relasi kepercayaan.",
            ],
        },
        {
            "key": "human_design",
            "icon": "⚡",
            "name": "Human Design (Generator 5/1)",
            "result": "Generator 5/1 • Wait to Respond • Sacral • Split Definition • Cross of Prevention (15/10 | 17/18)",
            "keywords": "Pencegah masalah & penguji celah sistem, ritme alami sendiri",
            "details": [
                "Signature: Satisfaction | Not-Self: Frustration | Variable: PLR DLR.",
                "Channel 17–62 (Acceptance: otak logis & detail), 15–5 (Rhythm: wajib ritme terpola versi sendiri), 53–42 (Maturation: tuntaskan 1 siklus sampai matang).",
                "Incarnation Cross Left Angle of Prevention (15/10 | 17/18): misi alami mendeteksi cacat sistem, mencegah error, dan memperbaiki kualitas — sangat klop di QA/Testing & analisis sistem.",
            ],
        },
        {
            "key": "quantum",
            "icon": "💠",
            "name": "Quantum Code (Matriks 24-06-2002)",
            "result": "Triple 2 (2-2-2) • Dominasi Genap 2-4-6 + Tiga 0 • Absen 1, 3, 5, 8, 9",
            "keywords": "Intuisi tajam & teliti, perlu pemicu mulai tanpa tunggu sempurna",
            "details": [
                "Triple 2 (2-2-2): radar kepekaan dan intuisi kuat membaca niat/inkonsistensi, namun energi mental mudah terserap jika terlalu memikirkan penilaian sekitar.",
                "Dominasi angka genap Yin (2-4-6) dengan tiga angka 0 sebagai amplifier ketelitian, pengamatan, dan struktur.",
                "Angka absen (1, 3, 5, 8, 9): tantangan utama ada pada memulai langkah pertama tanpa menunggu sempurna (energi 1) dan menyuarakan ide lantang tanpa takut salah (energi 3).",
            ],
        },
        {
            "key": "shio_blood",
            "icon": "🐎",
            "name": "Shio & Golongan Darah",
            "result": "Kuda Air (Ren Wu) + Golongan Darah O",
            "keywords": "Adaptif, ambisius diam-diam, kompetitif & realistis saat terpantik",
            "details": [
                "Kuda Air: tipe Kuda paling fleksibel dan cerdas membaca situasi; harga diri tinggi dan tidak suka diperintah semena-mena.",
                "Golongan Darah O: realistis, tahan banting saat terdesak, goal-oriented ketimbang teori melulu.",
                "Ambivert cerdas: menikmati lingkaran sefrekuensi, lalu butuh waktu menyendiri untuk mengisi ulang baterai.",
            ],
        },
    ],
    "human_design": {
        "type": "Generator",
        "strategy": "Wait to Respond",
        "authority": "Sacral",
        "signature": "Satisfaction",
        "not_self": "Frustration",
        "profile": "5/1 (Heretic / Investigator)",
        "definition": "Split Definition",
        "incarnation_cross": "Left Angle Cross of Prevention (15/10 | 17/18)",
        "variable": "PLR DLR",
        "defined_channels": [
            "17–62 (Acceptance): Ajna ↔ Throat — berpikir logis, terstruktur, jeli detail & penyusunan data.",
            "15–5 (Rhythm): G Center ↔ Sacral — punya ritme energi alami; kuat saat bekerja sesuai pola sendiri, cepat terkuras jika dipaksa seragam.",
            "53–42 (Maturation): Root ↔ Sacral — energi siklus; pilih 1 hal yang direspons Sacral lalu tuntaskan sampai matang sebelum pindah.",
        ],
        "split_note": (
            "Pulau Atas (Ajna–Throat) terpisah dari Pulau Bawah (G–Sacral–Root). "
            "Sering muncul jeda antara pikiran yang sangat ramai dan tubuh yang susah bergerak. "
            "Pindah suasana (kafe, jalan sore, ngobrol) membantu menjembatani energi ini."
        ),
        "open_centers": [
            {
                "name": "Open Solar Plexus (Emosional)",
                "trap": "Seperti spons emosi yang menyerap mood orang lain; cenderung menghindari konflik & memendam kejujuran agar damai.",
                "remedy": "Latih bicara jujur meski sedikit tidak nyaman sebelum meledak atau menarik diri secara senyap.",
            },
            {
                "name": "Open Heart / Ego",
                "trap": "Rentan merasa harus membuktikan nilai diri saat menganggur atau dibandingkan dengan orang lain.",
                "remedy": "Jangan buat janji berlebihan demi pembuktian; fokus pada hal yang membuat Sacral benar-benar antusias.",
            },
            {
                "name": "Open Spleen",
                "trap": "Cenderung terlalu lama bertahan pada kebiasaan, zona nyaman, atau kenangan yang sudah tidak sehat.",
                "remedy": "Evaluasi objektif mana kebiasaan yang masih aman vs menghambat, lalu lepaskan bertahap.",
            },
            {
                "name": "Open Head",
                "trap": "Mudah terdistraksi oleh pertanyaan, kecemasan, atau standar orang lain yang bukan masalahmu.",
                "remedy": "Saring input: kembali ke target pribadi & tes respons Sacral sebelum menampung beban pikiran baru.",
            },
        ],
    },
    "bazi_pillars": [
        {"pillar": "Tahun", "stem": "Ren (壬) — Air Yang", "branch": "Wu (午) — Kuda", "role": "Kuda Air (Fondasi sosial & ambisi awal)"},
        {"pillar": "Bulan", "stem": "Bing (丙) — Api Yang", "branch": "Wu (午) — Kuda", "role": "Kekayaan (Wealth) sangat terang di sektor karier"},
        {"pillar": "Hari (Diri)", "stem": "Gui (癸) — Air Yin", "branch": "Hai (亥) — Babi", "role": "Day Master: Air embun/hujan (cerdas, adaptif, jeli)"},
        {"pillar": "Jam", "stem": "Ren (壬) — Air Yang", "branch": "Zi (子) — Tikus", "role": "Energi internal & rencana masa depan"},
    ],
    "shadow_protocols": [
        {
            "id": "paralysis",
            "icon": "🧠",
            "title": "Analysis Paralysis & Perfeksionisme",
            "sources": "Double 7 + 16/7 + Split Definition + Absen Angka 1",
            "symptom": "Kepala ramai merancang strategi brilian tapi badan susah mulai karena menunggu kondisi 100% ideal—atau malah membongkar ulang progres yang sudah bagus.",
            "steps": [
                "Stop debat di kepala: ubah jadi 1 aksi Elemen Kayu berdurasi 5 menit yang langsung terlihat bentuknya.",
                "Jembatani Split Definition dengan pindah posisi/suasana (keluar kamar, duduk di ruang lain, atau jalan sebentar).",
                "Gunakan pemicu konkret di depan mata (buka 1 soal CPNS, 1 lowongan QA, atau 1 item Tugas Daily/Weekly) lalu dengarkan respons Sacral.",
            ],
            "action_view": "bank",
            "action_label": "Buka Daftar Tugas (Aksi 5 Menit)",
        },
        {
            "id": "impulsive",
            "icon": "⚡",
            "title": "Gelisah & Sabotase Diri (Lega Instan)",
            "sources": "Wu–Wu Self-Penalty + Shio Kuda + Moon Sagitarius + Soul Urge 5",
            "symptom": "Saat bosan, tertekan ekspektasi, atau target terasa jauh, muncul dorongan impulsif kabur ke distraksi sementara (komik/BT/PMO) atau keputusan mendadak.",
            "steps": [
                "Sadari ini sinyal gelisah Wu–Wu / Moon Sagitarius butuh gerak — bukan berarti kamu gagal.",
                "Alihkan segera ke gerak fisik ringan (jalan sore, wall push-up, minum air dingin) & buka jendela kamar.",
                "Kunci hiburan hanya di slot resmi 19:30–21:00 atau cek panel Kesehatan & PMO bila dorongan menguat.",
            ],
            "action_view": "health",
            "action_label": "Buka Kesehatan & PMO",
        },
        {
            "id": "emotional_wall",
            "icon": "🌊",
            "title": "Tembok Emosional & Memendam Konflik",
            "sources": "Open Solar Plexus + Cancer Sun + Gui Water + Triple 2",
            "symptom": "Menyerap suasana hati sekitar, menghindari konfrontasi agar damai, lalu tiba-tiba menutup akses secara senyap dan memproses semua beban sendirian.",
            "steps": [
                "Pisahkan perasaanmu sendiri vs emosi orang lain yang terserap Open Solar Plexus.",
                "Tumpahkan dulu isi hati apa adanya di Jurnal Harian sebelum menarik diri terlalu jauh.",
                "Jika terkait orang terdekat, pilih 1 kalimat jujur yang tenang daripada diam berkepanjangan.",
            ],
            "action_view": "journal",
            "action_label": "Tulis di Jurnal Harian",
        },
        {
            "id": "safe_vs_free",
            "icon": "🎯",
            "title": "Tarik-Ulur 'Aman vs Bebas' & Pembuktian",
            "sources": "Cancer H4 vs Sagitarius H9 + Open Heart/Ego + Open Spleen",
            "symptom": "Bingung memilih antara fondasi stabil dan kebebasan potensi, atau merasa harus cepat membuktikan nilai diri saat membandingkan posisi sekarang.",
            "steps": [
                "Ingat pola Jupiter Cancer H4 + MC Capricorn: kebebasan terbaikmu dibangun di atas sistem & kompetensi nyata yang bertumbuh bertahap.",
                "Fokus menuntaskan 1 siklus (Channel 53–42): konsisten di jalur CPNS / QA tanpa tergoda loncat-loncat.",
                "Ukur opsi lewat Sacral Check (Gas vs Berat), bukan tekanan pembuktian Open Heart.",
            ],
            "action_view": "career",
            "action_label": "Cek Roadmap Karier",
        },
    ],
    "sacral_checks": [],
}


def _clean_overview_item(item: Any, fallback: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(item, dict):
        return json.loads(json.dumps(fallback))
    details = item.get("details")
    clean_details = (
        [str(d).strip()[:400] for d in details if str(d or "").strip()]
        if isinstance(details, list)
        else list(fallback.get("details", []))
    )
    return {
        "key": str(item.get("key") or fallback.get("key") or ""),
        "icon": str(item.get("icon") or fallback.get("icon") or "🧭")[:12],
        "name": str(item.get("name") or fallback.get("name") or "").strip()[:120],
        "result": str(item.get("result") or fallback.get("result") or "").strip()[:240],
        "keywords": str(item.get("keywords") or fallback.get("keywords") or "").strip()[:240],
        "details": clean_details,
    }


def _normalize_sacral_checks(raw_checks: Any) -> List[Dict[str, Any]]:
    if not isinstance(raw_checks, list):
        return []
    out: List[Dict[str, Any]] = []
    for item in raw_checks[:60]:
        if not isinstance(item, dict):
            continue
        q = str(item.get("question") or "").strip()[:220]
        if not q:
            continue
        resp = str(item.get("response") or "gas").strip().lower()
        if resp not in VALID_SACRAL_RESPONSES:
            resp = "gas"
        out.append({
            "id": str(item.get("id") or f"sac_{uuid.uuid4().hex[:8]}"),
            "question": q,
            "response": resp,
            "note": str(item.get("note") or "").strip()[:300],
            "created_at": str(item.get("created_at") or ""),
        })
    return out


def _normalize_compass_payload(raw_data: Any) -> Dict[str, Any]:
    """Normalize self_compass payload with safe defaults and bounded text fields."""
    if not isinstance(raw_data, dict):
        return json.loads(json.dumps(DEFAULT_SELF_COMPASS))

    def_id = DEFAULT_SELF_COMPASS["identity"]
    raw_id = raw_data.get("identity") if isinstance(raw_data.get("identity"), dict) else {}
    raw_img = str(raw_id.get("hd_chart_image") or def_id["hd_chart_image"]).strip()
    if raw_img and not SAFE_URL_RE.match(raw_img):
        raw_img = def_id["hd_chart_image"]

    identity = {
        "full_name": str(raw_id.get("full_name") if raw_id.get("full_name") is not None else def_id["full_name"]).strip()[:120],
        "birth_date": str(raw_id.get("birth_date") if raw_id.get("birth_date") is not None else def_id["birth_date"]).strip()[:80],
        "birth_time": str(raw_id.get("birth_time") if raw_id.get("birth_time") is not None else def_id["birth_time"]).strip()[:120],
        "birth_place": str(raw_id.get("birth_place") if raw_id.get("birth_place") is not None else def_id["birth_place"]).strip()[:120],
        "blood_type": str(raw_id.get("blood_type") if raw_id.get("blood_type") is not None else def_id["blood_type"]).strip()[:16],
        "hd_chart_image": raw_img or def_id["hd_chart_image"],
        "core_contrast": str(raw_id.get("core_contrast") if raw_id.get("core_contrast") is not None else def_id["core_contrast"]).strip()[:1000],
        "golden_rule": str(raw_id.get("golden_rule") if raw_id.get("golden_rule") is not None else def_id["golden_rule"]).strip()[:1000],
    }

    def_man = DEFAULT_SELF_COMPASS["operating_manual"]
    raw_man = raw_data.get("operating_manual") if isinstance(raw_data.get("operating_manual"), dict) else {}
    operating_manual = {
        "decision_rule": str(raw_man.get("decision_rule") if raw_man.get("decision_rule") is not None else def_man["decision_rule"]).strip()[:1200],
        "work_style": str(raw_man.get("work_style") if raw_man.get("work_style") is not None else def_man["work_style"]).strip()[:1200],
        "money_channel": str(raw_man.get("money_channel") if raw_man.get("money_channel") is not None else def_man["money_channel"]).strip()[:1200],
        "energy_bridge": str(raw_man.get("energy_bridge") if raw_man.get("energy_bridge") is not None else def_man["energy_bridge"]).strip()[:1200],
        "relationship_rule": str(raw_man.get("relationship_rule") if raw_man.get("relationship_rule") is not None else def_man["relationship_rule"]).strip()[:1200],
        "custom_notes": str(raw_man.get("custom_notes") if raw_man.get("custom_notes") is not None else def_man["custom_notes"]).strip()[:3000],
    }

    def_sys = {s["key"]: s for s in DEFAULT_SELF_COMPASS["systems_overview"]}
    raw_sys = raw_data.get("systems_overview")
    if isinstance(raw_sys, list) and raw_sys:
        systems_overview = [
            _clean_overview_item(s, def_sys.get(s.get("key") if isinstance(s, dict) else "", DEFAULT_SELF_COMPASS["systems_overview"][0]))
            for s in raw_sys
            if isinstance(s, dict)
        ]
        if not systems_overview:
            systems_overview = json.loads(json.dumps(DEFAULT_SELF_COMPASS["systems_overview"]))
    else:
        systems_overview = json.loads(json.dumps(DEFAULT_SELF_COMPASS["systems_overview"]))

    raw_hd = raw_data.get("human_design") if isinstance(raw_data.get("human_design"), dict) else None
    human_design = json.loads(json.dumps(raw_hd if raw_hd else DEFAULT_SELF_COMPASS["human_design"]))

    raw_bazi = raw_data.get("bazi_pillars")
    bazi_pillars = json.loads(json.dumps(raw_bazi if isinstance(raw_bazi, list) and raw_bazi else DEFAULT_SELF_COMPASS["bazi_pillars"]))

    raw_shadows = raw_data.get("shadow_protocols")
    shadow_protocols = json.loads(
        json.dumps(raw_shadows if isinstance(raw_shadows, list) and raw_shadows else DEFAULT_SELF_COMPASS["shadow_protocols"])
    )

    mode = str(raw_data.get("current_mode") or "flow").strip()
    if mode not in VALID_COMPASS_MODES:
        mode = "flow"

    return {
        "current_mode": mode,
        "updated_at": str(raw_data.get("updated_at") or ""),
        "identity": identity,
        "operating_manual": operating_manual,
        "systems_overview": systems_overview,
        "human_design": human_design,
        "bazi_pillars": bazi_pillars,
        "shadow_protocols": shadow_protocols,
        "sacral_checks": _normalize_sacral_checks(raw_data.get("sacral_checks")),
    }


def _load_compass_in_tx(con: sqlite3.Connection) -> Dict[str, Any]:
    row = con.execute("SELECT value, updated_at FROM app_settings WHERE key = 'self_compass'").fetchone()
    if not row:
        now_iso = wib_now().isoformat(timespec="seconds")
        fresh = json.loads(json.dumps(DEFAULT_SELF_COMPASS))
        fresh["updated_at"] = now_iso
        con.execute(
            """
            INSERT OR REPLACE INTO app_settings (key, value, updated_at)
            VALUES ('self_compass', ?, ?)
            """,
            (dump_val(fresh), now_iso),
        )
        return fresh
    normalized = _normalize_compass_payload(load_val(row["value"]))
    if not normalized["updated_at"] and row["updated_at"]:
        normalized["updated_at"] = str(row["updated_at"])
    return normalized


def _save_compass_in_tx(con: sqlite3.Connection, data: Dict[str, Any]) -> Dict[str, Any]:
    normalized = _normalize_compass_payload(data)
    now_iso = wib_now().isoformat(timespec="seconds")
    normalized["updated_at"] = now_iso
    con.execute(
        """
        INSERT OR REPLACE INTO app_settings (key, value, updated_at)
        VALUES ('self_compass', ?, ?)
        """,
        (dump_val(normalized), now_iso),
    )
    return normalized


def get_self_compass_db() -> Dict[str, Any]:
    """Retrieve the user's Kompas Diri blueprint, seeding defaults on first read."""
    with get_db() as con:
        return _load_compass_in_tx(con)


def save_self_compass_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate and save full Kompas Diri blueprint while preserving sacral checks if omitted."""
    if not isinstance(payload, dict):
        raise ValueError("Payload Kompas Diri harus berupa objek")
    with get_db() as con:
        existing = _load_compass_in_tx(con)
        merged = {
            **existing,
            **payload,
            "sacral_checks": payload.get("sacral_checks", existing.get("sacral_checks", [])),
        }
        return _save_compass_in_tx(con, merged)


def set_compass_mode_db(mode: str) -> Dict[str, Any]:
    """Update the user's active energy/mindset mode atomically."""
    clean_mode = str(mode or "").strip()
    if clean_mode not in VALID_COMPASS_MODES:
        raise ValueError("Mode Kompas Diri tidak valid")
    with get_db() as con:
        cur = _load_compass_in_tx(con)
        cur["current_mode"] = clean_mode
        return _save_compass_in_tx(con, cur)


def add_sacral_check_db(question: str, response: str, note: str = "") -> Dict[str, Any]:
    """Log a concrete Sacral Authority gut-check ('gas' vs 'berat')."""
    clean_q = str(question or "").strip()[:220]
    if not clean_q:
        raise ValueError("Pertanyaan atau opsi Sacral Check tidak boleh kosong")
    clean_resp = str(response or "").strip().lower()
    if clean_resp not in VALID_SACRAL_RESPONSES:
        raise ValueError("Respons Sacral harus 'gas' atau 'berat'")
    entry = {
        "id": f"sac_{uuid.uuid4().hex[:8]}",
        "question": clean_q,
        "response": clean_resp,
        "note": str(note or "").strip()[:300],
        "created_at": wib_now().isoformat(timespec="seconds"),
    }
    with get_db() as con:
        cur = _load_compass_in_tx(con)
        checks = [entry] + list(cur.get("sacral_checks") or [])
        cur["sacral_checks"] = checks[:60]
        saved = _save_compass_in_tx(con, cur)
    return {"saved": True, "entry": entry, "data": saved}


def delete_sacral_check_db(check_id: str) -> Dict[str, Any]:
    """Delete a Sacral Authority check entry by ID."""
    with get_db() as con:
        cur = _load_compass_in_tx(con)
        before = list(cur.get("sacral_checks") or [])
        filtered = [c for c in before if c.get("id") != check_id]
        if len(filtered) == len(before):
            return {"deleted": False, "data": cur}
        cur["sacral_checks"] = filtered
        saved = _save_compass_in_tx(con, cur)
    return {"deleted": True, "data": saved}
