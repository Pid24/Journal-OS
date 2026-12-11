import type {
  AnalyticsRange,
  AnalyticsResponse,
  CareerRoadmapData,
  ComicBtItem,
  ComicBtState,
  ComicItem,
  EmbedPreview,
  HealthRoadmapData,
  IbadahState,
  IpDetectedLocation,
  JournalEntry,
  JournalSummary,
  OnThisDayEntry,
  PartnerVisionData,
  PmoData,
  PrayerTimesResponse,
  PrayersMap,
  SacralCheckItem,
  SacralResponse,
  ScheduleBlock,
  ScheduleData,
  SearchLocationItem,
  SelfCompassData,
  TaskItem,
  WishlistItem,
} from '../types/models';

const API_BASE = '';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${url}`, init);
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const body = await resp.json();
      if (body && typeof body.detail === 'string') detail = body.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  // Journals
  listJournals: () => requestJson<JournalSummary[]>('/api/journals'),
  searchJournals: (q: string) => requestJson<JournalSummary[]>(`/api/search?q=${encodeURIComponent(q)}`),
  getJournal: async (date: string): Promise<JournalEntry | null> => {
    const resp = await fetch(`${API_BASE}/api/journal/${encodeURIComponent(date)}`);
    if (resp.status === 404) return null;
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json() as Promise<JournalEntry>;
  },
  saveJournal: (date: string, payload: JournalEntry) =>
    requestJson<{ saved: boolean; updated_at?: string; body?: string; message?: string }>(
      `/api/journal/${encodeURIComponent(date)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    ),
  deleteJournal: (date: string) =>
    requestJson<{ deleted: boolean; date: string }>(`/api/journal/${encodeURIComponent(date)}`, {
      method: 'DELETE',
    }),
  getOnThisDay: (month: string, day: string, currentYear: number) =>
    requestJson<OnThisDayEntry[]>(
      `/api/onthisday?month=${encodeURIComponent(month)}&day=${encodeURIComponent(day)}&current_year=${currentYear}`,
    ),
  uploadMedia: async (file: File): Promise<{ url: string }> => {
    const fd = new FormData();
    fd.append('file', file);
    return requestJson<{ url: string }>('/api/upload', { method: 'POST', body: fd });
  },
  embedUrl: (url: string) =>
    requestJson<EmbedPreview>('/api/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),

  // Ibadah & Prayers
  getIbadah: (date: string) => requestJson<IbadahState>(`/api/ibadah/${encodeURIComponent(date)}`),
  saveIbadah: (date: string, payload: IbadahState) =>
    requestJson<{ saved: boolean }>(`/api/ibadah/${encodeURIComponent(date)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getPrayers: () => requestJson<PrayersMap>('/api/prayers'),
  saveCustomPrayer: (sholatKey: string, doaKhusus: string) =>
    requestJson<{ saved: boolean }>(`/api/prayers/${encodeURIComponent(sholatKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doa_khusus: doaKhusus }),
    }),
  getPartnerVision: () => requestJson<PartnerVisionData>('/api/partner-vision'),
  savePartnerVision: (payload: Partial<PartnerVisionData>) =>
    requestJson<{ saved: boolean; data: PartnerVisionData }>('/api/partner-vision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Tasks & Wishlist
  getTasks: () => requestJson<TaskItem[]>('/api/tasks'),
  saveTasks: (tasks: TaskItem[]) =>
    requestJson<{ saved: boolean; tasks?: TaskItem[] }>('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tasks),
    }),
  getWishlist: () => requestJson<WishlistItem[]>('/api/wishlist'),
  saveWishlist: (items: WishlistItem[]) =>
    requestJson<{ saved: boolean }>('/api/wishlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(items),
    }),

  // Health & PMO
  getHealthRoadmap: () => requestJson<HealthRoadmapData>('/api/health-roadmap'),
  toggleHealthItem: (itemId: string) =>
    requestJson<{ saved: boolean; item_id: string }>('/api/health-roadmap/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_id: itemId }),
    }),
  updateHealthWeight: (weight: number) =>
    requestJson<{ saved: boolean; current_weight: number; data: HealthRoadmapData }>('/api/health-roadmap/weight', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_weight: weight }),
    }),
  getPmoTracker: () => requestJson<PmoData>('/api/pmo'),
  logPmoRelapse: (payload: { relapse_at: string; trigger: string; mood_before: string; notes: string }) =>
    requestJson<{ saved: boolean }>('/api/pmo/relapse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deletePmoRelapse: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/pmo/relapse/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  resetPmoCleanSince: (cleanSince: string) =>
    requestJson<{ saved: boolean }>('/api/pmo/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clean_since: cleanSince }),
    }),

  // Comics & Barter Upvote (BT)
  getComics: () => requestJson<ComicItem[]>('/api/comics'),
  saveComic: (payload: Partial<ComicItem>) =>
    requestJson<{ saved: boolean; comic: ComicItem }>('/api/comics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateComicChapter: (comicId: string, body: { delta?: number; new_chapter?: number }) =>
    requestJson<{ saved: boolean; comic: ComicItem }>(`/api/comics/${encodeURIComponent(comicId)}/chapter`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteComic: (comicId: string) =>
    requestJson<{ deleted: boolean }>(`/api/comics/${encodeURIComponent(comicId)}`, {
      method: 'DELETE',
    }),
  getComicBt: (date: string) => requestJson<ComicBtState>(`/api/comic-bt?date=${encodeURIComponent(date)}`),
  addComicBt: (name: string, date: string) =>
    requestJson<
      ComicBtState & {
        added: boolean;
        duplicate: boolean;
        item?: ComicBtItem | null;
        existing?: ComicBtItem | null;
      }
    >('/api/comic-bt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, date }),
      },
    ),
  deleteComicBt: (btId: string, date: string) =>
    requestJson<ComicBtState>(`/api/comic-bt/${encodeURIComponent(btId)}?date=${encodeURIComponent(date)}`, {
      method: 'DELETE',
    }),
  clearComicBt: () => requestJson<ComicBtState>('/api/comic-bt', { method: 'DELETE' }),

  // Career & Schedule
  getCareerRoadmap: () => requestJson<CareerRoadmapData>('/api/career-roadmap'),
  saveCareerRoadmap: (data: CareerRoadmapData) =>
    requestJson<{ saved: boolean; data: CareerRoadmapData }>('/api/career-roadmap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  toggleCareerDailyTarget: (targetId: string, date: string, completed?: boolean) =>
    requestJson<{ saved: boolean; data: CareerRoadmapData }>('/api/career-roadmap/daily-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(completed === undefined ? { target_id: targetId, date } : { target_id: targetId, date, completed }),
    }),
  getSchedule: () => requestJson<ScheduleData>('/api/schedule'),
  upsertScheduleBlock: (block: Partial<ScheduleBlock>) =>
    requestJson<{ saved: boolean; block: ScheduleBlock; data: ScheduleData }>('/api/schedule/blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(block),
    }),
  deleteScheduleBlock: (blockId: string) =>
    requestJson<{ deleted: boolean; data: ScheduleData }>(`/api/schedule/blocks/${encodeURIComponent(blockId)}`, {
      method: 'DELETE',
    }),
  toggleScheduleCompletion: (blockId: string, date: string, completed?: boolean) =>
    requestJson<{ saved: boolean; data: ScheduleData }>('/api/schedule/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(completed === undefined ? { block_id: blockId, date } : { block_id: blockId, date, completed }),
    }),
  saveScheduleNotes: (notes: string) =>
    requestJson<{ saved: boolean; data: ScheduleData }>('/api/schedule/notes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ free_time_notes: notes }),
    }),

  // Analytics & Insights
  getAnalytics: (range: AnalyticsRange = '30d') =>
    requestJson<AnalyticsResponse>(`/api/analytics?range=${encodeURIComponent(range)}`),

  // Kompas Diri (Self Blueprint & Sacral Authority)
  getSelfCompass: () => requestJson<SelfCompassData>('/api/self-compass'),
  saveSelfCompass: (payload: Partial<SelfCompassData>) =>
    requestJson<{ saved: boolean; data: SelfCompassData }>('/api/self-compass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  setCompassMode: (mode: string) =>
    requestJson<{ saved: boolean; data: SelfCompassData }>('/api/self-compass/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    }),
  addSacralCheck: (question: string, response: SacralResponse, note = '') =>
    requestJson<{ saved: boolean; entry: SacralCheckItem; data: SelfCompassData }>('/api/self-compass/sacral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, response, note }),
    }),
  deleteSacralCheck: (checkId: string) =>
    requestJson<{ deleted: boolean; data: SelfCompassData }>(
      `/api/self-compass/sacral/${encodeURIComponent(checkId)}`,
      { method: 'DELETE' },
    ),

  // Weather, Geolocation, Prayer Times & Backup
  getWeather: (lat: number, lon: number) =>
    requestJson<{ temp_c: number; weather_description: string }>(
      `/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
    ),
  getPrayerTimes: (
    lat: number,
    lon: number,
    opts?: { city?: string; date?: string; force?: boolean },
  ) => {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
    });
    if (opts?.city) params.set('city', opts.city);
    if (opts?.date) params.set('date', opts.date);
    if (opts?.force) params.set('force', 'true');
    return requestJson<PrayerTimesResponse>(`/api/prayer-times?${params.toString()}`);
  },
  detectIpLocation: () => requestJson<IpDetectedLocation>('/api/detect-location'),
  reverseGeocode: (lat: number, lon: number) =>
    requestJson<{ kecamatan: string; city: string; location_name: string; source: string }>(
      `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
    ),
  searchLocation: (q: string) =>
    requestJson<SearchLocationItem[]>(`/api/search-location?q=${encodeURIComponent(q)}`),
  downloadBackupZip: async (): Promise<Blob> => {
    const resp = await fetch(`${API_BASE}/api/backup/export`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.blob();
  },
};
