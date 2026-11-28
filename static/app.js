// ============================================================
// JOURNAL OS — app.js
// Clean & Modern Minimalist Engine (Notion / Craft Inspired)
// Supports Dark / Light Mode & Friday Auto-Detection
// ============================================================

// ─── SECTION 1: STATE & CONFIG ───────────────────────────────

const API_BASE = ''; // relative paths
let currentDate = getTodayDate(); // YYYY-MM-DD
let currentView = 'dashboard'; // 'dashboard' | 'editor'
let saveDebounceTimer = null;
let panicMode = false;
const LOCATION_CACHE_TTL_MS = 10 * 60 * 1000; // 10 menit (auto-refresh saat pindah daerah)
let isDetectingLocation = false;
let liveWeatherString = (() => {
  const saved = localStorage.getItem('journal_user_location');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.cityName) {
        const cleanName = String(parsed.cityName).replace(/,\s*ID$/i, '').trim();
        return `${cleanName} • Memuat cuaca...`;
      }
    } catch (e) {}
  }
  return 'Memuat lokasi & cuaca...';
})();

// Guided prompt journaling state
let currentMood = 0; // 1 to 5
let currentFocus = '';
let currentGratitude = ['', '', ''];
let currentReflGood = '';
let currentReflBetter = '';
let currentTags = [];
let currentImages = [];
let allJournalEntries = [];
let currentSearchQuery = '';

let ibadahState = {
  sholat_wajib: { subuh: false, dzuhur: false, ashar: false, maghrib: false, isya: false },
  sholat_sunnah: { tahajud: false, taubat: false, hajat: false, dhuha: false, jumat: false }
};
let tasks = [];
let wishlist = [];

// ─── SECTION 2: UTILITY FUNCTIONS ────────────────────────────

function getTodayDate() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getYesterdayDate() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetDate(baseDateStr, daysOffset) {
  const d = new Date(baseDateStr + 'T12:00:00');
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateDisplay(dateStr) {
  const [year, month, day] = dateStr.split('-');
  const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return `${parseInt(day, 10)} ${monthNames[parseInt(month, 10) - 1]} ${year}`;
}

function formatFriendlyDate(dateStr) {
  const today = getTodayDate();
  const yesterday = getYesterdayDate();
  const base = formatDateDisplay(dateStr);
  if (dateStr === today) return `Hari Ini (${base})`;
  if (dateStr === yesterday) return `Kemarin (${base})`;
  return base;
}

function formatDayLabel(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const dayNames = ['MINGGU','SENIN','SELASA','RABU','KAMIS','JUMAT','SABTU'];
  const dayName = dayNames[d.getDay()];
  const dayNum = String(d.getDate()).padStart(2, '0');
  return `${dayName} // ${dayNum}`;
}

function formatTimestamp() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function generateId() {
  return Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 6);
}

function getSortedTasks(taskArr) {
  const priorityOrder = { P0: 0, P1: 1, P2: 2 };
  return [...taskArr].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    const pa = priorityOrder[a.priority] ?? 3;
    const pb = priorityOrder[b.priority] ?? 3;
    return pa - pb;
  });
}

function hijriDate(d) {
  try {
    const formatted = new Intl.DateTimeFormat('id-TN-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
    return formatted.replace('AH', 'H');
  } catch (e) {
    return '1448 H';
  }
}

function isMeaningfullyEmpty(htmlStr) {
  if (!htmlStr) return true;
  if (/<img\b|embed-card/i.test(htmlStr)) return false;
  const text = htmlStr.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length === 0;
}

function isJournalView() {
  return currentView === 'journal' || currentView === 'editor';
}

// ─── MICRO-INTERACTION AUDIO FEEDBACK (Zero-dependency Web Audio API) ──
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playHapticSound(type = 'check') {
  if (localStorage.getItem('journal_sound_fx') === 'false') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'check') {
      // Tactile Apple / Things 3 gentle completion pop (587Hz -> 880Hz)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.07); // A5
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (type === 'uncheck') {
      // Soft downward release pop (784Hz -> 523Hz)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(783.99, now); // G5
      osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.06); // C5
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'lock') {
      // Mechanical latch click
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.06);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'unlock') {
      // Gentle warm chime chord
      [523.25, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);
        gain.gain.setValueAtTime(0.04, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.18);
      });
    } else if (type === 'error') {
      // Soft double buzz for invalid PIN
      [140, 120].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.05, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.07);
      });
    }
  } catch (e) {
    // Graceful fallback if Web Audio is unsupported or blocked
  }
}

// ─── SECTION 2.5: VIEW MANAGEMENT & DATE NAVIGATION ──────────

function collectJournalPayload() {
  const titleEl = document.getElementById('journal-title-input');
  const locEl = document.getElementById('journal-location-input');
  const wxEl = document.getElementById('journal-weather-input');
  const focusEl = document.getElementById('journal-focus-input');
  const g1El = document.getElementById('gratitude-1');
  const g2El = document.getElementById('gratitude-2');
  const g3El = document.getElementById('gratitude-3');
  const bodyEl = document.getElementById('journal-body');
  const rgEl = document.getElementById('reflection-good');
  const rbEl = document.getElementById('reflection-better');

  const title = titleEl ? titleEl.value.trim() : '';
  const location = locEl ? locEl.value.trim() : '';
  const weather = wxEl ? wxEl.value.trim() : '';
  const focus = focusEl ? focusEl.value.trim() : '';
  const gratitude = [
    g1El ? g1El.value.trim() : '',
    g2El ? g2El.value.trim() : '',
    g3El ? g3El.value.trim() : ''
  ];
  const body = bodyEl ? bodyEl.innerHTML : '';
  const reflection_good = rgEl ? rgEl.value.trim() : '';
  const reflection_better = rbEl ? rbEl.value.trim() : '';

  const hasText = !isMeaningfullyEmpty(body);
  const hasTitle = !!title;
  const hasFocus = !!focus;
  const hasGratitude = gratitude.some(g => !!g);
  const hasRefl = !!(reflection_good || reflection_better);
  const hasTags = currentTags.length > 0;
  const hasImages = currentImages.length > 0;
  const hasMood = currentMood > 0;

  const isBlank = !hasTitle && !hasText && !hasFocus && !hasGratitude && !hasRefl && !hasTags && !hasImages && !hasMood;

  return {
    isBlank,
    payload: {
      title,
      location,
      weather,
      mood: currentMood,
      focus,
      gratitude,
      body,
      reflection_good,
      reflection_better,
      tags: currentTags,
      images: currentImages
    }
  };
}

function saveJournalImmediately() {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  const targetDate = currentDate;
  const { isBlank, payload } = collectJournalPayload();

  if (isBlank) {
    try {
      localStorage.removeItem('journal_draft_' + targetDate);
    } catch (e) {}
  } else {
    try {
      localStorage.setItem('journal_draft_' + targetDate, JSON.stringify(payload));
    } catch (e) {}
  }

  return fetch(`${API_BASE}/api/journal/${targetDate}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      try {
        localStorage.removeItem('journal_draft_' + targetDate);
      } catch (e) {}
      loadJournalArchive();
    })
    .catch(err => console.error('saveJournalImmediately error:', err));
}

function switchView(viewName, params = {}) {
  // If leaving journal editor, save current entry to its own date first
  if (isJournalView()) {
    saveJournalImmediately();
  }

  // Close drawers on navigation so they do not cover destination view
  toggleMobileSidebar(false);
  if (typeof toggleRightSidebar === 'function' && isRightSidebarVisible) {
    toggleRightSidebar(false);
  }

  // Normalize view name
  if (viewName === 'editor') viewName = 'journal';
  currentView = viewName;

  // Reset pending prayer edit state across navigations
  if (typeof isEditingCustomPrayer !== 'undefined' && isEditingCustomPrayer && typeof toggleEditDoaKhusus === 'function') {
    toggleEditDoaKhusus(false);
  }

  // Hide all view panels
  const allViews = document.querySelectorAll('.app-view');
  allViews.forEach(v => {
    v.classList.add('hidden');
    v.style.display = 'none';
  });

  // Target view
  const targetView = document.getElementById(`view-${viewName}`);
  if (targetView) {
    targetView.classList.remove('hidden');
    targetView.style.display = 'flex';
    targetView.scrollTop = 0;
  }

  // Update active state in sidebar nav items
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.view === viewName);
  });

  const app = document.getElementById('app');

  // Handle wide view layout for spacious hubs
  if (viewName === 'schedule' || viewName === 'career' || viewName === 'health' || viewName === 'prayers' || viewName === 'wishlist' || viewName === 'bank' || viewName === 'comics') {
    if (app) app.classList.add('view-expanded');
  } else if (app) {
    app.classList.remove('view-expanded');
  }

  // View-specific initialization
  if (viewName === 'dashboard') {
    currentDate = getTodayDate();
    initHeader();
    loadIbadah(currentDate);
    loadDashboard();
  } else if (viewName === 'journal') {
    currentDate = params.date || currentDate || getTodayDate();
    updateEditorDateUI(currentDate);
    initHeader();
    loadJournal(currentDate);
    loadIbadah(currentDate);
    loadOnThisDay();
    const editorArea = document.getElementById('editor-area');
    if (editorArea) editorArea.scrollTop = 0;
  } else if (viewName === 'schedule') {
    initHeader();
    if (!scheduleData) {
      loadSchedule();
    } else {
      renderSchedulePage();
    }
  } else if (viewName === 'comics') {
    initHeader();
    loadComics();
    switchComicTab(params.tab === 'bt' ? 'bt' : activeComicTab);
  } else if (viewName === 'career') {
    initHeader();
    loadCareerRoadmap();
  } else if (viewName === 'health') {
    initHeader();
    loadHealthRoadmap();
    if (params.tab === 'immunity') {
      switchHealthTab('immunity');
    } else if (params.tab === 'circadian') {
      switchHealthTab('circadian');
    } else if (params.tab === 'pmo') {
      switchHealthTab('pmo');
    } else {
      switchHealthTab('roadmap');
    }
    if (typeof params.phaseIdx === 'number') {
      activeHealthPhaseIndex = params.phaseIdx;
    }
    renderHealthModal(activeHealthPhaseIndex);
  } else if (viewName === 'prayers') {
    initHeader();
    if (params.sholatKey && SHOLAT_ORDER.includes(params.sholatKey)) {
      activePrayerKey = params.sholatKey;
    }
    if (!prayersData || Object.keys(prayersData).length === 0) {
      loadPrayers();
    } else {
      renderPrayerModal();
    }
  } else if (viewName === 'wishlist') {
    initHeader();
    loadWishlist();
  } else if (viewName === 'bank') {
    initHeader();
    switchTasksTab(params.tab === 'archive' ? 'archive' : activeTasksSubTab);
    updateBankTaskBadge();
  }
}

function toggleMobileSidebar(forceState) {
  const sidebar = document.getElementById('left-col');
  const backdrop = document.getElementById('left-drawer-backdrop');
  if (!sidebar) return;
  const isOpen = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('mobile-open');
  sidebar.classList.toggle('mobile-open', isOpen);
  if (backdrop) backdrop.classList.toggle('hidden', !isOpen);
}

function showEditor(date) {
  switchView('journal', { date });
}

let isRightSidebarVisible = false;
function toggleRightSidebar(forceState) {
  const drawer = document.getElementById('right-col');
  const backdrop = document.getElementById('drawer-backdrop');
  if (!drawer) return;
  const isOpen = typeof forceState === 'boolean' ? forceState : !drawer.classList.contains('drawer-open');
  drawer.classList.toggle('drawer-open', isOpen);
  if (backdrop) backdrop.classList.toggle('hidden', !isOpen);
  const text = document.getElementById('panel-toggle-text');
  if (text) text.textContent = isOpen ? 'Tutup Panel' : 'Panel Harian';
  isRightSidebarVisible = isOpen;
}

function toggleJournalArchiveDrawer(forceState) {
  const drawer = document.getElementById('journal-archive-drawer');
  if (!drawer) return;
  const isOpen = typeof forceState === 'boolean' ? forceState : drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !isOpen);
}

let latestJournalDate = null;
function openLastJournalEntry() {
  if (latestJournalDate) {
    showEditor(latestJournalDate);
  } else {
    showEditor(getTodayDate());
  }
}

let currentSidebarSubTab = 'archive';
function switchSidebarSubTab(tab) {
  currentSidebarSubTab = tab;
  const subArchive = document.getElementById('sidebar-sub-archive');
  const subMemori = document.getElementById('sidebar-sub-memori');
  const btnArchive = document.getElementById('subtab-archive');
  const btnMemori = document.getElementById('subtab-memori');

  if (tab === 'archive') {
    if (subArchive) subArchive.classList.remove('hidden');
    if (subMemori) subMemori.classList.add('hidden');
    if (btnArchive) {
      btnArchive.classList.add('active');
      btnArchive.style.background = 'var(--accent-subtle, rgba(59,130,246,0.15))';
      btnArchive.style.color = 'var(--accent-primary, #60a5fa)';
    }
    if (btnMemori) {
      btnMemori.classList.remove('active');
      btnMemori.style.background = 'transparent';
      btnMemori.style.color = 'var(--text-secondary, #94a3b8)';
    }
  } else {
    if (subArchive) subArchive.classList.add('hidden');
    if (subMemori) subMemori.classList.remove('hidden');
    if (btnArchive) {
      btnArchive.classList.remove('active');
      btnArchive.style.background = 'transparent';
      btnArchive.style.color = 'var(--text-secondary, #94a3b8)';
    }
    if (btnMemori) {
      btnMemori.classList.add('active');
      btnMemori.style.background = 'var(--accent-subtle, rgba(59,130,246,0.15))';
      btnMemori.style.color = 'var(--accent-primary, #60a5fa)';
    }
    loadOnThisDay();
  }
}

function updateEditorDateUI(dateStr) {
  const edLabel = document.getElementById('editor-current-date-label');
  const edPicker = document.getElementById('editor-date-picker');
  const cardDate = document.getElementById('card-full-date-label');
  if (edLabel) edLabel.textContent = formatFriendlyDate(dateStr);
  if (edPicker) edPicker.value = dateStr;
  if (cardDate) {
    const d = new Date(dateStr + 'T12:00:00');
    const dayNames = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    cardDate.textContent = `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
  }
}

function startJournalToday() {
  showEditor(getTodayDate());
}

function openYesterdayJournal() {
  showEditor(getYesterdayDate());
}

function changeEditorDate(offsetDays) {
  const nextDate = getOffsetDate(currentDate, offsetDays);
  showEditor(nextDate);
}

function onEditorDateChange(newDateStr) {
  if (newDateStr) {
    showEditor(newDateStr);
  }
}

function navigateDay(offsetDays) {
  if (currentView !== 'journal') return;
  const targetDate = getOffsetDate(currentDate, offsetDays);
  showEditor(targetDate);
}

function onHeaderDatePillClick() {
  if (currentView !== 'journal') return;
  const picker = document.getElementById('header-date-input');
  if (picker) {
    try {
      if (typeof picker.showPicker === 'function') {
        picker.showPicker();
        return;
      }
    } catch (e) {}
    picker.focus();
  }
}

function onHeaderDateSelected(newDateStr) {
  if (newDateStr && currentView === 'journal') {
    showEditor(newDateStr);
  }
}

function loadDashboard() {
  const viewDash = document.getElementById('view-dashboard');
  if (viewDash) viewDash.scrollTop = 0;

  const today = getTodayDate();
  const d = new Date(today + 'T12:00:00');
  const hour = new Date().getHours();

  // Greeting by time of day
  let greeting = 'Selamat Malam';
  if (hour >= 4 && hour < 11) greeting = 'Selamat Pagi';
  else if (hour >= 11 && hour < 15) greeting = 'Selamat Siang';
  else if (hour >= 15 && hour < 18) greeting = 'Selamat Sore';

  const dayNames = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const dateLabel = `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;

  const greetEl = document.getElementById('dashboard-greeting');
  const dateEl = document.getElementById('dashboard-date');
  const hijriEl = document.getElementById('dashboard-hijri-dash');
  if (greetEl) greetEl.textContent = greeting;
  if (dateEl) dateEl.textContent = dateLabel;
  if (hijriEl) hijriEl.textContent = hijriDate(d);

  // Sync Quad Cards & Schedule Strip
  renderDashboardScheduleStrip();
  if (!scheduleData) loadSchedule();
  renderIbadah();
  renderDashboardTasksMini();
  renderDashboardCareerCard();
  if (!careerRoadmapData) loadCareerRoadmap();
  renderDashboardHealthCard();
  loadPmoTracker();

  // Last journal preview card
  fetch(`${API_BASE}/api/journals`)
    .then(r => r.json())
    .then(entries => {
      if (!entries || entries.length === 0) {
        latestJournalDate = null;
        const ldDate = document.getElementById('dash-last-date-card');
        const ldTitle = document.getElementById('dash-last-title');
        const ldSnippet = document.getElementById('dash-last-snippet');
        const ldTags = document.getElementById('dash-last-tags');
        const ldMood = document.getElementById('dash-last-mood-badge');
        if (ldDate) ldDate.textContent = 'Memori Terkini';
        if (ldTitle) ldTitle.textContent = 'Mulai Menulis Jurnal';
        if (ldSnippet) ldSnippet.textContent = 'Belum ada catatan jurnal. Klik tombol "Tulis Jurnal Hari Ini" untuk memulai!';
        if (ldMood) ldMood.textContent = 'Catatan';
        if (ldTags) ldTags.innerHTML = '';
        return;
      }
      const last = entries[0];
      latestJournalDate = last.date;
      const ldDate = document.getElementById('dash-last-date-card');
      const ldTitle = document.getElementById('dash-last-title');
      const ldSnippet = document.getElementById('dash-last-snippet');
      const ldTags = document.getElementById('dash-last-tags');
      const ldMood = document.getElementById('dash-last-mood-badge');
      if (ldDate) ldDate.textContent = `📅 ${formatFriendlyDate(last.date)}`;
      if (ldTitle) ldTitle.textContent = last.title || 'Catatan Tanpa Judul';
      if (ldSnippet) ldSnippet.textContent = last.snippet || '(Klik untuk membuka atau melanjutkan catatan ini)';
      if (ldMood) {
        const clampedMood = Math.max(0, Math.min(5, Math.round(last.mood || 0)));
        ldMood.textContent = clampedMood ? '★'.repeat(clampedMood) + '☆'.repeat(5 - clampedMood) : 'Catatan';
      }
      if (ldTags) {
        ldTags.innerHTML = Array.isArray(last.tags) && last.tags.length > 0
          ? last.tags.map(t => `<span class="badge" style="font-size:0.7rem;padding:2px 7px;background:var(--accent-subtle);color:var(--accent-primary);border-radius:6px;font-family:var(--font-mono);">#${escapeHTML(t)}</span>`).join('')
          : '';
      }
    })
    .catch(() => {});
}

// ─── SECTION 3: THEME TOGGLE (DARK / LIGHT) ───────────────────

function initTheme() {
  const saved = localStorage.getItem('journal_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeButton(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('journal_theme', next);
  updateThemeButton(next);
}

function updateThemeButton(theme) {
  const icon = document.getElementById('theme-icon');
  const text = document.getElementById('theme-text');
  if (icon) {
    icon.innerHTML = theme === 'dark'
      ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`
      : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
  }
  if (text) text.textContent = theme === 'dark' ? 'Light' : 'Dark';
}

// ─── SECTION 4: MODERN DIGITAL CLOCK ──────────────────────────

let clockFormat = localStorage.getItem('journal_clock_format') || '24h'; // '24h' | '12h'
let lastClockDateStr = getTodayDate();
let lastClockMinuteStr = '';

function initClock() {
  lastClockDateStr = getTodayDate();
  updateClock();
}

function updateClock() {
  const nowDateStr = getTodayDate();
  if (nowDateStr !== lastClockDateStr) {
    lastClockDateStr = nowDateStr;
    if (currentView !== 'journal') {
      currentDate = nowDateStr;
      loadIbadah(nowDateStr);
      if (currentView === 'dashboard') loadDashboard();
    }
    initHeader();
    if (typeof resetComicBtOnDayChange === 'function') {
      resetComicBtOnDayChange(nowDateStr);
    }
    if (typeof resetScheduleOnDayChange === 'function') {
      resetScheduleOnDayChange(nowDateStr);
    }
  }

  const now = new Date();
  const minKey = `${now.getHours()}:${now.getMinutes()}`;
  if (lastClockMinuteStr && minKey !== lastClockMinuteStr) {
    if (typeof renderDashboardScheduleStrip === 'function' && currentView === 'dashboard') {
      renderDashboardScheduleStrip();
    }
    if (typeof renderScheduleTimeline === 'function' && currentView === 'schedule' && scheduleSelectedDate === nowDateStr) {
      renderScheduleTimeline();
    }
  }
  lastClockMinuteStr = minKey;

  const hoursEl = document.getElementById('clock-hours');
  const minutesEl = document.getElementById('clock-minutes');
  const secondsEl = document.getElementById('clock-seconds');
  const badgeEl = document.getElementById('clock-format-badge');
  if (!hoursEl || !minutesEl || !secondsEl) return;

  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  let badgeText = 'WIB';
  if (clockFormat === '12h') {
    badgeText = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
  }

  const hoursStr = String(hours).padStart(2, '0');

  hoursEl.textContent = hoursStr;
  minutesEl.textContent = minutes;
  secondsEl.textContent = seconds;
  if (badgeEl) badgeEl.textContent = badgeText;
}

function toggleClockFormat() {
  clockFormat = clockFormat === '24h' ? '12h' : '24h';
  localStorage.setItem('journal_clock_format', clockFormat);
  updateClock();
  showToast(clockFormat === '24h' ? 'Format Jam: 24 Jam (WIB)' : 'Format Jam: 12 Jam (AM/PM)');
}

function copyCurrentTime(e) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  const now = new Date();
  const hoursStr = String(now.getHours()).padStart(2, '0');
  const minStr = String(now.getMinutes()).padStart(2, '0');
  const secStr = String(now.getSeconds()).padStart(2, '0');
  const timeStr = `${hoursStr}:${minStr}:${secStr}`;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(timeStr)
      .then(() => showToast(`✓ Jam disalin: ${timeStr}`))
      .catch(() => showToast(`Jam saat ini: ${timeStr}`));
  } else {
    showToast(`Jam saat ini: ${timeStr}`);
  }
}

// ─── SECTION 5: HEADER & WEATHER ──────────────────────────────

function initHeader() {
  const dateDisplay = document.getElementById('header-date-display');
  const dayLabel = document.getElementById('header-day-label');
  const hijri = document.getElementById('header-hijri');
  const headerDateInput = document.getElementById('header-date-input');
  const headerDateNav = document.getElementById('header-date-nav');
  const headerDatePill = document.getElementById('header-date-pill');

  const isJournal = currentView === 'journal';
  const shownDate = isJournal ? currentDate : getTodayDate();

  if (headerDateNav) headerDateNav.classList.toggle('is-static', !isJournal);
  if (headerDatePill) headerDatePill.title = isJournal ? 'Klik untuk pilih tanggal Jurnal' : 'Tanggal Hari Ini';

  if (dateDisplay) dateDisplay.textContent = formatDateDisplay(shownDate);
  if (dayLabel) dayLabel.textContent = formatDayLabel(shownDate);
  if (headerDateInput) headerDateInput.value = shownDate;
  if (hijri) {
    const d = new Date(shownDate + 'T12:00:00');
    hijri.textContent = hijriDate(d);
  }
}

const INDONESIA_PRESET_CITIES = [
  // ── DKI Jakarta: 5 Kota Administrasi (Spesifik) ──
  { name: 'Jakarta Timur', lat: -6.2250, lon: 106.9004, tag: 'Jakarta' },
  { name: 'Jakarta Selatan', lat: -6.2615, lon: 106.8106, tag: 'Jakarta' },
  { name: 'Jakarta Pusat', lat: -6.1805, lon: 106.8284, tag: 'Jakarta' },
  { name: 'Jakarta Barat', lat: -6.1683, lon: 106.7589, tag: 'Jakarta' },
  { name: 'Jakarta Utara', lat: -6.1384, lon: 106.8640, tag: 'Jakarta' },
  { name: 'Jakarta', lat: -6.2088, lon: 106.8456, tag: 'Jakarta' },

  // ── Kecamatan & Area Populer Jakarta Timur ──
  { name: 'Rawamangun', lat: -6.1950, lon: 106.8833, tag: 'Jakarta Timur' },
  { name: 'Duren Sawit', lat: -6.2333, lon: 106.9167, tag: 'Jakarta Timur' },
  { name: 'Cakung', lat: -6.1833, lon: 106.9500, tag: 'Jakarta Timur' },
  { name: 'Jatinegara', lat: -6.2167, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Pasar Rebo', lat: -6.3167, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Ciracas', lat: -6.3333, lon: 106.8833, tag: 'Jakarta Timur' },
  { name: 'Cibubur', lat: -6.3667, lon: 106.9000, tag: 'Jakarta Timur' },
  { name: 'Matraman', lat: -6.2000, lon: 106.8583, tag: 'Jakarta Timur' },
  { name: 'Pulo Gadung', lat: -6.1917, lon: 106.9000, tag: 'Jakarta Timur' },
  { name: 'Kramat Jati', lat: -6.2667, lon: 106.8667, tag: 'Jakarta Timur' },
  { name: 'Cipayung', lat: -6.3167, lon: 106.9000, tag: 'Jakarta Timur' },

  // ── Area Populer Jakarta Lainnya ──
  { name: 'Kebayoran Baru', lat: -6.2417, lon: 106.7972, tag: 'Jakarta Selatan' },
  { name: 'Tebet', lat: -6.2333, lon: 106.8500, tag: 'Jakarta Selatan' },
  { name: 'Cilandak', lat: -6.2917, lon: 106.8000, tag: 'Jakarta Selatan' },
  { name: 'Kelapa Gading', lat: -6.1550, lon: 106.9080, tag: 'Jakarta Utara' },
  { name: 'PIK', lat: -6.1110, lon: 106.7400, tag: 'Jakarta Utara' },

  // ── Bodetabek (Sekitar Jakarta) ──
  { name: 'Bekasi', lat: -6.2383, lon: 106.9756, tag: 'Bodetabek' },
  { name: 'Depok', lat: -6.4025, lon: 106.7942, tag: 'Bodetabek' },
  { name: 'Bogor', lat: -6.5971, lon: 106.8060, tag: 'Bodetabek' },
  { name: 'Tangerang', lat: -6.1783, lon: 106.6319, tag: 'Bodetabek' },
  { name: 'Tangerang Selatan', lat: -6.2888, lon: 106.7179, tag: 'Bodetabek' },

  // ── Kota Besar Lainnya ──
  { name: 'Bandung', lat: -6.9175, lon: 107.6191 },
  { name: 'Cimahi', lat: -6.8722, lon: 107.5422 },
  { name: 'Cirebon', lat: -6.7320, lon: 108.5523 },
  { name: 'Semarang', lat: -6.9667, lon: 110.4167 },
  { name: 'Yogyakarta', lat: -7.7956, lon: 110.3695 },
  { name: 'Solo', lat: -7.5755, lon: 110.8243 },
  { name: 'Surabaya', lat: -7.2575, lon: 112.7521 },
  { name: 'Malang', lat: -7.9666, lon: 112.6326 },
  { name: 'Bali', lat: -8.4095, lon: 115.1889 },
  { name: 'Denpasar', lat: -8.6705, lon: 115.2126 },
  { name: 'Medan', lat: 3.5952, lon: 98.6722 },
  { name: 'Palembang', lat: -2.9761, lon: 104.7754 },
  { name: 'Lampung', lat: -5.4500, lon: 105.2667 },
  { name: 'Makassar', lat: -5.1477, lon: 119.4327 },
  { name: 'Balikpapan', lat: -1.2379, lon: 116.8289 },
  { name: 'Samarinda', lat: -0.5022, lon: 117.1536 },
  { name: 'Banjarmasin', lat: -3.3194, lon: 114.5908 },
  { name: 'Pontianak', lat: -0.0263, lon: 109.3425 },
  { name: 'Manado', lat: 1.4748, lon: 124.8428 }
];

function formatIndonesianAdminName(raw) {
  if (!raw) return '';
  let cleaned = String(raw).trim()
    .replace(/^(Kota\s+Administrasi|Kota\s+Adm\.|Daerah\s+Khusus\s+Ibukota|Provinsi|Kota|Kabupaten|Kab\.|Kecamatan|Kec\.|Kelurahan)\s+/i, '')
    .replace(/\s+(City|Regency|Subdistrict|District)$/i, '')
    .trim();

  const enMap = {
    'east jakarta': 'Jakarta Timur',
    'south jakarta': 'Jakarta Selatan',
    'west jakarta': 'Jakarta Barat',
    'north jakarta': 'Jakarta Utara',
    'central jakarta': 'Jakarta Pusat',
    'special capital region of jakarta': 'Jakarta',
    'south tangerang': 'Tangerang Selatan'
  };
  return enMap[cleaned.toLowerCase()] || cleaned;
}

function findNearestPresetCity(lat, lon) {
  let nearest = null;
  let minDist = Infinity;

  INDONESIA_PRESET_CITIES.forEach(c => {
    const dLat = c.lat - lat;
    const dLon = c.lon - lon;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < minDist) {
      minDist = distSq;
      nearest = c;
    }
  });

  if (nearest && Math.sqrt(minDist) < 0.6) {
    return nearest.name;
  }
  return 'Indonesia';
}

// ─── LOCATION & WEATHER (DIAGNOSTIC + 1-CLICK + MANUAL OVERRIDE) ─

let lastDetectedIpLocation = null;

function _getLocationMetaRaw() {
  const saved = localStorage.getItem('journal_user_location');
  if (!saved) return null;
  try {
    const p = JSON.parse(saved);
    if (p && p.v === 2 && p.cityName && p.lat !== undefined && p.lon !== undefined) {
      return p;
    }
  } catch (e) {}
  return null;
}

/** Ambil cache lokasi jika masih valid (Manual selalu berlaku; GPS 10 menit; Jaringan 5 menit). */
function _getValidLocationCache() {
  const p = _getLocationMetaRaw();
  if (!p) return null;
  if (p.source === 'Manual') return p;
  const ttl = p.source === 'GPS' ? LOCATION_CACHE_TTL_MS : 5 * 60 * 1000;
  if (Date.now() - (p.updatedAt || 0) < ttl) {
    return p;
  }
  return null;
}

/** Atur status visual loading di header weather pill. */
function _setWeatherLoading(isLoading) {
  const pill = document.getElementById('header-weather-cell');
  const iconEl = document.getElementById('weather-icon-el');
  const weatherEl = document.getElementById('weather-display');

  if (isLoading) {
    if (pill) pill.classList.add('loading');
    if (iconEl) iconEl.textContent = '🛰️';
    if (weatherEl) weatherEl.textContent = 'Mendeteksi lokasi...';
  } else {
    if (pill) pill.classList.remove('loading');
    if (iconEl) iconEl.textContent = '📍';
  }
}

/** Resolve kecamatan + kota dari koordinat via backend proxy (/api/reverse-geocode). */
async function resolveLocationName(lat, lon) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(
      `${API_BASE}/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
      { signal: ctrl.signal }
    );
    if (res.ok) {
      const data = await res.json();
      if (data && data.location_name) {
        return data.location_name;
      }
    }
  } catch (e) {
    console.warn('Backend reverse-geocode failed:', e);
  } finally {
    clearTimeout(tid);
  }

  return findNearestPresetCity(lat, lon) || 'Bogor';
}

/** Sinkronkan lokasi & cuaca ke form jurnal hanya jika sedang di editor hari ini atau dipaksa user. */
function _syncWeatherToTodayEntry(locationName, weatherDesc, forceOverwrite = false) {
  if (currentDate !== getTodayDate()) return;
  if (!forceOverwrite && !isJournalView()) return;
  const locInput = document.getElementById('journal-location-input');
  const wxInput = document.getElementById('journal-weather-input');
  const emptyOrLegacyLoc = (val) => !val || /^(Jakarta|Jakarta Timur|Depok|Bogor),\s*ID$/i.test(val.trim());

  let changed = false;
  if (locInput && (forceOverwrite || emptyOrLegacyLoc(locInput.value))) {
    locInput.value = locationName;
    changed = true;
  }
  if (wxInput && weatherDesc && (forceOverwrite || !wxInput.value.trim())) {
    wxInput.value = weatherDesc;
    changed = true;
  }
  if (forceOverwrite && changed && isJournalView()) {
    saveJournal();
  }
}

