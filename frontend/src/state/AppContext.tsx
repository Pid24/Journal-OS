import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../api/client';
import {
  createDefaultPartnerVision,
  createDefaultPmoData,
  createEmptyIbadah,
  findNearestPresetCity,
  formatIndonesianAdminName,
  LOCATION_CACHE_TTL_MS,
  SCH_SYNC_LINKS,
} from '../data/presets';
import type {
  CachedLocationMeta,
  CareerBranch,
  CareerDailyTarget,
  CareerRoadmapData,
  ComicBtState,
  ComicItem,
  ComicTab,
  CompassModeId,
  CompassTab,
  HealthRoadmapData,
  HealthTab,
  IbadahState,
  IpDetectedLocation,
  JournalSummary,
  PartnerVisionData,
  PmoData,
  PrayerTimesResponse,
  PrayersMap,
  SacralResponse,
  ScheduleBlock,
  ScheduleData,
  ScheduleTab,
  SelfCompassData,
  SwitchViewParams,
  TaskItem,
  TasksSubTab,
  TaskType,
  ViewName,
  WishlistItem,
} from '../types/models';
import {
  formatTodaySafeDate,
  isDateFriday,
  normalizeCareerMergedNotes,
  normalizeScheduleMergedNotes,
} from './stateHelpers';
import { applyDailyListState, getScheduleBlocksForDate } from '../utils/scheduleHelpers';
import { getCareerDailyTargets } from '../utils/careerHelpers';
import { getTodayDate, getYesterdayDate } from '../utils/date';
import { playHapticSound } from '../utils/sound';
import { getTaskPeriodKey, isTaskCompletedForPeriod, normalizeTaskItem, normalizeTaskType } from '../utils/taskHelpers';
import { generateId, sanitizeSafeMediaUrl } from '../utils/text';

export type ModalState =
  | { type: 'none' }
  | { type: 'location' }
  | { type: 'partnerVision' }
  | { type: 'comic'; comicId?: string }
  | { type: 'careerBranch'; branchId?: string }
  | { type: 'careerTarget'; targetId?: string }
  | { type: 'scheduleBlock'; blockId?: string; targetDate?: string }
  | { type: 'pmoRelapse' }
  | { type: 'pmoSos' }
  | { type: 'pmoReset' };

