import type { CareerRoadmapData, ScheduleData } from '../types/models';
import { getTodayDate, isDateFriday } from '../utils/date';

export { isDateFriday };

export function formatTodaySafeDate(): string {
  return getTodayDate();
}

export function normalizeCareerMergedNotes(
  serverData: CareerRoadmapData,
  prev: CareerRoadmapData | null,
  notesDirty: boolean,
): CareerRoadmapData {
  if (notesDirty && prev && typeof prev.notes === 'string') {
    return { ...serverData, notes: prev.notes };
  }
  return serverData;
}

export function normalizeScheduleMergedNotes(
  serverData: ScheduleData,
  prev: ScheduleData | null,
  notesDirty: boolean,
): ScheduleData {
  if (notesDirty && prev && typeof prev.free_time_notes === 'string') {
    return { ...serverData, free_time_notes: prev.free_time_notes };
  }
  return serverData;
}
