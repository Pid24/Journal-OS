import type { IbadahState, PmoData } from '../types/models';

export const LOCATION_CACHE_TTL_MS = 10 * 60 * 1000;

export const MOOD_LABELS: Record<number, string> = {
  1: '1/5 — Berat & Lelah',
  2: '2/5 — Kurang Baik',
  3: '3/5 — Biasa Saja',
  4: '4/5 — Baik & Tenang',
  5: '5/5 — Luar Biasa!',
};

export const SHOLAT_ORDER = [
  'subuh',
  'dzuhur',
  'ashar',
  'maghrib',
  'isya',
  'dhuha',
  'tahajud',
  'taubat',
  'hajat',
  'jumat',
];

export const WAJIB_PRAYERS = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const;
export const SUNNAH_PRAYERS = ['tahajud', 'dhuha', 'taubat', 'hajat'] as const;

export function createEmptyIbadah(): IbadahState {
  return {
    sholat_wajib: { subuh: false, dzuhur: false, ashar: false, maghrib: false, isya: false },
    sholat_sunnah: { tahajud: false, taubat: false, hajat: false, dhuha: false, jumat: false },
  };
}

export const COMIC_STATUS_LABELS: Record<string, string> = {
  reading: '📖 Sedang Dibaca',
  hiatus: '⏸️ Hiatus',
  completed: '✅ Tamat',
  planned: '📌 Rencana Baca',
};

export const PMO_DEFAULT_CLEAN_SINCE = '2026-11-21T09:30:00+07:00';

export function createDefaultPmoData(): PmoData {
  const cached = typeof localStorage !== 'undefined' ? localStorage.getItem('pmo_clean_since') : null;
  const cleanSince = cached || PMO_DEFAULT_CLEAN_SINCE;
  return {
    clean_since: cleanSince,
    current_streak_hours: 0,
    longest_streak_hours: 0,
    total_relapses: 1,
    relapses: [
      {
        id: 'pmo_init_20261121',
        relapse_at: cleanSince,
        trigger: 'Dorongan pagi / rutinitas rentan',
        mood_before: 'Gelisah / Kelelahan',
        notes:
          'Relapse awal pencatatan sistem Journal OS No-PMO Tracker. Titik balik untuk bangkit, evaluasi pemicu, dan pulih total secara permanen.',
        streak_before_hours: 0,
      },
    ],
  };
}

export const PMO_MILESTONES = [
  { hours: 24, name: '24 Jam (Reset Dopamin Awal)', desc: 'Reseptor dopamin mulai beristirahat dari stimulasi supranormal. Detoks awal dimulai.', badge: 'Hari ke-1' },
  { hours: 72, name: '3 Hari (Lewati Chaser Effect)', desc: 'Puncak sakau dan dorongan kompulsif terberat terlewati. Kemenangan pertama yang sangat krusial.', badge: 'Hari ke-3' },
  { hours: 168, name: '7 Hari (Lonjakan Testosteron & Energi)', desc: 'Kadar testosteron alami tubuh memuncak. Energi fisik dan motivasi bangkit signifikan.', badge: 'Hari ke-7' },
  { hours: 336, name: '14 Hari (Fokus & Bebas Brain Fog)', desc: 'Prefrontal cortex kembali mengendalikan impuls. Daya tangkap belajar CPNS jauh lebih tajam.', badge: 'Minggu ke-2' },
  { hours: 720, name: '30 Hari (Re-wiring Sirkuit Reward)', desc: 'Jalur neural baru terbentuk. Kesenangan alami hidup (makanan, sholat, interaksi) kembali peka.', badge: 'Bulan ke-1' },
  { hours: 1440, name: '60 Hari (Stabilitas Emosi & Ketenangan)', desc: 'Kecemasan sosial mereda, rasa bersalah hilang, pandangan terhadap wanita menjadi mulia & sehat.', badge: 'Bulan ke-2' },
  { hours: 2160, name: '90 Hari (Full Brain Reboot)', desc: 'Pemulihan plastisitas otak tuntas. Selamat, kamu telah merestart sirkuit hidupmu secara utuh!', badge: 'Bulan ke-3' },
];

export interface SyncLinkMeta {
  type: 'ibadah' | 'career';
  label: string;
  prayers?: string[];
  fridaySunnah?: string;
  targets?: string[];
}