/** Ambil data cuaca terkini dari /api/weather untuk koordinat tertentu & perbarui UI. */
function fetchWeather(lat, lon, locationName, forceEntrySync = false) {
  const weatherEl = document.getElementById('weather-display');

  if (lat === undefined || lon === undefined || !locationName) {
    const cached = _getValidLocationCache();
    if (!cached) {
      return detectAndUpdateLocation(true);
    }
    lat = cached.lat;
    lon = cached.lon;
    locationName = cached.cityName;
  }

  const displayLoc = String(locationName).replace(/,\s*ID$/i, '').trim();

  return fetch(`${API_BASE}/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      const temp = data.temp_c !== undefined ? `${data.temp_c}°C` : '-';
      const desc = data.weather_description || 'Cerah';
      const wxText = `${temp} — ${desc}`;
      liveWeatherString = `${displayLoc} • ${wxText}`;

      if (weatherEl) weatherEl.textContent = liveWeatherString;
      _syncWeatherToTodayEntry(displayLoc, wxText, forceEntrySync);
      return true;
    })
    .catch(err => {
      console.warn('Weather fetch error:', err);
      liveWeatherString = `${displayLoc} • Cuaca tidak tersedia`;
      if (weatherEl) weatherEl.textContent = liveWeatherString;
      return false;
    });
}

/** Simpan koordinat & nama wilayah ke cache, ambil cuaca terbaru, dan tampilkan notifikasi jujur. */
async function _applyLocation(lat, lon, locationName, source, silent = false, permissionDenied = false) {
  const cleanName = String(locationName || 'Indonesia').replace(/,\s*ID$/i, '').trim();
  try {
    localStorage.setItem('journal_user_location', JSON.stringify({
      lat,
      lon,
      cityName: cleanName,
      source,
      updatedAt: Date.now(),
      v: 2
    }));
  } catch (e) {}

  const weatherOk = await fetchWeather(lat, lon, cleanName, !silent);
  _renderLocationModalStatus();

  if (!silent) {
    if (!weatherOk) {
      showToast(`⚠️ Lokasi diubah ke ${cleanName}, tapi gagal memuat suhu cuaca.`);
      return;
    }
    playHapticSound('check');
    if (permissionDenied) {
      showToast(`⚠️ Izin GPS ditolak — memakai lokasi jaringan: ${liveWeatherString}`);
    } else if (source === 'Jaringan' || source === 'Default') {
      showToast(`🌐 ${liveWeatherString} (IP jaringan)`);
    } else if (source === 'Manual') {
      showToast(`📌 Lokasi disetel manual: ${liveWeatherString}`);
    } else {
      showToast(`📍 ${liveWeatherString}`);
    }
  }
}

/** Fallback: deteksi wilayah level kota via IP melalui backend proxy. */
async function _fallbackToIpDetect(silent = false, permissionDenied = false) {
  try {
    const res = await fetch(`${API_BASE}/api/detect-location`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.city) {
        lastDetectedIpLocation = data;
        const lat = data.lat ?? -6.4025;
        const lon = data.lon ?? 106.7942;
        const name = formatIndonesianAdminName(data.city) || data.city;
        await _applyLocation(lat, lon, name, 'Jaringan', silent, permissionDenied);
        return;
      }
    }
  } catch (e) {}

  await _applyLocation(-6.5971, 106.8060, 'Bogor', 'Default', silent, permissionDenied);
}

/** Deteksi lokasi via GPS browser → reverse geocode → cuaca terkini. */
async function detectAndUpdateLocation(silent = false) {
  if (isDetectingLocation) return;
  if (silent) {
    const existing = _getLocationMetaRaw();
    if (existing && existing.source === 'Manual') {
      await fetchWeather(existing.lat, existing.lon, existing.cityName, false);
      return;
    }
  }

  isDetectingLocation = true;
  if (!silent) _setWeatherLoading(true);

  try {
    if (navigator.geolocation) {
      const coords = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
          (err) => resolve({ ok: false, errorCode: err ? err.code : 0, message: err ? err.message : '' }),
          {
            enableHighAccuracy: true,
            timeout: silent ? 6000 : 10000,
            maximumAge: silent ? 60000 : 0
          }
        );
      });

      if (coords.ok) {
        if (!silent) {
          const weatherEl = document.getElementById('weather-display');
          if (weatherEl) weatherEl.textContent = 'Mengenali wilayah & cuaca...';
        }
        const locationName = await resolveLocationName(coords.lat, coords.lon);
        await _applyLocation(coords.lat, coords.lon, locationName, 'GPS', silent, false);
        return;
      }

      console.warn('Geolocation unavailable, fallback to IP:', coords.errorCode, coords.message);
      await _fallbackToIpDetect(silent, coords.errorCode === 1);
      return;
    }

    await _fallbackToIpDetect(silent, false);
  } finally {
    if (!silent) _setWeatherLoading(false);
    isDetectingLocation = false;
  }
}

function _renderLocationModalStatus() {
  const nameEl = document.getElementById('loc-status-active-name');
  const metaEl = document.getElementById('loc-status-active-meta');
  const ipBtn = document.getElementById('loc-btn-ip');
  const cached = _getLocationMetaRaw();

  if (nameEl) {
    nameEl.textContent = cached ? cached.cityName : (liveWeatherString.split('•')[0].trim() || 'Belum terdeteksi');
  }
  if (metaEl) {
    if (cached) {
      const srcLabel = cached.source === 'GPS'
        ? 'GPS Browser (CoreLocation/Wi-Fi)'
        : (cached.source === 'Jaringan' ? 'IP Jaringan ISP' : (cached.source === 'Manual' ? 'Pin Manual' : cached.source));
      const coordTxt = `${Number(cached.lat).toFixed(4)}, ${Number(cached.lon).toFixed(4)}`;
      const timeTxt = cached.updatedAt ? new Date(cached.updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
      const ipHint = lastDetectedIpLocation && lastDetectedIpLocation.city
        ? ` • Deteksi IP jaringan saat ini: ${formatIndonesianAdminName(lastDetectedIpLocation.city)}`
        : '';
      metaEl.textContent = `Sumber: ${srcLabel} • (${coordTxt}) • Update ${timeTxt}${ipHint}`;
    } else {
      metaEl.textContent = 'Belum ada cache lokasi tersimpan.';
    }
  }
  if (ipBtn && lastDetectedIpLocation && lastDetectedIpLocation.city) {
    ipBtn.textContent = `🌐 Pakai IP (${formatIndonesianAdminName(lastDetectedIpLocation.city)})`;
  }
}

function openLocationModal() {
  const modal = document.getElementById('modal-location-weather');
  if (!modal) {
    refreshLocationWeather();
    return;
  }
  _renderLocationModalStatus();
  const resEl = document.getElementById('loc-search-results');
  if (resEl) resEl.innerHTML = '';
  modal.classList.remove('hidden');

  fetch(`${API_BASE}/api/detect-location`)
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      if (data && data.city) {
        lastDetectedIpLocation = data;
        _renderLocationModalStatus();
      }
    })
    .catch(() => {});
}

function closeLocationModal() {
  const modal = document.getElementById('modal-location-weather');
  if (modal) modal.classList.add('hidden');
}

async function forceGpsLocationRefresh() {
  try { localStorage.removeItem('journal_user_location'); } catch (e) {}
  await detectAndUpdateLocation(false);
}

async function useIpNetworkLocation() {
  _setWeatherLoading(true);
  try {
    await _fallbackToIpDetect(false, false);
  } finally {
    _setWeatherLoading(false);
  }
}

function searchManualLocation() {
  const input = document.getElementById('loc-manual-search-input');
  const resultsEl = document.getElementById('loc-search-results');
  if (!input || !resultsEl) return;
  const q = input.value.trim();
  if (q.length < 2) {
    showToast('Ketik minimal 2 huruf nama kecamatan atau kota.');
    return;
  }

  resultsEl.innerHTML = '<div style="font-size:0.8rem;color:var(--text-muted);padding:6px 0;">Mencari wilayah...</div>';
  fetch(`${API_BASE}/api/search-location?q=${encodeURIComponent(q)}`)
    .then(r => (r.ok ? r.json() : []))
    .then(items => {
      if (!Array.isArray(items) || items.length === 0) {
        const lower = q.toLowerCase();
        const presets = INDONESIA_PRESET_CITIES.filter(c => c.name.toLowerCase().includes(lower));
        if (presets.length === 0) {
          resultsEl.innerHTML = '<div style="font-size:0.8rem;color:var(--text-muted);padding:6px 0;">Wilayah tidak ditemukan. Coba nama kota atau kecamatan terdekat.</div>';
          return;
        }
        resultsEl.innerHTML = presets.slice(0, 5).map(c => `
          <button type="button" class="loc-result-item" onclick="selectManualLocation('${escapeJsArg(c.name)}', ${c.lat}, ${c.lon})">
            <span class="loc-result-name">📍 ${escapeHTML(c.name)}</span>
            <span class="loc-result-sub">${escapeHTML(c.tag || 'Indonesia')}</span>
          </button>
        `).join('');
        return;
      }

      resultsEl.innerHTML = items.map(it => `
        <button type="button" class="loc-result-item" onclick="selectManualLocation('${escapeJsArg(it.location_name)}', ${Number(it.lat)}, ${Number(it.lon)})">
          <span class="loc-result-name">📍 ${escapeHTML(it.location_name)}</span>
          <span class="loc-result-sub">${escapeHTML(it.display_name || '')}</span>
        </button>
      `).join('');
    })
    .catch(() => {
      resultsEl.innerHTML = '<div style="font-size:0.8rem;color:var(--danger);padding:6px 0;">Gagal mencari wilayah.</div>';
    });
}

async function selectManualLocation(name, lat, lon) {
  await _applyLocation(lat, lon, name, 'Manual', false, false);
  closeLocationModal();
}

/** Dipanggil untuk refresh langsung GPS/Jaringan tanpa membuka modal. */
function refreshLocationWeather() {
  detectAndUpdateLocation(false);
}

/** Salin lokasi & cuaca terkini dari header ke form catatan jurnal yang sedang dibuka. */
function applyLiveWeatherToEntry() {
  const locInput = document.getElementById('journal-location-input');
  const wxInput = document.getElementById('journal-weather-input');
  if (liveWeatherString.includes('•') && !liveWeatherString.includes('Memuat') && !liveWeatherString.includes('Mendeteksi') && !liveWeatherString.includes('tidak tersedia')) {
    const parts = liveWeatherString.split('•');
    if (locInput) locInput.value = parts[0].trim();
    if (wxInput) wxInput.value = parts.slice(1).join('•').trim();
    playHapticSound('check');
    showToast('✓ Lokasi & cuaca terkini disalin ke catatan');
    saveJournal();
  } else {
    openLocationModal();
  }
}


// ─── SECTION 6: GUIDED PROMPT JOURNAL LOAD / SAVE ─────────────

let journalLoadSeq = 0;
let ibadahLoadSeq = 0;
let sidebarSearchTimer = null;
let sidebarSearchSeq = 0;

function _emptyJournalPayload() {
  return {
    title: '',
    location: '',
    weather: '',
    mood: 0,
    focus: '',
    gratitude: ['', '', ''],
    body: '',
    reflection_good: '',
    reflection_better: '',
    tags: [],
    images: []
  };
}

function loadJournal(date) {
  let pendingDraft = null;
  try {
    const rawDraft = localStorage.getItem('journal_draft_' + date);
    if (rawDraft) pendingDraft = JSON.parse(rawDraft);
  } catch (e) {}

  // Immediately clear stale editor DOM from previous date so async gap never saves old content to new date
  populateJournalForm(pendingDraft || _emptyJournalPayload());
  const seq = ++journalLoadSeq;

  fetch(`${API_BASE}/api/journal/${date}`)
    .then(r => {
      if (r.status === 404) return _emptyJournalPayload();
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      if (seq !== journalLoadSeq || currentDate !== date) return;
      if (pendingDraft) {
        populateJournalForm(pendingDraft);
        showToast('📝 Draft lokal yang tertunda dipulihkan — menyinkronkan...');
        saveJournalImmediately();
        return;
      }
      populateJournalForm(data);
    })
    .catch(err => {
      if (seq !== journalLoadSeq || currentDate !== date) return;
      console.error('loadJournal error:', err);
      if (pendingDraft) {
        populateJournalForm(pendingDraft);
        showToast('⚠️ Server offline — menampilkan draft lokal');
      } else {
        populateJournalForm(_emptyJournalPayload());
      }
    });
}

function populateJournalForm(data) {
  const titleEl = document.getElementById('journal-title-input');
  const locEl = document.getElementById('journal-location-input');
  const wxEl = document.getElementById('journal-weather-input');
  const focusEl = document.getElementById('journal-focus-input');
  const g1El = document.getElementById('gratitude-1');
  const g2El = document.getElementById('gratitude-2');
  const g3El = document.getElementById('gratitude-3');
  const bodyEl = document.getElementById('journal-body');
  const rgEl = document.getElementById('reflection-good');
  const rbEl = document.getElementById('reflection-better');

  currentMood = data.mood || 0;
  currentFocus = data.focus || '';
  currentGratitude = Array.isArray(data.gratitude) ? [data.gratitude[0] || '', data.gratitude[1] || '', data.gratitude[2] || ''] : ['', '', ''];
  currentReflGood = data.reflection_good || '';
  currentReflBetter = data.reflection_better || '';
  currentTags = Array.isArray(data.tags) ? data.tags : [];
  currentImages = Array.isArray(data.images) ? data.images : [];

  if (titleEl) titleEl.value = data.title || '';
  if (locEl) locEl.value = data.location || '';
  if (wxEl) wxEl.value = data.weather || '';
  if (focusEl) focusEl.value = currentFocus;
  if (g1El) g1El.value = currentGratitude[0];
  if (g2El) g2El.value = currentGratitude[1];
  if (g3El) g3El.value = currentGratitude[2];
  if (bodyEl) bodyEl.innerHTML = data.body || '';
  if (rgEl) rgEl.value = currentReflGood;
  if (rbEl) rbEl.value = currentReflBetter;

  renderMoodUI(currentMood);
  renderTags();
  renderAttachments();
  checkEditorPlaceholder();
  updateWordCount();
}

function saveJournal() {
  if (!isJournalView()) return; // Don't save if not in journal editor

  const targetDate = currentDate;
  const { isBlank, payload } = collectJournalPayload();

  // Persist local draft immediately on input so closing/refreshing tab <800ms never drops typing
  if (isBlank) {
    try { localStorage.removeItem('journal_draft_' + targetDate); } catch (e) {}
  } else {
    try { localStorage.setItem('journal_draft_' + targetDate, JSON.stringify(payload)); } catch (e) {}
  }

  if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
  const syncText = document.querySelector('#sync-status .sync-text');
  if (syncText) syncText.textContent = 'Menyimpan...';

  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    const latest = collectJournalPayload();
    if (latest.isBlank) {
      try { localStorage.removeItem('journal_draft_' + targetDate); } catch (e) {}
    } else {
      try { localStorage.setItem('journal_draft_' + targetDate, JSON.stringify(latest.payload)); } catch (e) {}
    }

    fetch(`${API_BASE}/api/journal/${targetDate}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(latest.payload)
    })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(() => {
        try {
          localStorage.removeItem('journal_draft_' + targetDate);
        } catch (e) {}
        if (syncText) syncText.textContent = latest.isBlank ? 'Belum ada isi' : `Tersimpan ${formatTimestamp()}`;
        loadJournalArchive();
      })
      .catch(err => {
        console.error('saveJournal error:', err);
        if (syncText) syncText.textContent = 'Gagal sync (tersimpan di lokal)';
      });
  }, 800);
}

function deleteCurrentJournal() {
  const targetDate = currentDate;
  if (!confirm(`Hapus catatan jurnal tanggal ${formatFriendlyDate(targetDate)}? File Markdown dipindahkan ke folder trash.`)) return;

  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  try { localStorage.removeItem('journal_draft_' + targetDate); } catch (e) {}

  fetch(`${API_BASE}/api/journal/${encodeURIComponent(targetDate)}`, { method: 'DELETE' })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      if (currentDate === targetDate) {
        populateJournalForm(_emptyJournalPayload());
      }
      loadJournalArchive();
      showToast(`🗑️ Catatan ${formatFriendlyDate(targetDate)} dihapus`);
    })
    .catch(err => {
      console.error('deleteCurrentJournal error:', err);
      showToast('⚠️ Gagal menghapus catatan jurnal');
    });
}

function exportCurrentJournalMarkdown() {
  const targetDate = currentDate;
  const { payload } = collectJournalPayload();
  const lines = [
    '---',
    `date: ${targetDate}`,
    `title: ${JSON.stringify(payload.title || '')}`,
    `location: ${JSON.stringify(payload.location || '')}`,
    `weather: ${JSON.stringify(payload.weather || '')}`,
    `mood: ${payload.mood || 0}`,
    `focus: ${JSON.stringify(payload.focus || '')}`,
    '---',
    '',
  ];
  if (payload.title) lines.push(`# ${payload.title}`, '');
  if (payload.focus) lines.push(`**Fokus Utama:** ${payload.focus}`, '');
  const grats = (payload.gratitude || []).filter(g => g && g.trim());
  if (grats.length) {
    lines.push('## Syukur Hari Ini');
    grats.forEach((g, idx) => lines.push(`${idx + 1}. ${g}`));
    lines.push('');
  }
  const bodyEl = document.getElementById('journal-body');
  const plainBody = bodyEl ? bodyEl.innerText.trim() : '';
  if (plainBody) lines.push('## Catatan', plainBody, '');
  if (payload.reflection_good) lines.push('**Hal Baik:** ' + payload.reflection_good, '');
  if (payload.reflection_better) lines.push('**Perbaikan Besok:** ' + payload.reflection_better, '');

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jurnal_${targetDate}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`⬇️ Export jurnal_${targetDate}.md berhasil`);
}

function setupEditorListeners() {
  const titleEl = document.getElementById('journal-title-input');
  const locEl = document.getElementById('journal-location-input');
  const wxEl = document.getElementById('journal-weather-input');
  const focusEl = document.getElementById('journal-focus-input');
  const g1El = document.getElementById('gratitude-1');
  const g2El = document.getElementById('gratitude-2');
  const g3El = document.getElementById('gratitude-3');
  const bodyEl = document.getElementById('journal-body');
  const rgEl = document.getElementById('reflection-good');
  const rbEl = document.getElementById('reflection-better');
  const editorArea = document.getElementById('editor-area');

  if (titleEl) {
    titleEl.addEventListener('input', () => {
      updateWordCount();
      saveJournal();
    });
  }

  if (locEl) locEl.addEventListener('input', saveJournal);
  if (wxEl) wxEl.addEventListener('input', saveJournal);
  if (focusEl) focusEl.addEventListener('input', onFocusInput);

  if (g1El) g1El.addEventListener('input', onGratitudeInput);
  if (g2El) g2El.addEventListener('input', onGratitudeInput);
  if (g3El) g3El.addEventListener('input', onGratitudeInput);

  if (rgEl) rgEl.addEventListener('input', onReflectionInput);
  if (rbEl) rbEl.addEventListener('input', onReflectionInput);

  if (bodyEl) {
    bodyEl.addEventListener('input', () => {
      updateWordCount();
      saveJournal();
      checkEditorPlaceholder();
    });
    bodyEl.addEventListener('paste', (e) => {
      const cb = e.clipboardData || window.clipboardData;
      if (!cb) return;
      // Upload pasted images cleanly instead of embedding huge base64 data URIs
      if (cb.items) {
        for (const it of cb.items) {
          if (it.kind === 'file' && it.type && it.type.startsWith('image/')) {
            const imgFile = it.getAsFile();
            if (imgFile) {
              e.preventDefault();
              uploadAndInsertPhoto(imgFile);
              return;
            }
          }
        }
      }
      // Paste clean plain text (avoid injecting arbitrary external HTML/styles/scripts)
      const plain = cb.getData('text/plain');
      if (plain !== undefined && plain !== null) {
        e.preventDefault();
        document.execCommand('insertText', false, plain);
      }
    });
    bodyEl.addEventListener('focusin', checkEditorPlaceholder);
    bodyEl.addEventListener('focusout', checkEditorPlaceholder);
  }

  // Drag and drop image upload directly into writing canvas (supports multiple dropped images)
  if (editorArea) {
    editorArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    editorArea.addEventListener('drop', (e) => {
      e.preventDefault();
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      const imgFiles = files.filter(f => f && f.type && f.type.startsWith('image/'));
      if (imgFiles.length === 0 && files.length > 0) {
        showToast('⚠️ Hanya file gambar yang dapat diunggah.');
        return;
      }
      imgFiles.forEach(f => uploadAndInsertPhoto(f));
    });
  }

  window.addEventListener('beforeunload', () => {
    if (saveDebounceTimer && isJournalView()) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
      const latest = collectJournalPayload();
      const targetDate = currentDate;
      try {
        if (latest.isBlank) localStorage.removeItem('journal_draft_' + targetDate);
        else localStorage.setItem('journal_draft_' + targetDate, JSON.stringify(latest.payload));
      } catch (e) {}
      if (navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify(latest.payload)], { type: 'application/json' });
        navigator.sendBeacon(`${API_BASE}/api/journal/${targetDate}`, blob);
      }
    }
  });
}

function checkEditorPlaceholder() {
  const bodyEl = document.getElementById('journal-body');
  if (!bodyEl) return;
  const hasMedia = !!bodyEl.querySelector('img, .embed-card, figure');
  const isBlank = !hasMedia && (bodyEl.innerHTML.trim() === '' || bodyEl.innerText.trim() === '');
  bodyEl.classList.toggle('empty', isBlank);
}

function updateWordCount() {
  const bodyEl = document.getElementById('journal-body');
  const wordEl = document.getElementById('word-count');
  const charEl = document.getElementById('char-count');

  if (!bodyEl) return;
  const trimmed = (bodyEl.innerText || '').trim();
  const words = trimmed === '' ? 0 : trimmed.split(/\s+/).length;
  const chars = trimmed.length;

  if (wordEl) wordEl.textContent = String(words);
  if (charEl) charEl.textContent = String(chars);
}

function loadJournalArchive() {
  fetch(`${API_BASE}/api/journals`)
    .then(r => r.json())
    .then(entries => {
      allJournalEntries = Array.isArray(entries) ? entries : [];
      if (currentSearchQuery) {
        handleSidebarSearch(currentSearchQuery);
      } else {
        renderArchiveList(allJournalEntries);
      }
    })
    .catch(err => console.error('loadJournalArchive error:', err));
}

// ─── SECTION 6.5: SIDEBAR SEARCH ─────────────────────────────

function handleSidebarSearch(query) {
  currentSearchQuery = (query || '').trim();
  const clearBtn = document.getElementById('search-clear-btn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !currentSearchQuery);

  if (sidebarSearchTimer) {
    clearTimeout(sidebarSearchTimer);
    sidebarSearchTimer = null;
  }

  if (!currentSearchQuery) {
    ++sidebarSearchSeq;
    renderArchiveList(allJournalEntries);
    return;
  }

  // Switch to archive tab automatically to see search results
  switchSidebarSubTab('archive');
  const qSnapshot = currentSearchQuery;
  const seq = ++sidebarSearchSeq;

  sidebarSearchTimer = setTimeout(() => {
    fetch(`${API_BASE}/api/search?q=${encodeURIComponent(qSnapshot)}`)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(results => {
        if (seq !== sidebarSearchSeq || currentSearchQuery !== qSnapshot) return;
        renderArchiveList(results, qSnapshot);
      })
      .catch(err => {
        if (seq !== sidebarSearchSeq || currentSearchQuery !== qSnapshot) return;
        console.error('search error:', err);
        const q = qSnapshot.toLowerCase();
        const filtered = allJournalEntries.filter(entry => {
          const titleMatch = (entry.title || '').toLowerCase().includes(q);
          const snippetMatch = (entry.snippet || '').toLowerCase().includes(q);
          const focusMatch = (entry.focus || '').toLowerCase().includes(q);
          const dateMatch = (entry.date || '').toLowerCase().includes(q);
          const tagsMatch = Array.isArray(entry.tags) && entry.tags.some(t => t.toLowerCase().includes(q));
          return titleMatch || snippetMatch || focusMatch || dateMatch || tagsMatch;
        });
        renderArchiveList(filtered, qSnapshot);
      });
  }, 200);
}

function clearSidebarSearch() {
  if (sidebarSearchTimer) {
    clearTimeout(sidebarSearchTimer);
    sidebarSearchTimer = null;
  }
  ++sidebarSearchSeq;
  const input = document.getElementById('sidebar-search-input');
  const clearBtn = document.getElementById('search-clear-btn');
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
  currentSearchQuery = '';
  renderArchiveList(allJournalEntries);
}

function highlightMatch(text, query) {
  const raw = String(text || '');
  if (!query) return escapeHTML(raw);
  const pattern = String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(pattern, 'gi');
  let out = '';
  let lastIdx = 0;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    if (m[0].length === 0) break;
    out += escapeHTML(raw.slice(lastIdx, m.index));
    out += `<span class="search-match">${escapeHTML(m[0])}</span>`;
    lastIdx = m.index + m[0].length;
  }
  out += escapeHTML(raw.slice(lastIdx));
  return out;
}

function renderArchiveList(entries, query = '') {
  const listEl = document.getElementById('journal-archive-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  const editorArchiveCount = document.getElementById('editor-archive-count');
  if (editorArchiveCount && allJournalEntries) editorArchiveCount.textContent = allJournalEntries.length;

  if (!entries || entries.length === 0) {
    if (query) {
      listEl.innerHTML = `<div class="search-no-results">Tidak ada catatan yang cocok dengan "<b>${escapeHTML(query)}</b>"</div>`;
    } else {
      listEl.innerHTML = '<div class="onthisday-empty">Belum ada catatan lain</div>';
    }
    return;
  }

  entries.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'journal-entry-item';
    if (entry.date === currentDate && isJournalView()) item.classList.add('active');
    item.dataset.date = entry.date;

    const headerRow = document.createElement('div');
    headerRow.className = 'entry-header-row';

    const dateSpan = document.createElement('span');
    dateSpan.className = 'entry-date';
    dateSpan.textContent = formatFriendlyDate(entry.date);
    headerRow.appendChild(dateSpan);

    if (entry.mood && entry.mood > 0) {
      const clamped = Math.max(0, Math.min(5, Math.round(entry.mood)));
      const moodSpan = document.createElement('span');
      moodSpan.style.cssText = 'font-size:0.75rem;color:#F59E0B;letter-spacing:1px;font-weight:600;';
      moodSpan.textContent = '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
      headerRow.appendChild(moodSpan);
    }

    const titleSpan = document.createElement('span');
    titleSpan.className = 'entry-title';
    const displayTitle = entry.title || entry.focus || 'Catatan Tanpa Judul';
    titleSpan.innerHTML = highlightMatch(displayTitle, query);

    item.appendChild(headerRow);
    item.appendChild(titleSpan);

    if (entry.focus && entry.title && entry.focus !== entry.title) {
      const focusSpan = document.createElement('span');
      focusSpan.style.cssText = 'font-size:0.72rem;color:var(--text-secondary);margin-top:2px;display:block;';
      const focusText = `🎯 ${entry.focus}`;
      focusSpan.innerHTML = highlightMatch(focusText, query);
      item.appendChild(focusSpan);
    }

    if (entry.snippet) {
      const snippetSpan = document.createElement('span');
      snippetSpan.className = 'entry-snippet';
      snippetSpan.innerHTML = highlightMatch(entry.snippet, query);
      item.appendChild(snippetSpan);
    }

    // Mini tags preview in list item
    if (entry.tags && entry.tags.length > 0) {
      const tagsRow = document.createElement('div');
      tagsRow.className = 'entry-mini-tags';
      tagsRow.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;';
      entry.tags.forEach(t => {
        const miniTag = document.createElement('span');
        miniTag.style.cssText = 'font-size:0.68rem;color:var(--accent-primary);background:var(--accent-subtle);padding:2px 7px;border-radius:10px;font-family:var(--font-mono);font-weight:500;';
        miniTag.textContent = `#${t}`;
        tagsRow.appendChild(miniTag);
      });
      item.appendChild(tagsRow);
    }

    item.addEventListener('click', () => {
      showEditor(entry.date);
      toggleJournalArchiveDrawer(false);
      const allItems = document.querySelectorAll('.journal-entry-item');
      allItems.forEach(el => el.classList.toggle('active', el.dataset.date === entry.date));
    });
    listEl.appendChild(item);
  });
}

// ─── SECTION 6.6: TAGGING SYSTEM ──────────────────────────────

function renderTags() {
  const listEl = document.getElementById('journal-tags-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  currentTags.forEach(tag => {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = tag.startsWith('#') ? tag : `#${tag}`;

    const delBtn = document.createElement('span');
    delBtn.className = 'tag-del';
    delBtn.innerHTML = '✕';
    delBtn.title = `Hapus tag ${tag}`;
    delBtn.onclick = (e) => {
      e.stopPropagation();
      removeTag(tag);
    };
    pill.appendChild(delBtn);
    listEl.appendChild(pill);
  });
}

function handleTagKeyDown(e) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const input = document.getElementById('tag-input');
    if (!input) return;
    const val = input.value.trim().replace(/^#+/, '').replace(/,/g, '');
    if (val && !currentTags.includes(val)) {
      currentTags.push(val);
      renderTags();
      input.value = '';
      saveJournal();
    }
  }
}

function removeTag(tagToRemove) {
  currentTags = currentTags.filter(t => t !== tagToRemove);
  renderTags();
  saveJournal();
}

// ─── SECTION 6.7: BLOCK-BASED IMAGE ATTACHMENTS ───────────────

function triggerBlockPhotoUpload() {
  const input = document.getElementById('block-photo-file-input');
  if (input) input.click();
}

function handleBlockPhotoUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  uploadAttachment(file);
  e.target.value = ''; // reset so same file can be picked again
}

function uploadAttachment(file) {
  const targetDate = currentDate;
  const syncText = document.querySelector('#sync-status .sync-text');
  if (syncText) syncText.textContent = 'Mengunggah gambar...';

  const formData = new FormData();
  formData.append('file', file);

  fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    body: formData
  })
    .then(r => {
      if (!r.ok) throw new Error('Upload failed');
      return r.json();
    })
    .then(data => {
      if (data.url && currentDate === targetDate && isJournalView()) {
        currentImages.push(data.url);
        renderAttachments();
        saveJournal();
        if (syncText) syncText.textContent = `Tersimpan ${formatTimestamp()}`;
      }
    })
    .catch(err => {
      console.error('Upload error:', err);
      if (syncText) syncText.textContent = 'Gagal upload';
    });
}

function removeAttachment(index) {
  currentImages.splice(index, 1);
  renderAttachments();
  saveJournal();
}

function renderAttachments() {
  const section = document.getElementById('journal-attachments-section');
  const grid = document.getElementById('attachments-grid');
  const countEl = document.getElementById('attachments-count');
  if (!section || !grid) return;

  if (currentImages.length === 0) {
    section.classList.add('hidden');
    grid.innerHTML = '';
    return;
  }

  section.classList.remove('hidden');
  if (countEl) countEl.textContent = String(currentImages.length);
  grid.innerHTML = '';

  currentImages.forEach((url, idx) => {
    const safeUrl = typeof url === 'string' && /^(?:\/media\/|https?:\/\/)/i.test(url.trim()) ? url.trim() : '';
    if (!safeUrl) return;
    const card = document.createElement('div');
    card.className = 'attachment-card';

    const img = document.createElement('img');
    img.src = safeUrl;
    img.alt = 'Lampiran Foto';
    img.className = 'attachment-img';
    img.title = 'Klik untuk buka ukuran penuh';
    img.onclick = () => window.open(safeUrl, '_blank', 'noopener,noreferrer');

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-remove-attachment';
    delBtn.innerHTML = '✕';
    delBtn.title = 'Hapus foto ini';
    delBtn.onclick = (e) => {
      e.stopPropagation();
      removeAttachment(idx);
    };

    card.appendChild(img);
    card.appendChild(delBtn);
    grid.appendChild(card);
  });
}

// ─── SECTION 6.8: GUIDED PROMPTS & SUASANA HATI (MOOD) ────────

const MOOD_MAP = {
  0: { label: 'Pilih suasana hati', color: 'var(--text-muted)' },
  1: { label: '1/5 — Sangat Buruk 😔', color: '#EF4444' },
  2: { label: '2/5 — Kurang Baik 🙁', color: '#F97316' },
  3: { label: '3/5 — Biasa Saja 😐', color: '#D97706' },
  4: { label: '4/5 — Baik 🙂', color: '#10B981' },
  5: { label: '5/5 — Luar Biasa 🤩', color: '#6366F1' },
};

function setMood(val) {
  // Toggle off if already selected
  currentMood = (currentMood === val) ? 0 : val;
  renderMoodUI(currentMood);
  saveJournal();
}

function previewMood(val) {
  renderMoodUI(val);
}

function resetMoodPreview() {
  renderMoodUI(currentMood);
}

function renderMoodUI(val) {
  const statusEl = document.getElementById('mood-status-text');
  const starBtns = document.querySelectorAll('#star-rating .star-btn');
  const info = MOOD_MAP[val] || MOOD_MAP[0];

  if (statusEl) {
    statusEl.textContent = info.label;
    statusEl.style.color = val > 0 ? info.color : 'var(--text-muted)';
  }

  starBtns.forEach(btn => {
    const starNum = parseInt(btn.dataset.star, 10);
    const isActive = starNum <= val;
    btn.classList.toggle('active', isActive);
  });
}

function onFocusInput() {
  const el = document.getElementById('journal-focus-input');
  currentFocus = el ? el.value.trim() : '';
  saveJournal();
}

function onGratitudeInput() {
  const g1 = document.getElementById('gratitude-1')?.value || '';
  const g2 = document.getElementById('gratitude-2')?.value || '';
  const g3 = document.getElementById('gratitude-3')?.value || '';
  currentGratitude = [g1.trim(), g2.trim(), g3.trim()];
  saveJournal();
}

function onReflectionInput() {
  const rg = document.getElementById('reflection-good')?.value || '';
  const rb = document.getElementById('reflection-better')?.value || '';
  currentReflGood = rg.trim();
  currentReflBetter = rb.trim();
  saveJournal();
}

// ─── SECTION 7: FORMATTING & EMBEDS ───────────────────────────

function formatDoc(command, value = null) {
  const bodyEl = document.getElementById('journal-body');
  if (bodyEl) bodyEl.focus();
  document.execCommand(command, false, value);
  checkEditorPlaceholder();
  updateWordCount();
  saveJournal();
}

function formatHeading(level) {
  const bodyEl = document.getElementById('journal-body');
  if (bodyEl) bodyEl.focus();
  document.execCommand('formatBlock', false, `h${level}`);
  checkEditorPlaceholder();
  updateWordCount();
  saveJournal();
}

function triggerPhotoUpload() {
  const input = document.getElementById('photo-file-input');
  if (input) input.click();
}

function handlePhotoUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  uploadAndInsertPhoto(file);
  event.target.value = '';
}

function uploadAndInsertPhoto(file) {
  const targetDate = currentDate;
  const syncText = document.querySelector('#sync-status .sync-text');
  if (syncText) syncText.textContent = 'Mengunggah foto...';

  const formData = new FormData();
  formData.append('file', file);

  fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    body: formData
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      if (data.url && currentDate === targetDate && isJournalView()) {
        const html = `<figure class="journal-figure"><img src="${escapeHTML(data.url)}" class="journal-photo" alt="Photo" /><figcaption class="photo-caption" contenteditable="true">${escapeHTML(file.name)}</figcaption></figure><p><br></p>`;
        const bodyEl = document.getElementById('journal-body');
        if (bodyEl) {
          bodyEl.focus();
          document.execCommand('insertHTML', false, html);
          checkEditorPlaceholder();
          updateWordCount();
          saveJournal();
        }
      }
    })
    .catch(err => {
      console.error('Photo upload failed:', err);
      if (syncText) syncText.textContent = 'Gagal upload';
      showToast('⚠️ Gagal mengunggah foto');
    });
}

function triggerEmbedUrl() {
  const url = window.prompt('Masukkan tautan URL (cth: https://example.com):');
  if (url && url.trim()) {
    embedUrl(url.trim());
  }
}

