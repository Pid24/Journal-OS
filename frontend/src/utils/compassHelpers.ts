import type {
  CareerRoadmapData,
  IbadahState,
  JournalSummary,
  PmoData,
  ScheduleData,
  SelfCompassData,
  TaskItem,
} from '../types/models';
import { getCareerDailyStats } from './careerHelpers';
import { getIsoWeekKey, getTodayDate } from './date';
import { getScheduleDayStats } from './scheduleHelpers';
import { partitionTasks } from './taskHelpers';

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

  const wajibDone = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'].filter(
    (k) => !!ibadahState?.sholat_wajib?.[k],
  ).length;
  const schStats = getScheduleDayStats(schedule, today);
  const carStats = getCareerDailyStats(careerRoadmap, today);
  const taskStats = partitionTasks(tasks, today, weekKey);
  const cleanDays = pmoData?.clean_since
    ? Math.max(0, (Date.now() - new Date(pmoData.clean_since).getTime()) / 3600000 / 24).toFixed(1)
    : '0';

  const lines: string[] = [
    `# KONTEKS PRIBADI & PROFIL DIRI — ${compass.identity.full_name}`,
    '',
    '## 1. Profil Inti & Cara Kerja Diriku',
    `- **Data Dasar:** ${compass.identity.birth_date}, ${compass.identity.birth_time}, ${compass.identity.birth_place} | Gol. Darah ${compass.identity.blood_type}`,
    `- **Kontras Inti:** ${compass.identity.core_contrast}`,
    `- **Aturan Emas:** ${compass.identity.golden_rule}`,
    `- **Human Design:** ${compass.human_design.type} (${compass.human_design.profile}) • Strategy: ${compass.human_design.strategy} • Authority: ${compass.human_design.authority} • ${compass.human_design.definition} • ${compass.human_design.incarnation_cross}`,
    '',
    '## 2. Ringkasan Peta Kepribadian',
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
    `- **Ibadah Wajib Hari Ini:** ${wajibDone}/5`,
    `- **Jadwal Hari Ini:** ${schStats.doneCount}/${schStats.total} blok (${schStats.pct}%)`,
    `- **Target Karier Hari Ini:** ${carStats.doneCount}/${carStats.totalCount} (${carStats.pct}%)`,
    `- **Tugas Aktif:** ${taskStats.daily.filter((t) => !t.completed).length} Daily, ${taskStats.weekly.filter((t) => !t.completed).length} Weekly, ${taskStats.onceActive.length} Sekali Kelar`,
    `- **Streak Bersih PMO:** ~${cleanDays} hari`,
    `- **Jurnal Terakhir:** ${latestJournal ? `${latestJournal.date} — "${latestJournal.title || latestJournal.focus || 'Tanpa Judul'}" (Mood: ${latestJournal.mood || 0}/5)` : 'Belum ada catatan'}`,
    '',
    '---',
    '**Instruksi untuk AI:** Pahami profil & kondisiku di atas sebagai referensi cara berpikir dan kebutuhanku. Saat aku bertanya atau berdiskusi, berikan saran yang ringkas, analitis, konkret, dan hormati kebutuhan otonomiku.',
  );

  return lines.join('\n');
}
