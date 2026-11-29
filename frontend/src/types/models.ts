export type ViewName =
  | 'dashboard'
  | 'journal'
  | 'schedule'
  | 'comics'
  | 'career'
  | 'health'
  | 'prayers'
  | 'wishlist'
  | 'bank';

export type HealthTab = 'roadmap' | 'immunity' | 'circadian' | 'pmo';
export type ComicTab = 'list' | 'bt';
export type ScheduleTab = 'monthly' | 'weekly';
export type TasksSubTab = 'active' | 'archive';

export interface SwitchViewParams {
  date?: string;
  tab?: string;
  sholatKey?: string;
}

export interface JournalSummary {
  date: string;
  title: string;
  snippet: string;
  mood: number;
  focus: string;
  tags: string[];
  images: string[];
}

export interface JournalEntry {
  date?: string;
  title: string;
  location: string;
  weather: string;
  word_count?: number;
  updated_at?: string;
  mood: number;
  focus: string;
  gratitude: string[];
  reflection_good: string;
  reflection_better: string;
  tags: string[];
  images: string[];
  body: string;
}

export interface OnThisDayEntry {
  date: string;
  title: string;
  snippet: string;
}

export interface EmbedPreview {
  title: string;
  description: string;
  domain: string;
  image_url: string;
  url: string;
}

export interface IbadahState {
  sholat_wajib: {
    subuh: boolean;
    dzuhur: boolean;
    ashar: boolean;
    maghrib: boolean;
    isya: boolean;
    [key: string]: boolean;
  };
  sholat_sunnah: {
    tahajud: boolean;
    taubat: boolean;
    hajat: boolean;
    dhuha: boolean;
    jumat: boolean;
    [key: string]: boolean;
  };
}

export type TaskPriority = 'P0' | 'P1' | 'P2';

export interface TaskItem {
  id: string;
  text: string;
  priority: TaskPriority;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface WishlistItem {
  id: string;
  name: string;
  category?: string;
  target_link?: string;
  cost?: string;
  image_url?: string;
  acquired: boolean;
  acquired_at?: string;
  notes?: string;
  created_at?: string;
}

export interface BacaanSunnahItem {
  section?: string;
  title: string;
  latin: string;
  arti?: string;
}

export interface DoaPenutup {
  title?: string;
  latin: string;
  arti?: string;
}

export interface PrayerGuide {
  name: string;
  icon: string;
  theme: string;
  bacaan_sunnah: BacaanSunnahItem[];
  pembuka_doa?: string;
  doa_khusus?: string;
  doa_penutup?: DoaPenutup;
}

export type PrayersMap = Record<string, PrayerGuide>;

export interface HealthActionItem {
  id: string;
  category: string;
  text: string;
  done: boolean;
}

export interface HealthPhase {
  name: string;
  status?: string;
  status_label?: string;
  period: string;
  cost_estimate: string;
  focus: string;
  notes?: string;
  action_items: HealthActionItem[];
}

export interface ImmunityPillarPoint {
  heading: string;
  desc: string;
}

export interface ImmunityPillar {
  id?: string;
  icon: string;
  title: string;
  subtitle?: string;
  points: ImmunityPillarPoint[];
}

export interface CircadianStageItem {
  heading: string;
  desc: string;
}

export interface CircadianStage {
  icon?: string;
  title: string;
  time?: string;
  badge?: string;
  items: CircadianStageItem[];
}

export interface CircadianProtocol {
  title?: string;
  intro?: string;
  golden_rule?: string;
  stages: CircadianStage[];
}

export interface HealthRoadmapData {
  starting_weight?: number;
  target_weight?: number;
  current_weight?: number;
  phases?: HealthPhase[];
  immunity_intro?: string;
  immunity_pillars?: ImmunityPillar[];
  circadian_protocol?: CircadianProtocol;
}

export interface PmoRelapseItem {
  id: string;
  relapse_at: string;
  trigger: string;
  mood_before: string;
  notes: string;
  streak_before_hours: number;
  created_at?: string;
}

export interface PmoData {
  clean_since: string;
  current_streak_hours: number;
  longest_streak_hours: number;
  total_relapses: number;
  relapses: PmoRelapseItem[];
}

export interface ComicItem {
  id: string;
  title: string;
  type: string;
  last_chapter: number;
  status: string;
  url: string;
  notes: string;
  sort_order?: number;
  updated_at?: string;
  created_at?: string;
}

export interface ComicBtItem {
  id: string;
  name: string;
  normalized_name: string;
  log_date: string;
  created_at: string;
  time?: string;
}

export interface ComicBtState {
  date: string;
  items: ComicBtItem[];
}

export interface CareerDailyTarget {
  id: string;
  title: string;
  target_note?: string;
  tag?: string;
}

export interface CareerBranch {
  id: string;
  icon?: string;
  badge?: string;
  title: string;
  subtitle?: string;
  condition?: string;
  target_muara: string;
  secondary_muara?: string;
  is_pivot?: boolean;
  steps: string[];
  pros: string[];
  cons: string[];
}

export interface CareerMuaraPath {
  id?: string;
  icon?: string;
  label: string;
  subtitle?: string;
  text: string;
}

export interface CareerVisionItem {
  key?: string;
  icon?: string;
  title: string;
  text: string;
}

export interface CareerRoadmapData {
  active_branch: string;
  eval_deadline?: string;
  daily_logs: Record<string, string[]>;
  vision_3_5: CareerVisionItem[];
  phase1: {
    title?: string;
    period?: string;
    focus?: string;
    daily_targets: CareerDailyTarget[];
  };
  branches: CareerBranch[];
  phase3: {
    title?: string;
    period?: string;
    paths: CareerMuaraPath[];
  };
  notes: string;
}

export type ScheduleWeekday = 'sen' | 'sel' | 'rab' | 'kam' | 'jum' | 'sab' | 'min';
export type ScheduleCategory = 'ibadah' | 'karier' | 'kesehatan' | 'agenda' | 'santai' | 'pribadi';

export interface ScheduleBlock {
  id: string;
  start_time: string;
  end_time: string;
  title: string;
  category: ScheduleCategory | string;
  repeat_type: 'weekly' | 'once';
  days: ScheduleWeekday[];
  date: string;
  notes?: string;
}

export interface ScheduleData {
  blocks: ScheduleBlock[];
  completions: Record<string, string[]>;
  free_time_notes: string;
}

export type LocationSource = 'GPS' | 'Jaringan' | 'Manual' | 'Default' | string;

export interface CachedLocationMeta {
  lat: number;
  lon: number;
  cityName: string;
  source: LocationSource;
  updatedAt: number;
  v: 2;
}

export interface IpDetectedLocation {
  city: string;
  lat: number;
  lon: number;
  region?: string;
  country?: string;
  source?: string;
}

export interface SearchLocationItem {
  location_name: string;
  lat: number;
  lon: number;
  display_name: string;
}

export interface PartnerVisionData {
  affirmation: string;
  core_values: string;
  daily_fit: string;
  physical_pref: string;
  self_readiness: string;
  updated_at?: string;
}
