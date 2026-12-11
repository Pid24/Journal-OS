import type {
  CareerRoadmapData,
  CompassModeId,
  IbadahState,
  JournalSummary,
  PmoData,
  ScheduleData,
  SelfCompassData,
  TaskItem,
  ViewName,
} from '../types/models';
import { getCareerDailyStats } from './careerHelpers';
import { getIsoWeekKey, getTodayDate } from './date';
import { getScheduleDayStats } from './scheduleHelpers';
import { partitionTasks } from './taskHelpers';

export interface CompassModeMeta {
  id: CompassModeId;
  icon: string;
  shortLabel: string;
  title: string;
  diagnosis: string;
  immediateAction: string;
  targetView: ViewName;
  targetLabel: string;
  toneCls: string;
}

export const COMPASS_MODE_LIST: CompassModeMeta[] = [
  {
    id: 'flow',
    icon: '🔥',
    shortLabel: 'Flow / On',
    title: 'Mode Flow — Generator Satisfaction',
    diagnosis: 'Energi Sacral & ritme Gate 15–5 sedang selaras. Gunakan momentum ini untuk menuntaskan satu siklus penuh (Channel 53–42).',
    immediateAction: 'Eksekusi target konkret hari ini (Elemen Kayu: soal CPNS, portofolio QA, atau kode) tanpa membuka tab komik/BT sebelum jam 19:30.',
    targetView: 'career',
    targetLabel: 'Buka Target Karier →',
    toneCls: 'is-flow',
  },
  {
    id: 'paralysis',
    icon: '🧠',
    shortLabel: 'Overthinking',
    title: 'Kepala Ramai / Analysis Paralysis',
    diagnosis: 'Pola Double 7 + 16/7 + Split Definition: otak (Ajna 17–62) penuh strategi tapi badan macet menunggu sempurna (absen angka 1).',
    immediateAction: 'Berhenti mikir di kepala: pindah tempat duduk / keluar kamar 5 menit, lalu kerjakan 1 aksi Elemen Kayu terkecil sekarang juga.',
    targetView: 'bank',
    targetLabel: 'Mulai 1 Tugas 5 Menit →',
    toneCls: 'is-paralysis',
  },
  {
    id: 'impulsive',
    icon: '⚡',
    shortLabel: 'Gelisah / Kabur',
    title: 'Sinyal Gelisah — Wu–Wu Self-Penalty',
    diagnosis: 'Pola Kuda Api (Wu–Wu) + Moon Sagitarius + Soul Urge 5: bosan atau tertekan memicu keinginan cari lega instan / kabur ke distraksi.',
    immediateAction: 'Alihkan dengan gerak fisik singkat (jalan sore / wall push-up / minum air dingin) dan tahan hiburan sampai slot resmi 19:30–21:00.',
    targetView: 'health',
    targetLabel: 'Cek Kesehatan & PMO →',
    toneCls: 'is-impulsive',
  },
  {
    id: 'emotional_wall',
    icon: '🌊',
    shortLabel: 'Memendam',
    title: 'Tembok Emosional — Open Solar Plexus',
    diagnosis: 'Pola Cancer + Gui Water + Triple 2 + Open Solar Plexus: menyerap mood sekitar, menghindari konfrontasi, lalu menarik diri diam-diam.',
    immediateAction: 'Pisahkan emosi milikmu vs orang lain, lalu tumpahkan isi pikiran sejujurnya di Jurnal Harian sebelum menutup diri.',
    targetView: 'journal',
    targetLabel: 'Tulis di Jurnal Harian →',
    toneCls: 'is-emotional',
  },
  {
    id: 'safe_vs_free',
    icon: '🎯',
    shortLabel: 'Aman vs Bebas',
    title: 'Tarik-Ulur "Aman vs Bebas" & Pembuktian',
    diagnosis: 'Pola Cancer H4 vs Sagitarius H9 + Open Heart/Ego: bingung antara stabilitas dan kebebasan, atau merasa harus membuktikan diri.',
    immediateAction: 'Ingat Jupiter Cancer H4 + MC Capricorn: kebebasan terbaik lahir dari sistem & reputasi kompetensi bertahap. Cek insting lewat Sacral Check!',
    targetView: 'compass',
    targetLabel: 'Buka Manual Karier →',
    toneCls: 'is-safe',
  },
];

export const COMPASS_MODE_MAP: Record<CompassModeId, CompassModeMeta> = COMPASS_MODE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CompassModeId, CompassModeMeta>,
);

export interface JournalCompassPrompt {
  id: string;
  label: string;
  heading: string;
  prompt: string;
}

export const JOURNAL_COMPASS_PROMPTS: JournalCompassPrompt[] = [
  {
    id: 'sacral',
    label: '⚡ Satisfaction vs Frustration',
    heading: '⚡ Cek Energi Generator (Satisfaction vs Frustration)',
    prompt: 'Hari ini apa hal konkret yang bikin Sacral-ku terasa "gas / puas", dan apa yang bikin terasa "berat / frustrasi"?',
  },
  {
    id: 'kayu',
    label: '🪵 Elemen Kayu Hari Ini',
    heading: '🪵 Output Nyata (Elemen Kayu)',
    prompt: 'Karya/aksi konkret apa yang berhasil kupindahkan dari kepala (Air) menjadi hasil berwujud (Kayu) hari ini?',
  },
  {
    id: 'solar_plexus',
    label: '🌊 Open Solar Plexus',
    heading: '🌊 Katup Emosi (Open Solar Plexus & Cancer)',
    prompt: 'Adakah perasaan tidak nyaman, kekecewaan, atau emosi orang lain yang sempat kuserap dan kupendam hari ini?',
  },
];