function embedUrl(url) {
  const targetDate = currentDate;
  const syncText = document.querySelector('#sync-status .sync-text');
  if (syncText) syncText.textContent = 'Memuat pratinjau link...';

  fetch(`${API_BASE}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      if (currentDate !== targetDate || !isJournalView()) return;
      const safeHref = /^https?:\/\//i.test(data.url || url) ? (data.url || url) : '';
      if (!safeHref) return;
      let fallbackHost = '';
      try { fallbackHost = new URL(safeHref).hostname; } catch (e) {}
      const safeUrl = escapeHTML(safeHref);
      const domain = escapeHTML(data.domain || fallbackHost || 'link');
      const title = escapeHTML(data.title || safeHref);
      const description = escapeHTML(data.description || '');
      const html = `
        <div class="embed-card" contenteditable="false">
          <div class="embed-domain"><span>🔗</span> <span>${domain}</span> <span>↗</span></div>
          <div class="embed-title">${title}</div>
          ${description ? `<div class="embed-desc">${description}</div>` : ''}
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="embed-link">${safeUrl}</a>
        </div><p><br></p>`;
      const bodyEl = document.getElementById('journal-body');
      if (bodyEl) {
        bodyEl.focus();
        document.execCommand('insertHTML', false, html);
        checkEditorPlaceholder();
        updateWordCount();
        saveJournal();
      }
    })
    .catch(err => {
      console.error('embedUrl error:', err);
      if (syncText) syncText.textContent = 'Gagal link';
      showToast('⚠️ Gagal memuat pratinjau link');
    });
}

// ─── SECTION 8: IBADAH TRACKER (WITH FRIDAY TOGGLE) ───────────

function loadIbadah(date) {
  const seq = ++ibadahLoadSeq;
  fetch(`${API_BASE}/api/ibadah/${date}`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      if (seq !== ibadahLoadSeq || currentDate !== date) return;
      if (data && data.sholat_wajib) {
        ibadahState = data;
      } else {
        ibadahState = {
          sholat_wajib: { subuh: false, dzuhur: false, ashar: false, maghrib: false, isya: false },
          sholat_sunnah: { tahajud: false, taubat: false, hajat: false, dhuha: false, jumat: false }
        };
      }
      if (ibadahState.sholat_sunnah && ibadahState.sholat_sunnah.jumat) {
        ibadahState.sholat_wajib.dzuhur = true;
      }
      renderIbadah();
    })
    .catch(err => {
      if (seq !== ibadahLoadSeq || currentDate !== date) return;
      console.error('loadIbadah error:', err);
      renderIbadah();
    });
}

function isCurrentDateFriday() {
  const d = new Date(currentDate + 'T12:00:00');
  return d.getDay() === 5; // 5 = Friday
}

function handleDzuhurOrJumatClick() {
  if (isCurrentDateFriday()) {
    toggleIbadah('sunnah', 'jumat');
  } else {
    toggleIbadah('wajib', 'dzuhur');
  }
}

function openDzuhurOrJumatPrayer() {
  const key = isCurrentDateFriday() ? 'jumat' : 'dzuhur';
  switchView('prayers', { sholatKey: key });
}

function renderIbadah() {
  const wajibPrayers = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'];
  const sunnahPrayers = ['tahajud', 'dhuha', 'taubat', 'hajat'];
  const isFriday = isCurrentDateFriday();

  // Safety invariant: jika sholat Jumat selesai (atau Dzuhur di hari Jumat), sinkronkan keduanya
  if (!ibadahState.sholat_wajib) ibadahState.sholat_wajib = {};
  if (!ibadahState.sholat_sunnah) ibadahState.sholat_sunnah = {};
  if (ibadahState.sholat_sunnah.jumat) {
    ibadahState.sholat_wajib.dzuhur = true;
  } else if (isFriday && ibadahState.sholat_wajib.dzuhur) {
    ibadahState.sholat_sunnah.jumat = true;
  }

  wajibPrayers.forEach(name => {
    const isChecked = !!ibadahState.sholat_wajib[name];
    const cb = document.getElementById(`cb-wajib-${name}`);
    const chip = document.getElementById(`ibadah-wajib-${name}`);
    if (cb) cb.classList.toggle('checked', isChecked);
    if (chip) chip.classList.toggle('checked', isChecked);

    // Sync Dashboard Card
    const cbDash = document.getElementById(`dash-cb-${name}`);
    const chipDash = document.getElementById(`dash-chip-${name}`);
    if (cbDash) cbDash.classList.toggle('checked', isChecked);
    if (chipDash) chipDash.classList.toggle('checked', isChecked);
  });

  sunnahPrayers.forEach(name => {
    const isChecked = !!(ibadahState.sholat_sunnah && ibadahState.sholat_sunnah[name]);
    const cb = document.getElementById(`cb-sunnah-${name}`);
    const chip = document.getElementById(`ibadah-sunnah-${name}`);
    if (cb) cb.classList.toggle('checked', isChecked);
    if (chip) chip.classList.toggle('checked', isChecked);

    const cbDash = document.getElementById(`dash-cb-${name}`);
    const chipDash = document.getElementById(`dash-chip-${name}`);
    if (cbDash) cbDash.classList.toggle('checked', isChecked);
    if (chipDash) chipDash.classList.toggle('checked', isChecked);
  });

  // Progress Bar for Sholat Wajib (Jumat otomatis terhitung di slot Dzuhur)
  const completedWajib = wajibPrayers.filter(n => ibadahState.sholat_wajib[n]).length;
  const totalWajib = wajibPrayers.length;
  const pct = Math.round((completedWajib / totalWajib) * 100);

  const progressLabel = document.getElementById('ibadah-wajib-progress');
  if (progressLabel) progressLabel.textContent = `${completedWajib}/${totalWajib} Selesai`;

  const progressBar = document.getElementById('ibadah-wajib-bar');
  if (progressBar) progressBar.style.width = `${pct}%`;

  const counterEl = document.getElementById('ibadah-counter');
  if (counterEl) counterEl.textContent = `${completedWajib}/5`;

  // Dashboard card header progress & counter
  const dashIbadahVal = document.getElementById('dash-ibadah-val');
  if (dashIbadahVal) dashIbadahVal.textContent = `${completedWajib}/5`;
  const dashIbadahBar = document.getElementById('dash-ibadah-bar');
  if (dashIbadahBar) dashIbadahBar.style.width = `${pct}%`;

  // ─── UNIFIED DZUHUR / JUMAT SLOT ───
  // Di hari Jumat, slot "Dzuhur" langsung berubah label menjadi "Jumat"
  const dashDzuhurChip = document.getElementById('dash-chip-dzuhur');
  const dashDzuhurName = document.getElementById('dash-name-dzuhur');
  const dashDzuhurBook = document.getElementById('dash-book-dzuhur');
  const drawerDzuhurChip = document.getElementById('ibadah-wajib-dzuhur');
  const drawerDzuhurName = document.getElementById('ibadah-name-dzuhur');
  const drawerDzuhurBook = document.getElementById('ibadah-book-dzuhur');

  const slotLabel = isFriday ? 'Jumat' : 'Dzuhur';
  const slotTitle = isFriday ? 'Sholat Jumat' : 'Sholat Dzuhur';
  const bookTitle = isFriday ? 'Lihat Doa Hari Jumat' : 'Lihat Doa Dzuhur';

  if (dashDzuhurName) dashDzuhurName.textContent = slotLabel;
  if (drawerDzuhurName) drawerDzuhurName.textContent = slotLabel;
  if (dashDzuhurChip) {
    dashDzuhurChip.classList.toggle('friday-special', isFriday);
    dashDzuhurChip.title = slotTitle;
  }
  if (drawerDzuhurChip) {
    drawerDzuhurChip.classList.toggle('friday-special', isFriday);
    drawerDzuhurChip.title = slotTitle;
  }
  if (dashDzuhurBook) dashDzuhurBook.title = bookTitle;
  if (drawerDzuhurBook) drawerDzuhurBook.title = bookTitle;
}

function toggleIbadah(type, name) {
  if (type === 'wajib') {
    if (name === 'dzuhur') {
      const nextState = !ibadahState.sholat_wajib.dzuhur;
      ibadahState.sholat_wajib.dzuhur = nextState;
      if (!nextState && ibadahState.sholat_sunnah && ibadahState.sholat_sunnah.jumat) {
        ibadahState.sholat_sunnah.jumat = false;
      }
    } else {
      ibadahState.sholat_wajib[name] = !ibadahState.sholat_wajib[name];
    }
  } else if (type === 'sunnah') {
    if (!ibadahState.sholat_sunnah) ibadahState.sholat_sunnah = {};
    if (name === 'jumat') {
      const nextState = !(ibadahState.sholat_sunnah.jumat || ibadahState.sholat_wajib.dzuhur);
      ibadahState.sholat_sunnah.jumat = nextState;
      ibadahState.sholat_wajib.dzuhur = nextState;
      showToast(nextState ? '✓ Sholat Jumat selesai!' : 'Sholat Jumat dibatalkan');
    } else {
      ibadahState.sholat_sunnah[name] = !ibadahState.sholat_sunnah[name];
    }
  }

  // Safety invariant: jika Sholat Jumat aktif, pastikan Dzuhur selalu terhitung
  if (ibadahState.sholat_sunnah && ibadahState.sholat_sunnah.jumat) {
    ibadahState.sholat_wajib.dzuhur = true;
  }

  const isNowChecked = type === 'wajib' ? !!ibadahState.sholat_wajib[name] : !!ibadahState.sholat_sunnah[name];
  playHapticSound(isNowChecked ? 'check' : 'uncheck');

  renderIbadah();
  saveIbadah();
  if (typeof syncScheduleFromIbadah === 'function') {
    syncScheduleFromIbadah(currentDate, ibadahState);
  }
}

function saveIbadah() {
  fetch(`${API_BASE}/api/ibadah/${currentDate}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ibadahState)
  }).catch(err => console.error('saveIbadah error:', err));
}

// ─── SECTION 8.5: PRAYER & DZIKIR GUIDE (BACAAN & DOA SHOLAT) ──

let prayersData = {};
let activePrayerKey = 'subuh';
let isEditingCustomPrayer = false;

const SHOLAT_ORDER = [
  'subuh', 'dzuhur', 'ashar', 'maghrib', 'isya',
  'dhuha', 'tahajud', 'taubat', 'hajat', 'jumat'
];

function loadPrayers() {
  fetch(`${API_BASE}/api/prayers`)
    .then(r => r.json())
    .then(data => {
      prayersData = data || {};
      if (currentView === 'prayers') renderPrayerModal();
    })
    .catch(err => console.error('loadPrayers error:', err));
}

function switchPrayerTab(sholatKey) {
  activePrayerKey = sholatKey;
  isEditingCustomPrayer = false;
  toggleEditDoaKhusus(false);
  renderPrayerModal();
}

function toggleEditDoaKhusus(forcedState) {
  if (typeof forcedState === 'boolean') {
    isEditingCustomPrayer = forcedState;
  } else {
    isEditingCustomPrayer = !isEditingCustomPrayer;
  }

  const viewEl = document.getElementById('personal-prayer-view');
  const editBox = document.getElementById('personal-prayer-edit-box');
  const editBtnLabel = document.getElementById('edit-btn-label');
  const textarea = document.getElementById('personal-prayer-textarea');

  if (viewEl) viewEl.classList.toggle('hidden', isEditingCustomPrayer);
  if (editBox) editBox.classList.toggle('hidden', !isEditingCustomPrayer);

  if (editBtnLabel) {
    editBtnLabel.textContent = isEditingCustomPrayer ? 'Batal Edit' : 'Edit Doa Khusus';
  }

  if (isEditingCustomPrayer && textarea) {
    const cur = prayersData[activePrayerKey];
    textarea.value = (cur && cur.doa_khusus) || '';
    textarea.focus();
  }
}

function saveCustomPrayer() {
  const textarea = document.getElementById('personal-prayer-textarea');
  if (!textarea) return;
  const newText = textarea.value.trim();
  const targetKey = activePrayerKey;
  const prevVal = prayersData[targetKey] ? prayersData[targetKey].doa_khusus : undefined;

  if (!prayersData[targetKey]) {
    prayersData[targetKey] = {};
  }
  prayersData[targetKey].doa_khusus = newText;

  fetch(`${API_BASE}/api/prayers/${encodeURIComponent(targetKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doa_khusus: newText })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      toggleEditDoaKhusus(false);
      renderPrayerModal();
      showToast('✓ Doa khusus berhasil disimpan!');
    })
    .catch(err => {
      console.error('saveCustomPrayer error:', err);
      if (prayersData[targetKey]) prayersData[targetKey].doa_khusus = prevVal;
      showToast('Gagal menyimpan doa khusus');
    });
}

function copyCurrentPrayerText() {
  const cur = prayersData[activePrayerKey];
  if (!cur) return;

  const titleName = String(cur.name || activePrayerKey || 'Sholat').toUpperCase();
  let textToCopy = `=== PANDUAN BACAAN & DOA: ${titleName} ===\n`;
  if (cur.theme) textToCopy += `Tema: ${cur.theme}\n\n`;

  if (Array.isArray(cur.bacaan_sunnah) && cur.bacaan_sunnah.length > 0) {
    let lastSection = null;
    const hasExplicitSections = cur.bacaan_sunnah.some(it => it && it.section);

    if (!hasExplicitSections) {
      textToCopy += `[ DZIKIR & DOA SUNNAH (LATIN) ]\n`;
    }

    cur.bacaan_sunnah.forEach((item, idx) => {
      if (!item) return;
      if (item.section && item.section !== lastSection) {
        lastSection = item.section;
        textToCopy += `[ ${item.section} ]\n`;
      }
      const rawTitle = String(item.title || `Bacaan ${idx + 1}`);
      const titleLine = /^\d+\.\s/.test(rawTitle) ? rawTitle : `${idx + 1}. ${rawTitle}`;
      textToCopy += `${titleLine}\n`;
      const rawLatin = String(item.latin || '');
      const latinLine = (rawLatin.startsWith('"') || rawLatin.startsWith('(') || rawLatin.startsWith('-')) ? rawLatin : `"${rawLatin}"`;
      textToCopy += `${latinLine}\n`;
      if (item.arti && !rawLatin.includes(item.arti)) textToCopy += `Artinya: ${item.arti}\n`;
      textToCopy += `\n`;
    });
  }

  if (cur.pembuka_doa && activePrayerKey === 'ashar') {
    textToCopy += `[ DOA KHUSUS PRIBADI ]\n(Pembuka: "${cur.pembuka_doa}")\n\n`;
    if (cur.doa_khusus) {
      textToCopy += `${cur.doa_khusus}\n\n`;
    }
  } else {
    if (cur.pembuka_doa) {
      textToCopy += `[ PEMBUKA DOA ]\n"${cur.pembuka_doa}"\n\n`;
    }
    if (cur.doa_khusus) {
      textToCopy += `[ DOA KHUSUS PRIBADI ]\n${cur.doa_khusus}\n\n`;
    }
  }

  const penutup = cur.doa_penutup || {
    title: 'Doa Sapu Jagat (QS. Al-Baqarah: 201)',
    latin: "Rabbana atina fid-dunya hasanah, wa fil-akhirati hasanah, wa qina 'adzaban-nar.",
    arti: "Ya Tuhan kami, berikanlah kami kebaikan di dunia dan kebaikan di akhirat, dan lindungilah kami dari siksa api neraka."
  };
  const isDzuhur = cur.theme && cur.theme.includes('CPNS, Kepasrahan');
  const penutupSectionTitle = isDzuhur
    ? '[ DOA PENUTUP (DOA SAPU JAGAT — QS. AL-BAQARAH: 201) ]'
    : '[ DOA PENUTUP ]';
  textToCopy += `${penutupSectionTitle}\n`;
  const penutupRawLatin = String(penutup.latin || '');
  const penutupLatin = (penutupRawLatin.startsWith('"') || penutupRawLatin.startsWith('-')) ? penutupRawLatin : `"${penutupRawLatin}"`;
  textToCopy += `${penutupLatin}\n`;
  if (penutup.arti) {
    const rawArti = String(penutup.arti);
    const penutupArti = rawArti.startsWith('"') ? rawArti : `"${rawArti}"`;
    textToCopy += `Artinya: ${penutupArti}\n\n`;
  } else {
    textToCopy += `\n`;
  }

  textToCopy += `— Journal OS Prayer Guide —`;

  const onCopied = () => {
    const copyBtn = document.getElementById('btn-copy-prayer');
    const copyLabel = document.getElementById('copy-btn-label');
    if (copyBtn) copyBtn.classList.add('copied');
    if (copyLabel) copyLabel.textContent = '✓ Tersalin ke Clipboard!';
    showToast(`✓ Bacaan & Doa ${cur.name || activePrayerKey} berhasil disalin!`);
    setTimeout(() => {
      if (copyBtn) copyBtn.classList.remove('copied');
      if (copyLabel) copyLabel.textContent = 'Salin Semua Doa (Copas)';
    }, 2500);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textToCopy).then(onCopied).catch(() => {
      fallbackCopyText(textToCopy);
      onCopied();
    });
  } else {
    fallbackCopyText(textToCopy);
    onCopied();
  }
}

function renderPrayerModal() {
  const cur = prayersData[activePrayerKey];
  if (!cur) return;

  // Header update
  const iconEl = document.getElementById('prayer-page-icon');
  const titleEl = document.getElementById('prayer-page-title');
  const themeEl = document.getElementById('prayer-theme-badge');
  const subtitleEl = document.getElementById('prayer-page-subtitle');

  if (iconEl) iconEl.textContent = cur.icon || '🕌';
  if (titleEl) titleEl.textContent = cur.name || 'Panduan Doa Sholat';
  if (themeEl) themeEl.textContent = cur.theme || 'Doa Lengkap';
  if (subtitleEl) subtitleEl.textContent = `Dzikir sunnah & doa pribadi pasca ${cur.name.toLowerCase()}`;

  // Render Tabs Bar
  const tabsBar = document.getElementById('prayer-tabs-bar');
  if (tabsBar) {
    tabsBar.innerHTML = '';
    SHOLAT_ORDER.forEach(key => {
      const p = prayersData[key];
      if (!p) return;
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = `prayer-tab-btn ${key === activePrayerKey ? 'active' : ''}`;
      tabBtn.innerHTML = `<span>${p.icon || '🕌'}</span><span>${p.name.replace('Sholat ', '')}</span>`;
      tabBtn.onclick = () => switchPrayerTab(key);
      tabsBar.appendChild(tabBtn);
    });
  }

  // Render Section 1: Dzikir Sunnah (Latin)
  const sunnahList = document.getElementById('prayer-sunnah-list');
  if (sunnahList) {
    sunnahList.innerHTML = '';
    if (Array.isArray(cur.bacaan_sunnah) && cur.bacaan_sunnah.length > 0) {
      let lastSection = null;
      cur.bacaan_sunnah.forEach(item => {
        if (item.section && item.section !== lastSection) {
          lastSection = item.section;
          const secHeader = document.createElement('div');
          secHeader.className = 'sunnah-section-header';
          secHeader.textContent = item.section;
          sunnahList.appendChild(secHeader);
        }

        const card = document.createElement('div');
        card.className = 'sunnah-prayer-card';

        const titleDiv = document.createElement('div');
        titleDiv.className = 'sunnah-card-title';
        titleDiv.textContent = item.title;

        const latinDiv = document.createElement('div');
        latinDiv.className = 'sunnah-card-latin';
        latinDiv.innerHTML = escapeHTML(item.latin).replace(/\n/g, '<br>');

        const artiDiv = document.createElement('div');
        artiDiv.className = 'sunnah-card-arti';
        artiDiv.textContent = item.arti && !item.latin.includes(item.arti) ? `Artinya: ${item.arti}` : '';

        card.appendChild(titleDiv);
        card.appendChild(latinDiv);
        if (item.arti && !item.latin.includes(item.arti)) card.appendChild(artiDiv);
        sunnahList.appendChild(card);
      });
    } else {
      sunnahList.innerHTML = '<div class="onthisday-empty">Belum ada catatan dzikir sunnah untuk sholat ini</div>';
    }
  }

  // Pembuka Doa (Optional)
  const pembukaBox = document.getElementById('pembuka-doa-box');
  const pembukaText = document.getElementById('pembuka-doa-text');
  if (pembukaBox && pembukaText) {
    if (cur.pembuka_doa) {
      pembukaBox.style.display = 'block';
      pembukaText.textContent = `"${cur.pembuka_doa}"`;
    } else {
      pembukaBox.style.display = 'none';
    }
  }

  // Render Section 2: Personal Prayer
  const viewEl = document.getElementById('personal-prayer-view');
  const textarea = document.getElementById('personal-prayer-textarea');
  if (viewEl) {
    if (cur.doa_khusus) {
      const tempDiv = document.createElement('div');
      tempDiv.textContent = cur.doa_khusus;
      const formattedHtml = tempDiv.innerHTML
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>');
      viewEl.innerHTML = formattedHtml;
    } else {
      viewEl.textContent = '(Belum ada doa khusus. Klik "Edit Doa Khusus" untuk menambahkan doa pribadimu.)';
    }
  }
  if (textarea) {
    textarea.value = cur.doa_khusus || '';
  }

  // Render Section 3: Doa Penutup
  const closingCard = document.getElementById('closing-prayer-card');
  if (closingCard) {
    const penutup = cur.doa_penutup || {
      title: 'Doa Sapu Jagat (QS. Al-Baqarah: 201)',
      latin: "Rabbana atina fid-dunya hasanah, wa fil-akhirati hasanah, wa qina 'adzaban-nar.",
      arti: "Ya Tuhan kami, berikanlah kami kebaikan di dunia dan kebaikan di akhirat, dan lindungilah kami dari siksa api neraka."
    };
    const penutupLatinDisplay = penutup.latin.startsWith('"') ? penutup.latin : `"${penutup.latin}"`;
    const penutupArtiDisplay = penutup.arti ? (penutup.arti.startsWith('"') ? penutup.arti : `"${penutup.arti}"`) : '';
    closingCard.innerHTML = `
      <div class="closing-card-latin">${escapeHTML(penutupLatinDisplay).replace(/\n/g, '<br>')}</div>
      <div class="closing-card-arti">Artinya: ${escapeHTML(penutupArtiDisplay)}</div>
    `;
  }
}

// ─── SECTION 9: TASK MANAGER & BANK TASK ──────────────────────

let bankFilter = 'all'; // 'all' | 'today' | 'P0' | 'P1' | 'P2'
let bankSearchQuery = '';
let toastTimer = null;

function getActiveTasks() {
  return tasks.filter(t => !t.completed);
}

function getBankTasks() {
  return tasks.filter(t => t.completed);
}

function updateBankTaskBadge() {
  const bankCount = getBankTasks().length;
  const badge = document.getElementById('bank-task-badge');
  if (badge) {
    badge.textContent = String(bankCount);
  }
}

let tasksLoaded = false;

function loadTasks() {
  fetch(`${API_BASE}/api/tasks`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      tasks = Array.isArray(data) ? data : [];
      tasksLoaded = true;
      renderTasks();
      updateBankTaskBadge();
      if (currentView === 'bank') renderBankTasks();
    })
    .catch(err => {
      console.error('loadTasks error:', err);
      tasks = [];
      tasksLoaded = false;
      renderTasks();
      updateBankTaskBadge();
    });
}

function renderTasks() {
  const listEl = document.getElementById('task-list');
  const counterEl = document.getElementById('task-counter');
  if (!listEl) return;

  listEl.innerHTML = '';
  const active = getActiveTasks();
  const sorted = getSortedTasks(active);

  updateBankTaskBadge();

  if (sorted.length === 0) {
    const bankCount = getBankTasks().length;
    listEl.innerHTML = bankCount > 0
      ? `<div class="onthisday-empty">Semua tugas beres! 🎉<br><span style="font-size:0.75rem;color:var(--accent-primary);cursor:pointer;font-weight:600;" onclick="switchView('bank', { tab: 'archive' })">Lihat ${bankCount} tugas di Bank Task →</span></div>`
      : '<div class="onthisday-empty">Belum ada tugas</div>';
    if (counterEl) counterEl.textContent = '0';
    renderDashboardTasksMini();
    if (currentView === 'bank') renderActivePageTasks();
    return;
  }

  sorted.forEach(task => {
    const item = document.createElement('div');
    item.className = 'task-item';
    item.dataset.id = task.id;

    // Checkbox
    const cbWrapper = document.createElement('div');
    cbWrapper.className = 'task-checkbox-wrapper';
    const cb = document.createElement('div');
    cb.className = 'modern-checkbox';
    cbWrapper.appendChild(cb);
    cbWrapper.addEventListener('click', () => toggleTask(task.id));

    // Priority badge
    let badgeText = 'P2 Normal';
    if (task.priority === 'P0') badgeText = 'P0 Urgent';
    else if (task.priority === 'P1') badgeText = 'P1 Penting';

    const badge = document.createElement('span');
    badge.className = `task-badge-pill ${task.priority}`;
    badge.textContent = badgeText;

    // Text
    const textEl = document.createElement('span');
    textEl.className = 'task-text';
    textEl.textContent = task.text;

    // Delete button
    const delBtn = document.createElement('button');
    delBtn.className = 'btn-delete';
    delBtn.innerHTML = '✕';
    delBtn.title = 'Hapus tugas';
    delBtn.addEventListener('click', () => deleteTask(task.id));

    item.appendChild(cbWrapper);
    item.appendChild(badge);
    item.appendChild(textEl);
    item.appendChild(delBtn);
    listEl.appendChild(item);
  });

  if (counterEl) {
    counterEl.textContent = String(active.length);
  }

  // Sync Dashboard Mini & Halaman Tugas Aktif
  renderDashboardTasksMini();
  if (currentView === 'bank') renderActivePageTasks();
}

let activeTasksSubTab = 'active'; // 'active' | 'archive'

function switchTasksTab(tab) {
  activeTasksSubTab = tab === 'archive' ? 'archive' : 'active';
  const activeBtn = document.getElementById('bank-tab-btn-active');
  const archiveBtn = document.getElementById('bank-tab-btn-archive');
  const activePane = document.getElementById('tasks-tab-active');
  const archivePane = document.getElementById('tasks-tab-archive');
  const clearTopBtn = document.getElementById('btn-clear-bank-top');

  if (activeBtn) activeBtn.classList.toggle('active', activeTasksSubTab === 'active');
  if (archiveBtn) archiveBtn.classList.toggle('active', activeTasksSubTab === 'archive');
  if (activePane) activePane.classList.toggle('hidden', activeTasksSubTab !== 'active');
  if (archivePane) archivePane.classList.toggle('hidden', activeTasksSubTab !== 'archive');
  if (clearTopBtn) clearTopBtn.classList.toggle('hidden', activeTasksSubTab !== 'archive');

  if (activeTasksSubTab === 'active') {
    renderActivePageTasks();
  } else {
    renderBankTasks();
  }
}

function renderActivePageTasks() {
  const listEl = document.getElementById('bank-active-task-list');
  const countBadge = document.getElementById('bank-count-badge');
  const active = getSortedTasks(getActiveTasks());
  const completedCount = getBankTasks().length;
  if (countBadge) countBadge.textContent = `${active.length} Aktif • ${completedCount} Selesai`;
  if (!listEl) return;

  listEl.innerHTML = '';
  if (active.length === 0) {
    listEl.innerHTML = `
      <div class="bank-empty-state">
        <div class="bank-empty-title">Semua tugas aktif beres! 🎉</div>
        <div class="bank-empty-desc">Tambahkan tugas baru di kotak atas, atau cek tab Riwayat Selesai (Bank).</div>
      </div>
    `;
    return;
  }

  active.forEach(task => {
    const item = document.createElement('div');
    item.className = 'bank-task-item';

    const cb = document.createElement('div');
    cb.className = 'modern-checkbox';
    cb.style.cursor = 'pointer';
    cb.title = 'Tandai selesai';
    cb.onclick = () => toggleTask(task.id);

    const content = document.createElement('div');
    content.className = 'bank-task-content';
    const titleRow = document.createElement('div');
    titleRow.className = 'bank-task-title-row';

    let badgeText = 'P2 Normal';
    if (task.priority === 'P0') badgeText = 'P0 Urgent';
    else if (task.priority === 'P1') badgeText = 'P1 Penting';

    const badge = document.createElement('span');
    badge.className = `task-badge-pill ${task.priority}`;
    badge.textContent = badgeText;

    const textSpan = document.createElement('span');
    textSpan.className = 'bank-task-text';
    textSpan.textContent = task.text || '';

    titleRow.appendChild(badge);
    titleRow.appendChild(textSpan);
    content.appendChild(titleRow);

    const actions = document.createElement('div');
    actions.className = 'bank-task-actions';
    const delBtn = document.createElement('button');
    delBtn.className = 'btn-bank-del';
    delBtn.innerHTML = '✕';
    delBtn.title = 'Hapus tugas';
    delBtn.onclick = () => deleteTask(task.id);
    actions.appendChild(delBtn);

    item.appendChild(cb);
    item.appendChild(content);
    item.appendChild(actions);
    listEl.appendChild(item);
  });
}

function renderDashboardTasksMini() {
  const miniList = document.getElementById('dash-tasks-mini-list');
  const counterVal = document.getElementById('dash-tasks-val');
  if (!miniList) return;
  const active = getActiveTasks();
  const sorted = getSortedTasks(active);
  if (counterVal) counterVal.textContent = `${active.length} tugas`;

  if (sorted.length === 0) {
    miniList.innerHTML = '<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:0.82rem;">Semua tugas beres! 🎉</div>';
    return;
  }

  miniList.innerHTML = sorted.slice(0, 5).map(t => `
    <div class="dash-mini-task-item">
      <div class="dash-mini-task-checkbox ${t.completed ? 'checked' : ''}" onclick="toggleTask('${escapeJsArg(t.id)}')">
        ${t.completed ? '✓' : ''}
      </div>
      <span class="task-badge-pill ${escapeHTML(t.priority)}" style="padding:1px 6px;font-size:0.68rem;">${escapeHTML(t.priority)}</span>
      <span class="dash-mini-task-title" title="${escapeHTML(t.text)}">${escapeHTML(t.text)}</span>
    </div>
  `).join('');
}

function _addTaskFromInputs(inputId, prioId, toastMsg = '') {
  if (!tasksLoaded) {
    showToast('⚠️ Daftar tugas sedang dimuat / gagal terhubung, coba refresh dulu.');
    return;
  }
  const inputEl = document.getElementById(inputId);
  const prioEl = document.getElementById(prioId);
  if (!inputEl) return;

  const text = inputEl.value.trim();
  if (!text) return;

  const priority = prioEl ? prioEl.value : 'P1';
  tasks.push({
    id: generateId(),
    text,
    priority,
    completed: false,
    completed_at: null,
    created_at: new Date().toISOString()
  });

  inputEl.value = '';
  renderTasks();
  saveTasks();
  if (toastMsg) showToast(toastMsg);
}

function addDashboardTask() {
  _addTaskFromInputs('dash-task-input', 'dash-task-prio', 'Tugas baru berhasil ditambahkan');
}

function addTask() {
  _addTaskFromInputs('task-input', 'task-priority-select');
}

function addActivePageTask() {
  _addTaskFromInputs('bank-active-task-input', 'bank-active-task-prio', '✓ Tugas baru ditambahkan');
}

function saveTasks() {
  if (!tasksLoaded) return;
  fetch(`${API_BASE}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tasks)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .catch(err => {
      console.error('saveTasks error:', err);
      showToast('⚠️ Gagal menyimpan tugas ke server');
    });
}

function deleteTask(id) {
  if (!tasksLoaded) return;
  tasks = tasks.filter(t => t.id !== id);
  renderTasks();
  saveTasks();
}

const _pendingTaskTimers = new Map();

function toggleTask(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;

  if (_pendingTaskTimers.has(id)) {
    clearTimeout(_pendingTaskTimers.get(id));
    _pendingTaskTimers.delete(id);
  }

  if (!task.completed) {
    playHapticSound('check');
    const el = document.querySelector(`.task-item[data-id="${CSS && CSS.escape ? CSS.escape(id) : id}"]`);
    if (el) {
      el.classList.add('completing');
      const cb = el.querySelector('.modern-checkbox');
      if (cb) cb.classList.add('checked');
    }

    task.completed = true;
    task.completed_at = new Date().toISOString();
    showToast(`✓ Tugas masuk ke Bank Task`, true);

    const tid = setTimeout(() => {
      _pendingTaskTimers.delete(id);
      renderTasks();
      updateBankTaskBadge();
      saveTasks();
      if (currentView === 'bank') renderBankTasks();
    }, 380);
    _pendingTaskTimers.set(id, tid);
  } else {
    playHapticSound('uncheck');
    task.completed = false;
    task.completed_at = null;
    renderTasks();
    updateBankTaskBadge();
    saveTasks();
    if (currentView === 'bank') renderBankTasks();
  }
}

// ─── BANK TASK CONTROLLER ─────────────────────────────────────

function filterBankTasks(filterKey) {
  bankFilter = filterKey;
  updateFilterButtonUI();
  renderBankTasks();
}

function updateFilterButtonUI() {
  const filterBtns = document.querySelectorAll('.bank-filter-btn');
  filterBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === bankFilter);
  });
}

function handleBankSearch(query) {
  bankSearchQuery = (query || '').trim().toLowerCase();
  const searchClear = document.getElementById('bank-search-clear');
  if (searchClear) searchClear.classList.toggle('hidden', !bankSearchQuery);
  renderBankTasks();
}

function clearBankSearch() {
  const searchInput = document.getElementById('bank-search-input');
  const searchClear = document.getElementById('bank-search-clear');
  if (searchInput) searchInput.value = '';
  if (searchClear) searchClear.classList.add('hidden');
  bankSearchQuery = '';
  renderBankTasks();
}

function restoreBankTask(id) {
  const task = tasks.find(t => t.id === id);
  if (task) {
    task.completed = false;
    task.completed_at = null;
    renderBankTasks();
    renderTasks();
    saveTasks();
    showToast(`↩️ Tugas dikembalikan ke daftar aktif`);
    if (currentView === 'dashboard') loadDashboard();
  }
}

function deleteBankTaskPermanent(id) {
  tasks = tasks.filter(t => t.id !== id);
  renderBankTasks();
  renderTasks();
  saveTasks();
  showToast('Tugas dihapus permanen');
  if (currentView === 'dashboard') loadDashboard();
}

function confirmClearBankTasks() {
  const bankTasks = getBankTasks();
  if (bankTasks.length === 0) return;

  if (window.confirm(`Hapus semua ${bankTasks.length} tugas di Bank Task secara permanen?`)) {
    tasks = tasks.filter(t => !t.completed);
    renderBankTasks();
    renderTasks();
    saveTasks();
    showToast('Semua riwayat Bank Task dibersihkan');
    if (currentView === 'dashboard') loadDashboard();
  }
}