export const SCH_SYNC_LINKS: Record<string, SyncLinkMeta> = {
  sch_subuh: { type: 'ibadah', prayers: ['subuh'], label: 'Ibadah Subuh' },
  sch_dzuhur: { type: 'ibadah', prayers: ['dzuhur'], fridaySunnah: 'jumat', label: 'Ibadah Dzuhur' },
  sch_dzuhur_senin: { type: 'ibadah', prayers: ['dzuhur'], label: 'Ibadah Dzuhur' },
  sch_dzuhur_sabtu: { type: 'ibadah', prayers: ['dzuhur'], label: 'Ibadah Dzuhur' },
  sch_ashar: { type: 'ibadah', prayers: ['ashar'], label: 'Ibadah Ashar' },
  sch_maghrib: { type: 'ibadah', prayers: ['maghrib'], label: 'Ibadah Maghrib' },
  sch_isya: { type: 'ibadah', prayers: ['isya'], label: 'Ibadah Isya' },
  sch_cpns_pagi: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_cpns_siang: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_cpns_siang_senin: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_qa_coding: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_tryout_minggu: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_qa_coding_sabtu: { type: 'career', targets: ['dt_qa'], label: 'Target Plan B' },
  sch_planb_minggu: { type: 'career', targets: ['dt_qa'], label: 'Target Plan B' },
};

export const SCH_CATEGORY_META: Record<string, { label: string; cls: string }> = {
  ibadah: { label: 'Ibadah', cls: 'sch-cat-ibadah' },
  karier: { label: 'Karier', cls: 'sch-cat-karier' },
  kesehatan: { label: 'Kesehatan', cls: 'sch-cat-kesehatan' },
  agenda: { label: 'Agenda', cls: 'sch-cat-agenda' },
  santai: { label: 'Santai', cls: 'sch-cat-santai' },
  pribadi: { label: 'Pribadi', cls: 'sch-cat-pribadi' },
};

export interface PresetCity {
  name: string;
  lat: number;
  lon: number;
  tag?: string;
}