interface ToastState {
  visible: boolean;
  message: string;
  showBankAction: boolean;
}

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  isLocked: boolean;
  lockApp: () => void;
  unlockApp: () => void;
  currentView: ViewName;
  currentDate: string;
  switchView: (view: ViewName, params?: SwitchViewParams) => void;
  healthTab: HealthTab;
  setHealthTab: (tab: HealthTab) => void;
  comicTab: ComicTab;
  setComicTab: (tab: ComicTab) => void;
  scheduleTab: ScheduleTab;
  setScheduleTab: (tab: ScheduleTab) => void;
  tasksSubTab: TasksSubTab;
  setTasksSubTab: (tab: TasksSubTab) => void;
  compassTab: CompassTab;
  setCompassTab: (tab: CompassTab) => void;
  activePrayerKey: string;
  setActivePrayerKey: (key: string) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (open: boolean) => void;
  rightDrawerOpen: boolean;
  setRightDrawerOpen: (open: boolean) => void;
  modal: ModalState;
  setModal: (m: ModalState) => void;
  syncStatus: string;
  setSyncStatus: (s: string) => void;
  toast: ToastState;
  showToast: (message: string, showBankAction?: boolean) => void;
  registerJournalFlush: (fn: (() => void) | null) => void;
  registerAffirmationInserter: (fn: ((text: string) => boolean) | null) => void;
  triggerInsertPartnerAffirmation: (text?: string) => boolean;
  openJournalSearchRequest: number;
  triggerOpenJournalSearch: () => void;

  // Location & Weather
  liveWeatherString: string;
  weatherSummaryOnly: string;
  locationNameOnly: string;
  isDetectingLocation: boolean;
  cachedLocation: CachedLocationMeta | null;
  lastDetectedIpLocation: IpDetectedLocation | null;
  openLocationModal: () => void;
  forceGpsLocationRefresh: () => Promise<void>;
  useIpNetworkLocation: () => Promise<void>;
  selectManualLocation: (name: string, lat: number, lon: number) => Promise<void>;
  prayerTimes: PrayerTimesResponse | null;
  prayerReminderEnabled: boolean;
  togglePrayerReminder: () => Promise<void>;
  loadPrayerTimes: (lat?: number, lon?: number, city?: string, force?: boolean) => Promise<void>;

  // Stores
  journalArchive: JournalSummary[];
  loadJournalArchive: () => Promise<void>;
  ibadahState: IbadahState;
  loadIbadah: (date: string) => Promise<void>;
  toggleIbadah: (type: 'wajib' | 'sunnah', name: string) => void;
  tasks: TaskItem[];
  tasksLoaded: boolean;
  addTask: (text: string, taskType?: TaskType, toastMsg?: string) => boolean;
  updateTask: (id: string, updates: { text: string; task_type: TaskType }) => boolean;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  restoreBankTask: (id: string) => void;
  deleteBankTaskPermanent: (id: string) => void;
  clearBankTasks: () => void;
  wishlist: WishlistItem[];
  wishlistLoaded: boolean;
  addWishlistItem: (payload: { name: string; cost: string; image_url: string }) => boolean;
  toggleWishlistAcquired: (id: string) => void;
  deleteWishlistItem: (id: string) => void;
  updateWishlistPhoto: (id: string, url: string) => void;
  prayers: PrayersMap;
  saveCustomPrayer: (key: string, doaKhusus: string) => Promise<boolean>;
  partnerVision: PartnerVisionData;
  loadPartnerVision: () => Promise<void>;
  savePartnerVisionData: (payload: PartnerVisionData) => Promise<boolean>;
  healthRoadmap: HealthRoadmapData | null;
  loadHealthRoadmap: () => Promise<void>;
  toggleHealthActionItem: (itemId: string) => Promise<void>;
  updateHealthWeight: (weight: number) => Promise<boolean>;
  pmoData: PmoData;
  loadPmoTracker: () => Promise<void>;
  comics: ComicItem[];
  loadComics: () => Promise<void>;
  saveComicItem: (payload: Partial<ComicItem>) => Promise<void>;
  changeComicChapter: (comicId: string, delta: number) => Promise<void>;
  setComicChapter: (comicId: string, num: number) => Promise<void>;
  deleteComicItem: (comicId: string) => Promise<void>;
  comicBt: ComicBtState;
  loadComicBt: (dateStr?: string) => Promise<void>;
  addComicBt: (name: string) => Promise<{ duplicate: boolean; dupId: string | null; item?: { id: string; name: string } }>;
  deleteComicBt: (btId: string) => Promise<void>;
  clearAllComicBt: () => Promise<void>;
  careerRoadmap: CareerRoadmapData | null;
  careerNotesDirtyRef: React.MutableRefObject<boolean>;
  loadCareerRoadmap: () => Promise<void>;
  saveCareerRoadmapData: (data: CareerRoadmapData) => Promise<void>;
  toggleCareerDailyTarget: (targetId: string, dateStr?: string) => Promise<void>;
  upsertCareerBranch: (branch: CareerBranch) => Promise<void>;
  deleteCareerBranch: (branchId: string) => Promise<void>;
  selectCareerBranch: (branchId: string) => Promise<void>;
  upsertCareerDailyTarget: (target: CareerDailyTarget) => Promise<void>;
  deleteCareerDailyTarget: (targetId: string) => Promise<void>;
  schedule: ScheduleData | null;
  scheduleNotesDirtyRef: React.MutableRefObject<boolean>;
  loadSchedule: () => Promise<void>;
  toggleScheduleBlock: (blockId: string, dateStr: string) => Promise<void>;
  upsertScheduleBlock: (block: Partial<ScheduleBlock>) => Promise<ScheduleData | null>;
  deleteScheduleBlock: (blockId: string) => Promise<boolean>;
  saveScheduleNotesImmediate: (notes: string) => Promise<void>;
  selfCompass: SelfCompassData | null;
  loadSelfCompass: () => Promise<void>;
  saveSelfCompassData: (payload: Partial<SelfCompassData>) => Promise<boolean>;
  setCompassMode: (mode: CompassModeId) => Promise<void>;
  addSacralCheck: (question: string, response: SacralResponse, note?: string) => Promise<boolean>;
  deleteSacralCheck: (checkId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function readCachedLocationRaw(): CachedLocationMeta | null {
  try {
    const raw = localStorage.getItem('journal_user_location');
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<CachedLocationMeta>;
    if (p && p.v === 2 && p.cityName && p.lat !== undefined && p.lon !== undefined) {
      return p as CachedLocationMeta;
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('journal_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => sessionStorage.getItem('journal_os_locked') === 'true');
  const [currentView, setCurrentView] = useState<ViewName>('dashboard');
  const [currentDate, setCurrentDate] = useState<string>(() => getTodayDate());
  const [healthTab, setHealthTab] = useState<HealthTab>('roadmap');
  const [comicTab, setComicTab] = useState<ComicTab>('list');
  const [scheduleTab, setScheduleTab] = useState<ScheduleTab>('monthly');
  const [tasksSubTab, setTasksSubTab] = useState<TasksSubTab>('active');
  const [compassTab, setCompassTab] = useState<CompassTab>('manual');
  const [activePrayerKey, setActivePrayerKey] = useState<string>('subuh');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>({ type: 'none' });
  const [syncStatus, setSyncStatus] = useState('Tersimpan');
  const [openJournalSearchRequest, setOpenJournalSearchRequest] = useState(0);

  const [toast, setToast] = useState<ToastState>({ visible: false, message: '', showBankAction: false });
  const toastTimerRef = useRef<number | null>(null);
  const journalFlushRef = useRef<(() => void) | null>(null);
  const affirmationInsertRef = useRef<((text: string) => boolean) | null>(null);

  const showToast = useCallback((message: string, showBankAction = false) => {
    setToast({ visible: true, message, showBankAction });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3500);
  }, []);

  const registerJournalFlush = useCallback((fn: (() => void) | null) => {
    journalFlushRef.current = fn;
  }, []);

  const registerAffirmationInserter = useCallback((fn: ((text: string) => boolean) | null) => {
    affirmationInsertRef.current = fn;
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('journal_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const lockApp = useCallback(() => {
    playHapticSound('lock');
    setIsLocked(true);
    sessionStorage.setItem('journal_os_locked', 'true');
  }, []);

  const unlockApp = useCallback(() => {
    playHapticSound('unlock');
    setIsLocked(false);
    sessionStorage.removeItem('journal_os_locked');
    showToast('✓ Kunci dibuka. Selamat datang kembali!');
  }, [showToast]);

  // Location, Weather & Real-Time Prayer Times
  const [cachedLocation, setCachedLocation] = useState<CachedLocationMeta | null>(() => readCachedLocationRaw());
  const cachedLocRef = useRef<CachedLocationMeta | null>(cachedLocation);
  useEffect(() => {
    cachedLocRef.current = cachedLocation;
  }, [cachedLocation]);

  const [prayerTimes, setPrayerTimes] = useState<PrayerTimesResponse | null>(null);
  const prayerTimesSeqRef = useRef(0);
  const lastNotifiedPrayerRef = useRef<string>('');
  const [prayerReminderEnabled, setPrayerReminderEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('journal_prayer_reminder') === 'true';
    } catch {
      return false;
    }
  });

  const loadPrayerTimes = useCallback(
    async (lat?: number, lon?: number, city?: string, force = false) => {
      const refLoc = cachedLocRef.current;
      const targetLat = lat ?? refLoc?.lat ?? -6.4025;
      const targetLon = lon ?? refLoc?.lon ?? 106.7942;
      const targetCity = String(city ?? refLoc?.cityName ?? 'Depok').replace(/,\s*ID$/i, '').trim();
      const seq = ++prayerTimesSeqRef.current;
      try {
        const res = await api.getPrayerTimes(targetLat, targetLon, {
          city: targetCity,
          date: getTodayDate(),
          force,
        });
        if (seq === prayerTimesSeqRef.current && res?.timings) {
          setPrayerTimes(res);
        }
      } catch {
        // Keep last loaded prayerTimes gracefully if offline/transient error
      }
    },
    [],
  );

  const togglePrayerReminder = useCallback(async () => {
    const next = !prayerReminderEnabled;
    if (next && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignore permission prompt error
      }
    }
    setPrayerReminderEnabled(next);
    try {
      localStorage.setItem('journal_prayer_reminder', next ? 'true' : 'false');
    } catch {
      // ignore
    }
    showToast(next ? '🔔 Pengingat waktu sholat diaktifkan!' : '🔕 Pengingat waktu sholat dimatikan.');
  }, [prayerReminderEnabled, showToast]);

  const [liveWeatherString, setLiveWeatherString] = useState<string>(() => {
    const raw = readCachedLocationRaw();
    if (raw?.cityName) {
      return `${String(raw.cityName).replace(/,\s*ID$/i, '').trim()} • Memuat cuaca...`;
    }
    return 'Memuat lokasi & cuaca...';
  });
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const detectingLockRef = useRef(false);
  const [lastDetectedIpLocation, setLastDetectedIpLocation] = useState<IpDetectedLocation | null>(null);

  const fetchWeatherCoords = useCallback(
    async (lat: number, lon: number, locationName: string): Promise<boolean> => {
      const displayLoc = String(locationName).replace(/,\s*ID$/i, '').trim();
      void loadPrayerTimes(lat, lon, displayLoc);
      try {
        const data = await api.getWeather(lat, lon);
        const temp = data.temp_c !== undefined ? `${data.temp_c}°C` : '-';
        const desc = data.weather_description || 'Cerah';
        setLiveWeatherString(`${displayLoc} • ${temp} — ${desc}`);
        return true;
      } catch {
        setLiveWeatherString(`${displayLoc} • Cuaca tidak tersedia`);
        return false;
      }
    },
    [loadPrayerTimes],
  );

  const applyLocation = useCallback(
    async (
      lat: number,
      lon: number,
      locationName: string,
      source: string,
      silent = false,
      permissionDenied = false,
    ) => {
      const cleanName = String(locationName || 'Indonesia').replace(/,\s*ID$/i, '').trim();
      const entry: CachedLocationMeta = {
        lat,
        lon,
        cityName: cleanName,
        source,
        updatedAt: Date.now(),
        v: 2,
      };
      try {
        localStorage.setItem('journal_user_location', JSON.stringify(entry));
      } catch {
        // ignore
      }
      setCachedLocation(entry);
      const ok = await fetchWeatherCoords(lat, lon, cleanName);
      if (!silent) {
        if (!ok) {
          showToast(`⚠️ Lokasi diubah ke ${cleanName}, tapi gagal memuat suhu cuaca.`);
          return;
        }
        playHapticSound('check');
        if (permissionDenied) {
          showToast(`⚠️ Izin GPS ditolak — memakai lokasi jaringan (${cleanName})`);
        } else if (source === 'Jaringan' || source === 'Default') {
          showToast(`🌐 Lokasi jaringan aktif: ${cleanName}`);
        } else if (source === 'Manual') {
          showToast(`📌 Lokasi disetel manual: ${cleanName}`);
        } else {
          showToast(`📍 Lokasi diperbarui: ${cleanName}`);
        }
      }
    },
    [fetchWeatherCoords, showToast],
  );

  const fallbackToIpDetect = useCallback(
    async (silent = false, permissionDenied = false) => {
      try {
        const data = await api.detectIpLocation();
        if (data && data.city) {
          setLastDetectedIpLocation(data);
          const lat = data.lat ?? -6.4025;
          const lon = data.lon ?? 106.7942;
          const name = formatIndonesianAdminName(data.city) || data.city;
          await applyLocation(lat, lon, name, 'Jaringan', silent, permissionDenied);
          return;
        }
      } catch {
        // fallback below
      }
      await applyLocation(-6.5971, 106.806, 'Bogor', 'Default', silent, permissionDenied);
    },
    [applyLocation],
  );

  const detectAndUpdateLocation = useCallback(
    async (silent = false) => {
      if (detectingLockRef.current) return;
      if (silent) {
        const existing = readCachedLocationRaw();
        if (existing && existing.source === 'Manual') {
          await fetchWeatherCoords(existing.lat, existing.lon, existing.cityName);
          return;
        }
      }
      detectingLockRef.current = true;
      setIsDetectingLocation(true);
      try {
        if (navigator.geolocation) {
          const coords = await new Promise<{ ok: boolean; lat?: number; lon?: number; errorCode?: number }>((resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
              (err) => resolve({ ok: false, errorCode: err ? err.code : 0 }),
              {
                enableHighAccuracy: true,
                timeout: silent ? 6000 : 10000,
                maximumAge: silent ? 60000 : 0,
              },
            );
          });
          if (coords.ok && coords.lat !== undefined && coords.lon !== undefined) {
            let locName = findNearestPresetCity(coords.lat, coords.lon);
            try {
              const rev = await api.reverseGeocode(coords.lat, coords.lon);
              if (rev?.location_name) locName = rev.location_name;
            } catch {
              // keep nearest preset city
            }
            await applyLocation(coords.lat, coords.lon, locName, 'GPS', silent, false);
            return;
          }
          await fallbackToIpDetect(silent, coords.errorCode === 1);
          return;
        }
        await fallbackToIpDetect(silent, false);
      } finally {
        detectingLockRef.current = false;
        setIsDetectingLocation(false);
      }
    },
    [applyLocation, fallbackToIpDetect, fetchWeatherCoords],
  );

  const openLocationModal = useCallback(() => {
    setModal({ type: 'location' });
    api
      .detectIpLocation()
      .then((d) => {
        if (d?.city) setLastDetectedIpLocation(d);
      })
      .catch(() => {});
  }, []);

  const forceGpsLocationRefresh = useCallback(async () => {
    try {
      localStorage.removeItem('journal_user_location');
    } catch {
      // ignore
    }
    setCachedLocation(null);
    await detectAndUpdateLocation(false);
  }, [detectAndUpdateLocation]);

  const useIpNetworkLocation = useCallback(async () => {
    setIsDetectingLocation(true);
    try {
      await fallbackToIpDetect(false, false);
    } finally {
      setIsDetectingLocation(false);
    }
  }, [fallbackToIpDetect]);

  const selectManualLocation = useCallback(
    async (name: string, lat: number, lon: number) => {
      await applyLocation(lat, lon, name, 'Manual', false, false);
      setModal({ type: 'none' });
    },
    [applyLocation],
  );

  // Domain states
  const [journalArchive, setJournalArchive] = useState<JournalSummary[]>([]);
  const [ibadahState, setIbadahState] = useState<IbadahState>(() => createEmptyIbadah());
  const ibadahSeqRef = useRef(0);
  const currentDateRef = useRef(currentDate);
  useEffect(() => {
    currentDateRef.current = currentDate;
  }, [currentDate]);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const tasksSeqRef = useRef(0);

  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);

  const [prayers, setPrayers] = useState<PrayersMap>({});
  const [partnerVision, setPartnerVision] = useState<PartnerVisionData>(() => createDefaultPartnerVision());
  const [selfCompass, setSelfCompass] = useState<SelfCompassData | null>(null);
  const [healthRoadmap, setHealthRoadmap] = useState<HealthRoadmapData | null>(null);
  const [pmoData, setPmoData] = useState<PmoData>(() => createDefaultPmoData());
  const [comics, setComics] = useState<ComicItem[]>([]);
  const [comicBt, setComicBt] = useState<ComicBtState>(() => ({ date: getTodayDate(), items: [] }));

  const [careerRoadmap, setCareerRoadmap] = useState<CareerRoadmapData | null>(() => {
    try {
      const c = localStorage.getItem('journal_career_roadmap_cache');
      return c ? (JSON.parse(c) as CareerRoadmapData) : null;
    } catch {
      return null;
    }
  });
  const careerNotesDirtyRef = useRef(false);
  const careerDailySeqRef = useRef(0);

  const [schedule, setSchedule] = useState<ScheduleData | null>(null);
  const scheduleNotesDirtyRef = useRef(false);
  const scheduleSeqRef = useRef(0);

  // Loaders
  const loadJournalArchive = useCallback(async () => {
    try {
      const entries = await api.listJournals();
      setJournalArchive(Array.isArray(entries) ? entries : []);
    } catch {
      // keep existing
    }
  }, []);

  const loadIbadah = useCallback(async (dateStr: string) => {
    const seq = ++ibadahSeqRef.current;
    try {
      const data = await api.getIbadah(dateStr);
      if (seq !== ibadahSeqRef.current || currentDateRef.current !== dateStr) return;
      const def = createEmptyIbadah();
      setIbadahState({
        sholat_wajib: { ...def.sholat_wajib, ...(data.sholat_wajib || {}) },
        sholat_sunnah: { ...def.sholat_sunnah, ...(data.sholat_sunnah || {}) },
      });
    } catch {
      // ignore
    }
  }, []);

  const loadTasks = useCallback(async () => {
    const seq = ++tasksSeqRef.current;
    try {
      const data = await api.getTasks();
      if (seq !== tasksSeqRef.current) return;
      const list = Array.isArray(data) ? data.map((t) => normalizeTaskItem(t)) : [];
      setTasks(list);
      setTasksLoaded(true);
    } catch {
      setTasksLoaded(false);
    }
  }, []);

  const loadWishlist = useCallback(async () => {
    try {
      const data = await api.getWishlist();
      const normalized = (Array.isArray(data) ? data : []).map((w) => {
        if (!w.image_url) {
          try {
            const cached = localStorage.getItem(`wishlist_img_${w.id}`);
            const safe = sanitizeSafeMediaUrl(cached);
            if (safe) return { ...w, image_url: safe };
          } catch {
            // ignore
          }
        }
        return w;
      });
      setWishlist(normalized);
      setWishlistLoaded(true);
    } catch {
      setWishlistLoaded(false);
    }
  }, []);

  const loadPrayers = useCallback(async () => {
    try {
      const data = await api.getPrayers();
      setPrayers(data || {});
    } catch {
      // ignore
    }
  }, []);

  const loadPartnerVision = useCallback(async () => {
    try {
      const data = await api.getPartnerVision();
      if (data) setPartnerVision(data);
    } catch {
      // keep default
    }
  }, []);

  const loadSelfCompass = useCallback(async () => {
    try {
      const data = await api.getSelfCompass();
      if (data) setSelfCompass(data);
    } catch {
      // ignore
    }
  }, []);

  const saveSelfCompassData = useCallback(
    async (payload: Partial<SelfCompassData>): Promise<boolean> => {
      try {
        const res = await api.saveSelfCompass(payload);
        if (res?.data) setSelfCompass(res.data);
        playHapticSound('check');
        showToast('✓ Kompas Diri berhasil disimpan!');
        return true;
      } catch {
        showToast('⚠️ Gagal menyimpan Kompas Diri');
        return false;
      }
    },
    [showToast],
  );

  const setCompassMode = useCallback(
    async (mode: CompassModeId) => {
      setSelfCompass((prev) => (prev ? { ...prev, current_mode: mode } : prev));
      playHapticSound('check');
      try {
        const res = await api.setCompassMode(mode);
        if (res?.data) setSelfCompass(res.data);
      } catch {
        void loadSelfCompass();
      }
    },
    [loadSelfCompass],
  );

  const addSacralCheck = useCallback(
    async (question: string, response: SacralResponse, note = ''): Promise<boolean> => {
      const clean = question.trim();
      if (!clean) {
        showToast('Tulis dulu opsi atau pertanyaan yang ingin dicek.');
        return false;
      }
      try {
        const res = await api.addSacralCheck(clean, response, note);
        if (res?.data) setSelfCompass(res.data);
        playHapticSound('check');
        showToast(response === 'gas' ? '🔥 Dicatat: Sacral Gas (Satisfied)!' : '🧱 Dicatat: Sacral Berat (Frustrated)');
        return true;
      } catch {
        showToast('⚠️ Gagal mencatat Sacral Check');
        return false;
      }
    },
    [showToast],
  );

  const deleteSacralCheck = useCallback(
    async (checkId: string) => {
      try {
        const res = await api.deleteSacralCheck(checkId);
        if (res?.data) setSelfCompass(res.data);
        showToast('🗑️ Catatan Sacral Check dihapus');
      } catch {
        showToast('⚠️ Gagal menghapus catatan Sacral Check');
      }
    },
    [showToast],
  );

  const savePartnerVisionData = useCallback(
    async (payload: PartnerVisionData): Promise<boolean> => {
      try {
        const res = await api.savePartnerVision(payload);
        if (res?.data) setPartnerVision(res.data);
        else setPartnerVision(payload);
        playHapticSound('check');
        showToast('✓ Visi Pasangan berhasil disimpan!');
        return true;
      } catch {
        showToast('⚠️ Gagal menyimpan Visi Pasangan');
        return false;
      }
    },
    [showToast],
  );

  const triggerInsertPartnerAffirmation = useCallback(
    (explicitText?: string): boolean => {
      const text = (explicitText ?? partnerVision.affirmation ?? '').trim();
      if (!text) {
        showToast('⚠️ Kalimat afirmasi masih kosong — isi dulu di Visi Pasangan.');
        return false;
      }
      if (!affirmationInsertRef.current) {
        showToast('Buka Jurnal Harian untuk menyisipkan afirmasi ke baris syukur.');
        return false;
      }
      return affirmationInsertRef.current(text);
    },
    [partnerVision.affirmation, showToast],
  );

  const loadHealthRoadmap = useCallback(async () => {
    try {
      const data = await api.getHealthRoadmap();
      setHealthRoadmap(data);
    } catch {
      // ignore
    }
  }, []);

  const loadPmoTracker = useCallback(async () => {
    try {
      const data = await api.getPmoTracker();
      if (data && data.clean_since) {
        setPmoData(data);
        try {
          localStorage.setItem('pmo_clean_since', data.clean_since);
        } catch {
          // ignore
        }
      }
    } catch {
      // keep default/cached
    }
  }, []);

  const loadComics = useCallback(async () => {
    try {
      const data = await api.getComics();
      setComics(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    }
  }, []);

  const loadComicBt = useCallback(async (dateStr?: string) => {
    const target = dateStr || getTodayDate();
    try {
      const data = await api.getComicBt(target);
      setComicBt(data);
    } catch {
      // ignore
    }
  }, []);

  const loadCareerRoadmap = useCallback(async () => {
    try {
      const data = await api.getCareerRoadmap();
      setCareerRoadmap((prev) => {
        const merged = normalizeCareerMergedNotes(data, prev, careerNotesDirtyRef.current);
        try {
          localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
    } catch {
      // keep cached
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    try {
      const data = await api.getSchedule();
      setSchedule((prev) => normalizeScheduleMergedNotes(data, prev, scheduleNotesDirtyRef.current));
    } catch {
      // ignore
    }
  }, []);

  // 2-way Sync: Schedule <-> Ibadah / Career
  const setScheduleCompletionExplicit = useCallback(
    async (blockId: string, dateStr: string, completed: boolean) => {
      setSchedule((prev) => {
        if (!prev) return prev;
        const comp = { ...(prev.completions || {}) };
        const cur = Array.isArray(comp[dateStr]) ? comp[dateStr] : [];
        if (cur.includes(blockId) === completed) return prev;
        const next = applyDailyListState(cur, blockId, completed);
        if (next.length) comp[dateStr] = next;
        else delete comp[dateStr];
        return { ...prev, completions: comp };
      });
      const seq = ++scheduleSeqRef.current;
      try {
        const res = await api.toggleScheduleCompletion(blockId, dateStr, completed);
        if (seq === scheduleSeqRef.current && res?.data) {
          setSchedule((prev) => normalizeScheduleMergedNotes(res.data, prev, scheduleNotesDirtyRef.current));
        }
      } catch {
        void loadSchedule();
      }
    },
    [loadSchedule],
  );

  const syncScheduleFromIbadah = useCallback(
    (dateStr: string, ibadahObj: IbadahState) => {
      if (!schedule || !dateStr) return;
      const isFri = isDateFriday(dateStr);
      const activeIds = new Set(getScheduleBlocksForDate(schedule, dateStr).map((b) => b.id));
      Object.entries(SCH_SYNC_LINKS).forEach(([blockId, meta]) => {
        if (meta.type !== 'ibadah' || !activeIds.has(blockId)) return;
        const desired = (meta.prayers || []).every((p) => {
          if (p === 'dzuhur' && isFri && meta.fridaySunnah) {
            return !!(ibadahObj.sholat_wajib.dzuhur || ibadahObj.sholat_sunnah[meta.fridaySunnah]);
          }
          return !!ibadahObj.sholat_wajib[p];
        });
        const curDone = (schedule.completions?.[dateStr] || []).includes(blockId);
        if (curDone !== desired) {
          void setScheduleCompletionExplicit(blockId, dateStr, desired);
        }
      });
    },
    [schedule, setScheduleCompletionExplicit],
  );

  const syncScheduleFromCareer = useCallback(
    (dateStr: string, careerObj: CareerRoadmapData) => {
      if (!schedule || !dateStr) return;
      const validIds = new Set(getCareerDailyTargets(careerObj).map((t) => t.id));
      const doneTargets = new Set(careerObj.daily_logs?.[dateStr] || []);
      const activeIds = new Set(getScheduleBlocksForDate(schedule, dateStr).map((b) => b.id));
      Object.entries(SCH_SYNC_LINKS).forEach(([blockId, meta]) => {
        if (meta.type !== 'career' || !activeIds.has(blockId)) return;
        const targets = (meta.targets || []).filter((tid) => validIds.has(tid));
        if (!targets.length) return;
        const desired = targets.every((tid) => doneTargets.has(tid));
        const curDone = (schedule.completions?.[dateStr] || []).includes(blockId);
        if (curDone !== desired) {
          void setScheduleCompletionExplicit(blockId, dateStr, desired);
        }
      });
    },
    [schedule, setScheduleCompletionExplicit],
  );

  const toggleIbadah = useCallback(
    (type: 'wajib' | 'sunnah', name: string) => {
      const targetDate = currentDateRef.current;
      let nextStateSnapshot: IbadahState = ibadahState;
      let nowChecked = false;

      setIbadahState((prev) => {
        const wajib = { ...prev.sholat_wajib };
        const sunnah = { ...prev.sholat_sunnah };
        if (type === 'wajib') {
          if (name === 'dzuhur') {
            const nextVal = !wajib.dzuhur;
            wajib.dzuhur = nextVal;
            if (!nextVal && sunnah.jumat) sunnah.jumat = false;
          } else {
            wajib[name] = !wajib[name];
          }
          nowChecked = !!wajib[name];
        } else {
          if (name === 'jumat') {
            const nextVal = !(sunnah.jumat || wajib.dzuhur);
            sunnah.jumat = nextVal;
            wajib.dzuhur = nextVal;
            nowChecked = nextVal;
          } else {
            sunnah[name] = !sunnah[name];
            nowChecked = !!sunnah[name];
          }
        }
        if (sunnah.jumat) wajib.dzuhur = true;
        nextStateSnapshot = { sholat_wajib: wajib, sholat_sunnah: sunnah };
        return nextStateSnapshot;
      });

      playHapticSound(nowChecked ? 'check' : 'uncheck');
      if (type === 'sunnah' && name === 'jumat') {
        showToast(nowChecked ? '✓ Sholat Jumat selesai!' : 'Sholat Jumat dibatalkan');
      }
      api.saveIbadah(targetDate, nextStateSnapshot).catch(() => {});
      syncScheduleFromIbadah(targetDate, nextStateSnapshot);
    },
    [ibadahState, showToast, syncScheduleFromIbadah],
  );

  // Tasks mutations
  const persistTasks = useCallback(
    (next: TaskItem[]) => {
      const seq = ++tasksSeqRef.current;
      api
        .saveTasks(next)
        .then((res) => {
          if (seq === tasksSeqRef.current && Array.isArray(res?.tasks)) {
            setTasks(res.tasks.map((t) => normalizeTaskItem(t)));
          }
        })
        .catch(() => showToast('⚠️ Gagal menyimpan tugas ke server'));
    },
    [showToast],
  );

  const addTask = useCallback(
    (text: string, taskType: TaskType = 'once', toastMsg?: string): boolean => {
      if (!tasksLoaded) {
        showToast('⚠️ Daftar tugas sedang dimuat / gagal terhubung, coba refresh dulu.');
        return false;
      }
      const clean = text.trim();
      if (!clean) return false;
      const ttype = normalizeTaskType(taskType);
      const next: TaskItem[] = [
        ...tasks,
        {
          id: generateId(),
          text: clean,
          task_type: ttype,
          completed: false,
          completed_at: null,
          last_completed_period: '',
          created_at: new Date().toISOString(),
        },
      ];
      setTasks(next);
      persistTasks(next);
      if (toastMsg) showToast(toastMsg);
      return true;
    },
    [persistTasks, showToast, tasks, tasksLoaded],
  );

  const updateTask = useCallback(
    (id: string, updates: { text: string; task_type: TaskType }): boolean => {
      if (!tasksLoaded) return false;
      const clean = updates.text.trim();
      if (!clean) return false;
      const target = tasks.find((t) => t.id === id);
      if (!target) return false;

      const nextType = normalizeTaskType(updates.task_type);
      const typeChanged = normalizeTaskType(target.task_type) !== nextType;
      const next = tasks.map((t) => {
        if (t.id !== id) return t;
        if (!typeChanged) {
          return { ...t, text: clean };
        }
        return {
          ...t,
          text: clean,
          task_type: nextType,
          completed: false,
          completed_at: null,
          last_completed_period: '',
        };
      });
      setTasks(next);
      persistTasks(next);
      showToast('✓ Tugas diperbarui!');
      return true;
    },
    [persistTasks, showToast, tasks, tasksLoaded],
  );

  const toggleTask = useCallback(
    (id: string) => {
      if (!tasksLoaded) return;
      const target = tasks.find((t) => t.id === id);
      if (!target) return;
      const ttype = normalizeTaskType(target.task_type);
      const curDone = isTaskCompletedForPeriod(target);
      const willComplete = !curDone;
      const periodKey = willComplete ? getTaskPeriodKey(ttype) : '';
      playHapticSound(willComplete ? 'check' : 'uncheck');
      const next = tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              task_type: ttype,
              completed: willComplete,
              completed_at: willComplete ? new Date().toISOString() : null,
              last_completed_period: periodKey,
            }
          : t,
      );
      setTasks(next);
      persistTasks(next);
      if (willComplete) {
        if (ttype === 'daily') showToast('✓ Tugas harian selesai hari ini!');
        else if (ttype === 'weekly') showToast('✓ Tugas mingguan selesai minggu ini!');
        else showToast('✓ Tugas masuk ke Bank Task', true);
      }
    },
    [persistTasks, showToast, tasks, tasksLoaded],
  );

  const deleteTask = useCallback(
    (id: string) => {
      if (!tasksLoaded) return;
      const next = tasks.filter((t) => t.id !== id);
      setTasks(next);
      persistTasks(next);
    },
    [persistTasks, tasks, tasksLoaded],
  );

  const restoreBankTask = useCallback(
    (id: string) => {
      if (!tasksLoaded) return;
      playHapticSound('uncheck');
      const next = tasks.map((t) =>
        t.id === id ? { ...t, completed: false, completed_at: null, last_completed_period: '' } : t,
      );
      setTasks(next);
      persistTasks(next);
      showToast('↩️ Tugas dipulihkan ke daftar Sekali Kelar');
    },
    [persistTasks, showToast, tasks, tasksLoaded],
  );

  const deleteBankTaskPermanent = useCallback(
    (id: string) => {
      if (!tasksLoaded) return;
      const next = tasks.filter((t) => t.id !== id);
      setTasks(next);
      persistTasks(next);
      showToast('🗑️ Tugas dihapus dari arsip');
    },
    [persistTasks, showToast, tasks, tasksLoaded],
  );

  const clearBankTasks = useCallback(() => {
    if (!tasksLoaded) return;
    const isArchivedOnce = (t: TaskItem) => normalizeTaskType(t.task_type) === 'once' && !!t.completed;
    const completedCount = tasks.filter(isArchivedOnce).length;
    if (completedCount === 0) return;
    if (!window.confirm(`Hapus permanen semua (${completedCount}) tugas dari Bank Task?`)) return;
    const next = tasks.filter((t) => !isArchivedOnce(t));
    setTasks(next);
    persistTasks(next);
    showToast('🗑️ Semua riwayat Bank Task telah dibersihkan');
  }, [persistTasks, showToast, tasks, tasksLoaded]);

  // Wishlist mutations
  const persistWishlist = useCallback(
    (next: WishlistItem[]) => {
      api.saveWishlist(next).catch(() => showToast('⚠️ Gagal menyimpan Vision Board ke server'));
    },
    [showToast],
  );

  const addWishlistItem = useCallback(
    (payload: { name: string; cost: string; image_url: string }): boolean => {
      if (!wishlistLoaded) {
        showToast('⚠️ Vision Board belum selesai dimuat, coba refresh dulu.');
        return false;
      }
      const cleanName = payload.name.trim();
      if (!cleanName) {
        showToast('⚠️ Masukkan nama barang impian');
        return false;
      }
      const item: WishlistItem = {
        id: generateId(),
        name: cleanName,
        cost: payload.cost.trim(),
        image_url: payload.image_url.trim(),
        acquired: false,
        created_at: new Date().toISOString(),
      };
      if (item.image_url) {
        try {
          localStorage.setItem(`wishlist_img_${item.id}`, item.image_url);
        } catch {
          // ignore
        }
      }
      const next = [item, ...wishlist];
      setWishlist(next);
      persistWishlist(next);
      showToast(`✨ "${cleanName}" ditambahkan ke Vision Board!`);
      return true;
    },
    [persistWishlist, showToast, wishlist, wishlistLoaded],
  );

  const toggleWishlistAcquired = useCallback(
    (id: string) => {
      if (!wishlistLoaded) return;
      const item = wishlist.find((w) => w.id === id);
      if (!item) return;
      const willAcquire = !item.acquired;
      if (willAcquire) {
        playHapticSound('check');
        showToast(`🎉 Alhamdulillah! "${item.name}" berhasil terwujud!`);
      }
      const next = wishlist.map((w) =>
        w.id === id ? { ...w, acquired: willAcquire, acquired_at: willAcquire ? new Date().toISOString() : '' } : w,
      );
      setWishlist(next);
      persistWishlist(next);
    },
    [persistWishlist, showToast, wishlist, wishlistLoaded],
  );

  const deleteWishlistItem = useCallback(
    (id: string) => {
      if (!wishlistLoaded) return;
      const target = wishlist.find((w) => w.id === id);
      try {
        localStorage.removeItem(`wishlist_img_${id}`);
      } catch {
        // ignore
      }
      const next = wishlist.filter((w) => w.id !== id);
      setWishlist(next);
      persistWishlist(next);
      showToast(`🗑️ "${target?.name || 'Item'}" dihapus dari Vision Board`);
    },
    [persistWishlist, showToast, wishlist, wishlistLoaded],
  );

  const updateWishlistPhoto = useCallback(
    (id: string, url: string) => {
      if (!wishlistLoaded) return;
      try {
        localStorage.setItem(`wishlist_img_${id}`, url);
      } catch {
        // ignore
      }
      const next = wishlist.map((w) => (w.id === id ? { ...w, image_url: url } : w));
      setWishlist(next);
      persistWishlist(next);
      showToast('✓ Foto barang berhasil diperbarui!');
    },
    [persistWishlist, showToast, wishlist, wishlistLoaded],
  );

  // Prayers
  const saveCustomPrayer = useCallback(
    async (key: string, doaKhusus: string): Promise<boolean> => {
      const clean = doaKhusus.trim();
      const prevVal = prayers[key]?.doa_khusus;
      setPrayers((prev) => ({
        ...prev,
        [key]: { ...(prev[key] || { name: key, icon: '🕌', theme: '', bacaan_sunnah: [] }), doa_khusus: clean },
      }));
      try {
        await api.saveCustomPrayer(key, clean);
        showToast('✓ Doa khusus berhasil disimpan!');
        return true;
      } catch {
        setPrayers((prev) => ({
          ...prev,
          [key]: { ...prev[key], doa_khusus: prevVal },
        }));
        showToast('Gagal menyimpan doa khusus');
        return false;
      }
    },
    [prayers, showToast],
  );

  // Health
  const toggleHealthActionItem = useCallback(
    async (itemId: string) => {
      setHealthRoadmap((prev) => {
        if (!prev?.phases) return prev;
        return {
          ...prev,
          phases: prev.phases.map((p) => ({
            ...p,
            action_items: (p.action_items || []).map((it) => (it.id === itemId ? { ...it, done: !it.done } : it)),
          })),
        };
      });
      try {
        await api.toggleHealthItem(itemId);
        showToast('✓ Progres roadmap kesehatan diperbarui!');
      } catch {
        void loadHealthRoadmap();
        showToast('⚠️ Gagal memperbarui progres kesehatan');
      }
    },
    [loadHealthRoadmap, showToast],
  );

  const updateHealthWeight = useCallback(
    async (weight: number): Promise<boolean> => {
      try {
        const res = await api.updateHealthWeight(weight);
        if (res?.data) {
          setHealthRoadmap(res.data);
        } else {
          setHealthRoadmap((prev) => (prev ? { ...prev, current_weight: weight } : prev));
        }
        showToast(`✓ Berat badan terkini diperbarui: ${weight} kg`);
        return true;
      } catch {
        showToast('⚠️ Gagal memperbarui berat badan');
        return false;
      }
    },
    [showToast],
  );

  // Comics & BT
  const saveComicItem = useCallback(
    async (payload: Partial<ComicItem>) => {
      await api.saveComic(payload);
      showToast(payload.id ? '✓ Data komik diperbarui!' : '✓ Komik baru ditambahkan!');
      await loadComics();
    },
    [loadComics, showToast],
  );

  const changeComicChapter = useCallback(
    async (comicId: string, delta: number) => {
      const target = comics.find((c) => c.id === comicId);
      if (!target) return;
      const prev = Math.max(1, Number(target.last_chapter) || 1);
      const next = Math.max(1, prev + delta);
      if (next === prev) return;
      setComics((list) => list.map((c) => (c.id === comicId ? { ...c, last_chapter: next } : c)));
      try {
        const res = await api.updateComicChapter(comicId, { delta });
        if (res?.comic) {
          setComics((list) => list.map((c) => (c.id === comicId ? res.comic : c)));
        }
        showToast(`✓ ${target.title} ➔ Ch. ${res?.comic?.last_chapter ?? next}`);
      } catch {
        setComics((list) => list.map((c) => (c.id === comicId ? { ...c, last_chapter: prev } : c)));
        showToast('Gagal memperbarui chapter.');
      }
    },
    [comics, showToast],
  );

  const setComicChapter = useCallback(
    async (comicId: string, num: number) => {
      const target = comics.find((c) => c.id === comicId);
      const prev = target ? target.last_chapter : 1;
      setComics((list) => list.map((c) => (c.id === comicId ? { ...c, last_chapter: num } : c)));
      try {
        await api.updateComicChapter(comicId, { new_chapter: num });
        showToast(`✓ Chapter disetel ke Ch. ${num}`);
      } catch {
        setComics((list) => list.map((c) => (c.id === comicId ? { ...c, last_chapter: prev } : c)));
        showToast('Gagal memperbarui chapter.');
        void loadComics();
      }
    },
    [comics, loadComics, showToast],
  );

  const deleteComicItem = useCallback(
    async (comicId: string) => {
      await api.deleteComic(comicId);
      showToast('✓ Komik berhasil dihapus');
      await loadComics();
    },
    [loadComics, showToast],
  );

  const addComicBt = useCallback(
    async (name: string) => {
      const res = await api.addComicBt(name, getTodayDate());
      setComicBt({ date: res.date, items: res.items });
      if (res.duplicate && res.existing) {
        playHapticSound('error');
        return { duplicate: true, dupId: res.existing.id, item: res.existing };
      }
      playHapticSound('check');
      showToast(`✓ ${res.item?.name || name} dicatat! (Total hari ini: ${res.items.length})`);
      return { duplicate: false, dupId: null, item: res.item || undefined };
    },
    [showToast],
  );

  const deleteComicBt = useCallback(
    async (btId: string) => {
      const res = await api.deleteComicBt(btId, getTodayDate());
      setComicBt(res);
      showToast('✓ Nama dihapus dari catatan BT hari ini');
    },
    [showToast],
  );

  const clearAllComicBt = useCallback(async () => {
    const res = await api.clearComicBt();
    setComicBt(res);
    showToast('🧹 Catatan BT hari ini dikosongkan');
  }, [showToast]);

  // Career mutations
  const saveCareerRoadmapData = useCallback(
    async (data: CareerRoadmapData) => {
      const sentNotes = data.notes;
      try {
        localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(data));
      } catch {
        // ignore
      }
      try {
        const res = await api.saveCareerRoadmap(data);
        if (res?.data && res.data.notes === sentNotes) {
          careerNotesDirtyRef.current = false;
        }
      } catch {
        showToast('⚠️ Tersimpan di lokal (gagal sinkron ke server)');
      }
    },
    [showToast],
  );

  const toggleCareerDailyTarget = useCallback(
    async (targetId: string, dateStr?: string) => {
      if (!careerRoadmap) return;
      const targetDate = dateStr || getTodayDate();
      const curList = Array.isArray(careerRoadmap.daily_logs?.[targetDate]) ? careerRoadmap.daily_logs[targetDate] : [];
      const wasDone = curList.includes(targetId);
      const nextList = wasDone ? curList.filter((id) => id !== targetId) : [...curList, targetId];
      const nextLogs = { ...(careerRoadmap.daily_logs || {}) };
      if (nextList.length) nextLogs[targetDate] = nextList;
      else delete nextLogs[targetDate];

      const optimistic: CareerRoadmapData = { ...careerRoadmap, daily_logs: nextLogs };
      setCareerRoadmap(optimistic);
      playHapticSound(wasDone ? 'uncheck' : 'check');
      try {
        localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(optimistic));
      } catch {
        // ignore
      }
      syncScheduleFromCareer(targetDate, optimistic);

      const seq = ++careerDailySeqRef.current;
      try {
        const res = await api.toggleCareerDailyTarget(targetId, targetDate, !wasDone);
        if (seq === careerDailySeqRef.current && res?.data) {
          setCareerRoadmap((prev) => {
            const merged = normalizeCareerMergedNotes(res.data, prev, careerNotesDirtyRef.current);
            try {
              localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
        showToast(wasDone ? 'Target hari ini dibuka kembali' : '✓ Target hari ini selesai!');
      } catch {
        await saveCareerRoadmapData(optimistic);
      }
    },
    [careerRoadmap, saveCareerRoadmapData, showToast, syncScheduleFromCareer],
  );

  const upsertCareerBranch = useCallback(
    async (branch: CareerBranch) => {
      if (!careerRoadmap) return;
      const list = Array.isArray(careerRoadmap.branches) ? [...careerRoadmap.branches] : [];
      const idx = list.findIndex((b) => b.id === branch.id);
      if (idx >= 0) {
        const existing = list[idx];
        const nextBranch = { ...branch };
        if (existing.secondary_muara && nextBranch.target_muara !== 'both' && existing.secondary_muara !== nextBranch.target_muara) {
          nextBranch.secondary_muara = existing.secondary_muara;
        }
        list[idx] = nextBranch;
        showToast(`✓ Cabang "${branch.title}" diperbarui!`);
      } else {
        list.push(branch);
        showToast(`✓ Cabang baru "${branch.title}" ditambahkan ke Mind Map!`);
      }
      const next = { ...careerRoadmap, branches: list };
      setCareerRoadmap(next);
      await saveCareerRoadmapData(next);
    },
    [careerRoadmap, saveCareerRoadmapData, showToast],
  );

  const deleteCareerBranch = useCallback(
    async (branchId: string) => {
      if (!careerRoadmap || !Array.isArray(careerRoadmap.branches)) return;
      if (careerRoadmap.branches.length <= 1) {
        showToast('⚠️ Sisakan minimal 1 cabang pada Mind Map');
        return;
      }
      const target = careerRoadmap.branches.find((b) => b.id === branchId);
      if (!target || !window.confirm(`Hapus cabang "${target.title}" dari Mind Map?`)) return;
      const next: CareerRoadmapData = {
        ...careerRoadmap,
        branches: careerRoadmap.branches.filter((b) => b.id !== branchId),
        active_branch: careerRoadmap.active_branch === branchId ? 'fase1' : careerRoadmap.active_branch,
      };
      setCareerRoadmap(next);
      await saveCareerRoadmapData(next);
      showToast(`🗑️ Cabang "${target.title}" dihapus`);
    },
    [careerRoadmap, saveCareerRoadmapData, showToast],
  );

  const selectCareerBranch = useCallback(
    async (branchId: string) => {
      if (!careerRoadmap) return;
      const nextActive = careerRoadmap.active_branch === branchId ? 'fase1' : branchId;
      playHapticSound('check');
      const next = { ...careerRoadmap, active_branch: nextActive };
      setCareerRoadmap(next);
      await saveCareerRoadmapData(next);
      showToast(nextActive === 'fase1' ? 'Kembali fokus ke Fase 1 (Target Harian)' : '✓ Jalur aktif diperbarui!');
    },
    [careerRoadmap, saveCareerRoadmapData, showToast],
  );

  const upsertCareerDailyTarget = useCallback(
    async (target: CareerDailyTarget) => {
      if (!careerRoadmap) return;
      const curTargets = getCareerDailyTargets(careerRoadmap);
      const idx = curTargets.findIndex((t) => t.id === target.id);
      const nextTargets = [...curTargets];
      if (idx >= 0) {
        nextTargets[idx] = target;
        showToast(`✓ Target "${target.title}" diperbarui!`);
      } else {
        nextTargets.push(target);
        showToast(`✓ Target harian "${target.title}" ditambahkan!`);
      }
      const next: CareerRoadmapData = {
        ...careerRoadmap,
        phase1: { ...(careerRoadmap.phase1 || {}), daily_targets: nextTargets },
      };
      setCareerRoadmap(next);
      await saveCareerRoadmapData(next);
    },
    [careerRoadmap, saveCareerRoadmapData, showToast],
  );

  const deleteCareerDailyTarget = useCallback(
    async (targetId: string) => {
      if (!careerRoadmap) return;
      const targets = getCareerDailyTargets(careerRoadmap);
      const target = targets.find((t) => t.id === targetId);
      if (!target || !window.confirm(`Hapus target harian "${target.title}"?`)) return;
      const nextLogs: Record<string, string[]> = {};
      Object.entries(careerRoadmap.daily_logs || {}).forEach(([d, arr]) => {
        const filtered = arr.filter((id) => id !== targetId);
        if (filtered.length > 0) nextLogs[d] = filtered;
      });
      const next: CareerRoadmapData = {
        ...careerRoadmap,
        phase1: { ...(careerRoadmap.phase1 || {}), daily_targets: targets.filter((t) => t.id !== targetId) },
        daily_logs: nextLogs,
      };
      setCareerRoadmap(next);
      await saveCareerRoadmapData(next);
      showToast(`🗑️ Target "${target.title}" dihapus`);
    },
    [careerRoadmap, saveCareerRoadmapData, showToast],
  );

  // Schedule mutations (with bidirectional Ibadah & Career sync)
  const syncIbadahFromSchedule = useCallback(
    async (dateStr: string, prayersList: string[], fridaySunnah: string | undefined, completed: boolean) => {
      const isFri = isDateFriday(dateStr);
      const applyToObj = (base: IbadahState): { changed: boolean; next: IbadahState } => {
        const w = { ...base.sholat_wajib };
        const s = { ...base.sholat_sunnah };
        let changed = false;
        prayersList.forEach((p) => {
          if (!!w[p] !== completed) {
            w[p] = completed;
            changed = true;
          }
        });
        if (isFri && fridaySunnah && !!s[fridaySunnah] !== completed) {
          s[fridaySunnah] = completed;
          changed = true;
        }
        return { changed, next: { sholat_wajib: w, sholat_sunnah: s } };
      };

      if (dateStr === currentDateRef.current) {
        const res = applyToObj(ibadahState);
        if (res.changed) {
          setIbadahState(res.next);
          api.saveIbadah(dateStr, res.next).catch(() => {});
        }
        return;
      }

      try {
        const remote = await api.getIbadah(dateStr);
        const def = createEmptyIbadah();
        const base: IbadahState = {
          sholat_wajib: { ...def.sholat_wajib, ...(remote.sholat_wajib || {}) },
          sholat_sunnah: { ...def.sholat_sunnah, ...(remote.sholat_sunnah || {}) },
        };
        const res = applyToObj(base);
        if (res.changed) await api.saveIbadah(dateStr, res.next);
      } catch {
        // ignore
      }
    },
    [ibadahState],
  );

  const syncCareerTargetsFromSchedule = useCallback(
    async (dateStr: string, targetIds: string[], completed: boolean) => {
      const validIds = careerRoadmap ? new Set(getCareerDailyTargets(careerRoadmap).map((t) => t.id)) : null;
      const effectiveIds = validIds ? targetIds.filter((tid) => validIds.has(tid)) : targetIds;
      if (!effectiveIds.length) return;

      const toPersist: string[] = [];
      if (careerRoadmap) {
        const cur = Array.isArray(careerRoadmap.daily_logs?.[dateStr]) ? careerRoadmap.daily_logs[dateStr] : [];
        let nextList = [...cur];
        effectiveIds.forEach((tid) => {
          if (nextList.includes(tid) !== completed) {
            nextList = applyDailyListState(nextList, tid, completed);
            toPersist.push(tid);
          }
        });
        if (!toPersist.length) return;
        const nextLogs = { ...(careerRoadmap.daily_logs || {}) };
        if (nextList.length) nextLogs[dateStr] = nextList;
        else delete nextLogs[dateStr];
        setCareerRoadmap({ ...careerRoadmap, daily_logs: nextLogs });
      } else {
        toPersist.push(...effectiveIds);
      }

      for (const tid of toPersist) {
        const seq = ++careerDailySeqRef.current;
        try {
          const res = await api.toggleCareerDailyTarget(tid, dateStr, completed);
          if (seq === careerDailySeqRef.current && res?.data) {
            setCareerRoadmap((prev) => normalizeCareerMergedNotes(res.data, prev, careerNotesDirtyRef.current));
          }
        } catch {
          // ignore
        }
      }
    },
    [careerRoadmap],
  );

  const toggleScheduleBlock = useCallback(
    async (blockId: string, dateStr: string) => {
      if (!schedule) return;
      const cur = Array.isArray(schedule.completions?.[dateStr]) ? schedule.completions[dateStr] : [];
      const willComplete = !cur.includes(blockId);
      const nextComp = { ...(schedule.completions || {}) };
      const nextList = applyDailyListState(cur, blockId, willComplete);
      if (nextList.length) nextComp[dateStr] = nextList;
      else delete nextComp[dateStr];

      setSchedule({ ...schedule, completions: nextComp });
      playHapticSound(willComplete ? 'check' : 'uncheck');

      const syncMeta = SCH_SYNC_LINKS[blockId];
      if (syncMeta) {
        if (syncMeta.type === 'ibadah' && syncMeta.prayers) {
          void syncIbadahFromSchedule(dateStr, syncMeta.prayers, syncMeta.fridaySunnah, willComplete);
        } else if (syncMeta.type === 'career' && syncMeta.targets) {
          void syncCareerTargetsFromSchedule(dateStr, syncMeta.targets, willComplete);
        }
      }

      const seq = ++scheduleSeqRef.current;
      try {
        const res = await api.toggleScheduleCompletion(blockId, dateStr, willComplete);
        if (seq === scheduleSeqRef.current && res?.data) {
          setSchedule((prev) => normalizeScheduleMergedNotes(res.data, prev, scheduleNotesDirtyRef.current));
        }
      } catch {
        void loadSchedule();
      }
    },
    [loadSchedule, schedule, syncCareerTargetsFromSchedule, syncIbadahFromSchedule],
  );

  const upsertScheduleBlock = useCallback(
    async (block: Partial<ScheduleBlock>): Promise<ScheduleData | null> => {
      const res = await api.upsertScheduleBlock(block);
      if (res?.data) {
        setSchedule((prev) => normalizeScheduleMergedNotes(res.data, prev, scheduleNotesDirtyRef.current));
      }
      playHapticSound('check');
      showToast(block.id ? '✓ Jadwal diperbarui!' : '✓ Blok jadwal baru ditambahkan!');
      return res?.data || null;
    },
    [showToast],
  );

  const deleteScheduleBlock = useCallback(
    async (blockId: string): Promise<boolean> => {
      const target = schedule?.blocks.find((b) => b.id === blockId);
      if (!target || !window.confirm(`Hapus jadwal "${target.title}"?`)) return false;
      try {
        const res = await api.deleteScheduleBlock(blockId);
        if (res?.data) {
          setSchedule((prev) => normalizeScheduleMergedNotes(res.data, prev, scheduleNotesDirtyRef.current));
        }
        showToast(`🗑️ Jadwal "${target.title}" dihapus`);
        return true;
      } catch {
        showToast('Gagal menghapus jadwal.');
        return false;
      }
    },
    [schedule, showToast],
  );

  const saveScheduleNotesImmediate = useCallback(async (notes: string) => {
    const res = await api.saveScheduleNotes(notes);
    if (res?.data) {
      setSchedule((prev) => normalizeScheduleMergedNotes(res.data, prev, scheduleNotesDirtyRef.current));
    }
  }, []);

  // View switching
  const switchView = useCallback(
    (viewName: ViewName, params: SwitchViewParams = {}) => {
      if (currentView === 'journal') {
        journalFlushRef.current?.();
      }

      const nextDate = params.date || (viewName === 'journal' ? currentDateRef.current : formatTodaySafeDate());
      setCurrentDate(nextDate);
      setCurrentView(viewName);
      setRightDrawerOpen(false);
      setMobileSidebarOpen(false);

      if (viewName === 'health' && params.tab) {
        if ((['roadmap', 'immunity', 'circadian', 'pmo'] as const).includes(params.tab as HealthTab)) {
          setHealthTab(params.tab as HealthTab);
        }
      }
      if (viewName === 'prayers' && params.sholatKey) {
        setActivePrayerKey(params.sholatKey);
      }
      if (viewName === 'bank') {
        setTasksSubTab(params.tab === 'archive' ? 'archive' : 'active');
      }
      if (viewName === 'comics' && params.tab === 'bt') {
        setComicTab('bt');
      }

      void loadIbadah(nextDate);
      if (viewName === 'dashboard') {
        void loadJournalArchive();
        void loadSchedule();
        void loadTasks();
        void loadCareerRoadmap();
        void loadHealthRoadmap();
        void loadPmoTracker();
        void loadSelfCompass();
      } else if (viewName === 'compass') {
        void loadSelfCompass();
        void loadJournalArchive();
        void loadSchedule();
        void loadCareerRoadmap();
        void loadPmoTracker();
        if (params.tab && (['manual', 'systems', 'hd', 'shadow'] as const).includes(params.tab as CompassTab)) {
          setCompassTab(params.tab as CompassTab);
        }
      } else if (viewName === 'bank') {
        void loadTasks();
      } else if (viewName === 'comics') {
        void loadComics();
        if (params.tab === 'bt' || comicTab === 'bt') void loadComicBt(getTodayDate());
      } else if (viewName === 'prayers') {
        if (Object.keys(prayers).length === 0) void loadPrayers();
      } else if (viewName === 'wishlist') {
        void loadWishlist();
      } else if (viewName === 'health') {
        void loadHealthRoadmap();
        void loadPmoTracker();
      } else if (viewName === 'career') {
        void loadCareerRoadmap();
      } else if (viewName === 'schedule') {
        void loadSchedule();
      }
    },
    [
      comicTab,
      currentView,
      loadCareerRoadmap,
      loadComicBt,
      loadComics,
      loadHealthRoadmap,
      loadIbadah,
      loadJournalArchive,
      loadPmoTracker,
      loadPrayers,
      loadSchedule,
      loadSelfCompass,
      loadTasks,
      loadWishlist,
      prayers,
    ],
  );

  const triggerOpenJournalSearch = useCallback(() => {
    if (currentView !== 'journal') {
      switchView('journal');
    }
    setOpenJournalSearchRequest((n) => n + 1);
  }, [currentView, switchView]);

  // Initial bootstrap + Weather TTL + Midnight WIB refresh
  const lastDaySeenRef = useRef(getTodayDate());
  useEffect(() => {
    void loadJournalArchive();
    void loadPrayers();
    void loadPartnerVision();
    void loadSelfCompass();
    void loadTasks();
    void loadWishlist();
    void loadComics();
    void loadComicBt();
    void loadHealthRoadmap();
    void loadCareerRoadmap();
    void loadSchedule();
    void loadIbadah(getTodayDate());
    void loadPmoTracker();

    const cached = readCachedLocationRaw();
    if (cached) {
      const ttl = cached.source === 'GPS' ? LOCATION_CACHE_TTL_MS : 5 * 60 * 1000;
      if (cached.source === 'Manual' || Date.now() - (cached.updatedAt || 0) < ttl) {
        void fetchWeatherCoords(cached.lat, cached.lon, cached.cityName);
      } else {
        void loadPrayerTimes(cached.lat, cached.lon, cached.cityName);
        void detectAndUpdateLocation(true);
      }
    } else {
      void loadPrayerTimes(-6.4025, 106.7942, 'Depok');
      void detectAndUpdateLocation(true);
    }

    const dayTick = window.setInterval(() => {
      const nowDay = getTodayDate();
      if (nowDay !== lastDaySeenRef.current) {
        lastDaySeenRef.current = nowDay;
        setComicBt({ date: nowDay, items: [] });
        void loadComicBt(nowDay);
        void loadTasks();
        void loadSchedule();
        void loadCareerRoadmap();
        void loadIbadah(nowDay);
        void loadPrayerTimes();
      }
    }, 5000);
    return () => window.clearInterval(dayTick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Optional live adzan-time reminder check when user turns on pengingat
  useEffect(() => {
    if (!prayerReminderEnabled || !prayerTimes?.timings) return;
    const checkAdzan = () => {
      const nowDt = new Date();
      const todayIso = getTodayDate();
      if (prayerTimes.date !== todayIso) return;
      const nowHHMM = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
      const isFri = nowDt.getDay() === 5;
      const wajibEntries: Array<[string, string, string]> = [
        ['subuh', 'Subuh', prayerTimes.timings.subuh],
        ['dzuhur', isFri ? 'Jumat / Dzuhur' : 'Dzuhur', prayerTimes.timings.dzuhur],
        ['ashar', 'Ashar', prayerTimes.timings.ashar],
        ['maghrib', 'Maghrib', prayerTimes.timings.maghrib],
        ['isya', 'Isya', prayerTimes.timings.isya],
      ];
      for (const [k, label, hhmm] of wajibEntries) {
        if (hhmm === nowHHMM) {
          const mark = `${todayIso}_${k}`;
          if (lastNotifiedPrayerRef.current !== mark) {
            lastNotifiedPrayerRef.current = mark;
            playHapticSound('unlock');
            showToast(`🕌 Waktu Sholat ${label} (${hhmm}) telah masuk!`);
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification(`Waktu Sholat ${label} (${hhmm})`, {
                  body: prayerTimes.city ? `Wilayah ${prayerTimes.city}` : 'Mari tunaikan sholat tepat waktu.',
                });
              } catch {
                // ignore notification restrictions
              }
            }
          }
        }
      }
    };
    checkAdzan();
    const tmr = window.setInterval(checkAdzan, 10000);
    return () => window.clearInterval(tmr);
  }, [prayerReminderEnabled, prayerTimes, showToast]);

  // Global keyboard shortcuts (Cmd/Ctrl+S, Cmd/Ctrl+K, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (currentView === 'journal') {
          journalFlushRef.current?.();
          showToast('✓ Catatan berhasil disimpan!');
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        triggerOpenJournalSearch();
        return;
      }
      if (e.key === 'Escape') {
        if (modal.type !== 'none') {
          setModal({ type: 'none' });
          return;
        }
        if (mobileSidebarOpen) {
          setMobileSidebarOpen(false);
          return;
        }
        if (rightDrawerOpen) {
          setRightDrawerOpen(false);
          return;
        }
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)
        ) {
          activeEl.blur();
          return;
        }
        if (currentView !== 'dashboard' && currentView !== 'journal') {
          switchView('dashboard');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentView, isLocked, mobileSidebarOpen, modal.type, rightDrawerOpen, showToast, switchView, triggerOpenJournalSearch]);

  const weatherParts = useMemo(() => {
    const idx = liveWeatherString.indexOf('•');
    if (idx === -1) return { locationNameOnly: '', weatherSummaryOnly: liveWeatherString };
    return {
      locationNameOnly: liveWeatherString.slice(0, idx).trim(),
      weatherSummaryOnly: liveWeatherString.slice(idx + 1).trim(),
    };
  }, [liveWeatherString]);

  const value: AppContextValue = {
    theme,
    toggleTheme,
    isLocked,
    lockApp,
    unlockApp,
    currentView,
    currentDate,
    switchView,
    healthTab,
    setHealthTab,
    comicTab,
    setComicTab,
    scheduleTab,
    setScheduleTab,
    tasksSubTab,
    setTasksSubTab,
    compassTab,
    setCompassTab,
    activePrayerKey,
    setActivePrayerKey,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    rightDrawerOpen,
    setRightDrawerOpen,
    modal,
    setModal,
    syncStatus,
    setSyncStatus,
    toast,
    showToast,
    registerJournalFlush,
    registerAffirmationInserter,
    triggerInsertPartnerAffirmation,
    openJournalSearchRequest,
    triggerOpenJournalSearch,
    liveWeatherString,
    weatherSummaryOnly: weatherParts.weatherSummaryOnly,
    locationNameOnly: weatherParts.locationNameOnly,
    isDetectingLocation,
    cachedLocation,
    lastDetectedIpLocation,
    openLocationModal,
    forceGpsLocationRefresh,
    useIpNetworkLocation,
    selectManualLocation,
    prayerTimes,
    prayerReminderEnabled,
    togglePrayerReminder,
    loadPrayerTimes,
    journalArchive,
    loadJournalArchive,
    ibadahState,
    loadIbadah,
    toggleIbadah,
    tasks,
    tasksLoaded,
    addTask,
    updateTask,
    toggleTask,
    deleteTask,
    restoreBankTask,
    deleteBankTaskPermanent,
    clearBankTasks,
    wishlist,
    wishlistLoaded,
    addWishlistItem,
    toggleWishlistAcquired,
    deleteWishlistItem,
    updateWishlistPhoto,
    prayers,
    saveCustomPrayer,
    partnerVision,
    loadPartnerVision,
    savePartnerVisionData,
    healthRoadmap,
    loadHealthRoadmap,
    toggleHealthActionItem,
    updateHealthWeight,
    pmoData,
    loadPmoTracker,
    comics,
    loadComics,
    saveComicItem,
    changeComicChapter,
    setComicChapter,
    deleteComicItem,
    comicBt,
    loadComicBt,
    addComicBt,
    deleteComicBt,
    clearAllComicBt,
    careerRoadmap,
    careerNotesDirtyRef,
    loadCareerRoadmap,
    saveCareerRoadmapData,
    toggleCareerDailyTarget,
    upsertCareerBranch,
    deleteCareerBranch,
    selectCareerBranch,
    upsertCareerDailyTarget,
    deleteCareerDailyTarget,
    schedule,
    scheduleNotesDirtyRef,
    loadSchedule,
    toggleScheduleBlock,
    upsertScheduleBlock,
    deleteScheduleBlock,
    saveScheduleNotesImmediate,
    selfCompass,
    loadSelfCompass,
    saveSelfCompassData,
    setCompassMode,
    addSacralCheck,
    deleteSacralCheck,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export { getYesterdayDate };
