import type { PrayerTimesResponse } from '../types/models';
import { formatLocalYYYYMMDD } from './date';

export interface PrayerSlotItem {
  key: 'imsak' | 'subuh' | 'terbit' | 'dhuha' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';
  prayerTabKey?: string;
  label: string;
  shortLabel: string;
  icon: string;
  timeStr: string;
  isWajib: boolean;
}

export interface LivePrayerStatus {
  nextKey: 'subuh' | 'dzuhur' | 'jumat' | 'ashar' | 'maghrib' | 'isya';
  nextTabKey: string;
  nextLabel: string;
  nextTimeStr: string;
  nextIsTomorrow: boolean;
  remainingSeconds: number;
  hours: number;
  minutes: number;
  seconds: number;
  currentWindowLabel: string;
  justEntered: boolean;
  justEnteredLabel: string;
  isUrgent: boolean;
  passedWajibKeys: Set<string>;
}

function toTimestampToday(baseDate: Date, hhmm: string, dayOffset = 0): number {
  const parts = String(hhmm || '00:00').split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + dayOffset, h, m, 0, 0);
  return dt.getTime();
}

export function buildPrayerSlots(prayerTimes: PrayerTimesResponse, isFriday: boolean): PrayerSlotItem[] {
  const t = prayerTimes.timings;
  return [
    { key: 'imsak', label: 'Imsak', shortLabel: 'Imsak', icon: '🌑', timeStr: t.imsak, isWajib: false },
    { key: 'subuh', prayerTabKey: 'subuh', label: 'Subuh', shortLabel: 'Subuh', icon: '🌅', timeStr: t.subuh, isWajib: true },
    { key: 'terbit', label: 'Terbit', shortLabel: 'Terbit', icon: '🌤️', timeStr: t.terbit, isWajib: false },
    { key: 'dhuha', prayerTabKey: 'dhuha', label: 'Dhuha', shortLabel: 'Dhuha', icon: '✨', timeStr: t.dhuha, isWajib: false },
    {
      key: 'dzuhur',
      prayerTabKey: isFriday ? 'jumat' : 'dzuhur',
      label: isFriday ? 'Jumat / Dzuhur' : 'Dzuhur',
      shortLabel: isFriday ? 'Jumat' : 'Dzuhur',
      icon: '☀️',
      timeStr: t.dzuhur,
      isWajib: true,
    },
    { key: 'ashar', prayerTabKey: 'ashar', label: 'Ashar', shortLabel: 'Ashar', icon: '🌥️', timeStr: t.ashar, isWajib: true },
    { key: 'maghrib', prayerTabKey: 'maghrib', label: 'Maghrib', shortLabel: 'Maghrib', icon: '🌆', timeStr: t.maghrib, isWajib: true },
    { key: 'isya', prayerTabKey: 'isya', label: 'Isya', shortLabel: 'Isya', icon: '🌌', timeStr: t.isya, isWajib: true },
  ];
}

