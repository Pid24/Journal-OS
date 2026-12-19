import type { ScheduleWeekday } from '../types/models';

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_NAMES_LONG = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const DAY_NAMES_UPPER = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
const DAY_NAMES_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAY_NAMES_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const SCH_WEEKDAY_FROM_JS: ScheduleWeekday[] = ['min', 'sen', 'sel', 'rab', 'kam', 'jum', 'sab'];
export const SCH_WEEKDAY_ORDER: ScheduleWeekday[] = ['sen', 'sel', 'rab', 'kam', 'jum', 'sab', 'min'];

export const SCH_WEEKDAY_LABELS: Record<ScheduleWeekday, string> = {
  sen: 'Senin',
  sel: 'Selasa',
  rab: 'Rabu',
  kam: 'Kamis',
  jum: 'Jumat',
  sab: 'Sabtu',
  min: 'Minggu',
};

export function formatLocalYYYYMMDD(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalYYYYMMDD(dateStr: string): Date {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayDate(): string {
  return formatLocalYYYYMMDD(new Date());
}

export function getYesterdayDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalYYYYMMDD(d);
}

export function getOffsetDate(baseDateStr: string, daysOffset: number): string {
  const d = new Date(`${baseDateStr}T12:00:00`);
  d.setDate(d.getDate() + daysOffset);
  return formatLocalYYYYMMDD(d);
}

/** Return ISO week key 'YYYY-Www' (Monday-to-Sunday) matching Python date.isocalendar(). */
export function getIsoWeekKey(dateStr?: string): string {
  const dt = parseLocalYYYYMMDD(dateStr || getTodayDate());
  const tmp = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatDateDisplay(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return `${parseInt(day, 10)} ${MONTH_NAMES_SHORT[parseInt(month, 10) - 1]} ${year}`;
}

export function formatLongDateDisplay(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  return `${DAY_NAMES_LONG[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatFriendlyDate(dateStr: string): string {
  const today = getTodayDate();
  const yesterday = getYesterdayDate();
  const base = formatDateDisplay(dateStr);
  if (dateStr === today) return `Hari Ini (${base})`;
  if (dateStr === yesterday) return `Kemarin (${base})`;
  return base;
}

export function formatDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  const dayName = DAY_NAMES_UPPER[d.getDay()];
  const dayNum = String(d.getDate()).padStart(2, '0');
  return `${dayName} // ${dayNum}`;
}

export function hijriDate(d: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat('id-TN-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);
    return formatted.replace('AH', 'H');
  } catch {
    return '1448 H';
  }
}

export function formatTimestamp(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getNowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getScheduleWeekdayCode(dateStr: string): ScheduleWeekday {
  return SCH_WEEKDAY_FROM_JS[parseLocalYYYYMMDD(dateStr).getDay()];
}

export function isDateFriday(dateStr: string): boolean {
  if (!dateStr) return false;
  return parseLocalYYYYMMDD(dateStr).getDay() === 5;
}

export function isCompletedToday(completedAt?: string | null): boolean {
  if (!completedAt) return false;
  const today = getTodayDate();
  if (String(completedAt).includes('T')) {
    const dt = new Date(completedAt);
    if (!isNaN(dt.getTime())) {
      return formatLocalYYYYMMDD(dt) === today;
    }
  }
  return String(completedAt).startsWith(today);
}

export function formatCompletionMeta(completedAt?: string | null): string {
  if (!completedAt) return 'Selesai';
  try {
    const today = getTodayDate();
    const yesterday = getYesterdayDate();
    if (completedAt.includes('T')) {
      const dt = new Date(completedAt);
      if (!isNaN(dt.getTime())) {
        const ymd = formatLocalYYYYMMDD(dt);
        const hm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        if (ymd === today) return `Selesai Hari Ini • ${hm} WIB`;
        if (ymd === yesterday) return `Selesai Kemarin • ${hm} WIB`;
        return `Selesai ${formatDateDisplay(ymd)} • ${hm}`;
      }
    }
    if (completedAt.startsWith(today)) return 'Selesai Hari Ini';
    if (completedAt.startsWith(yesterday)) return 'Selesai Kemarin';
    return `Selesai ${formatDateDisplay(completedAt.slice(0, 10))}`;
  } catch {
    return 'Selesai';
  }
}

export function getLocalIsoOffsetSuffix(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `:00${sign}${hh}:${mm}`;
}

export function getShortDayName(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  return DAY_NAMES_SHORT[d.getDay()];
}

export function getMonthLabel(year: number, monthIndex: number): string {
  return `${MONTH_NAMES_LONG[monthIndex]} ${year}`;
}

export function getFormattedWibDateTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr || '-';
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${DAY_NAMES_SHORT[wib.getUTCDay()]}, ${wib.getUTCDate()} ${MONTH_NAMES_SHORT[wib.getUTCMonth()]} ${wib.getUTCFullYear()} — ${String(wib.getUTCHours()).padStart(2, '0')}:${String(wib.getUTCMinutes()).padStart(2, '0')} WIB`;
}

export function getShortWibDateTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '-';
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${wib.getUTCDate()} ${MONTH_NAMES_SHORT[wib.getUTCMonth()]}, ${String(wib.getUTCHours()).padStart(2, '0')}:${String(wib.getUTCMinutes()).padStart(2, '0')} WIB`;
}