function isCompletedToday(completed_at) {
  if (!completed_at) return false;
  const today = getTodayDate();
  if (String(completed_at).includes('T')) {
    const dt = new Date(completed_at);
    if (!isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}` === today;
    }
  }
  return String(completed_at).startsWith(today);
}

function formatCompletionMeta(completed_at) {
  if (!completed_at) return 'Selesai';
  try {
    const today = getTodayDate();
    const yesterday = getYesterdayDate();

    // If ISO date string with time
    if (completed_at.includes('T')) {
      const d = new Date(completed_at);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

      if (dateStr === today) return `Selesai: Hari ini, ${timeStr}`;
      if (dateStr === yesterday) return `Selesai: Kemarin, ${timeStr}`;
      return `Selesai: ${formatFriendlyDate(dateStr)}, ${timeStr}`;
    }

    // Just YYYY-MM-DD
    if (completed_at === today) return 'Selesai: Hari ini';
    if (completed_at === yesterday) return 'Selesai: Kemarin';
    return `Selesai: ${formatFriendlyDate(completed_at)}`;
  } catch (e) {
    return 'Selesai';
  }
}

function renderBankTasks() {
  const listEl = document.getElementById('bank-task-list');
  const countBadge = document.getElementById('bank-count-badge');
  if (!listEl) return;

  const allCompleted = getBankTasks();
  if (countBadge) {
    countBadge.textContent = `${getActiveTasks().length} Aktif • ${allCompleted.length} Selesai`;
  }

  // Sort completed tasks descending by completed_at or created_at
  let filtered = [...allCompleted].sort((a, b) => {
    const ta = a.completed_at || a.created_at || '';
    const tb = b.completed_at || b.created_at || '';
    return tb.localeCompare(ta);
  });

  // Apply category filter
  if (bankFilter === 'today') {
    filtered = filtered.filter(t => isCompletedToday(t.completed_at));
  } else if (bankFilter === 'P0' || bankFilter === 'P1' || bankFilter === 'P2') {
    filtered = filtered.filter(t => t.priority === bankFilter);
  }

  // Apply search query
  if (bankSearchQuery) {
    filtered = filtered.filter(t => (t.text || '').toLowerCase().includes(bankSearchQuery));
  }

  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const isSearchingOrFiltering = bankSearchQuery || bankFilter !== 'all';
    const emptySvg = isSearchingOrFiltering
      ? `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.6;margin-bottom:8px;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`
      : `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.6;margin-bottom:8px;"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`;
    listEl.innerHTML = `
      <div class="bank-empty-state">
        <span class="bank-empty-icon" style="display:inline-flex;align-items:center;justify-content:center;">${emptySvg}</span>
        <div class="bank-empty-title">${isSearchingOrFiltering ? 'Tidak ada hasil yang cocok' : 'Bank Task Masih Kosong'}</div>
        <div class="bank-empty-desc">${isSearchingOrFiltering ? 'Coba ubah kata kunci pencarian atau filter prioritas.' : 'Tugas yang kamu selesaikan di daftar prioritas akan otomatis masuk dan tersimpan rapi di sini.'}</div>
      </div>
    `;
    return;
  }

  filtered.forEach(task => {
    const item = document.createElement('div');
    item.className = 'bank-task-item';

    // Check Icon
    const checkIcon = document.createElement('div');
    checkIcon.className = 'bank-check-icon';
    checkIcon.textContent = '✓';

    // Content wrap
    const content = document.createElement('div');
    content.className = 'bank-task-content';

    const titleRow = document.createElement('div');
    titleRow.className = 'bank-task-title-row';

    let badgeText = 'P2 Normal';
    if (task.priority === 'P0') badgeText = 'P0 Urgent';
    else if (task.priority === 'P1') badgeText = 'P1 Penting';

    const badge = document.createElement('span');
    badge.className = `task-badge-pill ${task.priority}`;
    badge.textContent = badgeText;

    const textSpan = document.createElement('span');
    textSpan.className = 'bank-task-text';
    if (bankSearchQuery) {
      textSpan.innerHTML = highlightMatch(task.text, bankSearchQuery);
    } else {
      textSpan.textContent = task.text || '';
    }

    titleRow.appendChild(badge);
    titleRow.appendChild(textSpan);

    const metaSpan = document.createElement('span');
    metaSpan.className = 'bank-task-meta';
    metaSpan.textContent = formatCompletionMeta(task.completed_at);

    content.appendChild(titleRow);
    content.appendChild(metaSpan);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'bank-task-actions';

    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'btn-bank-restore';
    restoreBtn.innerHTML = '<span>↩️</span><span>Pulihkan</span>';
    restoreBtn.title = 'Kembalikan ke daftar tugas aktif';
    restoreBtn.onclick = () => restoreBankTask(task.id);

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-bank-del';
    delBtn.innerHTML = '✕';
    delBtn.title = 'Hapus permanen dari riwayat';
    delBtn.onclick = () => deleteBankTaskPermanent(task.id);

    actions.appendChild(restoreBtn);
    actions.appendChild(delBtn);

    item.appendChild(checkIcon);
    item.appendChild(content);
    item.appendChild(actions);

    listEl.appendChild(item);
  });
}

// ─── TOAST NOTIFICATION CONTROLLER ────────────────────────────

function showToast(message, showAction = false) {
  const toast = document.getElementById('app-toast');
  const msgEl = document.getElementById('toast-msg');
  const actBtn = document.getElementById('toast-action-btn');
  if (!toast || !msgEl) return;

  msgEl.textContent = message;
  if (actBtn) actBtn.style.display = showAction ? 'inline-block' : 'none';

  toast.classList.remove('hidden');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3500);
}

// ─── SECTION 10: WISHLIST VISION BOARD ───────────────────────

let stagedWishlistImageUrl = '';
let currentWishlistFilter = 'all'; // 'all' | 'pending' | 'acquired'
let cardTargetWishlistId = null;

function triggerWishlistPhotoUpload() {
  const fi = document.getElementById('wishlist-photo-file-input');
  if (fi) fi.click();
}

function triggerCardPhotoUpload(id, event) {
  if (event) event.stopPropagation();
  cardTargetWishlistId = id;
  const input = document.getElementById('wishlist-card-photo-input');
  if (input) input.click();
}

function handleCardPhotoUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file || !cardTargetWishlistId) return;

  const targetId = cardTargetWishlistId;
  const formData = new FormData();
  formData.append('file', file);

  fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    body: formData
  })
    .then(r => {
      if (!r.ok) throw new Error('Upload failed');
      return r.json();
    })
    .then(data => {
      if (data.url) {
        localStorage.setItem(`wishlist_img_${targetId}`, data.url);
        const item = wishlist.find(w => w.id === targetId);
        if (item) {
          item.image_url = data.url;
        }
        renderWishlist();
        saveWishlist();
        showToast('✓ Foto barang berhasil diperbarui!');
      }
    })
    .catch(err => {
      console.error('Card photo upload error:', err);
      showToast('⚠️ Gagal mengunggah foto');
    });

  e.target.value = '';
}

function handleWishlistPhotoUpload(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('file', file);

  fetch(`${API_BASE}/api/upload`, {
    method: 'POST',
    body: formData
  })
    .then(r => {
      if (!r.ok) throw new Error('Upload failed');
      return r.json();
    })
    .then(data => {
      if (data.url) {
        stagedWishlistImageUrl = data.url;
        const previewWrap = document.getElementById('wishlist-preview-wrap');
        const previewImg = document.getElementById('wishlist-preview-img');
        const urlInput = document.getElementById('wishlist-img-input');
        if (previewImg) previewImg.src = data.url;
        if (previewWrap) previewWrap.classList.remove('hidden');
        if (urlInput) urlInput.value = data.url;
        showToast('✓ Foto barang berhasil diunggah!');
      }
    })
    .catch(err => {
      console.error('Wishlist photo upload error:', err);
      showToast('⚠️ Gagal mengunggah foto');
    });

  e.target.value = '';
}

function onWishlistUrlInput(val) {
  const previewWrap = document.getElementById('wishlist-preview-wrap');
  const previewImg = document.getElementById('wishlist-preview-img');
  const trimmed = (val || '').trim();
  stagedWishlistImageUrl = trimmed;

  if (trimmed) {
    if (previewImg) previewImg.src = trimmed;
    if (previewWrap) previewWrap.classList.remove('hidden');
  } else {
    if (previewWrap) previewWrap.classList.add('hidden');
  }
}

function clearWishlistPhotoPreview() {
  stagedWishlistImageUrl = '';
  const previewWrap = document.getElementById('wishlist-preview-wrap');
  const previewImg = document.getElementById('wishlist-preview-img');
  const urlInput = document.getElementById('wishlist-img-input');
  if (previewWrap) previewWrap.classList.add('hidden');
  if (previewImg) previewImg.src = '';
  if (urlInput) urlInput.value = '';
}

function filterWishlistTab(tab) {
  currentWishlistFilter = tab;
  ['all', 'pending', 'acquired'].forEach(t => {
    const btn = document.getElementById(`wtab-${t}`);
    if (btn) btn.classList.toggle('active', t === tab);
  });
  renderWishlist();
}

let wishlistLoaded = false;

function loadWishlist() {
  fetch(`${API_BASE}/api/wishlist`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      wishlist = Array.isArray(data) ? data : [];
      wishlistLoaded = true;
      wishlist.forEach(w => {
        if (!w.image_url) {
          try {
            const cached = localStorage.getItem(`wishlist_img_${w.id}`);
            if (cached && /^(?:\/media\/|https?:\/\/)/i.test(cached)) {
              w.image_url = cached;
            }
          } catch (e) {}
        }
      });
      renderWishlist();
    })
    .catch(err => {
      console.error('loadWishlist error:', err);
      wishlist = [];
      wishlistLoaded = false;
      renderWishlist();
    });
}

function renderWishlist() {
  const container = document.getElementById('wishlist-grid');
  if (!container) return;

  const totalCount = wishlist.length;
  const acquiredCount = wishlist.filter(w => w.acquired).length;
  const pendingCount = totalCount - acquiredCount;

  // Update header stats
  const totalEl = document.getElementById('wishlist-total-count');
  const acqEl = document.getElementById('wishlist-acquired-count');
  const pendEl = document.getElementById('wishlist-pending-count');
  if (totalEl) totalEl.textContent = totalCount;
  if (acqEl) acqEl.textContent = acquiredCount;
  if (pendEl) pendEl.textContent = pendingCount;

  // Update filter tab count badges
  const tabAll = document.getElementById('wtab-count-all');
  const tabPend = document.getElementById('wtab-count-pending');
  const tabAcq = document.getElementById('wtab-count-acquired');
  if (tabAll) tabAll.textContent = totalCount;
  if (tabPend) tabPend.textContent = pendingCount;
  if (tabAcq) tabAcq.textContent = acquiredCount;

  // Filter items
  let filtered = wishlist;
  if (currentWishlistFilter === 'pending') {
    filtered = wishlist.filter(w => !w.acquired);
  } else if (currentWishlistFilter === 'acquired') {
    filtered = wishlist.filter(w => w.acquired);
  }

  if (filtered.length === 0) {
    let emptyMsg = 'Belum ada barang impian di Vision Board';
    if (currentWishlistFilter === 'pending') emptyMsg = 'Luar biasa! Semua barang impianmu sudah terwujud 🎉';
    if (currentWishlistFilter === 'acquired') emptyMsg = 'Belum ada impian yang ditandai terwujud. Semangat ikhtiar! 💪';

    container.innerHTML = `
      <div class="wishlist-empty-state">
        <span style="font-size: 2.2rem;">🎯</span>
        <p style="margin: 0; font-weight: 500; font-size: 0.95rem;">${emptyMsg}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(item => {
    let costDisplay = item.cost ? item.cost.trim() : '';
    if (costDisplay && !costDisplay.toLowerCase().startsWith('rp') && !costDisplay.startsWith('~')) {
      costDisplay = `Rp ${costDisplay}`;
    }

    let rawImg = item.image_url || '';
    if (!rawImg) {
      try { rawImg = localStorage.getItem(`wishlist_img_${item.id}`) || ''; } catch (e) {}
    }
    const displayImg = /^(?:\/media\/|https?:\/\/)/i.test(String(rawImg).trim()) ? String(rawImg).trim() : '';
    const safeIdAttr = escapeHTML(item.id);
    const safeIdJs = escapeJsArg(item.id);

    return `
      <div class="wishlist-card ${item.acquired ? 'acquired' : ''}" data-id="${safeIdAttr}">
        <div class="wishlist-card-media">
          ${displayImg ? 
            `<img src="${escapeHTML(displayImg)}" alt="${escapeHTML(item.name)}" class="wishlist-card-img" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
             <div class="wishlist-img-placeholder" style="display: none;">✨</div>` :
            `<div class="wishlist-img-placeholder">✨</div>`
          }
          <button type="button" class="btn-card-edit-photo" onclick="triggerCardPhotoUpload('${safeIdJs}', event)" title="Ubah / Pasang Foto">
            📷
          </button>
          <span class="wishlist-status-badge ${item.acquired ? 'badge-acquired' : 'badge-pending'}">
            ${item.acquired ? '🎉 Terwujud' : '⏳ Diimpikan'}
          </span>
        </div>
        <div class="wishlist-card-body">
          <h3 class="wishlist-card-title">${escapeHTML(item.name)}</h3>
          <div class="wishlist-card-price">
            <span class="price-icon">💰</span>
            <span class="price-val">${escapeHTML(costDisplay || 'Estimasi belum diisi')}</span>
          </div>
        </div>
        <div class="wishlist-card-footer">
          <button type="button" class="btn-toggle-acquire ${item.acquired ? 'is-acquired' : ''}" onclick="toggleWishlistAcquired('${safeIdJs}')">
            ${item.acquired ? '✓ Sudah Terwujud' : '🎉 Tandai Terbeli'}
          </button>
          <button type="button" class="btn-delete-wishlist" onclick="deleteWishlistItem('${safeIdJs}')" title="Hapus impian">
            ✕
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function addWishlistItem() {
  if (!wishlistLoaded) {
    showToast('⚠️ Vision Board belum selesai dimuat, coba refresh dulu.');
    return;
  }
  const nameEl = document.getElementById('wishlist-name-input');
  const costEl = document.getElementById('wishlist-cost-input');
  const urlInput = document.getElementById('wishlist-img-input');

  if (!nameEl) return;
  const name = nameEl.value.trim();
  if (!name) {
    showToast('⚠️ Masukkan nama barang impian');
    return;
  }

  const cost = costEl ? costEl.value.trim() : '';
  const imageUrl = stagedWishlistImageUrl || (urlInput ? urlInput.value.trim() : '');

  const item = {
    id: generateId(),
    name,
    cost,
    image_url: imageUrl,
    acquired: false,
    created_at: new Date().toISOString()
  };

  if (imageUrl) {
    try { localStorage.setItem(`wishlist_img_${item.id}`, imageUrl); } catch (e) {}
  }

  wishlist.unshift(item);
  nameEl.value = '';
  if (costEl) costEl.value = '';
  clearWishlistPhotoPreview();

  renderWishlist();
  saveWishlist();
  showToast(`✨ "${name}" ditambahkan ke Vision Board!`);
}

function toggleWishlistAcquired(id) {
  const item = wishlist.find(w => w.id === id);
  if (!item) return;
  item.acquired = !item.acquired;
  if (item.acquired) {
    item.acquired_at = new Date().toISOString();
    playHapticSound('check');
    showToast(`🎉 Alhamdulillah! "${item.name}" berhasil terwujud!`);
  } else {
    delete item.acquired_at;
  }
  renderWishlist();
  saveWishlist();
}

function deleteWishlistItem(id) {
  if (!wishlistLoaded) return;
  const item = wishlist.find(w => w.id === id);
  const name = item ? item.name : 'Item';
  wishlist = wishlist.filter(w => w.id !== id);
  try { localStorage.removeItem(`wishlist_img_${id}`); } catch (e) {}
  renderWishlist();
  saveWishlist();
  showToast(`🗑️ "${name}" dihapus dari Vision Board`);
}

function saveWishlist() {
  if (!wishlistLoaded) return;
  fetch(`${API_BASE}/api/wishlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wishlist)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .catch(err => {
      console.error('saveWishlist error:', err);
      showToast('⚠️ Gagal menyimpan Vision Board ke server');
    });
}

// ─── SECTION 11: ON THIS DAY (MEMORI HARI INI) ────────────────

function loadOnThisDay() {
  const parts = currentDate.split('-');
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];

  fetch(`${API_BASE}/api/onthisday?month=${month}&day=${day}&current_year=${year}`)
    .then(r => r.json())
    .then(entries => {
      const listEl = document.getElementById('onthisday-list');
      if (!listEl) return;
      listEl.innerHTML = '';

      if (!entries || entries.length === 0) {
        listEl.innerHTML = '<div class="onthisday-empty">Belum ada memori di tanggal ini dari tahun-tahun sebelumnya</div>';
        return;
      }

      entries.forEach(entry => {
        const item = document.createElement('div');
        item.className = 'onthisday-item';

        const yearStr = entry.date ? entry.date.split('-')[0] : '';
        const currentYear = new Date(currentDate + 'T12:00:00').getFullYear();
        const diff = currentYear - parseInt(yearStr, 10);
        const diffText = diff > 0 ? `${diff} Tahun Lalu` : yearStr;

        const badge = document.createElement('span');
        badge.className = 'onthisday-year-badge';
        badge.textContent = `📅 ${yearStr} (${diffText})`;

        const titleEl = document.createElement('div');
        titleEl.className = 'onthisday-title';
        titleEl.textContent = entry.title || 'Tanpa Judul';

        const snippetEl = document.createElement('div');
        snippetEl.className = 'onthisday-snippet';
        snippetEl.textContent = entry.snippet || '';

        item.appendChild(badge);
        item.appendChild(titleEl);
        if (entry.snippet) item.appendChild(snippetEl);

        item.addEventListener('click', () => navigateToDate(entry.date));
        listEl.appendChild(item);
      });
    })
    .catch(err => console.error('loadOnThisDay error:', err));
}

// ─── SECTION 12: NAVIGATION & TABS ────────────────────────────

function navigateToDate(date) {
  // Switch view BEFORE updating active highlight; showEditor handles saving previous date safely
  showEditor(date);
  const allItems = document.querySelectorAll('.journal-entry-item');
  allItems.forEach(item => {
    item.classList.toggle('active', item.dataset.date === date);
  });
  toggleJournalArchiveDrawer(false);
}

// ─── SECTION 12.5: HEALTH ROADMAP ─────────────────────────────

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeJsArg(str) {
  if (str === null || str === undefined) return '';
  const jsEscaped = String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return escapeHTML(jsEscaped);
}

let healthRoadmapData = null;
let activeHealthPhaseIndex = 0;
let currentHealthTab = 'roadmap';

function switchHealthTab(tabName) {
  currentHealthTab = tabName;
  const btnRoadmap = document.getElementById('tab-btn-roadmap');
  const btnImmunity = document.getElementById('tab-btn-immunity');
  const btnCircadian = document.getElementById('tab-btn-circadian');
  const btnPmo = document.getElementById('tab-btn-pmo');
  const paneRoadmap = document.getElementById('health-tab-roadmap');
  const paneImmunity = document.getElementById('health-tab-immunity');
  const paneCircadian = document.getElementById('health-tab-circadian');
  const panePmo = document.getElementById('health-tab-pmo');

  if (btnRoadmap) btnRoadmap.classList.toggle('active', tabName === 'roadmap');
  if (btnImmunity) btnImmunity.classList.toggle('active', tabName === 'immunity');
  if (btnCircadian) btnCircadian.classList.toggle('active', tabName === 'circadian');
  if (btnPmo) btnPmo.classList.toggle('active', tabName === 'pmo');

  if (paneRoadmap) paneRoadmap.classList.toggle('hidden', tabName !== 'roadmap');
  if (paneImmunity) paneImmunity.classList.toggle('hidden', tabName !== 'immunity');
  if (paneCircadian) paneCircadian.classList.toggle('hidden', tabName !== 'circadian');
  if (panePmo) panePmo.classList.toggle('hidden', tabName !== 'pmo');

  if (tabName === 'immunity') {
    renderImmunityPillars();
  } else if (tabName === 'circadian') {
    renderCircadianProtocol();
  } else if (tabName === 'pmo') {
    loadPmoTracker();
  }
}

function renderImmunityPillars() {
  const grid = document.getElementById('immunity-pillars-grid');
  const introEl = document.getElementById('immunity-intro-text');
  if (!grid) return;

  if (healthRoadmapData && healthRoadmapData.immunity_intro && introEl) {
    introEl.textContent = healthRoadmapData.immunity_intro;
  }

  const pillars = (healthRoadmapData && Array.isArray(healthRoadmapData.immunity_pillars))
    ? healthRoadmapData.immunity_pillars
    : [];

  if (pillars.length === 0) {
    grid.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">Memuat tips imunitas...</div>';
    return;
  }

  grid.innerHTML = pillars.map(p => `
    <div class="immunity-pillar-card">
      <div class="pillar-header">
        <div class="pillar-icon">${p.icon}</div>
        <div class="pillar-title-wrap">
          <h3 class="pillar-title">${escapeHTML(p.title)}</h3>
          <span class="pillar-subtitle">${escapeHTML(p.subtitle || '')}</span>
        </div>
      </div>
      <div class="pillar-points-list">
        ${(p.points || []).map(pt => `
          <div class="pillar-point-item">
            <span class="point-dot">•</span>
            <div class="point-content">
              <strong>${escapeHTML(pt.heading)}:</strong> ${escapeHTML(pt.desc)}
            </div>
          </div>
        `).join('')}
      </div>
      ${p.id === 'pillar-1' ? `
        <div class="pillar-quick-link" onclick="switchHealthTab('circadian')" title="Buka detail jam biologis dari pagi hingga kasur">
          <span>⏰ Buka Panduan Jam Biologis Lengkap →</span>
        </div>
      ` : ''}
    </div>
  `).join('');
}

function renderCircadianProtocol() {
  const container = document.getElementById('circadian-stages-container');
  const introEl = document.getElementById('circadian-intro-text');
  const goldenEl = document.getElementById('circadian-golden-rule-text');
  if (!container) return;

  const circ = healthRoadmapData && healthRoadmapData.circadian_protocol;
  if (!circ) {
    container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">Memuat panduan ritme sirkadian...</div>';
    return;
  }

  if (introEl && circ.intro) {
    introEl.textContent = circ.intro;
  }
  if (goldenEl && circ.golden_rule) {
    goldenEl.innerHTML = escapeHTML(circ.golden_rule).replace(
      'Majukan jam tidurmu bertahap 20–30 menit lebih awal setiap 3 hari sekali',
      '<strong>Majukan jam tidurmu bertahap 20–30 menit lebih awal setiap 3 hari sekali</strong>'
    );
  }

  const stages = circ.stages || [];
  if (stages.length === 0) {
    container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">Tidak ada tahapan sirkadian.</div>';
    return;
  }

  container.innerHTML = stages.map(st => `
    <div class="circadian-stage-card">
      <div class="circadian-stage-header">
        <div class="stage-title-wrap">
          <div class="stage-icon">${st.icon || '⏰'}</div>
          <div>
            <div class="stage-title">${escapeHTML(st.title)}</div>
          </div>
        </div>
        <span class="stage-badge">${escapeHTML(st.time || st.badge || '')}</span>
      </div>
      <div class="stage-items-list">
        ${(st.items || []).map(it => `
          <div class="stage-item">
            <span class="stage-item-dot">•</span>
            <div class="stage-item-content">
              <strong>${escapeHTML(it.heading)}:</strong> ${escapeHTML(it.desc)}
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function loadHealthRoadmap() {
  fetch(`${API_BASE}/api/health-roadmap`)
    .then(r => r.json())
    .then(data => {
      healthRoadmapData = data;
      renderDashboardHealthCard();
      if (currentHealthTab === 'immunity') {
        renderImmunityPillars();
      } else if (currentHealthTab === 'circadian') {
        renderCircadianProtocol();
      }
      if (currentView === 'health') {
        renderHealthModal(activeHealthPhaseIndex);
      }
    })
    .catch(err => console.error('loadHealthRoadmap error:', err));
}

function getFormattedHealthWeightLabel(data) {
  const startW = (data && data.starting_weight) || 104;
  const targetW = (data && data.target_weight) || 70;
  const targetRange = `${targetW}–75 kg`;
  const currW = data && data.current_weight;
  if (currW && Number(currW) !== Number(startW)) {
    return `${currW} kg (dr ${startW}) ➔ ${targetRange}`;
  }
  return `${startW} kg ➔ ${targetRange}`;
}

function renderDashboardHealthCard() {
  const container = document.getElementById('dash-health-items-list');
  const phaseLabel = document.getElementById('dash-health-phase-label');
  const badgeCard = document.getElementById('dash-health-badge-card');
  const dashWeightEl = document.getElementById('dash-health-weight-val');
  const bannerWeightEl = document.getElementById('health-banner-weight-val');

  if (healthRoadmapData) {
    const weightText = getFormattedHealthWeightLabel(healthRoadmapData);
    if (dashWeightEl) dashWeightEl.textContent = weightText;
    if (bannerWeightEl) bannerWeightEl.textContent = weightText;
  }

  if (!container || !healthRoadmapData || !healthRoadmapData.phases) return;

  const currentPhase = healthRoadmapData.phases.find(p => p.status === 'in_progress') || healthRoadmapData.phases[0];
  if (!currentPhase) return;

  if (phaseLabel) phaseLabel.textContent = currentPhase.name;
  const items = currentPhase.action_items || [];
  const doneCount = items.filter(it => it.done).length;
  if (badgeCard) badgeCard.textContent = `${doneCount}/${items.length} Target Tercapai`;

  container.innerHTML = items.map(item => `
    <div class="dash-health-item ${item.done ? 'completed' : ''}" onclick="toggleHealthActionItem('${item.id}', event)">
      <div class="dash-health-checkbox ${item.done ? 'checked' : ''}">
        ${item.done ? '✓' : ''}
      </div>
      <div>
        <strong>${escapeHTML(item.category)}:</strong> ${escapeHTML(item.text)}
      </div>
    </div>
  `).join('');
}

function editCurrentWeight() {
  const existing = (healthRoadmapData && (healthRoadmapData.current_weight || healthRoadmapData.starting_weight)) || 103;
  const input = window.prompt('Masukkan berat badan terkini (kg):', String(existing));
  if (input === null) return;
  const num = parseFloat(input.replace(',', '.'));
  if (isNaN(num) || num < 30 || num > 300) {
    showToast('⚠️ Masukkan berat badan yang valid (30–300 kg)');
    return;
  }

  fetch(`${API_BASE}/api/health-roadmap/weight`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_weight: num })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (res.data) {
        healthRoadmapData = res.data;
      } else if (healthRoadmapData) {
        healthRoadmapData.current_weight = num;
      }
      renderDashboardHealthCard();
      showToast(`✓ Berat badan terkini diperbarui: ${num} kg`);
    })
    .catch(err => {
      console.error('editCurrentWeight error:', err);
      showToast('⚠️ Gagal memperbarui berat badan');
    });
}

function setActiveHealthPhase(idx) {
  activeHealthPhaseIndex = idx;
  renderHealthModal(idx);
}

function renderHealthModal(phaseIdx = 0) {
  if (!healthRoadmapData || !healthRoadmapData.phases) return;

  const stepper = document.getElementById('health-phase-stepper');
  const body = document.getElementById('health-phase-body');
  if (!stepper || !body) return;

  const phases = healthRoadmapData.phases;
  const currentPhase = phases[phaseIdx] || phases[0];

  // Render Stepper Buttons
  stepper.innerHTML = phases.map((phase, i) => {
    const isActive = i === phaseIdx;
    const items = phase.action_items || [];
    const doneCount = items.filter(it => it.done).length;
    return `
      <button type="button" class="health-step-btn ${isActive ? 'active' : ''}" onclick="setActiveHealthPhase(${i})">
        <span>${escapeHTML(phase.name.split(':')[0])}</span>
        <span class="health-step-pill-badge">${doneCount}/${items.length}</span>
      </button>
    `;
  }).join('');

  // Render Phase Detail in Body
  const items = currentPhase.action_items || [];
  const statusLabel = currentPhase.status === 'in_progress' ? 'Sedang Berjalan' : (currentPhase.status_label || 'Mendatang');

  body.innerHTML = `
    <div class="health-phase-card-detail">
      <div class="phase-detail-top">
        <div class="phase-title-group">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="phase-detail-name">${escapeHTML(currentPhase.name)}</span>
            <span class="health-phase-status ${currentPhase.status === 'in_progress' ? 'in_progress' : 'upcoming'}">${escapeHTML(statusLabel)}</span>
          </div>
          <span class="phase-detail-period">🗓️ ${escapeHTML(currentPhase.period)}</span>
        </div>
        <div class="phase-cost-pill">
          💰 Estimasi: ${escapeHTML(currentPhase.cost_estimate)}
        </div>
      </div>

      <div class="phase-focus-highlight">
        🎯 <strong>Fokus Utama:</strong> ${escapeHTML(currentPhase.focus)}
      </div>

      <table class="health-action-table">
        <thead>
          <tr>
            <th class="health-check-cell" style="text-align: center;">Status</th>
            <th style="width: 22%;">Kategori Target</th>
            <th>Langkah &amp; Rincian Konkret</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(item => `
            <tr>
              <td class="health-check-cell" style="text-align: center;">
                <input type="checkbox" ${item.done ? 'checked' : ''} onchange="toggleHealthActionItem('${escapeJsArg(item.id)}', event)">
              </td>
              <td>
                <span class="health-category-pill">${escapeHTML(item.category)}</span>
              </td>
              <td>
                <span class="health-item-text ${item.done ? 'done' : ''}">${escapeHTML(item.text)}</span>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      ${currentPhase.notes ? `
        <div class="phase-detail-notes">
          💡 <strong>Catatan Strategis:</strong> ${escapeHTML(currentPhase.notes)}
        </div>
      ` : ''}
    </div>
  `;
}

function toggleHealthActionItem(itemId, event) {
  if (event && event.stopPropagation) {
    event.stopPropagation();
  }

  // Optimistic local update
  if (healthRoadmapData && healthRoadmapData.phases) {
    for (const phase of healthRoadmapData.phases) {
      const item = (phase.action_items || []).find(it => it.id === itemId);
      if (item) {
        item.done = !item.done;
        break;
      }
    }
    renderDashboardHealthCard();
    if (currentView === 'health') {
      renderHealthModal(activeHealthPhaseIndex);
    }
  }

  fetch(`${API_BASE}/api/health-roadmap/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: itemId })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      showToast('✓ Progres roadmap kesehatan diperbarui!');
    })
    .catch(err => {
      console.error('toggleHealthActionItem error:', err);
      loadHealthRoadmap();
      showToast('⚠️ Gagal memperbarui progres kesehatan');
    });
}

function copyHealthRoadmapText() {
  if (!healthRoadmapData) {
    showToast('Data kesehatan belum siap.');
    return;
  }

  if (currentHealthTab === 'pmo') {
    const cleanDate = pmoData && pmoData.clean_since ? new Date(pmoData.clean_since) : null;
    const validClean = cleanDate && !isNaN(cleanDate.getTime());
    const diffHours = validClean ? Math.max(0, (Date.now() - cleanDate.getTime()) / 3600000) : 0;
    const days = Math.floor(diffHours / 24);
    const remH = Math.floor(diffHours % 24);
    const summaryText = `=== TRACKER BEBAS PMO & RECOVERY ===\nStreak Saat Ini: ${days} hari ${remH} jam\nRekor Terlama: ${Math.floor((pmoData?.longest_streak_hours || 0) / 24)} hari\nTotal Catatan Relapse: ${pmoData?.total_relapses || 0} kali\nBersih Sejak: ${validClean ? cleanDate.toLocaleString('id-ID') : '-'}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summaryText).then(() => showToast('✓ Ringkasan Bebas PMO disalin!')).catch(() => fallbackCopyText(summaryText));
    } else {
      fallbackCopyText(summaryText);
    }
    return;
  }

  if (currentHealthTab === 'immunity') {
    let immText = `=== 4 PILAR PENINGKAT IMUNITAS TUBUH ===\n`;
    if (healthRoadmapData.immunity_intro) {
      immText += `${healthRoadmapData.immunity_intro}\n\n`;
    }
    (healthRoadmapData.immunity_pillars || []).forEach(p => {
      immText += `[ ${p.title} ]\n`;
      (p.points || []).forEach(pt => {
        immText += `• ${pt.heading}: ${pt.desc}\n`;
      });
      immText += `\n`;
    });
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(immText).then(() => {
        showToast('✓ 4 Pilar Imunitas disalin ke clipboard!');
      }).catch(() => {
        fallbackCopyText(immText);
      });
    } else {
      fallbackCopyText(immText);
    }
    return;
  }

  if (currentHealthTab === 'circadian') {
    const circ = healthRoadmapData.circadian_protocol;
    if (!circ) {
      showToast('Data sirkadian belum siap.');
      return;
    }
    let circText = `=== ${circ.title ? circ.title.toUpperCase() : 'RITME SIRKADIAN & JAM BIOLOGIS'} ===\n`;
    if (circ.intro) {
      circText += `${circ.intro}\n\n`;
    }
    (circ.stages || []).forEach(st => {
      circText += `[ ${st.title} ] (${st.time || ''})\n`;
      (st.items || []).forEach(it => {
        circText += `• ${it.heading}: ${it.desc}\n`;
      });
      circText += `\n`;
    });
    if (circ.golden_rule) {
      circText += `[ PRINSIP PENYESUAIAN BERTAHAP ]\n${circ.golden_rule}\n`;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(circText).then(() => {
        showToast('✓ Protokol Ritme Sirkadian disalin ke clipboard!');
      }).catch(() => {
        fallbackCopyText(circText);
      });
    } else {
      fallbackCopyText(circText);
    }
    return;
  }

  if (!healthRoadmapData.phases) {
    showToast('Data roadmap belum siap.');
    return;
  }

  let text = `=== ROADMAP KESEHATAN & PEMULIHAN FISIK ===\nTarget BB: ${healthRoadmapData.starting_weight || 104} kg ➔ ${healthRoadmapData.target_weight || 70} kg\n\n`;

  healthRoadmapData.phases.forEach((p, idx) => {
    text += `[ ${p.name.toUpperCase()} ]\n`;
    text += `Waktu: ${p.period}\n`;
    text += `Fokus: ${p.focus}\n`;
    text += `Estimasi Biaya: ${p.cost_estimate}\n`;
    text += `Langkah Konkret:\n`;
    (p.action_items || []).forEach(item => {
      const mark = item.done ? '[x]' : '[ ]';
      text += `  ${mark} ${item.category}: ${item.text}\n`;
    });
    if (p.notes) {
      text += `Catatan: ${p.notes}\n`;
    }
    text += `\n`;
  });

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('✓ Ringkasan roadmap kesehatan disalin ke clipboard!');
    }).catch(() => {
      fallbackCopyText(text);
    });
  } else {
    fallbackCopyText(text);
  }
}

function fallbackCopyText(text, successMsg = '✓ Berhasil disalin ke clipboard!') {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    const ok = document.execCommand('copy');
    if (ok) {
      showToast(successMsg);
    } else {
      showToast('Gagal menyalin teks.');
    }
  } catch (e) {
    showToast('Gagal menyalin teks.');
  }
  document.body.removeChild(ta);
}

// ─── SECTION 12.5: PMO RELAPSE & RECOVERY TRACKER ─────────────

