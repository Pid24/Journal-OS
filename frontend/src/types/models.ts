export type ViewName =
  | 'dashboard'
  | 'analytics'
  | 'compass'
  | 'journal'
  | 'schedule'
  | 'comics'
  | 'career'
  | 'health'
  | 'prayers'
  | 'wishlist'
  | 'bank';

export type AnalyticsRange = '7d' | '30d' | '90d' | 'all';

export type HealthTab = 'roadmap' | 'immunity' | 'circadian' | 'pmo';
export type ComicTab = 'list' | 'bt';
export type ScheduleTab = 'monthly' | 'weekly';
export type TasksSubTab = 'active' | 'archive';
export type CompassTab = 'manual' | 'systems' | 'hd' | 'shadow';
export type CompassModeId = 'flow' | 'paralysis' | 'impulsive' | 'emotional_wall' | 'safe_vs_free';
export type SacralResponse = 'gas' | 'berat';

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

export type TaskType = 'daily' | 'weekly' | 'once';
export type TaskFilterMode = 'all' | TaskType;

export interface TaskItem {
  id: string;
  text: string;
  task_type: TaskType;
  completed: boolean;
  completed_at: string | null;
  last_completed_period?: string;
  created_at: string;
  priority?: string;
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

export interface AnalyticsSummary {
  range: AnalyticsRange;
  range_days: number;
  tracked_days: number;
  active_days: number;
  first_tracked_date: string | null;
  avg_consistency: number;
  avg_mood: number | null;
  mood_days: number;
  journal_count: number;
  total_words: number;
  wajib_completion_pct: number;
  ibadah_days: number;
  total_sunnah: number;
  schedule_completion_pct: number;
  career_completion_pct: number;
  current_pmo_streak_hours: number;
  longest_pmo_streak_hours: number;
  current_pmo_streak_days: number;
  longest_pmo_streak_days: number;
  relapses_in_range: number;
}

export interface AnalyticsDailyPoint {
  date: string;
  consistency_score: number;
  mood: number;
  wajib_done: number;
  sunnah_done: number;
  schedule_pct: number;
  career_pct: number;
  word_count: number;
  has_journal: boolean;
  has_activity: boolean;
  pmo_relapses: number;
}

export interface AnalyticsHeatmapDay {
  date: string;
  weekday_idx: number;
  score: number;
  level: number;
  has_journal: boolean;
  mood: number;
  wajib_done: number;
  sunnah_done: number;
  schedule_done: number;
  schedule_total: number;
  career_done: number;
  career_total: number;
  pmo_relapses: number;
}

export interface AnalyticsComparisonGroup {
  label: string;
  avg: number | null;
  count: number;
}

export interface AnalyticsHabitImpact {
  id: string;
  title: string;
  subtitle: string;
  unit: string;
  group_a: AnalyticsComparisonGroup;
  group_b: AnalyticsComparisonGroup;
  diff: number | null;
  pearson_r: number | null;
  ready: boolean;
}

export interface AnalyticsWeekdayStat {
  weekday_idx: number;
  name: string;
  short: string;
  days: number;
  avg_consistency: number;
  avg_mood: number | null;
  avg_wajib: number | null;
}

export interface AnalyticsMoodDistItem {
  rating: number;
  count: number;
}

export interface AnalyticsTagStat {
  tag: string;
  count: number;
  avg_mood: number | null;
}

export interface AnalyticsPmoWindow {
  key: string;
  label: string;
  count: number;
  pct: number;
}

export interface AnalyticsLabelCount {
  label: string;
  count: number;
}

export interface AnalyticsPmoPatterns {
  total_relapses: number;
  current_streak_hours: number;
  longest_streak_hours: number;
  avg_streak_before_relapse_hours: number;
  peak_window: AnalyticsPmoWindow | null;
  time_windows: AnalyticsPmoWindow[];
  top_triggers: AnalyticsLabelCount[];
  top_moods_before: AnalyticsLabelCount[];
}

export interface AnalyticsPillarsSnapshot {
  tasks: {
    total: number;
    done: number;
    active: number;
    p0_active?: number;
    daily_total?: number;
    daily_done?: number;
    weekly_total?: number;
    weekly_done?: number;
    once_active?: number;
    once_done?: number;
  };
  health: {
    starting_weight: number;
    current_weight: number;
    target_weight: number;
    items_done: number;
    items_total: number;
  };
  comics: {
    total: number;
    reading: number;
    completed: number;
    hiatus: number;
    planned: number;
    total_chapters: number;
  };
  wishlist: { total: number; acquired: number; pending: number };
  career: { active_branch: string; daily_targets_count: number; logged_days: number };
}

export interface AnalyticsInsight {
  tone: 'positive' | 'warning' | 'info' | 'neutral' | string;
  icon: string;
  title: string;
  text: string;
}

export interface AnalyticsResponse {
  range: AnalyticsRange;
  generated_at: string;
  summary: AnalyticsSummary;
  daily_series: AnalyticsDailyPoint[];
  heatmap: {
    weeks: number;
    start_date: string;
    end_date: string;
    days: AnalyticsHeatmapDay[];
  };
  correlations: {
    habit_impacts: AnalyticsHabitImpact[];
    weekday_profile: AnalyticsWeekdayStat[];
    mood_distribution: AnalyticsMoodDistItem[];
    top_tags: AnalyticsTagStat[];
  };
  pmo_patterns: AnalyticsPmoPatterns;
  pillars_snapshot: AnalyticsPillarsSnapshot;
  insights: AnalyticsInsight[];
  compass_insights?: AnalyticsInsight[];
}

export interface CompassIdentity {
  full_name: string;
  birth_date: string;
  birth_time: string;
  birth_place: string;
  blood_type: string;
  hd_chart_image: string;
  core_contrast: string;
  golden_rule: string;
}

export interface CompassOperatingManual {
  decision_rule: string;
  work_style: string;
  money_channel: string;
  energy_bridge: string;
  relationship_rule: string;
  custom_notes: string;
}

export interface CompassSystemCard {
  key: string;
  icon: string;
  name: string;
  result: string;
  keywords: string;
  details: string[];
}

export interface CompassOpenCenter {
  name: string;
  trap: string;
  remedy: string;
}

export interface CompassHumanDesign {
  type: string;
  strategy: string;
  authority: string;
  signature: string;
  not_self: string;
  profile: string;
  definition: string;
  incarnation_cross: string;
  variable: string;
  defined_channels: string[];
  split_note: string;
  open_centers: CompassOpenCenter[];
}

export interface CompassBaziPillar {
  pillar: string;
  stem: string;
  branch: string;
  role: string;
}

export interface CompassShadowProtocol {
  id: CompassModeId | string;
  icon: string;
  title: string;
  sources: string;
  symptom: string;
  steps: string[];
  action_view: ViewName;
  action_label: string;
}

export interface SacralCheckItem {
  id: string;
  question: string;
  response: SacralResponse;
  note: string;
  created_at: string;
}

export interface SelfCompassData {
  current_mode: CompassModeId;
  updated_at: string;
  identity: CompassIdentity;
  operating_manual: CompassOperatingManual;
  systems_overview: CompassSystemCard[];
  human_design: CompassHumanDesign;
  bazi_pillars: CompassBaziPillar[];
  shadow_protocols: CompassShadowProtocol[];
  sacral_checks: SacralCheckItem[];
}

export interface PrayerTimingsMap {
  imsak: string;
  subuh: string;
  terbit: string;
  dhuha: string;
  dzuhur: string;
  ashar: string;
  maghrib: string;
  isya: string;
}

export interface PrayerTimesResponse {
  date: string;
  lat: number;
  lon: number;
  city: string;
  method: string;
  source: 'aladhan_kemenag' | 'cache' | 'offline_calc' | string;
  timezone: string;
  timings: PrayerTimingsMap;
  tomorrow_subuh: string;
  fetched_at: string;
}
