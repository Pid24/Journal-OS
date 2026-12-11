import type { ScheduleBlock, ScheduleData } from '../types/models';
import {
  formatLocalYYYYMMDD,
  getScheduleWeekdayCode,
  getTodayDate,
  parseLocalYYYYMMDD,
  SCH_WEEKDAY_LABELS,
  SCH_WEEKDAY_ORDER,
} from './date';

export function applyDailyListState(list: string[] | undefined, itemId: string, completed?: boolean): string[] {
  const arr = Array.isArray(list) ? list : [];
  const exists = arr.includes(itemId);
  if (completed === true) return exists ? [...arr] : [...arr, itemId];
  if (completed === false) return exists ? arr.filter((x) => x !== itemId) : [...arr];
  return exists ? arr.filter((x) => x !== itemId) : [...arr, itemId];
}

export function getScheduleBlocksForDate(scheduleData: ScheduleData | null, dateStr: string): ScheduleBlock[] {
  const blocks = scheduleData && Array.isArray(scheduleData.blocks) ? scheduleData.blocks : [];
  const wday = getScheduleWeekdayCode(dateStr);
  return blocks
    .filter((b) => (b.repeat_type === 'once' ? b.date === dateStr : Array.isArray(b.days) && b.days.includes(wday)))
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || '') || (a.end_time || '').localeCompare(b.end_time || ''));
}

export function getScheduleDayStats(scheduleData: ScheduleData | null, dateStr: string) {
  const blocks = getScheduleBlocksForDate(scheduleData, dateStr);
  const compMap = (scheduleData && scheduleData.completions) || {};
  const doneSet = new Set(Array.isArray(compMap[dateStr]) ? compMap[dateStr] : []);
  const total = blocks.length;
  const doneCount = blocks.filter((b) => doneSet.has(b.id)).length;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  return { blocks, doneSet, doneCount, total, pct };
}

export function getEarliestTrackedScheduleDate(scheduleData: ScheduleData | null): string | null {
  const compMap = (scheduleData && scheduleData.completions) || {};
  const keys = Object.keys(compMap)
    .filter((k) => Array.isArray(compMap[k]) && compMap[k].length > 0 && getScheduleDayStats(scheduleData, k).doneCount > 0)
    .sort();
  return keys.length > 0 ? keys[0] : null;
}

export function getScheduleStreak(scheduleData: ScheduleData | null): number {
  if (!scheduleData) return 0;
  const todayStr = getTodayDate();
  let streak = 0;
  const cursor = parseLocalYYYYMMDD(todayStr);

  const todayStats = getScheduleDayStats(scheduleData, todayStr);
  if (todayStats.total > 0 && todayStats.pct >= 80) {
    streak = 1;
  }
  cursor.setDate(cursor.getDate() - 1);

  for (let i = 0; i < 365; i += 1) {
    const dStr = formatLocalYYYYMMDD(cursor);
    const st = getScheduleDayStats(scheduleData, dStr);
    if (st.total > 0 && st.pct >= 80) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function formatScheduleDaysTag(block: ScheduleBlock): string {
  if (block.repeat_type === 'once') {
    return block.date ? `Khusus ${block.date}` : 'Khusus 1x';
  }
  const days = Array.isArray(block.days) ? block.days : [];
  if (days.length === 7) return 'Setiap hari';
  const sorted = [...days].sort((a, b) => SCH_WEEKDAY_ORDER.indexOf(a) - SCH_WEEKDAY_ORDER.indexOf(b));
  if (sorted.join(',') === 'sen,sel,rab,kam,jum,sab') return 'Sen–Sab';
  if (sorted.join(',') === 'sel,rab,kam,jum,sab,min') return 'Sel–Min';
  if (sorted.join(',') === 'sel,rab,kam,jum,min') return 'Sel–Jum & Min';
  if (sorted.join(',') === 'sel,rab,kam,jum') return 'Sel–Jum';
  if (sorted.join(',') === 'sen,sab') return 'Sen & Sab';
  if (sorted.length === 1) return SCH_WEEKDAY_LABELS[sorted[0]] || sorted[0];
  return sorted.map((d) => (SCH_WEEKDAY_LABELS[d] || d).slice(0, 3)).join(', ');
}