const PMO_DEFAULT_CLEAN_SINCE = '2026-11-21T09:30:00+07:00';

let pmoData = {
  clean_since: localStorage.getItem('pmo_clean_since') || PMO_DEFAULT_CLEAN_SINCE,
  current_streak_hours: 0,
  longest_streak_hours: 0,
  total_relapses: 1,
  relapses: [{
    id: 'pmo_init_20261121',
    relapse_at: localStorage.getItem('pmo_clean_since') || PMO_DEFAULT_CLEAN_SINCE,
    trigger: 'Dorongan pagi / rutinitas rentan',
    mood_before: 'Gelisah / Kelelahan',
    notes: 'Relapse awal pencatatan sistem Journal OS No-PMO Tracker. Titik balik untuk bangkit, evaluasi pemicu, dan pulih total secara permanen.',
    streak_before_hours: 0
  }]
};

let pmoTimerInterval = null;
let pmoBreathingInterval = null;

const PMO_MILESTONES = [
  { hours: 24, name: '24 Jam (Reset Dopamin Awal)', desc: 'Reseptor dopamin mulai beristirahat dari stimulasi supranormal. Detoks awal dimulai.', badge: 'Hari ke-1' },
  { hours: 72, name: '3 Hari (Lewati Chaser Effect)', desc: 'Puncak sakau dan dorongan kompulsif terberat terlewati. Kemenangan pertama yang sangat krusial.', badge: 'Hari ke-3' },
  { hours: 168, name: '7 Hari (Lonjakan Testosteron & Energi)', desc: 'Kadar testosteron alami tubuh memuncak. Energi fisik dan motivasi bangkit signifikan.', badge: 'Hari ke-7' },
  { hours: 336, name: '14 Hari (Fokus & Bebas Brain Fog)', desc: 'Prefrontal cortex kembali mengendalikan impuls. Daya tangkap belajar CPNS jauh lebih tajam.', badge: 'Minggu ke-2' },
  { hours: 720, name: '30 Hari (Re-wiring Sirkuit Reward)', desc: 'Jalur neural baru terbentuk. Kesenangan alami hidup (makanan, sholat, interaksi) kembali peka.', badge: 'Bulan ke-1' },
  { hours: 1440, name: '60 Hari (Stabilitas Emosi & Ketenangan)', desc: 'Kecemasan sosial mereda, rasa bersalah hilang, pandangan terhadap wanita menjadi mulia & sehat.', badge: 'Bulan ke-2' },
  { hours: 2160, name: '90 Hari (Full Brain Reboot)', desc: 'Pemulihan plastisitas otak tuntas. Selamat, kamu telah merestart sirkuit hidupmu secara utuh!', badge: 'Bulan ke-3' }
];

function loadPmoTracker() {
  fetch(`${API_BASE}/api/pmo`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      if (data && data.clean_since) {
        pmoData = data;
        localStorage.setItem('pmo_clean_since', data.clean_since);
        renderPmoStats();
        renderPmoHistory();
        updatePmoTimerTick();
      }
    })
    .catch(err => {
      console.warn('loadPmoTracker: using local fallback state', err);
      renderPmoStats();
      renderPmoHistory();
      updatePmoTimerTick();
    });
}

function startPmoTimer() {
  if (pmoTimerInterval) clearInterval(pmoTimerInterval);
  updatePmoTimerTick();
  pmoTimerInterval = setInterval(updatePmoTimerTick, 1000);
}

let lastPmoMilestoneMask = '';

function _getLocalIsoOffsetSuffix() {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `:00${sign}${hh}:${mm}`;
}

function updatePmoTimerTick() {
  if (!pmoData || !pmoData.clean_since) return;

  const cleanDate = new Date(pmoData.clean_since);
  if (isNaN(cleanDate.getTime())) return;
  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - cleanDate.getTime());

  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const currentTotalHours = diffMs / (1000 * 3600);

  const padHours = String(hours).padStart(2, '0');
  const padMins = String(minutes).padStart(2, '0');
  const padSecs = String(seconds).padStart(2, '0');

  const elDays = document.getElementById('pmo-timer-days');
  const elHours = document.getElementById('pmo-timer-hours');
  const elMins = document.getElementById('pmo-timer-minutes');
  const elSecs = document.getElementById('pmo-timer-seconds');

  if (elDays) elDays.textContent = days;
  if (elHours) elHours.textContent = padHours;
  if (elMins) elMins.textContent = padMins;
  if (elSecs) elSecs.textContent = padSecs;

  const headerPmoTimer = document.getElementById('header-pmo-timer');
  if (headerPmoTimer) {
    headerPmoTimer.textContent = days > 0
      ? `${days}h ${padHours}j ${padMins}m ${padSecs}d`
      : `${padHours}j ${padMins}m ${padSecs}d`;
  }

  const subnavTag = document.getElementById('subnav-pmo-streak-tag');
  if (subnavTag) {
    subnavTag.textContent = days > 0 ? `${days} Hari` : `${padHours}j ${padMins}m ${padSecs}d`;
  }

  // Keep current streak stat card & hero stage badge synced live
  const elCurrent = document.getElementById('pmo-stat-current');
  if (elCurrent) {
    elCurrent.textContent = days > 0 ? `${days}h ${hours}j` : `${Math.floor(currentTotalHours)} Jam`;
  }
  const stageBadge = document.getElementById('pmo-hero-stage-badge');
  if (stageBadge) {
    if (days >= 90) stageBadge.textContent = '🏆 Fase 4: Full Reboot & Konsistensi Permanen';
    else if (days >= 30) stageBadge.textContent = '🧠 Fase 3: Remodeling Sirkuit Reward (30+ Hari)';
    else if (days >= 7) stageBadge.textContent = '⚡ Fase 2: Stabilisasi Dopamin & Energi';
    else stageBadge.textContent = '⚔️ Fase 1: Detoks Awal & Chaser Effect';
  }

  // Milestone Progress Bar & Target Text
  let nextMilestone = PMO_MILESTONES.find(m => currentTotalHours < m.hours) || PMO_MILESTONES[PMO_MILESTONES.length - 1];
  let prevHours = 0;
  const milestoneIndex = PMO_MILESTONES.indexOf(nextMilestone);
  if (milestoneIndex > 0) {
    prevHours = PMO_MILESTONES[milestoneIndex - 1].hours;
  }

  const milestoneRange = Math.max(1, nextMilestone.hours - prevHours);
  const progressInMilestone = Math.max(0, Math.min(milestoneRange, currentTotalHours - prevHours));
  const percent = Math.min(100, Math.round((progressInMilestone / milestoneRange) * 100));

  const bar = document.getElementById('pmo-milestone-bar');
  const targetText = document.getElementById('pmo-milestone-target-text');
  const percentText = document.getElementById('pmo-milestone-percent-text');

  if (bar) bar.style.width = `${percent}%`;
  if (percentText) percentText.textContent = `${percent}%`;
  if (targetText) {
    if (currentTotalHours >= 2160) {
      targetText.innerHTML = `🏆 <strong>Full Reboot 90 Hari Tercapai! Terus Istiqomah!</strong>`;
    } else {
      targetText.innerHTML = `🎯 Target Terdekat: <strong>${escapeHTML(nextMilestone.name)}</strong>`;
    }
  }

  const mask = PMO_MILESTONES.map(m => (currentTotalHours >= m.hours ? '1' : '0')).join('');
  if (mask !== lastPmoMilestoneMask) {
    lastPmoMilestoneMask = mask;
    renderPmoMilestones(currentTotalHours);
  }
}

// Start timer immediately upon script evaluation
startPmoTimer();

function renderPmoStats() {
  if (!pmoData) return;

  const currentHours = pmoData.current_streak_hours || 0;
  const longestHours = Math.max(currentHours, pmoData.longest_streak_hours || 0);

  const elCurrent = document.getElementById('pmo-stat-current');
  const elLongest = document.getElementById('pmo-stat-longest');
  const elTotal = document.getElementById('pmo-stat-total');
  const elSince = document.getElementById('pmo-stat-clean-since');
  const elHeroSince = document.getElementById('pmo-hero-since-label');

  if (elCurrent) {
    const curDays = Math.floor(currentHours / 24);
    const curRemHours = Math.floor(currentHours % 24);
    elCurrent.textContent = curDays > 0 ? `${curDays}h ${curRemHours}j` : `${Math.floor(currentHours)} Jam`;
  }

  if (elLongest) {
    const lonDays = Math.floor(longestHours / 24);
    const lonRemHours = Math.floor(longestHours % 24);
    elLongest.textContent = lonDays > 0 ? `${lonDays}h ${lonRemHours}j` : `${Math.floor(longestHours)} Jam`;
  }

  if (elTotal) {
    elTotal.textContent = `${pmoData.total_relapses || 0} Kali`;
  }

  if (pmoData.clean_since) {
    const cd = new Date(pmoData.clean_since);
    if (!isNaN(cd.getTime())) {
      const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
      const formatted = `${cd.getDate()} ${monthNames[cd.getMonth()]}, ${String(cd.getHours()).padStart(2,'0')}:${String(cd.getMinutes()).padStart(2,'0')} WIB`;
      if (elSince) elSince.textContent = formatted;
      if (elHeroSince) elHeroSince.textContent = `Bersih Sejak: ${formatted}`;
    }
  }
}

function renderPmoMilestones(currentTotalHours) {
  const container = document.getElementById('pmo-milestones-grid');
  if (!container) return;

  let firstUnachievedFound = false;

  container.innerHTML = PMO_MILESTONES.map(m => {
    const isAchieved = currentTotalHours >= m.hours;
    let isActiveTarget = false;
    if (!isAchieved && !firstUnachievedFound) {
      isActiveTarget = true;
      firstUnachievedFound = true;
    }

    const cardClass = isAchieved ? 'achieved' : (isActiveTarget ? 'active-target' : 'locked');
    const badgeText = isAchieved ? '✓ Tercapai' : (isActiveTarget ? '🔥 Target Saat Ini' : `🔒 ${m.badge}`);

    return `
      <div class="pmo-milestone-card ${cardClass}">
        <div class="pmo-milestone-card-top">
          <span class="pmo-milestone-badge">${badgeText}</span>
          <span style="font-size:0.75rem;font-family:var(--font-mono);font-weight:700;color:var(--text-muted);">${m.hours} Jam</span>
        </div>
        <div class="pmo-milestone-title">${escapeHTML(m.name)}</div>
        <p class="pmo-milestone-desc">${escapeHTML(m.desc)}</p>
      </div>
    `;
  }).join('');
}

function renderPmoHistory() {
  const container = document.getElementById('pmo-relapse-history-list');
  if (!container || !pmoData) return;

  const list = pmoData.relapses || [];
  if (list.length === 0) {
    container.innerHTML = `
      <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">
        Belum ada riwayat relapse yang tercatat. Tetap kuat dan istiqomah!
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(item => {
    const d = new Date(item.relapse_at);
    const dayNames = ['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
    const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    const timeStr = isNaN(d.getTime())
      ? escapeHTML(item.relapse_at || '-')
      : `${dayNames[d.getDay()]}, ${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()} — ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')} WIB`;

    const streakHours = floatOrZero(item.streak_before_hours);
    const streakDays = Math.floor(streakHours / 24);
    const streakRemHours = Math.floor(streakHours % 24);
    const streakText = streakHours > 0
      ? (streakDays > 0 ? `Bertahan: ${streakDays} hari ${streakRemHours} jam` : `Bertahan: ${streakHours} jam`)
      : 'Titik Awal Catatan';

    return `
      <div class="pmo-relapse-item" id="pmo-item-${escapeHTML(item.id)}">
        <div class="pmo-relapse-left">
          <div class="pmo-relapse-header-line">
            <span class="pmo-relapse-date">📅 ${timeStr}</span>
            <span class="pmo-relapse-trigger-pill">${escapeHTML(item.trigger || 'Tidak disebutkan')}</span>
            <span class="pmo-relapse-streak-badge">⏱️ ${streakText}</span>
          </div>
          ${item.notes ? `<div class="pmo-relapse-notes">💡 ${escapeHTML(item.notes)}</div>` : ''}
          ${item.mood_before ? `<div style="font-size:0.73rem;color:var(--text-muted);margin-top:2px;">Suasana hati: ${escapeHTML(item.mood_before)}</div>` : ''}
        </div>
        <button type="button" class="pmo-relapse-delete-btn" onclick="deletePmoRelapse('${escapeJsArg(item.id)}')" title="Hapus catatan ini">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    `;
  }).join('');
}

function floatOrZero(val) {
  const n = parseFloat(val);
  return isNaN(n) ? 0 : n;
}

// PMO Modals logic
function openPmoRelapseModal() {
  const modal = document.getElementById('modal-pmo-relapse');
  const inputDt = document.getElementById('pmo-form-datetime');
  const inputMood = document.getElementById('pmo-form-mood');
  const inputNotes = document.getElementById('pmo-form-notes');

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const localIso = `${year}-${month}-${day}T${hours}:${minutes}`;

  if (inputDt) inputDt.value = localIso;
  if (inputMood) inputMood.value = '';
  if (inputNotes) inputNotes.value = '';

  if (modal) modal.classList.remove('hidden');
}

function closePmoRelapseModal() {
  const modal = document.getElementById('modal-pmo-relapse');
  if (modal) modal.classList.add('hidden');
}

function submitPmoRelapseForm() {
  const dtInput = document.getElementById('pmo-form-datetime');
  const trInput = document.getElementById('pmo-form-trigger');
  const moodInput = document.getElementById('pmo-form-mood');
  const notesInput = document.getElementById('pmo-form-notes');

  if (!dtInput || !dtInput.value) {
    showToast('Pilih waktu kejadian!');
    return;
  }

  const payload = {
    relapse_at: dtInput.value + _getLocalIsoOffsetSuffix(),
    trigger: trInput ? trInput.value : '',
    mood_before: moodInput ? moodInput.value.trim() : '',
    notes: notesInput ? notesInput.value.trim() : ''
  };

  fetch(`${API_BASE}/api/pmo/relapse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      closePmoRelapseModal();
      playHapticSound('lock');
      showToast('Relapse dicatat. Tarik napas dalam-dalam, segera bangkit & pulihkan fokus!');
      loadPmoTracker();
    })
    .catch(err => {
      console.error('submitPmoRelapseForm error:', err);
      showToast('Gagal mencatat relapse.');
    });
}

function deletePmoRelapse(id) {
  if (!confirm('Hapus catatan relapse ini dari riwayat?')) return;

  fetch(`${API_BASE}/api/pmo/relapse/${id}`, {
    method: 'DELETE'
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      showToast('✓ Catatan relapse dihapus.');
      loadPmoTracker();
    })
    .catch(err => {
      console.error('deletePmoRelapse error:', err);
      showToast('Gagal menghapus catatan.');
    });
}

function openPmoResetModal() {
  const modal = document.getElementById('modal-pmo-reset');
  const inputDt = document.getElementById('pmo-reset-input-datetime');

  if (pmoData && pmoData.clean_since && inputDt) {
    const cd = new Date(pmoData.clean_since);
    if (!isNaN(cd.getTime())) {
      const year = cd.getFullYear();
      const month = String(cd.getMonth() + 1).padStart(2, '0');
      const day = String(cd.getDate()).padStart(2, '0');
      const hours = String(cd.getHours()).padStart(2, '0');
      const minutes = String(cd.getMinutes()).padStart(2, '0');
      inputDt.value = `${year}-${month}-${day}T${hours}:${minutes}`;
    }
  }

  if (modal) modal.classList.remove('hidden');
}

function closePmoResetModal() {
  const modal = document.getElementById('modal-pmo-reset');
  if (modal) modal.classList.add('hidden');
}

function submitPmoResetForm() {
  const inputDt = document.getElementById('pmo-reset-input-datetime');
  if (!inputDt || !inputDt.value) return;

  const payload = {
    clean_since: inputDt.value + _getLocalIsoOffsetSuffix()
  };

  fetch(`${API_BASE}/api/pmo/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(() => {
      closePmoResetModal();
      showToast('✓ Waktu awal bersih berhasil diperbarui!');
      loadPmoTracker();
    })
    .catch(err => {
      console.error('submitPmoResetForm error:', err);
      showToast('Gagal memperbarui waktu.');
    });
}

// SOS Urge Protocol logic (4-7-8 Breathing Loop)
function openPmoSosModal() {
  const modal = document.getElementById('modal-pmo-sos');
  if (modal) modal.classList.remove('hidden');
  playHapticSound('check');

  startBreathingLoop();
}

function closePmoSosModal(isCalmed = false) {
  const modal = document.getElementById('modal-pmo-sos');
  if (modal) modal.classList.add('hidden');

  if (pmoBreathingInterval) {
    clearTimeout(pmoBreathingInterval);
    pmoBreathingInterval = null;
  }

  if (isCalmed) {
    playHapticSound('unlock');
    showToast('🏆 Luar biasa! Kamu berhasil menaklukkan dorongan nafsu dan tetap istiqomah!');
  }
}

function startBreathingLoop() {
  const circle = document.getElementById('pmo-breathing-circle');
  const text = document.getElementById('pmo-breathing-text');
  if (!circle || !text) return;

  if (pmoBreathingInterval) clearTimeout(pmoBreathingInterval);

  let state = 0; // 0: inhale (4s), 1: hold (7s), 2: exhale (8s)

  function runCycle() {
    if (state === 0) {
      circle.className = 'pmo-breathing-circle inhale';
      text.textContent = 'Tarik Napas... (4s)';
      state = 1;
      pmoBreathingInterval = setTimeout(runCycle, 4000);
    } else if (state === 1) {
      circle.className = 'pmo-breathing-circle hold';
      text.textContent = 'Tahan Napas... (7s)';
      state = 2;
      pmoBreathingInterval = setTimeout(runCycle, 7000);
    } else {
      circle.className = 'pmo-breathing-circle exhale';
      text.textContent = 'Hembuskan Perlahan... (8s)';
      state = 0;
      pmoBreathingInterval = setTimeout(runCycle, 8000);
    }
  }

  runCycle();
}

// ─── SECTION 13: APP LOCK SCREEN (PASSWORD PROTECTION) ────────

const APP_LOCK_PASS = '24062002';
let isAppLocked = sessionStorage.getItem('journal_os_locked') === 'true';

function initAppLock() {
  if (isAppLocked) {
    showLockOverlay(false);
  }
}

function lockApp() {
  playHapticSound('lock');
  isAppLocked = true;
  sessionStorage.setItem('journal_os_locked', 'true');
  showLockOverlay(true);
}

function showLockOverlay(focusInput = true) {
  const overlay = document.getElementById('lock-overlay');
  const input = document.getElementById('lock-password-input');
  const eyeIcon = document.getElementById('lock-eye-icon');
  const err = document.getElementById('lock-error-msg');
  if (err) err.classList.add('hidden');
  if (input) {
    input.value = '';
    input.type = 'password';
  }
  if (eyeIcon) eyeIcon.textContent = '👁️';

  if (overlay) {
    overlay.classList.remove('hidden');
    overlay.classList.add('active');
  }
  const workspace = document.getElementById('workspace-blur');
  if (workspace) {
    workspace.classList.add('blurred');
    workspace.inert = true;
  }

  if (focusInput && input) {
    setTimeout(() => input.focus(), 60);
  }
}

function handleUnlockSubmit(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('lock-password-input');
  const err = document.getElementById('lock-error-msg');
  const card = document.querySelector('.lock-card');
  if (!input) return;

  const entered = input.value.trim();
  if (entered === APP_LOCK_PASS) {
    // Correct password!
    playHapticSound('unlock');
    isAppLocked = false;
    sessionStorage.removeItem('journal_os_locked');

    const overlay = document.getElementById('lock-overlay');
    if (overlay) {
      overlay.classList.remove('active');
      overlay.classList.add('hidden');
    }
    const workspace = document.getElementById('workspace-blur');
    if (workspace) {
      workspace.classList.remove('blurred');
      workspace.inert = false;
    }

    input.value = '';
    input.type = 'password';
    if (err) err.classList.add('hidden');
    showToast('✓ Kunci dibuka. Selamat datang kembali!');
  } else {
    // Incorrect password
    playHapticSound('error');
    if (err) err.classList.remove('hidden');
    if (card) {
      card.classList.remove('shake');
      void card.offsetWidth; // trigger reflow
      card.classList.add('shake');
    }
    input.value = '';
    input.focus();
  }
}

function toggleLockPasswordVisibility() {
  const input = document.getElementById('lock-password-input');
  const icon = document.getElementById('lock-eye-icon');
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.textContent = '🙈';
  } else {
    input.type = 'password';
    if (icon) icon.textContent = '👁️';
  }
}

function exportDataBackup() {
  showToast('Sedang menyiapkan unduhan backup .ZIP...');
  fetch(`${API_BASE}/api/backup/export`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.blob();
    })
    .then(blob => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `journal_os_backup_${getTodayDate()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('✓ Unduhan backup .ZIP dimulai!');
    })
    .catch(err => {
      console.error('exportDataBackup error:', err);
      showToast('⚠️ Gagal membuat file backup .ZIP');
    });
}

document.addEventListener('keydown', (e) => {
  if (isAppLocked) return;

  // Shortcut Cmd+S / Ctrl+S: Manual Instant Save
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (isJournalView()) {
      saveJournalImmediately();
      showToast('✓ Catatan berhasil disimpan!');
    }
    return;
  }

  // Shortcut Cmd+K / Ctrl+K: Focus Search Bar (opening journal archive drawer if needed)
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!isJournalView()) {
      switchView('journal');
    }
    toggleJournalArchiveDrawer(true);
    switchSidebarSubTab('archive');
    const searchInput = document.getElementById('sidebar-search-input');
    if (searchInput) {
      setTimeout(() => {
        searchInput.focus();
        searchInput.select();
      }, 40);
    }
    return;
  }

  // ESC key handler: first closes any open modal or slide-over drawer, or blurs focused input, or returns to dashboard
  if (e.key === 'Escape') {
    const locModal = document.getElementById('modal-location-weather');
    if (locModal && !locModal.classList.contains('hidden')) {
      closeLocationModal();
      return;
    }
    const comicModal = document.getElementById('modal-comic');
    if (comicModal && !comicModal.classList.contains('hidden')) {
      closeComicModal();
      return;
    }
    const careerBranchModal = document.getElementById('modal-career-branch');
    if (careerBranchModal && !careerBranchModal.classList.contains('hidden')) {
      closeCareerBranchModal();
      return;
    }
    const careerDailyModal = document.getElementById('modal-career-daily-target');
    if (careerDailyModal && !careerDailyModal.classList.contains('hidden')) {
      closeCareerDailyTargetModal();
      return;
    }
    const scheduleModal = document.getElementById('modal-schedule-block');
    if (scheduleModal && !scheduleModal.classList.contains('hidden')) {
      closeScheduleBlockModal();
      return;
    }
    const relapseModal = document.getElementById('modal-pmo-relapse');
    if (relapseModal && !relapseModal.classList.contains('hidden')) {
      closePmoRelapseModal();
      return;
    }
    const sosModal = document.getElementById('modal-pmo-sos');
    if (sosModal && !sosModal.classList.contains('hidden')) {
      closePmoSosModal();
      return;
    }
    const resetModal = document.getElementById('modal-pmo-reset');
    if (resetModal && !resetModal.classList.contains('hidden')) {
      closePmoResetModal();
      return;
    }
    const archiveDrawer = document.getElementById('journal-archive-drawer');
    if (archiveDrawer && !archiveDrawer.classList.contains('hidden')) {
      toggleJournalArchiveDrawer(false);
      return;
    }
    const leftCol = document.getElementById('left-col');
    if (leftCol && leftCol.classList.contains('mobile-open')) {
      toggleMobileSidebar(false);
      return;
    }
    const rightCol = document.getElementById('right-col');
    if (rightCol && rightCol.classList.contains('drawer-open')) {
      toggleRightSidebar(false);
      return;
    }

    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)) {
      activeEl.blur();
      return;
    }

    if (['schedule', 'career', 'health', 'prayers', 'wishlist', 'bank', 'comics'].includes(currentView)) {
      switchView('dashboard');
      return;
    }
  }
});

// ─── SECTION 13.5: COMICS & READING TRACKER ─────────────────────

let comicsList = [];
let currentComicTypeFilter = 'all';
let currentComicStatusFilter = 'all';
let comicSearchQuery = '';
let isSubmittingComic = false;

const COMIC_STATUS_LABELS = {
  reading: '📖 Sedang Dibaca',
  hiatus: '⏸️ Hiatus',
  completed: '✅ Tamat',
  planned: '📌 Rencana Baca'
};

function loadComics() {
  fetch(`${API_BASE}/api/comics`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      comicsList = Array.isArray(data) ? data : [];
      updateComicStats();
      renderComics();
    })
    .catch(err => console.error('loadComics error:', err));
}

function updateComicStats() {
  const total = comicsList.length;
  const manhwaCount = comicsList.filter(c => (c.type || '').toLowerCase() === 'manhwa').length;
  const manhuaCount = comicsList.filter(c => (c.type || '').toLowerCase() === 'manhua').length;
  const mangaCount = comicsList.filter(c => (c.type || '').toLowerCase() === 'manga').length;

  const headerBadge = document.getElementById('comics-header-badge');
  if (headerBadge) headerBadge.textContent = `${total} Judul`;

  const statAll = document.getElementById('stat-comic-all');
  if (statAll) statAll.textContent = total;

  const statManhwa = document.getElementById('stat-comic-manhwa');
  if (statManhwa) statManhwa.textContent = manhwaCount;

  const statManhua = document.getElementById('stat-comic-manhua');
  if (statManhua) statManhua.textContent = manhuaCount;

  const statManga = document.getElementById('stat-comic-manga');
  if (statManga) statManga.textContent = mangaCount;
}

function setComicTypeFilter(type) {
  currentComicTypeFilter = type;

  // Update pills
  document.querySelectorAll('.comic-type-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });

  // Update stat cards
  const cards = {
    'all': 'stat-card-all',
    'Manhwa': 'stat-card-manhwa',
    'Manhua': 'stat-card-manhua',
    'Manga': 'stat-card-manga'
  };
  Object.keys(cards).forEach(k => {
    const el = document.getElementById(cards[k]);
    if (el) el.classList.toggle('active', k === type);
  });

  renderComics();
}

function setComicStatusFilter(status) {
  currentComicStatusFilter = status || 'all';
  renderComics();
}

function handleComicSearch(val) {
  comicSearchQuery = (val || '').trim().toLowerCase();
  const clearBtn = document.getElementById('comics-search-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !comicSearchQuery);
  renderComics();
}

function clearComicSearch() {
  const input = document.getElementById('comics-search-input');
  if (input) input.value = '';
  comicSearchQuery = '';
  const clearBtn = document.getElementById('comics-search-clear');
  if (clearBtn) clearBtn.classList.add('hidden');
  renderComics();
}

function renderComicCardHtml(c) {
  const typeLower = (c.type || 'manhwa').toLowerCase();
  const safeTypeLower = /^[a-z0-9_-]+$/.test(typeLower) ? typeLower : 'other';
  const badgeClass = `comic-badge-${safeTypeLower}`;
  const flagIcon = typeLower === 'manhwa' ? '🇰🇷' : (typeLower === 'manhua' ? '🇨🇳' : (typeLower === 'manga' ? '🇯🇵' : (typeLower === 'comic' ? '🇺🇸' : '📚')));
  const statusKey = (c.status || 'reading').toLowerCase();
  const safeStatusKey = /^[a-z0-9_-]+$/.test(statusKey) ? statusKey : 'reading';
  const statusLabel = COMIC_STATUS_LABELS[statusKey] || COMIC_STATUS_LABELS.reading;
  const safeUrl = c.url && /^https?:\/\//i.test(c.url.trim()) ? c.url.trim() : '';
  const chapterNum = Math.max(1, parseInt(c.last_chapter, 10) || 1);
  const safeIdAttr = escapeHTML(c.id);
  const safeIdJs = escapeJsArg(c.id);
  const safeTitleJs = escapeJsArg(c.title || '');

  return `
    <div class="comic-card" id="comic-card-${safeIdAttr}">
      <div class="comic-card-header">
        <span class="comic-badge ${badgeClass}">${flagIcon} ${escapeHTML(c.type || 'Manhwa')}</span>
        <div class="comic-card-actions">
          <button type="button" class="btn-comic-action" onclick="openComicModal('${safeIdJs}')" title="Edit Komik">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button type="button" class="btn-comic-action delete" onclick="deleteComic('${safeIdJs}', '${safeTitleJs}')" title="Hapus Komik">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>

      <div class="comic-title" title="${escapeHTML(c.title)}">
        ${escapeHTML(c.title)}
      </div>

      ${(statusKey !== 'reading' || safeUrl || c.notes) ? `
        <div class="comic-meta-row">
          ${statusKey !== 'reading' ? `<span class="comic-status-badge status-${safeStatusKey}">${statusLabel}</span>` : ''}
          ${safeUrl ? `<a href="${escapeHTML(safeUrl)}" target="_blank" rel="noopener noreferrer" class="comic-link-btn">🔗 Baca ↗</a>` : ''}
        </div>
        ${c.notes ? `<div class="comic-meta-notes">${escapeHTML(c.notes)}</div>` : ''}
      ` : ''}

      <div class="comic-chapter-row">
        <div class="comic-stepper">
          <button type="button" class="btn-stepper" onclick="changeComicChapter('${safeIdJs}', -1)" title="Kurang 1 Chapter">-</button>
          <div class="comic-chapter-display" id="comic-ch-num-${safeIdAttr}" onclick="promptSetComicChapter('${safeIdJs}')" title="Klik untuk ubah chapter langsung">
            Ch. ${chapterNum}
          </div>
          <button type="button" class="btn-stepper plus" onclick="changeComicChapter('${safeIdJs}', 1)" title="Tambah 1 Chapter">+1 Ch</button>
        </div>
      </div>
    </div>
  `;
}

function renderComics() {
  const container = document.getElementById('comics-grid-container');
  if (!container) return;

  let filtered = [...comicsList];

  if (currentComicTypeFilter !== 'all') {
    filtered = filtered.filter(c => (c.type || '').toLowerCase() === currentComicTypeFilter.toLowerCase());
  }

  if (currentComicStatusFilter !== 'all') {
    filtered = filtered.filter(c => (c.status || 'reading').toLowerCase() === currentComicStatusFilter.toLowerCase());
  }

  if (comicSearchQuery) {
    filtered = filtered.filter(c =>
      (c.title || '').toLowerCase().includes(comicSearchQuery) ||
      (c.notes || '').toLowerCase().includes(comicSearchQuery)
    );
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="padding: 48px 20px; text-align: center; color: var(--text-muted); background: var(--bg-surface); border: 1px dashed var(--border-light); border-radius: var(--radius-lg); width: 100%;">
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.5; margin-bottom: 10px;"><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></svg>
        <div style="font-size: 0.95rem; font-weight: 700; color: var(--text-main);">Tidak ada komik yang sesuai</div>
        <p style="font-size: 0.82rem; margin-top: 4px; color: var(--text-muted);">Coba ubah kata kunci pencarian atau ganti filter kategori.</p>
      </div>
    `;
    return;
  }

  // Sort: Type priority (Manhwa -> Manhua -> Manga -> Comic) then Title A-Z
  const typePriority = { manhwa: 1, manhua: 2, manga: 3, comic: 4 };
  filtered.sort((a, b) => {
    const tA = (a.type || '').toLowerCase();
    const tB = (b.type || '').toLowerCase();
    const pA = typePriority[tA] || 99;
    const pB = typePriority[tB] || 99;
    if (pA !== pB) return pA - pB;
    return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
  });

  // Group by type for visual section headers
  const groups = {};
  filtered.forEach(c => {
    const rawType = (c.type || 'Manhwa').trim();
    const normType = rawType.charAt(0).toUpperCase() + rawType.slice(1).toLowerCase();
    if (!groups[normType]) groups[normType] = [];
    groups[normType].push(c);
  });

  const orderedTypeKeys = ['Manhwa', 'Manhua', 'Manga', 'Comic', ...Object.keys(groups).filter(k => !['Manhwa', 'Manhua', 'Manga', 'Comic'].includes(k))];

  let sectionsHtml = '';
  orderedTypeKeys.forEach(typeKey => {
    const list = groups[typeKey];
    if (!list || list.length === 0) return;

    const lowerKey = typeKey.toLowerCase();
    const safeLowerKey = /^[a-z0-9_-]+$/.test(lowerKey) ? lowerKey : escapeHTML(lowerKey);
    const flag = lowerKey === 'manhwa' ? '🇰🇷' : (lowerKey === 'manhua' ? '🇨🇳' : (lowerKey === 'manga' ? '🇯🇵' : (lowerKey === 'comic' ? '🇺🇸' : '📚')));
    const displayName = lowerKey === 'manhwa' ? 'Manhwa (Korea)' : (lowerKey === 'manhua' ? 'Manhua (China)' : (lowerKey === 'manga' ? 'Manga (Jepang)' : (lowerKey === 'comic' ? 'Western Comic' : escapeHTML(typeKey))));

    sectionsHtml += `
      <section class="comic-type-section" id="section-comic-${safeLowerKey}">
        <div class="comic-section-header">
          <div class="comic-section-title-wrap">
            <span class="comic-section-flag">${flag}</span>
            <h3 class="comic-section-title">${displayName}</h3>
            <span class="comic-section-count">${list.length} Judul</span>
          </div>
        </div>
        <div class="comics-grid-container">
          ${list.map(renderComicCardHtml).join('')}
        </div>
      </section>
    `;
  });

  container.innerHTML = sectionsHtml;
}

function changeComicChapter(comicId, delta) {
  const comic = comicsList.find(c => c.id === comicId);
  if (!comic) return;

  const prev = Math.max(1, parseInt(comic.last_chapter, 10) || 1);
  const next = Math.max(1, prev + delta);
  if (next === prev) return;

  comic.last_chapter = next;

  // Optimistic UI update
  const el = document.getElementById(`comic-ch-num-${comicId}`);
  if (el) el.textContent = `Ch. ${next}`;

  fetch(`${API_BASE}/api/comics/${encodeURIComponent(comicId)}/chapter`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delta })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (res && res.comic && typeof res.comic.last_chapter === 'number') {
        comic.last_chapter = res.comic.last_chapter;
        if (el) el.textContent = `Ch. ${res.comic.last_chapter}`;
      }
      showToast(`✓ ${comic.title} ➔ Ch. ${comic.last_chapter}`);
    })
    .catch(err => {
      console.error('changeComicChapter error:', err);
      comic.last_chapter = prev;
      if (el) el.textContent = `Ch. ${prev}`;
      showToast('Gagal memperbarui chapter.');
    });
}

