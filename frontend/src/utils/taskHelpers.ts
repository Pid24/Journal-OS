import type { TaskFilterMode, TaskItem, TaskType } from '../types/models';
import { getIsoWeekKey, getTodayDate } from './date';

export const TASK_TYPE_ORDER: TaskType[] = ['daily', 'weekly', 'once'];

export const TASK_TYPE_META: Record<
  TaskType,
  {
    label: string;
    shortLabel: string;
    icon: string;
    resetHint: string;
    badgeCls: string;
  }
> = {
  daily: {
    label: 'Harian (Daily)',
    shortLabel: 'Daily',
    icon: '☀️',
    resetHint: 'Reset otomatis setiap 00:00 WIB',
    badgeCls: 'is-daily',
  },
  weekly: {
    label: 'Mingguan (Weekly)',
    shortLabel: 'Weekly',
    icon: '📆',
    resetHint: 'Reset otomatis tiap Senin 00:00 WIB',
    badgeCls: 'is-weekly',
  },
  once: {
    label: 'Sekali Kelar',
    shortLabel: 'Sekali',
    icon: '🎯',
    resetHint: 'Selesai ➔ masuk arsip Bank Task',
    badgeCls: 'is-once',
  },
};

export const TASK_SWITCHER_FILTERS: Array<{ key: TaskFilterMode; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'once', label: 'Sekali' },
];

export function normalizeTaskType(raw?: string | null): TaskType {
  const v = String(raw || 'once').trim().toLowerCase();
  if (v === 'daily' || v === 'weekly' || v === 'once') return v;
  return 'once';
}

export function getTaskPeriodKey(taskType: TaskType, dateStr?: string): string {
  const today = dateStr || getTodayDate();
  if (taskType === 'daily') return today;
  if (taskType === 'weekly') return getIsoWeekKey(today);
  return '';
}

export function isTaskCompletedForPeriod(task: TaskItem, todayStr?: string, weekStr?: string): boolean {
  const ttype = normalizeTaskType(task.task_type);
  if (ttype === 'daily') {
    const expected = todayStr || getTodayDate();
    return (task.last_completed_period || '') === expected && !!task.completed;
  }
  if (ttype === 'weekly') {
    const expected = weekStr || getIsoWeekKey(todayStr || getTodayDate());
    return (task.last_completed_period || '') === expected && !!task.completed;
  }
  return !!task.completed;
}

export function normalizeTaskItem(raw: TaskItem, todayStr?: string, weekStr?: string): TaskItem {
  const ttype = normalizeTaskType(raw.task_type);
  const done = isTaskCompletedForPeriod(raw, todayStr, weekStr);
  return {
    ...raw,
    task_type: ttype,
    completed: done,
    completed_at: done ? raw.completed_at : null,
    last_completed_period: done ? raw.last_completed_period || getTaskPeriodKey(ttype, todayStr) : '',
  };
}

/** Partition tasks into active sections (Daily, Weekly, Once) and completed Once archive. */
export function partitionTasks(tasks: TaskItem[], todayStr?: string, weekStr?: string) {
  const today = todayStr || getTodayDate();
  const week = weekStr || getIsoWeekKey(today);

  const daily: TaskItem[] = [];
  const weekly: TaskItem[] = [];
  const onceActive: TaskItem[] = [];
  const bankCompleted: TaskItem[] = [];

  tasks.forEach((raw) => {
    const item = normalizeTaskItem(raw, today, week);
    if (item.task_type === 'daily') daily.push(item);
    else if (item.task_type === 'weekly') weekly.push(item);
    else if (item.completed) bankCompleted.push(item);
    else onceActive.push(item);
  });

  // Sort recurring lists so pending tasks stay first and checked tasks drop neatly below
  const sortPendingFirst = (a: TaskItem, b: TaskItem) => Number(a.completed) - Number(b.completed);
  daily.sort(sortPendingFirst);
  weekly.sort(sortPendingFirst);

  const pendingTotalCount =
    daily.filter((t) => !t.completed).length +
    weekly.filter((t) => !t.completed).length +
    onceActive.length;

  return {
    daily,
    weekly,
    onceActive,
    bankCompleted,
    pendingTotalCount,
  };
}

/** Build filtered & sorted task list for Dashboard / RightDrawer switcher filters. */
export function getTasksForSwitcher(
  tasks: TaskItem[],
  filter: TaskFilterMode,
  todayStr?: string,
  weekStr?: string,
) {
  const { daily, weekly, onceActive, bankCompleted, pendingTotalCount } = partitionTasks(
    tasks,
    todayStr,
    weekStr,
  );

  let items: TaskItem[] = [];
  let pendingCount = 0;

  if (filter === 'daily') {
    items = daily;
    pendingCount = daily.filter((t) => !t.completed).length;
  } else if (filter === 'weekly') {
    items = weekly;
    pendingCount = weekly.filter((t) => !t.completed).length;
  } else if (filter === 'once') {
    items = onceActive;
    pendingCount = onceActive.length;
  } else {
    items = [
      ...daily.filter((t) => !t.completed),
      ...weekly.filter((t) => !t.completed),
      ...onceActive,
    ];
    pendingCount = pendingTotalCount;
  }

  return {
    items,
    pendingCount,
    pendingTotalCount,
    bankCount: bankCompleted.length,
  };
}