export interface AiContextSnapshotInput {
  compass: SelfCompassData;
  pmoData: PmoData;
  ibadahState: IbadahState;
  schedule: ScheduleData | null;
  careerRoadmap: CareerRoadmapData | null;
  tasks: TaskItem[];
  latestJournal: JournalSummary | null;
}

/** Build a clean Markdown context prompt combining static personality blueprint and live Journal OS state. */
export function buildSelfCompassAiContext(input: AiContextSnapshotInput): string {
  const { compass, pmoData, ibadahState, schedule, careerRoadmap, tasks, latestJournal } = input;
  const today = getTodayDate();
  const weekKey = getIsoWeekKey(today);
  const modeMeta = COMPASS_MODE_MAP[compass.current_mode] || COMPASS_MODE_MAP.flow;

  const wajibDone = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'].filter(
    (k) => !!ibadahState?.sholat_wajib?.[k],
  ).length;
  const schStats = getScheduleDayStats(schedule, today);
  const carStats = getCareerDailyStats(careerRoadmap, today);
  const taskStats = partitionTasks(tasks, today, weekKey);
  const cleanDays = pmoData?.clean_since
    ? Math.max(0, (Date.now() - new Date(pmoData.clean_since).getTime()) / 3600000 / 24).toFixed(1)
    : '0';

  const recentSacral = (compass.sacral_checks || []).slice(0, 3);
  const sacralLines = recentSacral.length
    ? recentSacral
        .map((s) => `- [${s.response === 'gas' ? '🔥 GAS' : '🧱 BERAT'}] ${s.question}${s.note ? ` (${s.note})` : ''}`)
        .join('\n')
    : '- Belum ada catatan Sacral Check terbaru.';

  const lines: string[] = [
    `# KONTEKS PRIBADI & KOMPAS DIRI — ${compass.identity.full_name}`,
    '',
    '## 1. Profil Inti & Cara Kerja Diriku',
    `- **Data Dasar:** ${compass.identity.birth_date}, ${compass.identity.birth_time}, ${compass.identity.birth_place} | Gol. Darah ${compass.identity.blood_type}`,
    `- **Kontras Inti:** ${compass.identity.core_contrast}`,
    `- **Aturan Emas:** ${compass.identity.golden_rule}`,
    `- **Human Design:** ${compass.human_design.type} (${compass.human_design.profile}) • Strategy: ${compass.human_design.strategy} • Authority: ${compass.human_design.authority} • ${compass.human_design.definition} • ${compass.human_design.incarnation_cross}`,
    '',
    '## 2. Ringkasan 7 Sistem',
    ...compass.systems_overview.map((s) => `- **${s.name}:** ${s.result} — ${s.keywords}`),
    '',
    '## 3. Manual Cara Menyikapiku',
    `- **Keputusan:** ${compass.operating_manual.decision_rule}`,
    `- **Gaya Kerja:** ${compass.operating_manual.work_style}`,
    `- **Jalur Rezeki:** ${compass.operating_manual.money_channel}`,
    `- **Penawar Buntu (Split):** ${compass.operating_manual.energy_bridge}`,
    `- **Komunikasi & Emosi:** ${compass.operating_manual.relationship_rule}`,
  ];

  if (compass.operating_manual.custom_notes.trim()) {
    lines.push(`- **Catatan Pribadi:** ${compass.operating_manual.custom_notes.trim()}`);
  }

  lines.push(
    '',
    `## 4. Kondisi Real-Time di Journal OS (${today})`,
    `- **Mode Energi Sekarang:** ${modeMeta.icon} ${modeMeta.title}`,
    `- **Ibadah Wajib Hari Ini:** ${wajibDone}/5`,
    `- **Jadwal Hari Ini:** ${schStats.doneCount}/${schStats.total} blok (${schStats.pct}%)`,
    `- **Target Karier Hari Ini:** ${carStats.doneCount}/${carStats.totalCount} (${carStats.pct}%)`,
    `- **Tugas Aktif:** ${taskStats.daily.filter((t) => !t.completed).length} Daily, ${taskStats.weekly.filter((t) => !t.completed).length} Weekly, ${taskStats.onceActive.length} Sekali Kelar`,
    `- **Streak Bersih PMO:** ~${cleanDays} hari`,
    `- **Jurnal Terakhir:** ${latestJournal ? `${latestJournal.date} — "${latestJournal.title || latestJournal.focus || 'Tanpa Judul'}" (Mood: ${latestJournal.mood || 0}/5)` : 'Belum ada catatan'}`,
    '',
    '## 5. Sacral Authority Checks Terbaru',
    sacralLines,
    '',
    '---',
    '**Instruksi untuk AI:** Pahami profil & kondisiku di atas. Saat aku bertanya atau curhat, beri jawaban yang ringkas, analitis, praktis berbasis sistem (Elemen Kayu), bantu memutus overthinking (Split Definition + Double 7) dengan pertanyaan Ya/Tidak untuk Sacral-ku, dan hormati kebutuhan otonomiku (Soul Urge 5 / Gate 15).',
  );

  return lines.join('\n');
}