function promptSetComicChapter(comicId, currCh) {
  const comic = comicsList.find(c => c.id === comicId);
  const liveCh = Math.max(1, parseInt(comic ? comic.last_chapter : currCh, 10) || 1);
  const input = prompt(`Masukkan nomor chapter untuk "${comic ? comic.title : 'Komik'}":`, liveCh);
  if (input === null) return;
  const num = parseInt(input, 10);
  if (isNaN(num) || num < 1) {
    showToast('Nomor chapter harus berupa angka positif.');
    return;
  }

  const prev = comic ? comic.last_chapter : liveCh;
  if (comic) comic.last_chapter = num;
  const el = document.getElementById(`comic-ch-num-${comicId}`);
  if (el) el.textContent = `Ch. ${num}`;

  fetch(`${API_BASE}/api/comics/${encodeURIComponent(comicId)}/chapter`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ new_chapter: num })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      showToast(`✓ Chapter disetel ke Ch. ${num}`);
    })
    .catch(err => {
      console.error('promptSetComicChapter error:', err);
      if (comic) comic.last_chapter = prev;
      if (el) el.textContent = `Ch. ${prev}`;
      showToast('Gagal memperbarui chapter.');
      loadComics();
    });
}

function openComicModal(comicId = null) {
  const modal = document.getElementById('modal-comic');
  const titleEl = document.getElementById('comic-modal-title');
  const idInput = document.getElementById('comic-form-id');
  const titleInput = document.getElementById('comic-form-title');
  const typeSelect = document.getElementById('comic-form-type');
  const chInput = document.getElementById('comic-form-chapter');
  const statusSelect = document.getElementById('comic-form-status');
  const urlInput = document.getElementById('comic-form-url');
  const notesInput = document.getElementById('comic-form-notes');

  if (!modal) return;

  if (comicId) {
    const c = comicsList.find(item => item.id === comicId);
    if (!c) return;
    if (titleEl) titleEl.textContent = '✏️ Edit Data Komik';
    if (idInput) idInput.value = c.id;
    if (titleInput) titleInput.value = c.title || '';
    if (typeSelect) typeSelect.value = c.type || 'Manhwa';
    if (chInput) chInput.value = c.last_chapter || 1;
    if (statusSelect) statusSelect.value = c.status || 'reading';
    if (urlInput) urlInput.value = c.url || '';
    if (notesInput) notesInput.value = c.notes || '';
  } else {
    if (titleEl) titleEl.textContent = '➕ Tambah Komik Baru';
    if (idInput) idInput.value = '';
    if (titleInput) titleInput.value = '';
    if (typeSelect) typeSelect.value = 'Manhwa';
    if (chInput) chInput.value = '1';
    if (statusSelect) statusSelect.value = 'reading';
    if (urlInput) urlInput.value = '';
    if (notesInput) notesInput.value = '';
  }

  modal.classList.remove('hidden');
  if (titleInput) setTimeout(() => titleInput.focus(), 50);
}

function closeComicModal() {
  const modal = document.getElementById('modal-comic');
  if (modal) modal.classList.add('hidden');
}

function submitComicForm() {
  if (isSubmittingComic) return;
  const id = document.getElementById('comic-form-id').value.trim();
  const title = document.getElementById('comic-form-title').value.trim();
  const type = document.getElementById('comic-form-type').value;
  const chapter = Math.max(1, parseInt(document.getElementById('comic-form-chapter').value, 10) || 1);
  const statusEl = document.getElementById('comic-form-status');
  const urlEl = document.getElementById('comic-form-url');
  const notesEl = document.getElementById('comic-form-notes');

  if (!title) {
    showToast('Judul komik tidak boleh kosong.');
    return;
  }

  const payload = {
    title,
    type,
    last_chapter: chapter,
    status: statusEl ? statusEl.value : 'reading',
    url: urlEl ? urlEl.value.trim() : '',
    notes: notesEl ? notesEl.value.trim() : ''
  };
  if (id) payload.id = id;

  isSubmittingComic = true;
  fetch(`${API_BASE}/api/comics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      closeComicModal();
      showToast(id ? '✓ Data komik diperbarui!' : '✓ Komik baru ditambahkan!');
      loadComics();
    })
    .catch(err => {
      console.error('submitComicForm error:', err);
      showToast('Gagal menyimpan komik.');
    })
    .finally(() => {
      isSubmittingComic = false;
    });
}

function deleteComic(comicId, title) {
  if (!confirm(`Hapus "${title}" dari daftar komik?`)) return;

  fetch(`${API_BASE}/api/comics/${encodeURIComponent(comicId)}`, {
    method: 'DELETE'
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      showToast('✓ Komik berhasil dihapus');
      loadComics();
    })
    .catch(err => {
      console.error('deleteComic error:', err);
      showToast('Gagal menghapus komik.');
    });
}

// ─── SECTION 13.5B: COMIC BARTER UPVOTE (BT) DAILY LOG ─────────

let activeComicTab = 'list'; // 'list' | 'bt'
let comicBtList = [];
let comicBtDate = '';
let comicBtSearchQuery = '';
let comicBtDuplicateId = null;
let isSubmittingComicBt = false;

function normalizeBtName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').replace(/^@+/, '').trim().toLowerCase();
}

function switchComicTab(tab) {
  activeComicTab = tab === 'bt' ? 'bt' : 'list';

  const listBtn = document.getElementById('comic-tab-btn-list');
  const btBtn = document.getElementById('comic-tab-btn-bt');
  const listPane = document.getElementById('comics-tab-list');
  const btPane = document.getElementById('comics-tab-bt');
  const addTopBtn = document.getElementById('btn-add-comic-top');

  if (listBtn) listBtn.classList.toggle('active', activeComicTab === 'list');
  if (btBtn) btBtn.classList.toggle('active', activeComicTab === 'bt');
  if (listPane) listPane.classList.toggle('hidden', activeComicTab !== 'list');
  if (btPane) btPane.classList.toggle('hidden', activeComicTab !== 'bt');
  if (addTopBtn) addTopBtn.classList.toggle('hidden', activeComicTab === 'bt');

  if (activeComicTab === 'bt') {
    if (!comicBtDate || comicBtDate !== getTodayDate()) {
      loadComicBt();
    } else {
      updateComicTabBadges();
      renderComicBt();
    }
    const inputEl = document.getElementById('comic-bt-input');
    if (inputEl) setTimeout(() => inputEl.focus(), 40);
  }
}

function updateComicTabBadges() {
  const count = comicBtList.length;

  const totalLabel = document.getElementById('comic-bt-total-label');
  if (totalLabel) totalLabel.textContent = `${count} Nama`;

  const dateLabel = document.getElementById('comic-bt-date-label');
  if (dateLabel) dateLabel.textContent = formatFriendlyDate(comicBtDate || getTodayDate());

  const isEmpty = count === 0;
  ['bt-copy-all-btn', 'bt-export-btn', 'bt-clear-all-btn'].forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (btn) btn.disabled = isEmpty;
  });
}

function _applyComicBtState(data, dupItem = null) {
  comicBtDate = (data && data.date) || getTodayDate();
  comicBtList = Array.isArray(data && data.items) ? data.items : [];
  comicBtDuplicateId = dupItem ? dupItem.id : null;
  updateComicTabBadges();
  updateComicBtFeedback(dupItem);
  renderComicBt();
}

function loadComicBt() {
  const today = getTodayDate();
  return fetch(`${API_BASE}/api/comic-bt?date=${encodeURIComponent(today)}`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => _applyComicBtState(data))
    .catch(err => console.error('loadComicBt error:', err));
}

function resetComicBtOnDayChange(newDate) {
  comicBtList = [];
  comicBtDate = newDate || getTodayDate();
  comicBtDuplicateId = null;
  comicBtSearchQuery = '';
  const inputEl = document.getElementById('comic-bt-input');
  if (inputEl) inputEl.value = '';
  const clearBtn = document.getElementById('comic-bt-input-clear');
  if (clearBtn) clearBtn.classList.add('hidden');
  updateComicBtFeedback(null);
  updateComicTabBadges();
  renderComicBt();
  loadComicBt();
}

function onComicBtInput(val) {
  comicBtSearchQuery = val;
  comicBtDuplicateId = null;

  const clearBtn = document.getElementById('comic-bt-input-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !String(val || '').trim());

  updateComicBtFeedback(null);
  renderComicBt();
}

function clearComicBtInput() {
  const inputEl = document.getElementById('comic-bt-input');
  if (inputEl) {
    inputEl.value = '';
    inputEl.focus();
  }
  onComicBtInput('');
}

function updateComicBtFeedback(explicitDupItem = null) {
  const fbEl = document.getElementById('comic-bt-feedback');
  const submitBtn = document.getElementById('comic-bt-submit-btn');
  if (!fbEl) return;

  const norm = normalizeBtName(comicBtSearchQuery);
  const dupItem = explicitDupItem || (norm
    ? comicBtList.find(x => (x.normalized_name || normalizeBtName(x.name)) === norm)
    : null);

  fbEl.className = 'bt-feedback-bar';

  if (dupItem) {
    comicBtDuplicateId = dupItem.id;
    fbEl.classList.add('bt-feedback-warning');
    fbEl.innerHTML = `⚠️ <strong>${escapeHTML(dupItem.name)}</strong> sudah tercatat BT hari ini (${escapeHTML(dupItem.time || '-')}) — tidak perlu dobel!`;
    if (submitBtn) {
      submitBtn.textContent = 'Sudah BT!';
      submitBtn.classList.add('is-dup');
    }
    return;
  }

  if (submitBtn) {
    submitBtn.textContent = '+ Catat BT';
    submitBtn.classList.remove('is-dup');
  }

  if (!norm) {
    fbEl.classList.add('hidden');
    fbEl.textContent = '';
    return;
  }

  const partialMatches = comicBtList.filter(x =>
    (x.normalized_name || normalizeBtName(x.name)).includes(norm)
  ).length;

  if (partialMatches > 0) {
    fbEl.classList.add('bt-feedback-info');
    fbEl.textContent = `🔍 ${partialMatches} nama mirip ditemukan — tekan Enter untuk catat sebagai nama baru.`;
  } else {
    fbEl.classList.add('bt-feedback-ok');
    fbEl.innerHTML = `✓ <strong>${escapeHTML(comicBtSearchQuery.trim())}</strong> belum ada hari ini — tekan Enter untuk langsung catat.`;
  }
}

function submitComicBt() {
  if (isSubmittingComicBt) return;
  const inputEl = document.getElementById('comic-bt-input');
  const rawName = inputEl ? inputEl.value.trim() : comicBtSearchQuery.trim();
  const norm = normalizeBtName(rawName);

  if (!norm) {
    showToast('Ketik nama partner BT terlebih dahulu.');
    if (inputEl) inputEl.focus();
    return;
  }

  isSubmittingComicBt = true;
  const submitBtn = document.getElementById('comic-bt-submit-btn');
  if (submitBtn) submitBtn.disabled = true;

  return fetch(`${API_BASE}/api/comic-bt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: rawName, date: getTodayDate() })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (res.duplicate) {
        _applyComicBtState(res, res.existing || null);
        playHapticSound('error');
        showToast(`⚠️ "${(res.existing && res.existing.name) || rawName}" sudah BT hari ini!`);
        if (inputEl) {
          inputEl.focus();
          if (typeof inputEl.select === 'function') inputEl.select();
        }
        return;
      }

      if (inputEl) {
        inputEl.value = '';
        inputEl.focus();
      }
      comicBtSearchQuery = '';
      const clearBtn = document.getElementById('comic-bt-input-clear');
      if (clearBtn) clearBtn.classList.add('hidden');

      _applyComicBtState(res, null);
      playHapticSound('check');
      showToast(`✓ "${(res.item && res.item.name) || rawName}" dicatat ke BT hari ini`);
    })
    .catch(err => {
      console.error('submitComicBt error:', err);
      showToast('Gagal menyimpan catatan BT.');
    })
    .finally(() => {
      isSubmittingComicBt = false;
      if (submitBtn) submitBtn.disabled = false;
    });
}

function renderComicBt() {
  const wrap = document.getElementById('comic-bt-list-wrap');
  if (!wrap) return;

  const total = comicBtList.length;
  if (total === 0) {
    wrap.innerHTML = `
      <div class="bt-empty-state">
        <div class="bt-empty-icon">🤝</div>
        <h3 class="bt-empty-title">Belum ada catatan BT hari ini</h3>
        <p class="bt-empty-desc">Ketik atau paste nama di kotak atas untuk langsung cek duplikat &amp; catat barter upvote hari ini.</p>
      </div>
    `;
    return;
  }

  const normQuery = normalizeBtName(comicBtSearchQuery);
  const indexed = comicBtList.map((item, idx) => ({ item, orderNum: idx + 1 }));
  const visible = normQuery
    ? indexed.filter(({ item }) => (item.normalized_name || normalizeBtName(item.name)).includes(normQuery))
    : indexed;

  if (visible.length === 0) {
    wrap.innerHTML = `
      <div class="bt-empty-state">
        <div class="bt-empty-icon">🔍</div>
        <h3 class="bt-empty-title">Belum ada yang cocok dengan "${escapeHTML(comicBtSearchQuery.trim())}"</h3>
        <p class="bt-empty-desc">Tekan <strong>Enter</strong> atau klik <strong>+ Catat BT</strong> untuk langsung menambahkan ke daftar hari ini.</p>
      </div>
    `;
    return;
  }

  wrap.innerHTML = visible.map(({ item, orderNum }) => {
    const itemNorm = item.normalized_name || normalizeBtName(item.name);
    const isExact = (comicBtDuplicateId && item.id === comicBtDuplicateId) || (normQuery && itemNorm === normQuery);
    const timeLabel = item.time || (item.created_at ? String(item.created_at).slice(11, 16) : '');
    const safeId = escapeHTML(item.id);
    const safeIdJs = escapeJsArg(item.id);
    const safeName = escapeHTML(item.name);

    return `
      <div class="bt-row ${isExact ? 'bt-row-exact' : ''}" data-bt-id="${safeId}">
        <div class="bt-row-main">
          <span class="bt-row-num">#${orderNum}</span>
          <span class="bt-row-name" title="${safeName}">${safeName}</span>
        </div>
        <div class="bt-row-meta">
          ${timeLabel ? `<span class="bt-row-time">${escapeHTML(timeLabel)}</span>` : ''}
          <button type="button" class="bt-row-del" onclick="deleteComicBt('${safeIdJs}')" title="Hapus dari daftar hari ini" aria-label="Hapus ${safeName}">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function deleteComicBt(btId) {
  const today = getTodayDate();
  return fetch(`${API_BASE}/api/comic-bt/${encodeURIComponent(btId)}?date=${encodeURIComponent(today)}`, {
    method: 'DELETE'
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      _applyComicBtState(res);
      showToast('✓ Nama dihapus dari catatan BT hari ini');
    })
    .catch(err => {
      console.error('deleteComicBt error:', err);
      showToast('Gagal menghapus catatan BT.');
    });
}

function clearAllComicBt() {
  if (comicBtList.length === 0) return;
  if (!confirm(`Kosongkan seluruh (${comicBtList.length}) catatan BT hari ini?`)) return;

  return fetch(`${API_BASE}/api/comic-bt`, {
    method: 'DELETE'
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      _applyComicBtState(res);
      showToast('🧹 Catatan BT hari ini dikosongkan');
    })
    .catch(err => {
      console.error('clearAllComicBt error:', err);
      showToast('Gagal mengosongkan catatan BT.');
    });
}

function _formatComicBtExportText() {
  const dateLabel = formatFriendlyDate(comicBtDate || getTodayDate());
  const lines = [
    `Daftar Barter Upvote (BT) — ${dateLabel}`,
    `Total: ${comicBtList.length} Nama`,
    '----------------------------------------',
    ...comicBtList.map((item, idx) => {
      const timeLabel = item.time || (item.created_at ? String(item.created_at).slice(11, 16) : '');
      return `${idx + 1}. ${item.name}${timeLabel ? ` (${timeLabel})` : ''}`;
    })
  ];
  return lines.join('\n');
}

function copyComicBtList() {
  if (comicBtList.length === 0) {
    showToast('Belum ada nama untuk disalin.');
    return;
  }
  const text = _formatComicBtExportText();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => {
        playHapticSound('check');
        showToast(`📋 ${comicBtList.length} nama berhasil disalin!`);
      })
      .catch(() => fallbackCopyText(text, `📋 ${comicBtList.length} nama berhasil disalin!`));
  } else {
    fallbackCopyText(text, `📋 ${comicBtList.length} nama berhasil disalin!`);
  }
}

function exportComicBt() {
  if (comicBtList.length === 0) {
    showToast('Belum ada nama untuk di-export.');
    return;
  }
  const text = _formatComicBtExportText();
  const dateStr = comicBtDate || getTodayDate();
  const filename = `bt_komik_${dateStr}.txt`;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  playHapticSound('check');
  showToast(`📥 Berhasil export ${comicBtList.length} nama (${filename})`);
}

// ─── SECTION 13.6: CAREER MIND MAP & TARGET HARIAN (STYLE A) ───

let careerRoadmapData = null;
let careerNotesTimer = null;
let careerNotesDirty = false;
let selectedMindmapNode = 'fase1';
let careerResizeObserver = null;
let careerRoadmapLoading = false;
let careerDailySyncSeq = 0;
let isSubmittingCareerBranch = false;
let isSubmittingCareerTarget = false;

function _mergeCareerServerData(serverData) {
  if (!serverData || typeof serverData !== 'object') return careerRoadmapData;
  const notesEl = document.getElementById('career-notes-input');
  const keepLocalNotes = !!(careerNotesTimer || careerNotesDirty || (notesEl && document.activeElement === notesEl));
  if (keepLocalNotes && careerRoadmapData && typeof careerRoadmapData.notes === 'string') {
    return Object.assign({}, serverData, { notes: careerRoadmapData.notes });
  }
  return serverData;
}

function getCareerDailyTargets(data) {
  return (data && data.phase1 && Array.isArray(data.phase1.daily_targets))
    ? data.phase1.daily_targets
    : [];
}

function getCareerDailyStats(data, dateStr) {
  const targets = getCareerDailyTargets(data);
  const validIds = new Set(targets.map(t => t.id));
  const rawList = (data && data.daily_logs && Array.isArray(data.daily_logs[dateStr]))
    ? data.daily_logs[dateStr]
    : [];
  const doneSet = new Set(rawList.filter(id => validIds.has(id)));
  const doneCount = doneSet.size;
  const totalCount = targets.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  return { targets, doneSet, doneCount, totalCount, pct };
}

function getCareerDailyStreakAndWeek(data, todayStr) {
  const targets = getCareerDailyTargets(data);
  const totalCount = targets.length;
  const dayNamesShort = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  let streak = 0;
  if (totalCount > 0) {
    const todayStats = getCareerDailyStats(data, todayStr);
    const startOffset = todayStats.doneCount > 0 ? 0 : -1;
    for (let offset = startOffset; offset >= -365; offset--) {
      const dateStr = offset === 0 ? todayStr : getOffsetDate(todayStr, offset);
      const st = getCareerDailyStats(data, dateStr);
      if (st.doneCount > 0) {
        streak += 1;
      } else {
        break;
      }
    }
  }

  const week = [];
  for (let offset = -6; offset <= 0; offset++) {
    const dateStr = offset === 0 ? todayStr : getOffsetDate(todayStr, offset);
    const st = getCareerDailyStats(data, dateStr);
    const dObj = new Date(dateStr + 'T12:00:00');
    let status = 'empty';
    if (st.totalCount > 0 && st.doneCount >= st.totalCount) {
      status = 'full';
    } else if (st.doneCount > 0) {
      status = 'partial';
    }
    week.push({
      date: dateStr,
      dayShort: dayNamesShort[dObj.getDay()],
      dayNum: dObj.getDate(),
      doneCount: st.doneCount,
      totalCount: st.totalCount,
      status,
      isToday: offset === 0
    });
  }

  return { streak, week };
}

function renderDashboardCareerCard() {
  const listEl = document.getElementById('dash-career-daily-list');
  const valEl = document.getElementById('dash-career-val');
  const barEl = document.getElementById('dash-career-bar');
  const streakEl = document.getElementById('dash-career-streak-pill');
  const subEl = document.getElementById('dash-career-sub');
  if (!listEl) return;

  if (!careerRoadmapData) {
    if (valEl) valEl.textContent = '0/0';
    if (barEl) barEl.style.width = '0%';
    if (streakEl) streakEl.textContent = '🔥 0 Hari';
    listEl.innerHTML = '<div style="grid-column:1/-1;padding:12px;text-align:center;color:var(--text-muted);font-size:0.82rem;">Memuat target harian karier...</div>';
    return;
  }

  const today = getTodayDate();
  const { targets, doneSet, doneCount, totalCount, pct } = getCareerDailyStats(careerRoadmapData, today);
  const { streak } = getCareerDailyStreakAndWeek(careerRoadmapData, today);

  if (valEl) valEl.textContent = `${doneCount}/${totalCount}`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (streakEl) streakEl.textContent = `🔥 ${streak} Hari`;

  if (subEl) {
    const activeBr = (careerRoadmapData.branches || []).find(b => b.id === careerRoadmapData.active_branch);
    const focusLabel = activeBr ? activeBr.title : 'Fase 1: Fondasi Harian';
    subEl.textContent = `Reset otomatis tiap hari • ${focusLabel}`;
  }

  if (targets.length === 0) {
    listEl.innerHTML = `
      <div style="grid-column:1/-1;padding:14px;text-align:center;color:var(--text-muted);font-size:0.82rem;background:var(--bg-subtle);border-radius:var(--radius-md);cursor:pointer;" onclick="openCareerDailyTargetModal()">
        Belum ada target harian karier. <strong>＋ Tambah target pertamamu</strong>
      </div>
    `;
    return;
  }

  listEl.innerHTML = targets.map(item => {
    const isDone = doneSet.has(item.id);
    return `
      <button type="button" class="dash-career-target-chip ${isDone ? 'done' : ''}" onclick="toggleCareerDailyTarget('${escapeJsArg(item.id)}')">
        <div class="dash-health-checkbox ${isDone ? 'checked' : ''}">${isDone ? '✓' : ''}</div>
        <div class="dash-career-chip-body">
          ${(item.tag || item.target_note) ? `
            <div class="dash-career-chip-meta">
              ${item.tag ? `<span class="dash-career-chip-tag">${escapeHTML(item.tag)}</span>` : ''}
              ${item.target_note ? `<span class="dash-career-chip-note">${escapeHTML(item.target_note)}</span>` : ''}
            </div>
          ` : ''}
          <div class="dash-career-chip-title">${escapeHTML(item.title)}</div>
        </div>
      </button>
    `;
  }).join('');
}

function loadCareerRoadmap() {
  if (!careerRoadmapData) {
    try {
      const cached = localStorage.getItem('journal_career_roadmap_cache');
      if (cached) {
        careerRoadmapData = JSON.parse(cached);
        renderDashboardCareerCard();
        renderCareerRoadmap();
      }
    } catch (e) {}
  }

  if (careerRoadmapLoading) return;
  careerRoadmapLoading = true;

  fetch(`${API_BASE}/api/career-roadmap`)
    .then(r => {
      if (!r.ok) throw new Error('Career API unavailable');
      return r.json();
    })
    .then(data => {
      careerRoadmapData = _mergeCareerServerData(data);
      try {
        localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(careerRoadmapData));
      } catch (e) {}
      renderDashboardCareerCard();
      renderCareerRoadmap();
    })
    .catch(() => {
      renderDashboardCareerCard();
      if (careerRoadmapData) {
        renderCareerRoadmap();
        return;
      }
      const root = document.getElementById('career-roadmap-root');
      if (root) {
        root.innerHTML = `
          <div style="padding: 36px 20px; text-align: center; background: var(--bg-surface); border: 1px dashed var(--border-light); border-radius: var(--radius-lg); color: var(--text-secondary);">
            <div style="font-size: 1.5rem; margin-bottom: 8px;">🧭</div>
            <strong>Server backend sedang tidak aktif</strong>
            <p style="font-size: 0.84rem; margin-top: 6px;">Jalankan server dengan <code>./start.sh</code> atau <code>python3 app.py</code> lalu muat ulang halaman.</p>
          </div>
        `;
      }
    })
    .finally(() => {
      careerRoadmapLoading = false;
    });
}

function saveCareerRoadmap() {
  if (!careerRoadmapData) return Promise.resolve(null);
  const sentNotes = careerRoadmapData.notes;
  try {
    localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(careerRoadmapData));
  } catch (e) {}

  return fetch(`${API_BASE}/api/career-roadmap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(careerRoadmapData)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (careerRoadmapData && careerRoadmapData.notes === sentNotes && !careerNotesTimer) {
        careerNotesDirty = false;
      }
      return res;
    })
    .catch(err => {
      console.warn('saveCareerRoadmap fallback to localStorage:', err);
      showToast('⚠️ Tersimpan di lokal (gagal sinkron ke server)');
      return null;
    });
}

function getCareerPathConnections(data) {
  const branches = data.branches || [];
  const p3Paths = (data.phase3 && data.phase3.paths) || [];
  const p3Ids = p3Paths.map(p => p.id || (p.label && p.label.toLowerCase().includes('pns') ? 'muara_pns' : 'muara_swasta'));
  const activeBrId = data.active_branch || 'fase1';
  const activeBr = branches.find(b => b.id === activeBrId);

  const activeTargetMuaras = new Set();
  if (activeBr) {
    if (activeBr.target_muara === 'both') {
      p3Ids.forEach(id => activeTargetMuaras.add(id));
    } else if (activeBr.target_muara) {
      activeTargetMuaras.add(activeBr.target_muara);
    }
  }

  const edges = [];
  branches.forEach(br => {
    const isAct = activeBrId === br.id;
    const isInsp = selectedMindmapNode === br.id || selectedMindmapNode === 'fase1';
    edges.push({
      from: 'fase1',
      to: br.id,
      isActive: isAct,
      isInspected: isInsp,
      isPivot: !!br.is_pivot,
      isSecondary: false
    });

    const primaryTargets = br.target_muara === 'both' ? p3Ids : [br.target_muara || 'muara_swasta'];
    primaryTargets.forEach(tId => {
      if (!p3Ids.includes(tId)) return;
      edges.push({
        from: br.id,
        to: tId,
        isActive: isAct,
        isInspected: selectedMindmapNode === br.id || selectedMindmapNode === tId,
        isPivot: !!br.is_pivot,
        isSecondary: false
      });
    });

    if (br.secondary_muara && br.target_muara !== 'both' && p3Ids.includes(br.secondary_muara)) {
      edges.push({
        from: br.id,
        to: br.secondary_muara,
        isActive: false,
        isInspected: selectedMindmapNode === br.id || selectedMindmapNode === br.secondary_muara,
        isPivot: false,
        isSecondary: true
      });
    }
  });

  p3Ids.forEach(mId => {
    edges.push({
      from: mId,
      to: 'visi',
      isActive: activeTargetMuaras.has(mId),
      isInspected: selectedMindmapNode === mId || selectedMindmapNode === 'visi',
      isPivot: false,
      isSecondary: false
    });
  });

  return { edges, activeTargetMuaras };
}