export const INDONESIA_PRESET_CITIES: PresetCity[] = [
  { name: 'Jakarta Timur', lat: -6.225, lon: 106.9004, tag: 'Jakarta' },
  { name: 'Jakarta Selatan', lat: -6.2615, lon: 106.8106, tag: 'Jakarta' },
  { name: 'Jakarta Pusat', lat: -6.1805, lon: 106.8284, tag: 'Jakarta' },
  { name: 'Jakarta Barat', lat: -6.1683, lon: 106.7589, tag: 'Jakarta' },
  { name: 'Jakarta Utara', lat: -6.1384, lon: 106.864, tag: 'Jakarta' },
  { name: 'Jakarta', lat: -6.2088, lon: 106.8456, tag: 'Jakarta' },
  { name: 'Rawamangun', lat: -6.195, lon: 106.8833, tag: 'Jakarta Timur' },
  { name: 'Duren Sawit', lat: -6.2333, lon: 106.9167, tag: 'Jakarta Timur' },
  { name: 'Cakung', lat: -6.1833, lon: 106.95, tag: 'Jakarta Timur' },
  { name: 'Jatinegara', lat: -6.2167, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Pasar Rebo', lat: -6.3167, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Ciracas', lat: -6.3333, lon: 106.8833, tag: 'Jakarta Timur' },
  { name: 'Cibubur', lat: -6.3667, lon: 106.9, tag: 'Jakarta Timur' },
  { name: 'Matraman', lat: -6.2, lon: 106.8583, tag: 'Jakarta Timur' },
  { name: 'Pulo Gadung', lat: -6.1917, lon: 106.9, tag: 'Jakarta Timur' },
  { name: 'Kramat Jati', lat: -6.2667, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Cipayung', lat: -6.3167, lon: 106.9, tag: 'Jakarta Timur' },
  { name: 'Kebayoran Baru', lat: -6.2417, lon: 106.7972, tag: 'Jakarta Selatan' },
  { name: 'Tebet', lat: -6.2333, lon: 106.85, tag: 'Jakarta Selatan' },
  { name: 'Cilandak', lat: -6.2917, lon: 106.8, tag: 'Jakarta Selatan' },
  { name: 'Kelapa Gading', lat: -6.155, lon: 106.908, tag: 'Jakarta Utara' },
  { name: 'PIK', lat: -6.111, lon: 106.74, tag: 'Jakarta Utara' },
  { name: 'Bekasi', lat: -6.2383, lon: 106.9756, tag: 'Bodetabek' },
  { name: 'Depok', lat: -6.4025, lon: 106.7942, tag: 'Bodetabek' },
  { name: 'Bogor', lat: -6.5971, lon: 106.806, tag: 'Bodetabek' },
  { name: 'Tangerang', lat: -6.1783, lon: 106.6319, tag: 'Bodetabek' },
  { name: 'Tangerang Selatan', lat: -6.2888, lon: 106.7179, tag: 'Bodetabek' },
  { name: 'Bandung', lat: -6.9175, lon: 107.6191 },
  { name: 'Cimahi', lat: -6.8722, lon: 107.5422 },
  { name: 'Cirebon', lat: -6.732, lon: 108.5523 },
  { name: 'Semarang', lat: -6.9667, lon: 110.4167 },
  { name: 'Yogyakarta', lat: -7.7956, lon: 110.3695 },
  { name: 'Solo', lat: -7.5755, lon: 110.8243 },
  { name: 'Surabaya', lat: -7.2575, lon: 112.7521 },
  { name: 'Malang', lat: -7.9666, lon: 112.6326 },
  { name: 'Bali', lat: -8.4095, lon: 115.1889 },
  { name: 'Denpasar', lat: -8.6705, lon: 115.2126 },
  { name: 'Medan', lat: 3.5952, lon: 98.6722 },
  { name: 'Palembang', lat: -2.9761, lon: 104.7754 },
  { name: 'Lampung', lat: -5.45, lon: 105.2667 },
  { name: 'Makassar', lat: -5.1477, lon: 119.4327 },
  { name: 'Balikpapan', lat: -1.2379, lon: 116.8289 },
  { name: 'Samarinda', lat: -0.5022, lon: 117.1536 },
  { name: 'Banjarmasin', lat: -3.3194, lon: 114.5908 },
  { name: 'Pontianak', lat: -0.0263, lon: 109.3425 },
  { name: 'Manado', lat: 1.4748, lon: 124.8428 },
];

export function formatIndonesianAdminName(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = String(raw)
    .trim()
    .replace(/^(Kota\s+Administrasi|Kota\s+Adm\.|Daerah\s+Khusus\s+Ibukota|Provinsi|Kota|Kabupaten|Kab\.|Kecamatan|Kec\.|Kelurahan)\s+/i, '')
    .replace(/\s+(City|Regency|Subdistrict|District)$/i, '')
    .trim();

  const enMap: Record<string, string> = {
    'east jakarta': 'Jakarta Timur',
    'south jakarta': 'Jakarta Selatan',
    'west jakarta': 'Jakarta Barat',
    'north jakarta': 'Jakarta Utara',
    'central jakarta': 'Jakarta Pusat',
    'special capital region of jakarta': 'Jakarta',
    'south tangerang': 'Tangerang Selatan',
  };
  return enMap[cleaned.toLowerCase()] || cleaned;
}

export function findNearestPresetCity(lat: number, lon: number): string {
  let nearest: PresetCity | null = null;
  let minDist = Infinity;
  for (const c of INDONESIA_PRESET_CITIES) {
    const dLat = c.lat - lat;
    const dLon = c.lon - lon;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < minDist) {
      minDist = distSq;
      nearest = c;
    }
  }
  if (nearest && Math.sqrt(minDist) < 0.6) {
    return nearest.name;
  }
  return 'Indonesia';
}

export const PARTNER_AFFIRMATION_PRESETS: string[] = [
  'Alhamdulillah, aku semakin tenang, jujur, dan siap dipertemukan dengan pasangan yang tepat serta menerima diriku seutuhnya.',
  'Alhamdulillah hari ini aku lebih damai membenahi diri; urusan jodoh kuserahkan di waktu terbaik Allah.',
  'Bersyukur diberi hati yang semakin lapang dan berani berjalan dengan kepala tegak menuju masa depan yang lebih baik.',
];

export function createDefaultPartnerVision() {
  return {
    affirmation: PARTNER_AFFIRMATION_PRESETS[0],
    core_values:
      '• Menjaga ibadah & punya niat bertumbuh bersama\n• Jujur, dewasa secara emosional, komunikasi tenang saat ada masalah\n• Punya empati & menghargai keluarga',
    daily_fit:
      '• Nyambung diajak ngobrol santai hingga serius\n• Saling dukung tujuan karier, kesehatan, dan hidup sederhana yang berkah\n• Suka suasana rumah yang hangat',
    physical_pref:
      '• Rapi, bersih, menjaga kesehatan diri\n• Pembawaan lembut dan menenangkan saat dilihat',
    self_readiness:
      '• Jaga sholat 5 waktu, bebas PMO, sehat secara medis (cauter & imun)\n• Terbuka soal masa lalu di momen serius dengan kepala tegak & bertanggung jawab',
    updated_at: '',
  };
}
