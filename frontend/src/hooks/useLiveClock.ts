import { useEffect, useState } from 'react';

export interface LivePmoBreakdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalHours: number;
}

export function computePmoBreakdown(cleanSince: string, nowMs: number): LivePmoBreakdown {
  const cleanDate = new Date(cleanSince);
  if (isNaN(cleanDate.getTime())) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, totalHours: 0 };
  }
  const diffMs = Math.max(0, nowMs - cleanDate.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  return {
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
    totalHours: diffMs / 3600000,
  };
}

export function useNowMs(intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return nowMs;
}