function renderCareerMindmapBoardHtml(data) {
  const phase1 = data.phase1 || {};
  const branches = data.branches || [];
  const p3 = data.phase3 || {};
  const p3Paths = p3.paths || [];
  const vision = data.vision_3_5 || [];
  const today = getTodayDate();
  const { doneCount: p1Done, totalCount: p1Total, pct: p1Pct } = getCareerDailyStats(data, today);
  const { streak } = getCareerDailyStreakAndWeek(data, today);

  const { activeTargetMuaras } = getCareerPathConnections(data);
  const activeBrId = data.active_branch || 'fase1';

  return `
    <div class="career-mindmap-wrap">
      <div class="career-mindmap-hint-bar">
        <span>🖱️ Klik node mana saja untuk melihat &amp; mengedit detailnya di panel bawah</span>
        <div class="mm-legend">
          <span class="mm-legend-item"><span class="mm-legend-line active"></span> Jalur Aktif</span>
          <span class="mm-legend-item"><span class="mm-legend-line dashed"></span> Jalur Pivot / Jembatan</span>
          <span class="mm-legend-item"><span class="mm-legend-line"></span> Opsi Jalur</span>
        </div>
      </div>

      <div id="career-mindmap-board" class="career-mindmap-board">
        <svg id="career-mindmap-svg" class="career-mindmap-svg" aria-hidden="true"></svg>

        <div class="mindmap-columns">
          <!-- KOLOM 1: START / FASE 1 -->
          <div class="mm-col">
            <div class="mm-col-label">1. Posisi Sekarang</div>
            <button type="button"
                    id="mm-node-fase1"
                    class="mm-node ${selectedMindmapNode === 'fase1' ? 'is-inspected' : ''} ${activeBrId === 'fase1' ? 'is-active-path' : ''}"
                    onclick="selectMindmapNode('fase1')">
              <div class="mm-node-head">
                <div class="mm-node-title-row">
                  <span class="mm-node-icon">🔥</span>
                  <span class="mm-node-title">${escapeHTML(phase1.title || 'Fase 1: Fondasi & Target Harian')}</span>
                </div>
              </div>
              <div class="mm-node-sub">${p1Total > 0 ? `${p1Total} target harian • reset otomatis tiap hari` : 'Atur target harian pertamamu'}</div>
              <div class="mm-node-pills">
                <span class="mm-pill mm-pill-period">${escapeHTML(phase1.period || '0–6 Bln')}</span>
                <span class="mm-pill mm-pill-pivot" title="Hari berturut-turut target harian terisi">🔥 Streak ${streak} Hr</span>
              </div>
              <div class="mm-node-progress">
                <div class="mm-progress-bar">
                  <div class="mm-progress-fill" style="width: ${p1Pct}%"></div>
                </div>
                <span class="mm-progress-text">${p1Done}/${p1Total} Hari Ini</span>
              </div>
            </button>
          </div>

          <!-- KOLOM 2: TITIK CABANG DINAMIS -->
          <div class="mm-col">
            <div class="mm-col-label">2. Titik Cabang (${branches.length} Opsi)</div>
            ${branches.map(br => {
              const isAct = activeBrId === br.id;
              const isInsp = selectedMindmapNode === br.id;
              const proCount = (br.pros || []).length;
              const conCount = (br.cons || []).length;
              return `
                <button type="button"
                        id="mm-node-${escapeHTML(br.id)}"
                        class="mm-node ${isInsp ? 'is-inspected' : ''} ${isAct ? 'is-active-path' : ''} ${br.is_pivot ? 'is-pivot-node' : ''}"
                        onclick="selectMindmapNode('${escapeJsArg(br.id)}')">
                  <div class="mm-node-head">
                    <div class="mm-node-title-row">
                      <span class="mm-node-icon">${escapeHTML(br.icon || '🔀')}</span>
                      <span class="mm-node-title">${escapeHTML(br.title)}</span>
                    </div>
                    ${isAct ? '<span class="mm-pill mm-pill-active">Aktif</span>' : ''}
                  </div>
                  <div class="mm-node-sub">${escapeHTML(br.subtitle || br.badge || '')}</div>
                  <div class="mm-node-pills">
                    ${br.is_pivot ? `<span class="mm-pill mm-pill-pivot">${escapeHTML(br.badge || 'Pivot')}</span>` : `<span class="mm-pill mm-pill-period">${escapeHTML(br.badge || 'Jalur')}</span>`}
                    <span class="mm-pill mm-pill-pro">✅ ${proCount}</span>
                    <span class="mm-pill mm-pill-con">⚠️ ${conCount}</span>
                  </div>
                </button>
              `;
            }).join('')}
            <button type="button" class="mm-branch-add-node" onclick="openCareerBranchModal()">
              <span>＋</span>
              <span>Tambah Cabang Baru</span>
            </button>
          </div>

          <!-- KOLOM 3: MUARA FASE 3 (THN 3-5) -->
          <div class="mm-col">
            <div class="mm-col-label">3. Muara (Thn 3–5)</div>
            ${p3Paths.map(p => {
              const pid = p.id || (p.label && p.label.toLowerCase().includes('pns') ? 'muara_pns' : 'muara_swasta');
              const isAct = activeTargetMuaras.has(pid);
              const isInsp = selectedMindmapNode === pid;
              return `
                <button type="button"
                        id="mm-node-${escapeHTML(pid)}"
                        class="mm-node ${isInsp ? 'is-inspected' : ''} ${isAct ? 'is-active-path' : ''}"
                        onclick="selectMindmapNode('${escapeJsArg(pid)}')">
                  <div class="mm-node-head">
                    <div class="mm-node-title-row">
                      <span class="mm-node-icon">${escapeHTML(p.icon || '🚀')}</span>
                      <span class="mm-node-title">${escapeHTML(p.label)}</span>
                    </div>
                  </div>
                  <div class="mm-node-sub">${escapeHTML(p.subtitle || (pid === 'muara_pns' ? 'Stabilitas & Pangkat' : 'Mid–Senior QA / Engineer'))}</div>
                  <div class="mm-node-pills">
                    <span class="mm-pill mm-pill-period">${escapeHTML(p3.period || 'Tahun 3–5')}</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>

          <!-- KOLOM 4: VISI AKHIR 3-5 TAHUN -->
          <div class="mm-col">
            <div class="mm-col-label">4. Visi Utama</div>
            <button type="button"
                    id="mm-node-visi"
                    class="mm-node ${selectedMindmapNode === 'visi' ? 'is-inspected' : ''}"
                    onclick="selectMindmapNode('visi')">
              <div class="mm-node-head">
                <div class="mm-node-title-row">
                  <span class="mm-node-icon">🌟</span>
                  <span class="mm-node-title">Visi 3–5 Tahun</span>
                </div>
              </div>
              <div class="mm-node-sub">${vision.map(v => `${escapeHTML(v.icon || '')} ${escapeHTML(v.title)}`).join(' • ')}</div>
              <div class="mm-node-pills">
                <span class="mm-pill mm-pill-pro">💼 Karier Stabil</span>
                <span class="mm-pill mm-pill-period">🚗 Toyota 86</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCareerInspectorHtml(data) {
  const branches = data.branches || [];
  const phase1 = data.phase1 || {};
  const p3 = data.phase3 || {};
  const p3Paths = p3.paths || [];
  const vision = data.vision_3_5 || [];
  const activeBrId = data.active_branch || 'fase1';

  // Case 1: Inspecting Fase 1 (Target Harian)
  if (selectedMindmapNode === 'fase1') {
    const today = getTodayDate();
    const { targets, doneSet, doneCount, totalCount } = getCareerDailyStats(data, today);
    const { streak, week } = getCareerDailyStreakAndWeek(data, today);

    return `
      <div class="career-inspector-top">
        <div class="career-inspector-title-wrap">
          <span class="career-inspector-icon">🔥</span>
          <div>
            <div class="career-inspector-kicker">TAHAP 1 • TARGET HARIAN KARIER (${escapeHTML(formatFriendlyDate(today))})</div>
            <h2 class="career-inspector-title">${escapeHTML(phase1.title || 'Fase 1: Fondasi & Target Harian')}</h2>
            <p class="career-inspector-sub">${escapeHTML(phase1.focus || 'Eksekusi target harian secara konsisten (reset otomatis tiap hari).')}</p>
          </div>
        </div>
        <div class="career-inspector-actions">
          <span class="mm-pill mm-pill-pro" style="font-size:0.74rem;padding:5px 10px;">${doneCount}/${totalCount} Hari Ini</span>
          <button type="button" class="btn-primary" style="padding:6px 12px;font-size:0.76rem;" onclick="openCareerDailyTargetModal()">＋ Tambah Target</button>
        </div>
      </div>

      <div class="career-daily-summary-bar">
        <div class="career-streak-info">
          <span class="career-streak-main">🔥 Streak Aktif: ${streak} Hari</span>
          <span class="career-streak-sub">Riwayat konsistensi 7 hari terakhir (sinkron dengan Beranda)</span>
        </div>
        <div class="career-week-strip" title="Riwayat 7 hari terakhir">
          ${week.map(day => `
            <div class="career-day-pill ${day.isToday ? 'is-today' : ''}" title="${escapeHTML(formatDateDisplay(day.date))}: ${day.doneCount}/${day.totalCount} target">
              <span class="career-day-label">${day.dayShort}</span>
              <span class="career-day-dot is-${day.status}">
                ${day.status === 'full' ? '✓' : (day.status === 'partial' ? day.doneCount : '·')}
              </span>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="career-checklist">
        ${targets.length === 0 ? `
          <div style="padding:18px;text-align:center;color:var(--text-muted);font-size:0.83rem;background:var(--bg-subtle);border:1px dashed var(--border-light);border-radius:var(--radius-md);">
            Belum ada target harian. Klik <strong>＋ Tambah Target</strong> di kanan atas untuk membuat target harian pertamamu.
          </div>
        ` : targets.map(item => {
          const isDone = doneSet.has(item.id);
          const safeTargetJs = escapeJsArg(item.id);
          return `
            <div class="career-check-item ${isDone ? 'done' : ''}" onclick="toggleCareerDailyTarget('${safeTargetJs}')">
              <div class="modern-checkbox ${isDone ? 'checked' : ''}"></div>
              <div class="career-check-body">
                ${(item.tag || item.target_note) ? `
                  <div class="career-check-meta-row">
                    ${item.tag ? `<span class="career-check-cat">${escapeHTML(item.tag)}</span>` : ''}
                    ${item.target_note ? `<span class="career-daily-note-pill">${escapeHTML(item.target_note)}</span>` : ''}
                  </div>
                ` : ''}
                <div class="career-check-text">${escapeHTML(item.title)}</div>
              </div>
              <div class="career-check-actions" onclick="event.stopPropagation()">
                <button type="button" class="btn-check-icon" onclick="openCareerDailyTargetModal('${safeTargetJs}')" title="Edit target harian">✏️</button>
                <button type="button" class="btn-check-icon is-danger" onclick="deleteCareerDailyTarget('${safeTargetJs}')" title="Hapus target harian">🗑️</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // Case 2: Inspecting a Branch
  const br = branches.find(b => b.id === selectedMindmapNode);
  if (br) {
    const isAct = activeBrId === br.id;
    const safeBrJs = escapeJsArg(br.id);
    const muaraLabel = br.target_muara === 'muara_pns' ? '🏛️ Jalur PNS' : (br.target_muara === 'both' ? '🔀 PNS & Swasta' : '🚀 Jalur Swasta');
    return `
      <div class="career-inspector-top">
        <div class="career-inspector-title-wrap">
          <span class="career-inspector-icon">${escapeHTML(br.icon || '🔀')}</span>
          <div>
            <div class="career-inspector-kicker">${escapeHTML(br.badge || 'Cabang Karier')} • Muara: ${muaraLabel}</div>
            <h2 class="career-inspector-title">${escapeHTML(br.title)}</h2>
            <p class="career-inspector-sub">${escapeHTML(br.subtitle || '')}${br.condition ? ` • Kondisi: <strong>${escapeHTML(br.condition)}</strong>` : ''}</p>
          </div>
        </div>
        <div class="career-inspector-actions">
          <button type="button" class="btn-branch-select ${isAct ? 'is-active' : ''}" onclick="selectCareerBranch('${safeBrJs}')">
            ${isAct ? '✓ Jalur Aktif Saat Ini' : 'Pilih Jadi Jalur Aktif'}
          </button>
          <button type="button" class="btn-secondary" style="padding:5px 10px;font-size:0.75rem;" onclick="openCareerBranchModal('${safeBrJs}')">✏️ Edit</button>
          ${branches.length > 1 ? `<button type="button" class="btn-secondary is-danger-outline" style="padding:5px 10px;font-size:0.75rem;color:var(--danger);" onclick="deleteCareerBranch('${safeBrJs}')">🗑️</button>` : ''}
        </div>
      </div>

      <div>
        <div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin-bottom:8px;">🗺️ Rencana Eksekusi (Tahun 1 – Tahun 2)</div>
        <ul class="career-branch-steps">
          ${(br.steps || []).map(s => `<li>${escapeHTML(s)}</li>`).join('') || '<li>Belum ada rincian langkah.</li>'}
        </ul>
      </div>

      <div class="career-pros-cons">
        <div class="career-pros-box">
          <div class="pros-cons-heading">✅ PROS (Kelebihan Jalur Ini)</div>
          <ul class="pros-cons-list">
            ${(br.pros || []).map(p => `<li>${escapeHTML(p)}</li>`).join('') || '<li>Belum diisi</li>'}
          </ul>
        </div>
        <div class="career-cons-box">
          <div class="pros-cons-heading">⚠️ CONS (Risiko &amp; Tantangan)</div>
          <ul class="pros-cons-list">
            ${(br.cons || []).map(c => `<li>${escapeHTML(c)}</li>`).join('') || '<li>Belum diisi</li>'}
          </ul>
        </div>
      </div>
    `;
  }

  // Case 3: Inspecting Muara (Phase 3)
  const muara = p3Paths.find(p => (p.id || (p.label && p.label.toLowerCase().includes('pns') ? 'muara_pns' : 'muara_swasta')) === selectedMindmapNode);
  if (muara) {
    const pid = muara.id || selectedMindmapNode;
    const feedingBranches = branches.filter(b => b.target_muara === pid || b.target_muara === 'both' || b.secondary_muara === pid);
    return `
      <div class="career-inspector-top">
        <div class="career-inspector-title-wrap">
          <span class="career-inspector-icon">${escapeHTML(muara.icon || '🚀')}</span>
          <div>
            <div class="career-inspector-kicker">FASE 3 • MUARA JALUR (${escapeHTML(p3.period || 'Tahun 3–5')})</div>
            <h2 class="career-inspector-title">${escapeHTML(muara.label)}</h2>
            <p class="career-inspector-sub">${escapeHTML(muara.subtitle || 'Akselerasi & Realisasi Target')}</p>
          </div>
        </div>
      </div>

      <div class="career-vision-box">
        <div class="career-vision-row">${escapeHTML(muara.text)}</div>
      </div>

      <div>
        <div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin-bottom:8px;">🔀 Cabang yang Mengarah ke Muara Ini</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${feedingBranches.map(fb => `
            <button type="button" class="btn-secondary" style="font-size:0.78rem;padding:6px 12px;" onclick="selectMindmapNode('${escapeJsArg(fb.id)}')">
              ${escapeHTML(fb.icon || '🔀')} ${escapeHTML(fb.title)}${fb.secondary_muara === pid && fb.target_muara !== pid ? ' (Pivot/Lanjutan)' : ''} →
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Case 4: Inspecting Visi 3-5 Tahun
  return `
    <div class="career-inspector-top">
      <div class="career-inspector-title-wrap">
        <span class="career-inspector-icon">🌟</span>
        <div>
          <div class="career-inspector-kicker">NORTH STAR • TUJUAN AKHIR</div>
          <h2 class="career-inspector-title">Visi 3–5 Tahun ke Depan</h2>
          <p class="career-inspector-sub">Muara dari semua jalur karier di mind map ini</p>
        </div>
      </div>
    </div>

    <div class="career-vision-box">
      ${vision.map(v => `
        <div class="career-vision-row">
          <strong>${escapeHTML(v.icon || '•')} ${escapeHTML(v.title)}:</strong> ${escapeHTML(v.text)}
        </div>
      `).join('')}
    </div>
  `;
}

function drawCareerMindmapLines() {
  const board = document.getElementById('career-mindmap-board');
  const svg = document.getElementById('career-mindmap-svg');
  if (!board || !svg || !careerRoadmapData) return;

  const boardRect = board.getBoundingClientRect();
  if (boardRect.width === 0 || boardRect.height === 0) return;

  svg.setAttribute('viewBox', `0 0 ${boardRect.width} ${boardRect.height}`);
  svg.setAttribute('width', String(boardRect.width));
  svg.setAttribute('height', String(boardRect.height));

  const { edges } = getCareerPathConnections(careerRoadmapData);
  const paths = [];
  const dots = [];

  edges.forEach(edge => {
    const fromEl = document.getElementById(`mm-node-${edge.from}`);
    const toEl = document.getElementById(`mm-node-${edge.to}`);
    if (!fromEl || !toEl) return;

    const r1 = fromEl.getBoundingClientRect();
    const r2 = toEl.getBoundingClientRect();

    const x1 = r1.right - boardRect.left;
    const y1 = r1.top + r1.height / 2 - boardRect.top;
    const x2 = r2.left - boardRect.left;
    const y2 = r2.top + r2.height / 2 - boardRect.top;
    const dx = Math.max(24, (x2 - x1) * 0.55);

    const cls = [
      'mm-edge',
      edge.isActive ? 'is-active' : '',
      !edge.isActive && edge.isInspected ? 'is-inspected' : '',
      edge.isPivot ? 'is-pivot' : '',
      edge.isSecondary ? 'is-secondary' : ''
    ].filter(Boolean).join(' ');

    paths.push(`<path class="${cls}" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}" />`);

    const dotCls = [
      'mm-port-dot',
      edge.isActive ? 'is-active' : (!edge.isSecondary && edge.isInspected ? 'is-inspected' : '')
    ].filter(Boolean).join(' ');
    dots.push(`<circle class="${dotCls}" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.5" />`);
  });

  svg.innerHTML = paths.join('') + dots.join('');
}

function attachCareerResizeObserver() {
  const board = document.getElementById('career-mindmap-board');
  if (!board || typeof ResizeObserver === 'undefined') return;
  if (careerResizeObserver) {
    careerResizeObserver.disconnect();
  }
  careerResizeObserver = new ResizeObserver(() => {
    requestAnimationFrame(drawCareerMindmapLines);
  });
  careerResizeObserver.observe(board);
}

function updateCareerHeaderPills(data) {
  const evalPill = document.getElementById('career-eval-pill');
  if (evalPill) evalPill.textContent = `⏱️ Evaluasi Pivot: ${data.eval_deadline || 'Mei 2027'}`;

  const activeBadge = document.getElementById('career-active-branch-badge');
  if (activeBadge) {
    const branches = data.branches || [];
    const activeBr = branches.find(b => b.id === data.active_branch);
    activeBadge.textContent = activeBr
      ? `${activeBr.icon || '🔀'} Jalur Aktif: ${activeBr.title}`
      : '🔥 Aktif: Fase 1 (Target Harian)';
  }
}

function renderCareerRoadmap() {
  const root = document.getElementById('career-roadmap-root');
  if (!root || !careerRoadmapData) return;

  const prevNotesEl = document.getElementById('career-notes-input');
  const wasNotesFocused = !!(prevNotesEl && document.activeElement === prevNotesEl);
  const prevSelStart = wasNotesFocused ? prevNotesEl.selectionStart : null;
  const prevSelEnd = wasNotesFocused ? prevNotesEl.selectionEnd : null;

  const data = careerRoadmapData;
  const branches = data.branches || [];

  // Fallback selectedMindmapNode if branch was deleted
  const validIds = new Set([
    'fase1',
    'visi',
    ...branches.map(b => b.id),
    ...((data.phase3 && data.phase3.paths) || []).map(p => p.id || (p.label && p.label.toLowerCase().includes('pns') ? 'muara_pns' : 'muara_swasta'))
  ]);
  if (!validIds.has(selectedMindmapNode)) {
    selectedMindmapNode = 'fase1';
  }

  updateCareerHeaderPills(data);

  root.innerHTML = `
    ${renderCareerMindmapBoardHtml(data)}

    <div class="career-bottom-grid">
      <div id="career-inspector-panel" class="career-inspector-card">
        ${renderCareerInspectorHtml(data)}
      </div>

      <div class="career-side-stack">
        <div class="career-matrix-card">
          <h3 class="career-section-heading">📊 Peta Cepat Kondisi ➔ Cabang</h3>
          <div class="career-matrix-list">
            ${branches.map(br => `
              <button type="button"
                      class="career-matrix-row-btn ${selectedMindmapNode === br.id ? 'is-selected' : ''}"
                      onclick="selectMindmapNode('${escapeJsArg(br.id)}')">
                <span class="career-matrix-cond">${escapeHTML(br.condition || br.badge || 'Opsi')}</span>
                <span class="career-matrix-branch">${escapeHTML(br.icon || '🔀')} ${escapeHTML(br.title)}</span>
                <span class="career-matrix-focus">${escapeHTML((br.steps && br.steps[0]) || br.subtitle || '')}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="career-matrix-card">
          <h3 class="career-section-heading">📝 Catatan Progres &amp; Evaluasi Karier</h3>
          <textarea id="career-notes-input" class="career-notes-textarea" placeholder="Catat progres CBT TOAFL, feedback interview HR/User, atau evaluasi belajar SKD di sini (tersimpan otomatis)..." oninput="onCareerNotesInput(this.value)">${escapeHTML(data.notes || '')}</textarea>
        </div>
      </div>
    </div>
  `;

  if (wasNotesFocused) {
    const nextNotesEl = document.getElementById('career-notes-input');
    if (nextNotesEl) {
      nextNotesEl.focus();
      if (prevSelStart !== null && prevSelEnd !== null) {
        try { nextNotesEl.setSelectionRange(prevSelStart, prevSelEnd); } catch (e) {}
      }
    }
  }

  requestAnimationFrame(() => {
    drawCareerMindmapLines();
    attachCareerResizeObserver();
  });
}

function selectMindmapNode(nodeId) {
  selectedMindmapNode = nodeId;
  if (!careerRoadmapData) return;

  // Update node highlights in mind map without resetting scroll
  document.querySelectorAll('#career-mindmap-board .mm-node').forEach(el => {
    el.classList.toggle('is-inspected', el.id === `mm-node-${nodeId}`);
  });

  // Update Quick Matrix highlights
  const branches = careerRoadmapData.branches || [];
  document.querySelectorAll('.career-matrix-row-btn').forEach((btn, idx) => {
    const br = branches[idx];
    if (br) btn.classList.toggle('is-selected', br.id === nodeId);
  });

  // Update Inspector Panel only
  const panel = document.getElementById('career-inspector-panel');
  if (panel) {
    panel.innerHTML = renderCareerInspectorHtml(careerRoadmapData);
  }
  drawCareerMindmapLines();
}

function openCareerBranchModal(branchId = null) {
  const modal = document.getElementById('modal-career-branch');
  if (!modal || !careerRoadmapData) return;

  const titleHead = document.getElementById('career-branch-modal-title');
  const idEl = document.getElementById('cb-form-id');
  const iconEl = document.getElementById('cb-form-icon');
  const titleEl = document.getElementById('cb-form-title');
  const subEl = document.getElementById('cb-form-subtitle');
  const badgeEl = document.getElementById('cb-form-badge');
  const condEl = document.getElementById('cb-form-condition');
  const muaraEl = document.getElementById('cb-form-muara');
  const pivotEl = document.getElementById('cb-form-pivot');
  const stepsEl = document.getElementById('cb-form-steps');
  const prosEl = document.getElementById('cb-form-pros');
  const consEl = document.getElementById('cb-form-cons');

  const existing = branchId ? (careerRoadmapData.branches || []).find(b => b.id === branchId) : null;
  if (existing) {
    if (titleHead) titleHead.textContent = `✏️ Edit ${existing.title}`;
    if (idEl) idEl.value = existing.id;
    if (iconEl) iconEl.value = existing.icon || '🔀';
    if (titleEl) titleEl.value = existing.title || '';
    if (subEl) subEl.value = existing.subtitle || '';
    if (badgeEl) badgeEl.value = existing.badge || '';
    if (condEl) condEl.value = existing.condition || '';
    if (muaraEl) muaraEl.value = existing.target_muara || 'muara_swasta';
    if (pivotEl) pivotEl.checked = !!existing.is_pivot;
    if (stepsEl) stepsEl.value = (existing.steps || []).join('\n');
    if (prosEl) prosEl.value = (existing.pros || []).join('\n');
    if (consEl) consEl.value = (existing.cons || []).join('\n');
  } else {
    const nextLetter = String.fromCharCode(65 + (careerRoadmapData.branches || []).length);
    if (titleHead) titleHead.textContent = '🔀 Tambah Cabang Karier Baru';
    if (idEl) idEl.value = '';
    if (iconEl) iconEl.value = '🚀';
    if (titleEl) titleEl.value = `Cabang ${nextLetter} — `;
    if (subEl) subEl.value = '';
    if (badgeEl) badgeEl.value = 'Jalur Alternatif';
    if (condEl) condEl.value = '';
    if (muaraEl) muaraEl.value = 'muara_swasta';
    if (pivotEl) pivotEl.checked = false;
    if (stepsEl) stepsEl.value = '';
    if (prosEl) prosEl.value = '';
    if (consEl) consEl.value = '';
  }

  modal.classList.remove('hidden');
  if (titleEl) setTimeout(() => { titleEl.focus(); titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length); }, 40);
}

function closeCareerBranchModal() {
  const modal = document.getElementById('modal-career-branch');
  if (modal) modal.classList.add('hidden');
}

function _linesToList(val) {
  return String(val || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
}

function submitCareerBranchForm() {
  if (!careerRoadmapData || isSubmittingCareerBranch) return;
  const idVal = document.getElementById('cb-form-id').value.trim();
  const titleVal = document.getElementById('cb-form-title').value.trim();
  if (!titleVal) {
    showToast('⚠️ Judul cabang harus diisi');
    return;
  }

  const branchObj = {
    id: idVal || `cabang_${generateId()}`,
    icon: document.getElementById('cb-form-icon').value.trim() || '🔀',
    title: titleVal,
    subtitle: document.getElementById('cb-form-subtitle').value.trim(),
    badge: document.getElementById('cb-form-badge').value.trim() || 'Jalur Opsi',
    condition: document.getElementById('cb-form-condition').value.trim(),
    target_muara: document.getElementById('cb-form-muara').value || 'muara_swasta',
    is_pivot: !!document.getElementById('cb-form-pivot').checked,
    steps: _linesToList(document.getElementById('cb-form-steps').value),
    pros: _linesToList(document.getElementById('cb-form-pros').value),
    cons: _linesToList(document.getElementById('cb-form-cons').value)
  };

  if (!Array.isArray(careerRoadmapData.branches)) {
    careerRoadmapData.branches = [];
  }

  const idx = careerRoadmapData.branches.findIndex(b => b.id === branchObj.id);
  if (idx >= 0) {
    const existing = careerRoadmapData.branches[idx];
    if (existing.secondary_muara && branchObj.target_muara !== 'both' && existing.secondary_muara !== branchObj.target_muara) {
      branchObj.secondary_muara = existing.secondary_muara;
    }
    careerRoadmapData.branches[idx] = branchObj;
    showToast(`✓ Cabang "${branchObj.title}" diperbarui!`);
  } else {
    careerRoadmapData.branches.push(branchObj);
    showToast(`✓ Cabang baru "${branchObj.title}" ditambahkan ke Mind Map!`);
  }

  isSubmittingCareerBranch = true;
  selectedMindmapNode = branchObj.id;
  closeCareerBranchModal();
  renderCareerRoadmap();
  renderDashboardCareerCard();
  Promise.resolve(saveCareerRoadmap()).finally(() => {
    isSubmittingCareerBranch = false;
  });
}

function deleteCareerBranch(branchId) {
  if (!careerRoadmapData || !Array.isArray(careerRoadmapData.branches)) return;
  if (careerRoadmapData.branches.length <= 1) {
    showToast('⚠️ Sisakan minimal 1 cabang pada Mind Map');
    return;
  }
  const br = careerRoadmapData.branches.find(b => b.id === branchId);
  if (!br) return;
  if (!window.confirm(`Hapus cabang "${br.title}" dari Mind Map?`)) return;

  careerRoadmapData.branches = careerRoadmapData.branches.filter(b => b.id !== branchId);
  if (careerRoadmapData.active_branch === branchId) {
    careerRoadmapData.active_branch = 'fase1';
  }
  selectedMindmapNode = 'fase1';
  renderCareerRoadmap();
  renderDashboardCareerCard();
  saveCareerRoadmap();
  showToast(`🗑️ Cabang "${br.title}" dihapus`);
}

function toggleCareerDailyTarget(targetId) {
  if (!careerRoadmapData) return;
  const targets = getCareerDailyTargets(careerRoadmapData);
  const item = targets.find(t => t.id === targetId);
  if (!item) return;

  const today = getTodayDate();
  if (!careerRoadmapData.daily_logs || typeof careerRoadmapData.daily_logs !== 'object') {
    careerRoadmapData.daily_logs = {};
  }
  const currentList = Array.isArray(careerRoadmapData.daily_logs[today])
    ? [...careerRoadmapData.daily_logs[today]]
    : [];

  const wasDone = currentList.includes(targetId);
  const nextList = wasDone
    ? currentList.filter(id => id !== targetId)
    : [...currentList, targetId];

  if (nextList.length > 0) {
    careerRoadmapData.daily_logs[today] = nextList;
  } else {
    delete careerRoadmapData.daily_logs[today];
  }

  playHapticSound(wasDone ? 'uncheck' : 'check');
  try {
    localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(careerRoadmapData));
  } catch (e) {}

  renderDashboardCareerCard();
  renderCareerRoadmap();

  if (typeof syncScheduleFromCareer === 'function') syncScheduleFromCareer(today);

  const seq = ++careerDailySyncSeq;
  fetch(`${API_BASE}/api/career-roadmap/daily-toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_id: targetId, date: today, completed: !wasDone })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (seq === careerDailySyncSeq && res && res.data) {
        careerRoadmapData = _mergeCareerServerData(res.data);
        try {
          localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(careerRoadmapData));
        } catch (e) {}
        renderDashboardCareerCard();
        renderCareerRoadmap();
      }
      showToast(wasDone ? 'Target hari ini dibuka kembali' : '✓ Target hari ini selesai!');
    })
    .catch(() => {
      saveCareerRoadmap();
    });
}

function openCareerDailyTargetModal(targetId = null) {
  const modal = document.getElementById('modal-career-daily-target');
  if (!modal) return;
  if (!careerRoadmapData) {
    showToast('⏳ Memuat data karier, coba sebentar lagi...');
    loadCareerRoadmap();
    return;
  }

  const titleHead = document.getElementById('career-daily-modal-title');
  const idEl = document.getElementById('cdt-form-id');
  const titleEl = document.getElementById('cdt-form-title');
  const noteEl = document.getElementById('cdt-form-note');
  const tagEl = document.getElementById('cdt-form-tag');
  const datalistEl = document.getElementById('cdt-tag-suggestions');

  if (datalistEl) {
    const branchSuggestions = (careerRoadmapData.branches || []).map(b => b.title.split('—')[0].trim());
    const defaults = ['CPNS', 'QA', 'Dev', 'Umum', ...branchSuggestions];
    const unique = [...new Set(defaults.filter(Boolean))];
    datalistEl.innerHTML = unique.map(s => `<option value="${escapeHTML(s)}">`).join('');
  }

  const existing = targetId ? getCareerDailyTargets(careerRoadmapData).find(t => t.id === targetId) : null;
  if (existing) {
    if (titleHead) titleHead.textContent = '✏️ Edit Target Harian';
    if (idEl) idEl.value = existing.id;
    if (titleEl) titleEl.value = existing.title || '';
    if (noteEl) noteEl.value = existing.target_note || '';
    if (tagEl) tagEl.value = existing.tag || '';
  } else {
    if (titleHead) titleHead.textContent = '🎯 Tambah Target Harian Karier';
    if (idEl) idEl.value = '';
    if (titleEl) titleEl.value = '';
    if (noteEl) noteEl.value = '';
    if (tagEl) tagEl.value = '';
  }

  modal.classList.remove('hidden');
  if (titleEl) setTimeout(() => { titleEl.focus(); titleEl.setSelectionRange(titleEl.value.length, titleEl.value.length); }, 40);
}

function closeCareerDailyTargetModal() {
  const modal = document.getElementById('modal-career-daily-target');
  if (modal) modal.classList.add('hidden');
}

function submitCareerDailyTargetForm() {
  if (!careerRoadmapData || isSubmittingCareerTarget) return;
  const idVal = document.getElementById('cdt-form-id').value.trim();
  const titleVal = document.getElementById('cdt-form-title').value.trim();
  if (!titleVal) {
    showToast('⚠️ Judul target harian harus diisi');
    return;
  }

  if (!careerRoadmapData.phase1 || typeof careerRoadmapData.phase1 !== 'object') {
    careerRoadmapData.phase1 = { daily_targets: [] };
  }
  if (!Array.isArray(careerRoadmapData.phase1.daily_targets)) {
    careerRoadmapData.phase1.daily_targets = [];
  }

  const targetObj = {
    id: idVal || `dt_${generateId()}`,
    title: titleVal,
    target_note: document.getElementById('cdt-form-note').value.trim(),
    tag: document.getElementById('cdt-form-tag').value.trim()
  };

  const idx = careerRoadmapData.phase1.daily_targets.findIndex(t => t.id === targetObj.id);
  if (idx >= 0) {
    careerRoadmapData.phase1.daily_targets[idx] = targetObj;
    showToast(`✓ Target "${targetObj.title}" diperbarui!`);
  } else {
    careerRoadmapData.phase1.daily_targets.push(targetObj);
    showToast(`✓ Target harian "${targetObj.title}" ditambahkan!`);
  }

  isSubmittingCareerTarget = true;
  closeCareerDailyTargetModal();
  renderDashboardCareerCard();
  renderCareerRoadmap();
  Promise.resolve(saveCareerRoadmap()).finally(() => {
    isSubmittingCareerTarget = false;
  });
}

function deleteCareerDailyTarget(targetId) {
  if (!careerRoadmapData || !careerRoadmapData.phase1) return;
  const targets = getCareerDailyTargets(careerRoadmapData);
  const item = targets.find(t => t.id === targetId);
  if (!item) return;
  if (!window.confirm(`Hapus target harian "${item.title}"?`)) return;

  careerRoadmapData.phase1.daily_targets = targets.filter(t => t.id !== targetId);
  if (careerRoadmapData.daily_logs && typeof careerRoadmapData.daily_logs === 'object') {
    Object.keys(careerRoadmapData.daily_logs).forEach(d => {
      if (Array.isArray(careerRoadmapData.daily_logs[d])) {
        careerRoadmapData.daily_logs[d] = careerRoadmapData.daily_logs[d].filter(id => id !== targetId);
        if (careerRoadmapData.daily_logs[d].length === 0) {
          delete careerRoadmapData.daily_logs[d];
        }
      }
    });
  }

  renderDashboardCareerCard();
  renderCareerRoadmap();
  saveCareerRoadmap();
  showToast(`🗑️ Target "${item.title}" dihapus`);
}

function selectCareerBranch(branchId) {
  if (!careerRoadmapData) return;
  careerRoadmapData.active_branch = careerRoadmapData.active_branch === branchId ? 'fase1' : branchId;
  selectedMindmapNode = branchId;
  playHapticSound('check');
  renderDashboardCareerCard();
  renderCareerRoadmap();
  saveCareerRoadmap();
  showToast(careerRoadmapData.active_branch === 'fase1'
    ? 'Kembali fokus ke Fase 1 (Target Harian)'
    : '✓ Jalur aktif diperbarui!');
}

function onCareerNotesInput(val) {
  if (!careerRoadmapData) return;
  careerRoadmapData.notes = val;
  careerNotesDirty = true;
  if (careerNotesTimer) clearTimeout(careerNotesTimer);
  careerNotesTimer = setTimeout(() => {
    careerNotesTimer = null;
    saveCareerRoadmap();
  }, 500);
}

// ─── SECTION 13.8: SCHEDULE & CONSISTENCY CALENDAR ────────────

let scheduleData = null;
let scheduleActiveTab = 'monthly'; // 'monthly' | 'weekly'
let scheduleSelectedDate = getTodayDate();
let scheduleViewYear = new Date().getFullYear();
let scheduleViewMonth = new Date().getMonth(); // 0..11
let scheduleNotesTimer = null;
let scheduleNotesDirty = false;
let isSubmittingScheduleBlock = false;
let scheduleModalRepeatType = 'weekly';
let scheduleModalDays = new Set(['sen', 'sel', 'rab', 'kam', 'jum', 'sab', 'min']);

function _mergeScheduleServerData(serverData) {
  if (!serverData || typeof serverData !== 'object') return scheduleData;
  const notesEl = document.getElementById('sch-freenotes-textarea');
  const keepLocalNotes = !!(scheduleNotesTimer || scheduleNotesDirty || (notesEl && document.activeElement === notesEl));
  if (keepLocalNotes && scheduleData && typeof scheduleData.free_time_notes === 'string') {
    return Object.assign({}, serverData, { free_time_notes: scheduleData.free_time_notes });
  }
  return serverData;
}

const SCH_WEEKDAY_FROM_JS = ['min', 'sen', 'sel', 'rab', 'kam', 'jum', 'sab'];
const SCH_WEEKDAY_ORDER = ['sen', 'sel', 'rab', 'kam', 'jum', 'sab', 'min'];
const SCH_WEEKDAY_LABELS = {
  sen: 'Senin', sel: 'Selasa', rab: 'Rabu', kam: 'Kamis', jum: 'Jumat', sab: 'Sabtu', min: 'Minggu'
};
const SCH_CATEGORY_META = {
  ibadah: { label: 'Ibadah', cls: 'sch-cat-ibadah' },
  karier: { label: 'Karier', cls: 'sch-cat-karier' },
  kesehatan: { label: 'Kesehatan', cls: 'sch-cat-kesehatan' },
  agenda: { label: 'Agenda', cls: 'sch-cat-agenda' },
  santai: { label: 'Santai', cls: 'sch-cat-santai' },
  pribadi: { label: 'Pribadi', cls: 'sch-cat-pribadi' }
};

function _formatLocalYYYYMMDD(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function _parseLocalYYYYMMDD(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getScheduleWeekdayCode(dateStr) {
  return SCH_WEEKDAY_FROM_JS[_parseLocalYYYYMMDD(dateStr).getDay()];
}

function _getNowHHMM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getScheduleBlocksForDate(dateStr) {
  const blocks = (scheduleData && Array.isArray(scheduleData.blocks)) ? scheduleData.blocks : [];
  const wday = getScheduleWeekdayCode(dateStr);
  return blocks
    .filter(b => (b.repeat_type === 'once' ? b.date === dateStr : Array.isArray(b.days) && b.days.includes(wday)))
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || '') || (a.end_time || '').localeCompare(b.end_time || ''));
}

function getScheduleDayStats(dateStr) {
  const blocks = getScheduleBlocksForDate(dateStr);
  const compMap = (scheduleData && scheduleData.completions) || {};
  const doneSet = new Set(Array.isArray(compMap[dateStr]) ? compMap[dateStr] : []);
  const total = blocks.length;
  const doneCount = blocks.filter(b => doneSet.has(b.id)).length;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  return { blocks, doneSet, doneCount, total, pct };
}

function _getEarliestTrackedScheduleDate() {
  const compMap = (scheduleData && scheduleData.completions) || {};
  const keys = Object.keys(compMap)
    .filter(k => Array.isArray(compMap[k]) && compMap[k].length > 0 && getScheduleDayStats(k).doneCount > 0)
    .sort();
  return keys.length > 0 ? keys[0] : null;
}