export function computeLivePrayerStatus(
  prayerTimes: PrayerTimesResponse | null,
  nowMs: number,
): LivePrayerStatus | null {
  if (!prayerTimes || !prayerTimes.timings) return null;

  const nowDt = new Date(nowMs);
  const todayIso = formatLocalYYYYMMDD(nowDt);
  const isFriday = nowDt.getDay() === 5;
  const t = prayerTimes.timings;

  const wajibCheckpoints: Array<{
    key: 'subuh' | 'dzuhur' | 'jumat' | 'ashar' | 'maghrib' | 'isya';
    tabKey: string;
    label: string;
    timeStr: string;
    ts: number;
  }> = [
    { key: 'subuh', tabKey: 'subuh', label: 'Subuh', timeStr: t.subuh, ts: toTimestampToday(nowDt, t.subuh, 0) },
    {
      key: isFriday ? 'jumat' : 'dzuhur',
      tabKey: isFriday ? 'jumat' : 'dzuhur',
      label: isFriday ? 'Jumat' : 'Dzuhur',
      timeStr: t.dzuhur,
      ts: toTimestampToday(nowDt, t.dzuhur, 0),
    },
    { key: 'ashar', tabKey: 'ashar', label: 'Ashar', timeStr: t.ashar, ts: toTimestampToday(nowDt, t.ashar, 0) },
    { key: 'maghrib', tabKey: 'maghrib', label: 'Maghrib', timeStr: t.maghrib, ts: toTimestampToday(nowDt, t.maghrib, 0) },
    { key: 'isya', tabKey: 'isya', label: 'Isya', timeStr: t.isya, ts: toTimestampToday(nowDt, t.isya, 0) },
  ];

  // If data was fetched for another date than today (rare midnight race), still guard remainingSeconds cleanly
  const passedWajibKeys = new Set<string>();
  let nextCp: (typeof wajibCheckpoints)[number] | null = null;
  let lastPassed: (typeof wajibCheckpoints)[number] | null = null;

  for (const cp of wajibCheckpoints) {
    if (nowMs >= cp.ts) {
      passedWajibKeys.add(cp.key === 'jumat' ? 'dzuhur' : cp.key);
      lastPassed = cp;
    } else if (!nextCp) {
      nextCp = cp;
    }
  }

  let nextIsTomorrow = false;
  let targetTs = 0;
  let resolvedNext = nextCp;

  if (!resolvedNext) {
    nextIsTomorrow = true;
    const tomSubuh = prayerTimes.tomorrow_subuh || t.subuh;
    const tomDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() + 1);
    const tomIsFriday = tomDt.getDay() === 5;
    resolvedNext = {
      key: 'subuh',
      tabKey: 'subuh',
      label: tomIsFriday ? 'Subuh (Besok)' : 'Subuh',
      timeStr: tomSubuh,
      ts: toTimestampToday(nowDt, tomSubuh, 1),
    };
  }
  targetTs = resolvedNext.ts;

  const remainingSeconds = Math.max(0, Math.floor((targetTs - nowMs) / 1000));
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;

  // Determine active current window label & just-entered indicator (< 10 min since last adzan)
  const terbitTs = toTimestampToday(nowDt, t.terbit, 0);
  const dhuhaTs = toTimestampToday(nowDt, t.dhuha, 0);

  let currentWindowLabel = 'Sepertiga Malam / Tahajud';
  if (lastPassed) {
    if (lastPassed.key === 'subuh') {
      if (nowMs >= dhuhaTs && nowMs < wajibCheckpoints[1].ts) {
        currentWindowLabel = 'Waktu Dhuha';
      } else if (nowMs >= terbitTs && nowMs < dhuhaTs) {
        currentWindowLabel = 'Matahari Terbit (Syuruq)';
      } else {
        currentWindowLabel = 'Waktu Subuh';
      }
    } else {
      currentWindowLabel = `Waktu ${lastPassed.label}`;
    }
  }

  let justEntered = false;
  let justEnteredLabel = '';
  if (lastPassed && prayerTimes.date === todayIso) {
    const elapsedMin = (nowMs - lastPassed.ts) / 60000;
    if (elapsedMin >= 0 && elapsedMin < 10) {
      justEntered = true;
      justEnteredLabel = lastPassed.label;
    }
  }

  const isUrgent = !justEntered && remainingSeconds <= 15 * 60;

  return {
    nextKey: resolvedNext.key,
    nextTabKey: resolvedNext.tabKey,
    nextLabel: resolvedNext.label,
    nextTimeStr: resolvedNext.timeStr,
    nextIsTomorrow,
    remainingSeconds,
    hours,
    minutes,
    seconds,
    currentWindowLabel,
    justEntered,
    justEnteredLabel,
    isUrgent,
    passedWajibKeys,
  };
}

export function formatPrayerCountdownCompact(status: LivePrayerStatus, includeSeconds = true): string {
  if (status.justEntered) {
    return 'Masuk!';
  }
  if (status.hours > 0) {
    return `-${status.hours}j ${String(status.minutes).padStart(2, '0')}m`;
  }
  if (status.minutes > 0) {
    return includeSeconds
      ? `-${status.minutes}m ${String(status.seconds).padStart(2, '0')}d`
      : `-${status.minutes}m`;
  }
  return includeSeconds ? `-${status.seconds}d` : '< 1m';
}

export function formatPrayerCountdownClock(status: LivePrayerStatus): string {
  return `${String(status.hours).padStart(2, '0')}:${String(status.minutes).padStart(2, '0')}:${String(status.seconds).padStart(2, '0')}`;
}