function getScheduleStreak() {
  if (!scheduleData) return 0;
  const todayStr = getTodayDate();
  let streak = 0;
  let cursor = _parseLocalYYYYMMDD(todayStr);

  // Check today first; if today not yet >=80%, evaluate streak ending yesterday
  const todayStats = getScheduleDayStats(todayStr);
  if (todayStats.total > 0 && todayStats.pct >= 80) {
    streak = 1;
  }
  cursor.setDate(cursor.getDate() - 1);

  for (let i = 0; i < 365; i++) {
    const dStr = _formatLocalYYYYMMDD(cursor);
    const st = getScheduleDayStats(dStr);
    if (st.total > 0 && st.pct >= 80) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function loadSchedule() {
  return fetch(`${API_BASE}/api/schedule`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      scheduleData = _mergeScheduleServerData(data);
      renderDashboardScheduleStrip();
      renderSchedulePage();
    })
    .catch(err => console.error('loadSchedule error:', err));
}

function resetScheduleOnDayChange(newDate) {
  scheduleSelectedDate = newDate || getTodayDate();
  const dt = _parseLocalYYYYMMDD(scheduleSelectedDate);
  scheduleViewYear = dt.getFullYear();
  scheduleViewMonth = dt.getMonth();
  renderDashboardScheduleStrip();
  renderSchedulePage();
}

function switchScheduleTab(tab) {
  scheduleActiveTab = tab === 'weekly' ? 'weekly' : 'monthly';
  const mBtn = document.getElementById('sch-tab-btn-monthly');
  const wBtn = document.getElementById('sch-tab-btn-weekly');
  const mPane = document.getElementById('schedule-tab-monthly');
  const wPane = document.getElementById('schedule-tab-weekly');

  if (mBtn) mBtn.classList.toggle('active', scheduleActiveTab === 'monthly');
  if (wBtn) wBtn.classList.toggle('active', scheduleActiveTab === 'weekly');
  if (mPane) mPane.classList.toggle('hidden', scheduleActiveTab !== 'monthly');
  if (wPane) wPane.classList.toggle('hidden', scheduleActiveTab !== 'weekly');

  renderSchedulePage();
}

function renderSchedulePage() {
  if (!scheduleData) return;
  const streak = getScheduleStreak();
  const badge = document.getElementById('schedule-header-streak-badge');
  if (badge) badge.textContent = `🔥 ${streak} Hari Teratur`;

  const notesEl = document.getElementById('sch-freenotes-textarea');
  if (notesEl && document.activeElement !== notesEl) {
    notesEl.value = scheduleData.free_time_notes || '';
  }

  if (scheduleActiveTab === 'monthly') {
    renderScheduleCalendar();
    renderScheduleTimeline();
  } else {
    renderScheduleWeekly();
  }
}

function renderDashboardScheduleStrip() {
  const strip = document.getElementById('dash-schedule-strip');
  if (!strip) return;

  if (!scheduleData) {
    strip.className = 'dash-schedule-strip';
    strip.innerHTML = `
      <div class="dash-sch-left">
        <span class="dash-sch-badge is-idle">📅 JADWAL</span>
        <div class="dash-sch-info">
          <div class="dash-sch-title">Memuat jadwal harian...</div>
          <div class="dash-sch-meta">Ritme harianmu akan tampil di sini</div>
        </div>
      </div>
    `;
    return;
  }

  const todayStr = getTodayDate();
  const { blocks, doneSet, doneCount, total, pct } = getScheduleDayStats(todayStr);
  const nowHHMM = _getNowHHMM();
  const activeBlock = blocks.find(b => b.start_time <= nowHHMM && nowHHMM < b.end_time) || null;
  const nextBlock = blocks.find(b => b.start_time > nowHHMM) || null;

  if (activeBlock) {
    const isDone = doneSet.has(activeBlock.id);
    const nextText = nextBlock ? `Berikutnya ${escapeHTML(nextBlock.start_time)}: ${escapeHTML(nextBlock.title)}` : 'Blok terakhir hari ini';
    strip.className = 'dash-schedule-strip has-active';
    strip.innerHTML = `
      <div class="dash-sch-left">
        <span class="dash-sch-badge">⏰ SEKARANG</span>
        <div class="dash-sch-info">
          <div class="dash-sch-title">${escapeHTML(activeBlock.start_time)}–${escapeHTML(activeBlock.end_time)} • ${escapeHTML(activeBlock.title)}</div>
          <div class="dash-sch-meta">${nextText} • Teratur hari ini: <strong>${doneCount}/${total}</strong> (${pct}%)</div>
        </div>
      </div>
      <div class="dash-sch-actions">
        <button type="button" class="${isDone ? 'btn-secondary' : 'btn-primary'}" onclick="toggleScheduleBlock('${escapeJsArg(activeBlock.id)}', '${escapeJsArg(todayStr)}')">
          ${isDone ? '✓ Sudah Selesai' : '✓ Tandai Selesai'}
        </button>
        <button type="button" class="btn-subtle-pill" onclick="switchView('schedule')">Kalender →</button>
      </div>
    `;
    return;
  }

  const freeHint = (scheduleData.free_time_notes || '').split('\n').map(s => s.trim()).find(Boolean) || 'Baca buku / cicil tugas bermanfaat';
  const isBedtime = !nextBlock && nowHHMM >= '21:45';
  const idleBadge = isBedtime ? '🌙 WAKTU TIDUR' : '💡 WAKTU LUANG';
  const idleTitle = nextBlock
    ? `Sedang jeda sebelum ${escapeHTML(nextBlock.start_time)} (${escapeHTML(nextBlock.title)})`
    : (isBedtime ? 'Sudah lewat jam tidur target (22:00) — waktunya istirahat' : 'Tidak ada jadwal tersisa hari ini');
  const idleMeta = isBedtime ? 'Jaga konsistensi tidur malammu' : escapeHTML(freeHint);
  strip.className = 'dash-schedule-strip';
  strip.innerHTML = `
    <div class="dash-sch-left">
      <span class="dash-sch-badge is-idle">${idleBadge}</span>
      <div class="dash-sch-info">
        <div class="dash-sch-title">${idleTitle}</div>
        <div class="dash-sch-meta">${idleMeta} • Teratur hari ini: <strong>${doneCount}/${total}</strong> (${pct}%)</div>
      </div>
    </div>
    <div class="dash-sch-actions">
      <button type="button" class="btn-subtle-pill" onclick="switchView('schedule')">Buka Kalender →</button>
    </div>
  `;
}

function renderScheduleCalendar() {
  const gridEl = document.getElementById('sch-cal-grid');
  const monthLabelEl = document.getElementById('sch-cal-month-label');
  const summaryEl = document.getElementById('sch-month-summary');
  if (!gridEl) return;

  const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  if (monthLabelEl) monthLabelEl.textContent = `${monthNames[scheduleViewMonth]} ${scheduleViewYear}`;

  const firstDay = new Date(scheduleViewYear, scheduleViewMonth, 1);
  const daysInMonth = new Date(scheduleViewYear, scheduleViewMonth + 1, 0).getDate();
  const offset = (firstDay.getDay() + 6) % 7; // Monday = 0 .. Sunday = 6
  const todayStr = getTodayDate();
  const earliestTracked = _getEarliestTrackedScheduleDate();

  let html = '';
  for (let i = 0; i < offset; i++) {
    html += '<div class="sch-cal-empty"></div>';
  }

  let disciplinedDays = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(scheduleViewYear, scheduleViewMonth, day);
    const dStr = _formatLocalYYYYMMDD(dt);
    const { doneCount, total, pct } = getScheduleDayStats(dStr);

    if (total > 0 && pct >= 80) disciplinedDays++;

    let heatClass = 'heat-none';
    if (doneCount > 0) {
      heatClass = pct >= 80 ? 'heat-high' : (pct >= 50 ? 'heat-mid' : 'heat-low');
    } else if (earliestTracked && dStr >= earliestTracked && dStr < todayStr && total > 0) {
      heatClass = 'heat-low';
    }

    const isToday = dStr === todayStr;
    const isSel = dStr === scheduleSelectedDate;
    html += `
      <button type="button" class="sch-cal-day ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}" onclick="selectScheduleDate('${dStr}')" title="${dStr}${total > 0 ? ` (${doneCount}/${total} terlaksana)` : ''}">
        <span>${day}</span>
        <span class="sch-dot ${heatClass}"></span>
      </button>
    `;
  }

  gridEl.innerHTML = html;
  if (summaryEl) {
    summaryEl.textContent = `${disciplinedDays} hari disiplin (≥80%) bulan ini`;
  }
}

function _formatScheduleDaysTag(b) {
  if (b.repeat_type === 'once') return 'Khusus Tanggal';
  const days = SCH_WEEKDAY_ORDER.filter(d => Array.isArray(b.days) && b.days.includes(d));
  if (days.length === 7) return 'Setiap Hari';
  const key = days.join(',');
  if (key === 'sel,rab,kam,jum') return 'Sel–Jum';
  if (key === 'sen,sab') return 'Sen & Sab';
  if (key === 'sen,sel,rab,kam,jum,sab') return 'Sen–Sab';
  if (days.length === 1) return SCH_WEEKDAY_LABELS[days[0]] || days[0];
  return days.map(d => (SCH_WEEKDAY_LABELS[d] || d).slice(0, 3)).join(', ');
}

const SCH_SYNC_LINKS = {
  sch_subuh: { type: 'ibadah', prayers: ['subuh'], label: 'Ibadah Subuh' },
  sch_dzuhur: { type: 'ibadah', prayers: ['dzuhur'], fridaySunnah: 'jumat', label: 'Ibadah Dzuhur' },
  sch_ashar_gerak: { type: 'ibadah', prayers: ['ashar'], label: 'Ibadah Ashar' },
  sch_maghrib_isya: { type: 'ibadah', prayers: ['maghrib', 'isya'], label: 'Ibadah Maghrib & Isya' },
  sch_cpns_pagi: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_tryout_minggu: { type: 'career', targets: ['dt_cpns'], label: 'Target CPNS' },
  sch_qa_coding: { type: 'career', targets: ['dt_qa', 'dt_dev'], label: 'Target QA & Dev' }
};

let scheduleSyncSeq = 0;

function _isDateFriday(dateStr) {
  if (!dateStr) return false;
  return _parseLocalYYYYMMDD(dateStr).getDay() === 5;
}

function _applyDailyListState(list, itemId, completed) {
  const arr = Array.isArray(list) ? list : [];
  const exists = arr.includes(itemId);
  if (completed === true) return exists ? [...arr] : [...arr, itemId];
  if (completed === false) return exists ? arr.filter(x => x !== itemId) : [...arr];
  return exists ? arr.filter(x => x !== itemId) : [...arr, itemId];
}

function renderScheduleTimeline() {
  const listEl = document.getElementById('sch-timeline-list');
  const titleEl = document.getElementById('sch-day-title');
  const subEl = document.getElementById('sch-day-subtitle');
  const pillEl = document.getElementById('sch-day-score-pill');
  const barEl = document.getElementById('sch-day-bar');
  if (!listEl) return;

  const dt = _parseLocalYYYYMMDD(scheduleSelectedDate);
  const dayNames = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
  const todayStr = getTodayDate();
  const isToday = scheduleSelectedDate === todayStr;
  if (titleEl) {
    titleEl.textContent = `${dayNames[dt.getDay()]}, ${formatDateDisplay(scheduleSelectedDate)}${isToday ? ' (Hari Ini)' : ''}`;
  }

  const { blocks, doneSet, doneCount, total, pct } = getScheduleDayStats(scheduleSelectedDate);
  if (subEl) subEl.textContent = `${doneCount}/${total} blok jadwal terlaksana`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (pillEl) {
    pillEl.textContent = `${pct}% Teratur`;
    pillEl.className = `sch-score-pill ${pct >= 80 ? 'score-high' : (pct >= 50 ? 'score-mid' : 'score-low')}`;
  }

  if (total === 0) {
    listEl.innerHTML = `
      <div class="bt-empty-state">
        <div class="bt-empty-icon">📅</div>
        <h3 class="bt-empty-title">Belum ada blok jadwal di tanggal ini</h3>
        <p class="bt-empty-desc">Klik <strong>＋ Tambah di Tanggal Ini</strong> untuk menjadwalkan kegiatan.</p>
      </div>
    `;
    return;
  }

  const nowHHMM = _getNowHHMM();
  listEl.innerHTML = blocks.map(b => {
    const isDone = doneSet.has(b.id);
    const isActiveNow = isToday && b.start_time <= nowHHMM && nowHHMM < b.end_time;
    const catMeta = SCH_CATEGORY_META[b.category] || SCH_CATEGORY_META.pribadi;
    const safeIdJs = escapeJsArg(b.id);
    const safeDateJs = escapeJsArg(scheduleSelectedDate);
    const repeatTag = _formatScheduleDaysTag(b);
    const syncMeta = SCH_SYNC_LINKS[b.id];

    return `
      <div class="sch-block-row ${isActiveNow ? 'is-active-now' : ''} ${isDone ? 'is-done' : ''}">
        <div class="sch-block-left" onclick="toggleScheduleBlock('${safeIdJs}', '${safeDateJs}')">
          <span class="sch-check-btn ${isDone ? 'checked' : ''}">${isDone ? '✓' : ''}</span>
          <div class="sch-block-body">
            <div class="sch-block-top">
              <span class="sch-time-label">${escapeHTML(b.start_time)} – ${escapeHTML(b.end_time)}</span>
              ${isActiveNow ? '<span class="sch-now-pill">SEKARANG</span>' : ''}
              <span class="sch-cat-tag ${catMeta.cls}">${catMeta.label}</span>
              ${syncMeta ? `<span class="sch-sync-pill" title="Sinkron otomatis 2 arah dengan ${escapeHTML(syncMeta.label)}">🔗 ${escapeHTML(syncMeta.label)}</span>` : ''}
              <span class="sch-time-label" style="font-weight:500;font-size:0.7rem;">• ${escapeHTML(repeatTag)}</span>
            </div>
            <div class="sch-block-title">${escapeHTML(b.title)}</div>
            ${b.notes ? `<div class="sch-block-note">${escapeHTML(b.notes)}</div>` : ''}
          </div>
        </div>
        <div class="sch-block-right">
          <button type="button" class="btn-check-icon" onclick="openScheduleBlockModal('${safeIdJs}')" title="Edit Jadwal">✎</button>
          <button type="button" class="btn-check-icon is-danger" onclick="deleteScheduleBlock('${safeIdJs}')" title="Hapus Jadwal">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function renderScheduleWeekly() {
  const gridEl = document.getElementById('sch-weekly-grid');
  const rangeEl = document.getElementById('sch-week-range-label');
  if (!gridEl) return;

  const anchor = _parseLocalYYYYMMDD(scheduleSelectedDate);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - mondayOffset);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  if (rangeEl) {
    rangeEl.textContent = `${formatDateDisplay(_formatLocalYYYYMMDD(monday))} – ${formatDateDisplay(_formatLocalYYYYMMDD(sunday))}`;
  }

  const todayStr = getTodayDate();
  const shortDays = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  let colsHtml = '';

  for (let i = 0; i < 7; i++) {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const dStr = _formatLocalYYYYMMDD(dt);
    const safeDateJs = escapeJsArg(dStr);
    const { blocks, doneSet, doneCount, total, pct } = getScheduleDayStats(dStr);
    const isToday = dStr === todayStr;

    const slotsHtml = blocks.length > 0
      ? blocks.map(b => {
          const isDone = doneSet.has(b.id);
          const safeIdJs = escapeJsArg(b.id);
          return `
            <div class="sch-week-slot ${isDone ? 'is-done' : ''}" onclick="toggleScheduleBlock('${safeIdJs}', '${safeDateJs}')" title="${escapeHTML(b.start_time)}–${escapeHTML(b.end_time)}: ${escapeHTML(b.title)}">
              <div class="sch-week-slot-head">
                <span class="sch-week-slot-time">${escapeHTML(b.start_time)} ${isDone ? '✓' : ''}</span>
                <div class="sch-week-slot-actions" onclick="event.stopPropagation()">
                  <button type="button" class="sch-week-act-btn" onclick="openScheduleBlockModal('${safeIdJs}')" title="Edit Jadwal" aria-label="Edit ${escapeHTML(b.title)}">✎</button>
                  <button type="button" class="sch-week-act-btn is-danger" onclick="deleteScheduleBlock('${safeIdJs}')" title="Hapus Jadwal" aria-label="Hapus ${escapeHTML(b.title)}">✕</button>
                </div>
              </div>
              <span class="sch-week-slot-title">${escapeHTML(b.title)}</span>
            </div>
          `;
        }).join('')
      : '<div class="sch-block-note" style="text-align:center;padding:8px 0;">Kosong</div>';

    colsHtml += `
      <div class="sch-week-col ${isToday ? 'is-today' : ''}">
        <div class="sch-week-col-head" onclick="selectScheduleDate('${safeDateJs}'); switchScheduleTab('monthly');" title="Lihat detail ${escapeHTML(dStr)}">
          <div class="sch-week-day-name">${shortDays[i]} ${dt.getDate()}</div>
          <div class="sch-week-day-pct">${total > 0 ? `${doneCount}/${total} (${pct}%)` : '0 blok'}</div>
        </div>
        ${slotsHtml}
      </div>
    `;
  }

  gridEl.innerHTML = colsHtml;
}

function selectScheduleDate(dateStr) {
  scheduleSelectedDate = dateStr;
  const dt = _parseLocalYYYYMMDD(dateStr);
  scheduleViewYear = dt.getFullYear();
  scheduleViewMonth = dt.getMonth();
  renderSchedulePage();
}

function changeScheduleMonth(delta) {
  const d = new Date(scheduleViewYear, scheduleViewMonth + delta, 1);
  scheduleViewYear = d.getFullYear();
  scheduleViewMonth = d.getMonth();
  renderScheduleCalendar();
}

function changeScheduleWeek(deltaDays) {
  const dt = _parseLocalYYYYMMDD(scheduleSelectedDate);
  dt.setDate(dt.getDate() + deltaDays);
  selectScheduleDate(_formatLocalYYYYMMDD(dt));
}

function jumpScheduleToday() {
  selectScheduleDate(getTodayDate());
}

function _setScheduleCompletionExplicit(blockId, dateStr, completed) {
  if (!scheduleData || !blockId || !dateStr) return Promise.resolve(null);
  const wantDone = !!completed;
  const comp = scheduleData.completions || (scheduleData.completions = {});
  const cur = Array.isArray(comp[dateStr]) ? comp[dateStr] : [];
  if (cur.includes(blockId) === wantDone) return Promise.resolve(null);

  const next = _applyDailyListState(cur, blockId, wantDone);
  if (next.length) comp[dateStr] = next;
  else delete comp[dateStr];

  renderDashboardScheduleStrip();
  renderSchedulePage();

  const seq = ++scheduleSyncSeq;
  return fetch(`${API_BASE}/api/schedule/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ block_id: blockId, date: dateStr, completed: wantDone })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (seq === scheduleSyncSeq && res && res.data) {
        scheduleData = _mergeScheduleServerData(res.data);
        renderDashboardScheduleStrip();
        renderSchedulePage();
      }
      return res;
    })
    .catch(err => {
      console.error('_setScheduleCompletionExplicit error:', err);
      loadSchedule();
      return null;
    });
}

function _applyIbadahSyncFields(targetObj, syncMeta, completed, isFri) {
  if (!targetObj || typeof targetObj !== 'object') return false;
  let changed = false;
  const want = !!completed;
  const wajib = targetObj.sholat_wajib || (targetObj.sholat_wajib = {});
  (syncMeta.prayers || []).forEach(p => {
    if (!!wajib[p] !== want) {
      wajib[p] = want;
      changed = true;
    }
  });
  if (isFri && syncMeta.fridaySunnah) {
    const sunnah = targetObj.sholat_sunnah || (targetObj.sholat_sunnah = {});
    if (!!sunnah[syncMeta.fridaySunnah] !== want) {
      sunnah[syncMeta.fridaySunnah] = want;
      changed = true;
    }
  }
  return changed;
}

function _syncIbadahFromSchedule(dateStr, syncMeta, completed) {
  if (!dateStr || !syncMeta) return;
  const isFri = _isDateFriday(dateStr);

  if (dateStr === currentDate && typeof ibadahState !== 'undefined' && ibadahState) {
    if (_applyIbadahSyncFields(ibadahState, syncMeta, completed, isFri)) {
      if (typeof renderIbadah === 'function') renderIbadah();
      if (typeof saveIbadah === 'function') saveIbadah();
    }
    return;
  }

  // Tanggal lain (misal ceklis riwayat di Kalender Jadwal): sinkronkan diam-diam ke DB tanpa mengganggu state header
  fetch(`${API_BASE}/api/ibadah/${encodeURIComponent(dateStr)}`)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(raw => {
      const base = (raw && raw.sholat_wajib)
        ? raw
        : (raw && raw.data && raw.data.sholat_wajib ? raw.data : { sholat_wajib: {}, sholat_sunnah: {} });
      const payload = {
        sholat_wajib: Object.assign({}, base.sholat_wajib || {}),
        sholat_sunnah: Object.assign({}, base.sholat_sunnah || {})
      };
      if (!_applyIbadahSyncFields(payload, syncMeta, completed, isFri)) return null;
      return fetch(`${API_BASE}/api/ibadah/${encodeURIComponent(dateStr)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    })
    .catch(err => console.error('_syncIbadahFromSchedule error:', err));
}

function _getExistingCareerTargetIds() {
  if (typeof careerRoadmapData === 'undefined' || !careerRoadmapData || typeof getCareerDailyTargets !== 'function') {
    return null;
  }
  return new Set(getCareerDailyTargets(careerRoadmapData).map(t => t.id));
}

function _syncCareerTargetsFromSchedule(dateStr, targetIds, completed) {
  if (!dateStr || !Array.isArray(targetIds) || !targetIds.length) return;
  const validIds = _getExistingCareerTargetIds();
  const effectiveIds = validIds ? targetIds.filter(tid => validIds.has(tid)) : targetIds;
  if (!effectiveIds.length) return;

  const wantDone = !!completed;
  const toPersist = [];

  if (typeof careerRoadmapData !== 'undefined' && careerRoadmapData) {
    const logs = careerRoadmapData.daily_logs || (careerRoadmapData.daily_logs = {});
    const cur = Array.isArray(logs[dateStr]) ? logs[dateStr] : [];
    let next = [...cur];
    effectiveIds.forEach(tid => {
      if (next.includes(tid) !== wantDone) {
        next = _applyDailyListState(next, tid, wantDone);
        toPersist.push(tid);
      }
    });
    if (!toPersist.length) return;
    if (next.length) logs[dateStr] = next;
    else delete logs[dateStr];
    if (typeof renderDashboardCareerCard === 'function') renderDashboardCareerCard();
    if (typeof renderCareerRoadmap === 'function') renderCareerRoadmap();
  } else {
    effectiveIds.forEach(tid => toPersist.push(tid));
  }

  let chain = Promise.resolve();
  let lastSeq = careerDailySyncSeq;
  toPersist.forEach(tid => {
    chain = chain.then(() => {
      const seq = ++careerDailySyncSeq;
      lastSeq = seq;
      return fetch(`${API_BASE}/api/career-roadmap/daily-toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_id: tid, date: dateStr, completed: wantDone })
      })
        .then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then(res => {
          if (seq === careerDailySyncSeq && seq === lastSeq && res && res.data) {
            careerRoadmapData = _mergeCareerServerData(res.data);
            try {
              localStorage.setItem('journal_career_roadmap_cache', JSON.stringify(careerRoadmapData));
            } catch (e) {}
            if (typeof renderDashboardCareerCard === 'function') renderDashboardCareerCard();
            if (typeof renderCareerRoadmap === 'function') renderCareerRoadmap();
          }
        });
    });
  });
  chain.catch(err => console.error('_syncCareerTargetsFromSchedule error:', err));
}

function syncScheduleFromIbadah(dateStr, ibadahObj) {
  if (!scheduleData || !dateStr || !ibadahObj) return;
  const wajib = ibadahObj.sholat_wajib || {};
  const sunnah = ibadahObj.sholat_sunnah || {};
  const isFri = _isDateFriday(dateStr);
  const blocksForDate = typeof getScheduleBlocksForDate === 'function'
    ? getScheduleBlocksForDate(dateStr)
    : (scheduleData.blocks || []);
  const activeIds = new Set(blocksForDate.map(b => b.id));

  let chain = Promise.resolve();
  Object.entries(SCH_SYNC_LINKS).forEach(([blockId, meta]) => {
    if (meta.type !== 'ibadah' || !activeIds.has(blockId)) return;
    const desired = (meta.prayers || []).every(p => {
      if (p === 'dzuhur' && isFri && meta.fridaySunnah) {
        return !!(wajib.dzuhur || sunnah[meta.fridaySunnah]);
      }
      return !!wajib[p];
    });
    chain = chain.then(() => _setScheduleCompletionExplicit(blockId, dateStr, desired));
  });
}

function syncScheduleFromCareer(dateStr) {
  if (!scheduleData || !dateStr || typeof careerRoadmapData === 'undefined' || !careerRoadmapData) return;
  const logs = careerRoadmapData.daily_logs || {};
  const doneTargets = new Set(Array.isArray(logs[dateStr]) ? logs[dateStr] : []);
  const validIds = _getExistingCareerTargetIds();
  const blocksForDate = typeof getScheduleBlocksForDate === 'function'
    ? getScheduleBlocksForDate(dateStr)
    : (scheduleData.blocks || []);
  const activeIds = new Set(blocksForDate.map(b => b.id));

  let chain = Promise.resolve();
  Object.entries(SCH_SYNC_LINKS).forEach(([blockId, meta]) => {
    if (meta.type !== 'career' || !activeIds.has(blockId)) return;
    const targets = validIds ? (meta.targets || []).filter(tid => validIds.has(tid)) : (meta.targets || []);
    if (!targets.length) return;
    const desired = targets.every(tid => doneTargets.has(tid));
    chain = chain.then(() => _setScheduleCompletionExplicit(blockId, dateStr, desired));
  });
}

function toggleScheduleBlock(blockId, dateStr) {
  if (!scheduleData) return;
  const targetDate = dateStr || scheduleSelectedDate || getTodayDate();

  // Optimistic toggle
  const comp = scheduleData.completions || (scheduleData.completions = {});
  const cur = Array.isArray(comp[targetDate]) ? comp[targetDate] : [];
  const willComplete = !cur.includes(blockId);
  const next = _applyDailyListState(cur, blockId, willComplete);
  if (next.length) comp[targetDate] = next;
  else delete comp[targetDate];

  playHapticSound(willComplete ? 'check' : 'uncheck');
  renderDashboardScheduleStrip();
  renderSchedulePage();

  const syncMeta = SCH_SYNC_LINKS[blockId];
  if (syncMeta) {
    if (syncMeta.type === 'ibadah') {
      _syncIbadahFromSchedule(targetDate, syncMeta, willComplete);
    } else if (syncMeta.type === 'career') {
      _syncCareerTargetsFromSchedule(targetDate, syncMeta.targets, willComplete);
    }
  }

  const seq = ++scheduleSyncSeq;
  return fetch(`${API_BASE}/api/schedule/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ block_id: blockId, date: targetDate, completed: willComplete })
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (seq === scheduleSyncSeq && res && res.data) {
        scheduleData = _mergeScheduleServerData(res.data);
        renderDashboardScheduleStrip();
        renderSchedulePage();
      }
    })
    .catch(err => {
      console.error('toggleScheduleBlock error:', err);
      loadSchedule();
    });
}

function onScheduleFreeNotesInput(val) {
  if (!scheduleData) return;
  scheduleData.free_time_notes = val;
  scheduleNotesDirty = true;
  const statusEl = document.getElementById('sch-notes-status');
  if (statusEl) statusEl.textContent = 'Menyimpan...';

  if (scheduleNotesTimer) clearTimeout(scheduleNotesTimer);
  scheduleNotesTimer = setTimeout(() => {
    scheduleNotesTimer = null;
    const sentVal = val;
    fetch(`${API_BASE}/api/schedule/notes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ free_time_notes: sentVal })
    })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(res => {
        if (scheduleData && scheduleData.free_time_notes === sentVal && !scheduleNotesTimer) {
          scheduleNotesDirty = false;
        }
        if (res && res.data) scheduleData = _mergeScheduleServerData(res.data);
        if (statusEl && !scheduleNotesDirty) statusEl.textContent = '✓ Tersimpan';
        renderDashboardScheduleStrip();
      })
      .catch(err => {
        console.error('onScheduleFreeNotesInput error:', err);
        if (statusEl) statusEl.textContent = 'Gagal menyimpan';
      });
  }, 500);
}

function setScheduleRepeatType(rtype) {
  scheduleModalRepeatType = rtype === 'once' ? 'once' : 'weekly';
  const wBtn = document.getElementById('sch-repeat-btn-weekly');
  const oBtn = document.getElementById('sch-repeat-btn-once');
  const wWrap = document.getElementById('sch-form-weekly-wrap');
  const oWrap = document.getElementById('sch-form-once-wrap');

  if (wBtn) wBtn.classList.toggle('active', scheduleModalRepeatType === 'weekly');
  if (oBtn) oBtn.classList.toggle('active', scheduleModalRepeatType === 'once');
  if (wWrap) wWrap.classList.toggle('hidden', scheduleModalRepeatType !== 'weekly');
  if (oWrap) oWrap.classList.toggle('hidden', scheduleModalRepeatType !== 'once');
}

function _syncScheduleWeekdayChips() {
  document.querySelectorAll('#sch-weekday-picker .sch-day-chip').forEach(btn => {
    btn.classList.toggle('active', scheduleModalDays.has(btn.dataset.day));
  });
}

function toggleScheduleWeekdayChip(dayCode) {
  if (scheduleModalDays.has(dayCode)) {
    scheduleModalDays.delete(dayCode);
  } else {
    scheduleModalDays.add(dayCode);
  }
  _syncScheduleWeekdayChips();
}

function applyScheduleDayPreset(presetKey) {
  const presets = {
    all: ['sen', 'sel', 'rab', 'kam', 'jum', 'sab', 'min'],
    tue_fri: ['sel', 'rab', 'kam', 'jum'],
    mon_sat: ['sen', 'sab'],
    sun: ['min']
  };
  scheduleModalDays = new Set(presets[presetKey] || presets.all);
  _syncScheduleWeekdayChips();
}

function openScheduleBlockModal(blockId = null, targetDate = null) {
  const modal = document.getElementById('modal-schedule-block');
  if (!modal) return;

  const titleHead = document.getElementById('sch-modal-title');
  const idInput = document.getElementById('sch-form-id');
  const titleInput = document.getElementById('sch-form-title');
  const startInput = document.getElementById('sch-form-start');
  const endInput = document.getElementById('sch-form-end');
  const catSelect = document.getElementById('sch-form-category');
  const dateInput = document.getElementById('sch-form-date');
  const notesInput = document.getElementById('sch-form-notes');
  const delBtn = document.getElementById('sch-modal-delete-btn');

  const blocks = (scheduleData && Array.isArray(scheduleData.blocks)) ? scheduleData.blocks : [];
  const existing = blockId ? blocks.find(b => b.id === blockId) : null;

  if (existing) {
    if (titleHead) titleHead.textContent = '✎ Edit Blok Jadwal';
    if (idInput) idInput.value = existing.id;
    if (titleInput) titleInput.value = existing.title || '';
    if (startInput) startInput.value = existing.start_time || '08:00';
    if (endInput) endInput.value = existing.end_time || '09:00';
    if (catSelect) catSelect.value = existing.category || 'karier';
    if (dateInput) dateInput.value = existing.date || scheduleSelectedDate || getTodayDate();
    if (notesInput) notesInput.value = existing.notes || '';
    if (delBtn) delBtn.classList.remove('hidden');
    scheduleModalDays = new Set(Array.isArray(existing.days) && existing.days.length ? existing.days : SCH_WEEKDAY_ORDER);
    setScheduleRepeatType(existing.repeat_type === 'once' ? 'once' : 'weekly');
  } else {
    if (titleHead) titleHead.textContent = '📅 Tambah Blok Jadwal';
    if (idInput) idInput.value = '';
    if (titleInput) titleInput.value = '';
    if (startInput) startInput.value = '09:00';
    if (endInput) endInput.value = '10:00';
    if (catSelect) catSelect.value = 'karier';
    if (dateInput) dateInput.value = targetDate || scheduleSelectedDate || getTodayDate();
    if (notesInput) notesInput.value = '';
    if (delBtn) delBtn.classList.add('hidden');
    scheduleModalDays = new Set(SCH_WEEKDAY_ORDER);
    setScheduleRepeatType(targetDate ? 'once' : 'weekly');
  }

  _syncScheduleWeekdayChips();
  modal.classList.remove('hidden');
  if (titleInput) setTimeout(() => titleInput.focus(), 40);
}

function closeScheduleBlockModal() {
  const modal = document.getElementById('modal-schedule-block');
  if (modal) modal.classList.add('hidden');
}

function submitScheduleBlockForm() {
  if (isSubmittingScheduleBlock) return;
  const id = (document.getElementById('sch-form-id').value || '').trim();
  const title = (document.getElementById('sch-form-title').value || '').trim();
  const start_time = (document.getElementById('sch-form-start').value || '').trim();
  const end_time = (document.getElementById('sch-form-end').value || '').trim();
  const category = (document.getElementById('sch-form-category').value || 'pribadi').trim();
  const dateVal = (document.getElementById('sch-form-date').value || '').trim();
  const notes = (document.getElementById('sch-form-notes').value || '').trim();

  if (!title) {
    showToast('Nama kegiatan wajib diisi.');
    return;
  }
  if (!start_time || !end_time || end_time <= start_time) {
    showToast('Jam selesai harus lebih akhir dari jam mulai.');
    return;
  }
  if (scheduleModalRepeatType === 'weekly' && scheduleModalDays.size === 0) {
    showToast('Pilih minimal 1 hari pengulangan.');
    return;
  }
  if (scheduleModalRepeatType === 'once' && !dateVal) {
    showToast('Pilih tanggal agenda terlebih dahulu.');
    return;
  }

  const payload = {
    title,
    start_time,
    end_time,
    category,
    repeat_type: scheduleModalRepeatType,
    days: scheduleModalRepeatType === 'weekly' ? SCH_WEEKDAY_ORDER.filter(d => scheduleModalDays.has(d)) : [],
    date: scheduleModalRepeatType === 'once' ? dateVal : '',
    notes
  };
  if (id) payload.id = id;

  isSubmittingScheduleBlock = true;
  const submitBtn = document.getElementById('sch-form-submit-btn');
  if (submitBtn) submitBtn.disabled = true;

  return fetch(`${API_BASE}/api/schedule/blocks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (res && res.data) scheduleData = _mergeScheduleServerData(res.data);
      if (scheduleModalRepeatType === 'once' && dateVal) {
        selectScheduleDate(dateVal);
      } else {
        renderSchedulePage();
      }
      renderDashboardScheduleStrip();
      closeScheduleBlockModal();
      playHapticSound('check');
      showToast(id ? '✓ Jadwal diperbarui!' : '✓ Blok jadwal baru ditambahkan!');
    })
    .catch(err => {
      console.error('submitScheduleBlockForm error:', err);
      showToast('Gagal menyimpan jadwal.');
    })
    .finally(() => {
      isSubmittingScheduleBlock = false;
      if (submitBtn) submitBtn.disabled = false;
    });
}

function deleteEditingScheduleBlock() {
  const id = (document.getElementById('sch-form-id').value || '').trim();
  if (!id) return;
  return deleteScheduleBlock(id, { closeModal: true });
}

function deleteScheduleBlock(blockId, opts = {}) {
  const blocks = (scheduleData && Array.isArray(scheduleData.blocks)) ? scheduleData.blocks : [];
  const target = blocks.find(b => b.id === blockId);
  if (!target) return Promise.resolve(null);
  if (!window.confirm(`Hapus jadwal "${target.title}"?`)) return Promise.resolve(null);

  const delBtn = opts && opts.closeModal ? document.getElementById('sch-modal-delete-btn') : null;
  if (delBtn) delBtn.disabled = true;

  return fetch(`${API_BASE}/api/schedule/blocks/${encodeURIComponent(blockId)}`, {
    method: 'DELETE'
  })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(res => {
      if (res && res.data) scheduleData = _mergeScheduleServerData(res.data);
      if (opts && opts.closeModal) closeScheduleBlockModal();
      renderDashboardScheduleStrip();
      renderSchedulePage();
      showToast(`🗑️ Jadwal "${target.title}" dihapus`);
      return true;
    })
    .catch(err => {
      console.error('deleteScheduleBlock error:', err);
      showToast('Gagal menghapus jadwal.');
      return null;
    })
    .finally(() => {
      if (delBtn) delBtn.disabled = false;
    });
}

// ─── SECTION 14: INITIALIZATION ───────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initAppLock();
  initClock();
  setInterval(updateClock, 1000);
  fetchWeather();
  loadJournalArchive();
  loadPrayers();
  loadTasks();
  loadWishlist();
  loadComics();
  loadComicBt();
  loadHealthRoadmap();
  loadCareerRoadmap();
  loadSchedule();
  setupEditorListeners();
  switchView('dashboard'); // Calls initHeader(), loadIbadah(), loadDashboard() -> loadPmoTracker()
});
