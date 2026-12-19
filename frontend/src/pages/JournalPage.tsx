import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { MOOD_LABELS } from '../data/presets';
import { useApp } from '../state/AppContext';
import type { JournalEntry, JournalSummary, OnThisDayEntry } from '../types/models';
import {
  formatDateDisplay,
  formatFriendlyDate,
  formatLongDateDisplay,
  formatTimestamp,
  getOffsetDate,
  getTodayDate,
} from '../utils/date';
import { playHapticSound } from '../utils/sound';
import {
  escapeHTML,
  highlightQueryParts,
  isMeaningfullyEmptyHtml,
  sanitizeSafeMediaUrl,
  stripHtmlPlain,
} from '../utils/text';

function emptyJournal(): JournalEntry {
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
    images: [],
  };
}

function normalizeJournalSnapshot(data: JournalEntry): JournalEntry {
  return {
    ...emptyJournal(),
    ...data,
    title: (data.title || '').trim(),
    location: (data.location || '').trim(),
    weather: (data.weather || '').trim(),
    mood: data.mood || 0,
    focus: (data.focus || '').trim(),
    gratitude: [
      (data.gratitude?.[0] || '').trim(),
      (data.gratitude?.[1] || '').trim(),
      (data.gratitude?.[2] || '').trim(),
    ],
    body: (data.body || '').trim(),
    reflection_good: (data.reflection_good || '').trim(),
    reflection_better: (data.reflection_better || '').trim(),
    tags: Array.isArray(data.tags) ? data.tags : [],
    images: Array.isArray(data.images) ? data.images : [],
  };
}

function areJournalsEquivalent(a: JournalEntry, b: JournalEntry): boolean {
  const na = normalizeJournalSnapshot(a);
  const nb = normalizeJournalSnapshot(b);
  return (
    na.title === nb.title &&
    na.location === nb.location &&
    na.weather === nb.weather &&
    na.mood === nb.mood &&
    na.focus === nb.focus &&
    na.body === nb.body &&
    na.reflection_good === nb.reflection_good &&
    na.reflection_better === nb.reflection_better &&
    na.gratitude.join('\u0000') === nb.gratitude.join('\u0000') &&
    na.tags.join('\u0000') === nb.tags.join('\u0000') &&
    na.images.join('\u0000') === nb.images.join('\u0000')
  );
}

export const JournalPage: React.FC = () => {
  const {
    currentDate,
    switchView,
    setSyncStatus,
    showToast,
    journalArchive,
    loadJournalArchive,
    registerJournalFlush,
    registerAffirmationInserter,
    partnerVision,
    setModal,
    openJournalSearchRequest,
    locationNameOnly,
    weatherSummaryOnly,
    liveWeatherString,
    openLocationModal,
  } = useApp();

  const [entry, setEntry] = useState<JournalEntry>(() => emptyJournal());
  const [hoverMood, setHoverMood] = useState(0);
  const [tagInput, setTagInput] = useState('');
  const [bodyEmpty, setBodyEmpty] = useState(true);
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);

  // Archive & Memori drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [subTab, setSubTab] = useState<'archive' | 'memori'>('archive');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<JournalSummary[] | null>(null);
  const [onThisDayEntries, setOnThisDayEntries] = useState<OnThisDayEntry[]>([]);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const blockPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const entryRef = useRef<JournalEntry>(entry);
  const dateRef = useRef<string>(currentDate);
  const debounceTimerRef = useRef<number | null>(null);
  const loadSeqRef = useRef(0);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    entryRef.current = entry;
  }, [entry]);

  useEffect(() => {
    dateRef.current = currentDate;
  }, [currentDate]);

  useEffect(() => {
    if (openJournalSearchRequest > 0) {
      setDrawerOpen(true);
      setSubTab('archive');
      window.setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 50);
    }
  }, [openJournalSearchRequest]);

  const updateBodyStats = useCallback(() => {
    const html = bodyRef.current?.innerHTML || '';
    const hasMedia = !!bodyRef.current?.querySelector('img, .embed-card, figure');
    const txt = bodyRef.current?.innerText?.trim() || '';
    setBodyEmpty(!hasMedia && txt.length === 0);
    const plain = stripHtmlPlain(html);
    setWordCount(plain ? plain.split(/\s+/).filter(Boolean).length : 0);
    setCharCount(plain.length);
  }, []);

  const collectLatest = useCallback((): { isBlank: boolean; payload: JournalEntry } => {
    const cur = entryRef.current;
    const bodyHtml = bodyRef.current ? bodyRef.current.innerHTML : cur.body;
    const payload: JournalEntry = {
      title: cur.title.trim(),
      location: cur.location.trim(),
      weather: cur.weather.trim(),
      mood: cur.mood || 0,
      focus: cur.focus.trim(),
      gratitude: [
        (cur.gratitude[0] || '').trim(),
        (cur.gratitude[1] || '').trim(),
        (cur.gratitude[2] || '').trim(),
      ],
      body: bodyHtml,
      reflection_good: cur.reflection_good.trim(),
      reflection_better: cur.reflection_better.trim(),
      tags: cur.tags || [],
      images: cur.images || [],
    };
    const isBlank =
      !payload.title &&
      isMeaningfullyEmptyHtml(payload.body) &&
      !payload.focus &&
      !payload.gratitude.some(Boolean) &&
      !payload.reflection_good &&
      !payload.reflection_better &&
      payload.tags.length === 0 &&
      payload.images.length === 0 &&
      payload.mood === 0;
    return { isBlank, payload };
  }, []);

  const flushSaveImmediately = useCallback(
    (explicitDate?: string) => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const targetDate = explicitDate || dateRef.current;
      const { isBlank, payload } = collectLatest();
      try {
        if (isBlank) localStorage.removeItem(`journal_draft_${targetDate}`);
        else localStorage.setItem(`journal_draft_${targetDate}`, JSON.stringify(payload));
      } catch {
        // ignore
      }
      setSyncStatus('Menyimpan...');
      void api
        .saveJournal(targetDate, payload)
        .then(() => {
          try {
            localStorage.removeItem(`journal_draft_${targetDate}`);
          } catch {
            // ignore
          }
          setSyncStatus(isBlank ? 'Belum ada isi' : `Tersimpan ${formatTimestamp()}`);
          void loadJournalArchive();
        })
        .catch(() => {
          setSyncStatus('Gagal sync (tersimpan di lokal)');
        });
    },
    [collectLatest, loadJournalArchive, setSyncStatus],
  );

  useEffect(() => {
    registerJournalFlush(() => flushSaveImmediately(dateRef.current));
    return () => registerJournalFlush(null);
  }, [flushSaveImmediately, registerJournalFlush]);

  const scheduleSave = useCallback(
    (nextEntry?: JournalEntry) => {
      if (nextEntry) entryRef.current = nextEntry;
      const targetDate = dateRef.current;
      const { isBlank, payload } = collectLatest();
      try {
        if (isBlank) localStorage.removeItem(`journal_draft_${targetDate}`);
        else localStorage.setItem(`journal_draft_${targetDate}`, JSON.stringify(payload));
      } catch {
        // ignore
      }
      setSyncStatus('Menyimpan...');
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        const latest = collectLatest();
        void api
          .saveJournal(targetDate, latest.payload)
          .then(() => {
            try {
              localStorage.removeItem(`journal_draft_${targetDate}`);
            } catch {
              // ignore
            }
            setSyncStatus(latest.isBlank ? 'Belum ada isi' : `Tersimpan ${formatTimestamp()}`);
            void loadJournalArchive();
          })
          .catch(() => {
            setSyncStatus('Gagal sync (tersimpan di lokal)');
          });
      }, 800);
    },
    [collectLatest, loadJournalArchive, setSyncStatus],
  );

  const insertAffirmationIntoGratitude = useCallback(
    (text: string): boolean => {
      const clean = text.trim();
      if (!clean) {
        showToast('⚠️ Kalimat afirmasi masih kosong — isi dulu di Visi Pasangan.');
        return false;
      }
      const cur = entryRef.current;
      const curGrat = [cur.gratitude[0] || '', cur.gratitude[1] || '', cur.gratitude[2] || ''];
      if (curGrat.some((g) => g.trim() === clean)) {
        showToast('✓ Afirmasi syukur sudah ada di catatan hari ini');
        return true;
      }
      const targetIdx = curGrat.findIndex((g) => !g.trim());
      if (targetIdx === -1) {
        showToast('⚠️ Ketiga baris syukur sudah terisi. Kosongkan satu baris dulu bila ingin menyisipkannya.');
        return false;
      }
      const nextGrat = [...curGrat];
      nextGrat[targetIdx] = clean;
      const next = { ...cur, gratitude: nextGrat };
      setEntry(next);
      scheduleSave(next);
      playHapticSound('check');
      showToast('✨ Afirmasi syukur disisipkan!');
      return true;
    },
    [scheduleSave, showToast],
  );

  useEffect(() => {
    registerAffirmationInserter(insertAffirmationIntoGratitude);
    return () => registerAffirmationInserter(null);
  }, [insertAffirmationIntoGratitude, registerAffirmationInserter]);

  // Flush unsaved draft via sendBeacon on tab close/reload
  useEffect(() => {
    const onBeforeUnload = () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        const targetDate = dateRef.current;
        const { payload } = collectLatest();
        if (navigator.sendBeacon) {
          const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
          navigator.sendBeacon(`/api/journal/${encodeURIComponent(targetDate)}`, blob);
        }
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [collectLatest]);

  // Load journal entry when currentDate changes
  useEffect(() => {
    const targetDate = currentDate;
    let pendingDraft: JournalEntry | null = null;
    try {
      const raw = localStorage.getItem(`journal_draft_${targetDate}`);
      if (raw) pendingDraft = JSON.parse(raw) as JournalEntry;
    } catch {
      pendingDraft = null;
    }

    const applyToEditor = (data: JournalEntry) => {
      const norm: JournalEntry = {
        ...emptyJournal(),
        ...data,
        gratitude: [
          data.gratitude?.[0] || '',
          data.gratitude?.[1] || '',
          data.gratitude?.[2] || '',
        ],
        tags: Array.isArray(data.tags) ? data.tags : [],
        images: Array.isArray(data.images) ? data.images : [],
      };
      setEntry(norm);
      entryRef.current = norm;
      if (bodyRef.current) {
        bodyRef.current.innerHTML = norm.body || '';
      }
      updateBodyStats();
    };

    applyToEditor(pendingDraft || emptyJournal());
    const seq = ++loadSeqRef.current;

    void api
      .getJournal(targetDate)
      .then((serverData) => {
        if (seq !== loadSeqRef.current || dateRef.current !== targetDate) return;
        const resolvedServer = serverData || emptyJournal();
        if (pendingDraft) {
          if (areJournalsEquivalent(pendingDraft, resolvedServer)) {
            try {
              localStorage.removeItem(`journal_draft_${targetDate}`);
            } catch {
              // ignore
            }
            applyToEditor(resolvedServer);
            setSyncStatus('Tersimpan');
            return;
          }
          applyToEditor(pendingDraft);
          showToast('📝 Draft lokal yang tertunda dipulihkan — menyinkronkan...');
          flushSaveImmediately(targetDate);
          return;
        }
        applyToEditor(resolvedServer);
        setSyncStatus('Tersimpan');
      })
      .catch(() => {
        if (seq !== loadSeqRef.current || dateRef.current !== targetDate) return;
        if (pendingDraft) {
          applyToEditor(pendingDraft);
          showToast('⚠️ Server offline — menampilkan draft lokal');
        }
      });
  }, [currentDate, flushSaveImmediately, setSyncStatus, showToast, updateBodyStats]);

  // Load On This Day memories when archive sub-tab switches or date changes
  useEffect(() => {
    if (!drawerOpen || subTab !== 'memori') return;
    const [yStr, mStr, dStr] = currentDate.split('-');
    if (!mStr || !dStr) return;
    void api
      .getOnThisDay(mStr, dStr, parseInt(yStr, 10))
      .then((list) => setOnThisDayEntries(Array.isArray(list) ? list : []))
      .catch(() => setOnThisDayEntries([]));
  }, [currentDate, drawerOpen, subTab]);

  // Debounced sidebar FTS search
  const onSearchChange = (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults(null);
      return;
    }
    const seq = ++searchSeqRef.current;
    window.setTimeout(() => {
      if (seq !== searchSeqRef.current) return;
      void api
        .searchJournals(q.trim())
        .then((res) => {
          if (seq === searchSeqRef.current) setSearchResults(Array.isArray(res) ? res : []);
        })
        .catch(() => {});
    }, 200);
  };

  const updateField = <K extends keyof JournalEntry>(field: K, val: JournalEntry[K]) => {
    const next = { ...entryRef.current, [field]: val };
    entryRef.current = next;
    setEntry(next);
    scheduleSave(next);
  };

  const handleSyncWeather = () => {
    if (
      liveWeatherString.includes('•') &&
      !liveWeatherString.includes('Memuat') &&
      !liveWeatherString.includes('Mendeteksi') &&
      !liveWeatherString.includes('tidak tersedia')
    ) {
      const next = { ...entryRef.current, location: locationNameOnly, weather: weatherSummaryOnly };
      entryRef.current = next;
      setEntry(next);
      scheduleSave(next);
      playHapticSound('check');
      showToast('✓ Lokasi & cuaca terkini disalin ke catatan');
    } else {
      openLocationModal();
    }
  };

  const handleDeleteCurrent = async () => {
    if (
      !window.confirm(
        `Hapus catatan jurnal tanggal ${formatFriendlyDate(currentDate)}? File Markdown dipindahkan ke folder trash.`,
      )
    ) {
      return;
    }
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    try {
      localStorage.removeItem(`journal_draft_${currentDate}`);
    } catch {
      // ignore
    }
    try {
      await api.deleteJournal(currentDate);
      const blank = emptyJournal();
      setEntry(blank);
      entryRef.current = blank;
      if (bodyRef.current) bodyRef.current.innerHTML = '';
      updateBodyStats();
      await loadJournalArchive();
      showToast(`🗑️ Catatan ${formatFriendlyDate(currentDate)} dihapus`);
    } catch {
      showToast('⚠️ Gagal menghapus catatan jurnal');
    }
  };

  const handleExportMd = () => {
    const { payload } = collectLatest();
    const lines = [
      '---',
      `date: ${currentDate}`,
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
    const grats = (payload.gratitude || []).filter((g) => g && g.trim());
    if (grats.length) {
      lines.push('## Syukur Hari Ini');
      grats.forEach((g, idx) => lines.push(`${idx + 1}. ${g}`));
      lines.push('');
    }
    const plainBody = bodyRef.current ? bodyRef.current.innerText.trim() : stripHtmlPlain(payload.body);
    if (plainBody) lines.push('## Catatan', plainBody, '');
    if (payload.reflection_good) lines.push(`**Hal Baik:** ${payload.reflection_good}`, '');
    if (payload.reflection_better) lines.push(`**Perbaikan Besok:** ${payload.reflection_better}`, '');

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jurnal_${currentDate}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`⬇️ Export jurnal_${currentDate}.md berhasil`);
  };

  // Rich text & media actions
  const formatDoc = (cmd: string, val?: string) => {
    bodyRef.current?.focus();
    document.execCommand(cmd, false, val);
    updateBodyStats();
    scheduleSave();
  };

  const uploadAndInsertPhoto = async (file: File) => {
    const targetDate = dateRef.current;
    setSyncStatus('Mengunggah foto...');
    try {
      const res = await api.uploadMedia(file);
      const safe = sanitizeSafeMediaUrl(res.url);
      if (safe && dateRef.current === targetDate && bodyRef.current) {
        const html = `<figure class="journal-figure"><img src="${escapeHTML(safe)}" class="journal-photo" alt="Photo" /><figcaption class="photo-caption" contenteditable="true">${escapeHTML(file.name)}</figcaption></figure><p><br></p>`;
        bodyRef.current.focus();
        document.execCommand('insertHTML', false, html);
        updateBodyStats();
        scheduleSave();
      }
    } catch {
      setSyncStatus('Gagal upload');
      showToast('⚠️ Gagal mengunggah foto');
    }
  };

  const uploadAttachment = async (file: File) => {
    const targetDate = dateRef.current;
    setSyncStatus('Mengunggah gambar...');
    try {
      const res = await api.uploadMedia(file);
      const safe = sanitizeSafeMediaUrl(res.url);
      if (safe && dateRef.current === targetDate) {
        const cur = entryRef.current;
        const next = { ...cur, images: [...cur.images, safe] };
        entryRef.current = next;
        setEntry(next);
        scheduleSave(next);
        setSyncStatus(`Tersimpan ${formatTimestamp()}`);
      }
    } catch {
      setSyncStatus('Gagal upload');
      showToast('⚠️ Gagal mengunggah lampiran');
    }
  };

  const handleEmbedLink = async () => {
    const raw = window.prompt('Masukkan tautan URL (cth: https://example.com):');
    if (!raw || !raw.trim()) return;
    const targetDate = dateRef.current;
    setSyncStatus('Memuat pratinjau link...');
    try {
      const data = await api.embedUrl(raw.trim());
      if (dateRef.current !== targetDate) return;
      const safeHref = /^https?:\/\//i.test(data.url || raw.trim()) ? data.url || raw.trim() : '';
      if (!safeHref || !bodyRef.current) return;
      const html = `
        <div class="embed-card" contenteditable="false">
          <div class="embed-domain"><span>🔗</span> <span>${escapeHTML(data.domain || 'link')}</span> <span>↗</span></div>
          <div class="embed-title">${escapeHTML(data.title || safeHref)}</div>
          ${data.description ? `<div class="embed-desc">${escapeHTML(data.description)}</div>` : ''}
          <a href="${escapeHTML(safeHref)}" target="_blank" rel="noopener noreferrer" class="embed-link">${escapeHTML(safeHref)}</a>
        </div><p><br></p>`;
      bodyRef.current.focus();
      document.execCommand('insertHTML', false, html);
      updateBodyStats();
      scheduleSave();
    } catch {
      setSyncStatus('Gagal link');
      showToast('⚠️ Gagal memuat pratinjau link');
    }
  };

  const visibleArchive = searchResults !== null ? searchResults : journalArchive;
  const activeMood = hoverMood || entry.mood || 0;
  const activeAffirmation = (partnerVision.affirmation || '').trim();
  const insertedAffIdx = activeAffirmation
    ? [0, 1, 2].findIndex((idx) => (entry.gratitude[idx] || '').trim() === activeAffirmation)
    : -1;

  return (
    <div id="view-journal" className="app-view">
      <div id="editor-view" style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <div className="editor-top-bar">
          <div className="editor-bar-left">
            <button type="button" className="btn-back-dashboard" onClick={() => switchView('dashboard')} title="Kembali ke Beranda">
              ← Beranda
            </button>
            <button type="button" className="btn-drawer-toggle" onClick={() => setDrawerOpen((o) => !o)} title="Buka Riwayat Catatan & Cari">
              📂 Riwayat ({journalArchive.length})
            </button>
            <button
              type="button"
              id="btn-open-partner-vision"
              className="btn-subtle-pill pv-top-pill"
              onClick={() => setModal({ type: 'partnerVision' })}
              title="Buka Blok Kriteria & Visi Pasangan (Mode Baca Tenang)"
            >
              🕊️ Visi Pasangan
            </button>
            <button type="button" className="btn-subtle-pill editor-util-pill" onClick={handleExportMd} title="Ekspor catatan tanggal ini ke Markdown (.md)">
              ⬇️ .md
            </button>
            <button type="button" className="btn-subtle-pill editor-util-pill is-danger-pill" onClick={() => void handleDeleteCurrent()} title="Hapus catatan tanggal ini">
              🗑️ Hapus
            </button>
          </div>

          <div className="editor-date-navigation">
            <button type="button" className="editor-nav-btn" onClick={() => switchView('journal', { date: getOffsetDate(currentDate, -1) })}>
              ‹ Kemarin
            </button>
            <div className="editor-date-picker-wrap" title="Klik untuk pilih tanggal">
              <span className="editor-date-pill-icon" aria-hidden="true">📅</span>
              <span className="editor-date-pill-text">{formatDateDisplay(currentDate)}</span>
              <input
                type="date"
                className="editor-native-date-input"
                value={currentDate}
                aria-label="Pilih tanggal jurnal"
                onChange={(e) => e.target.value && switchView('journal', { date: e.target.value })}
              />
            </div>
            <button type="button" className="editor-nav-btn" onClick={() => switchView('journal', { date: getOffsetDate(currentDate, 1) })}>
              Besok ›
            </button>
            {currentDate !== getTodayDate() && (
              <button type="button" className="editor-today-btn" onClick={() => switchView('journal', { date: getTodayDate() })}>
                Hari Ini
              </button>
            )}
          </div>
        </div>

        {/* Slide-over Archive & Memori Drawer */}
        <div
          className={`journal-drawer-backdrop ${drawerOpen ? '' : 'hidden'}`}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
        <div className={`journal-drawer ${drawerOpen ? '' : 'hidden'}`}>
          <div className="drawer-header">
            <div className="drawer-header-title">
              <span className="drawer-icon">📂</span>
              <span className="drawer-title">Riwayat Catatan Jurnal</span>
            </div>
            <button type="button" className="btn-drawer-close" onClick={() => setDrawerOpen(false)} title="Tutup">
              ✕
            </button>
          </div>

          <div className="drawer-subtabs-nav" role="tablist" aria-label="Mode riwayat jurnal">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'archive'}
              className={`btn-subtab ${subTab === 'archive' ? 'active' : ''}`}
              onClick={() => setSubTab('archive')}
            >
              <span aria-hidden="true">📂</span>
              <span>Semua Arsip</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'memori'}
              className={`btn-subtab ${subTab === 'memori' ? 'active' : ''}`}
              onClick={() => setSubTab('memori')}
            >
              <span aria-hidden="true">✨</span>
              <span>Memori Hari Ini</span>
            </button>
          </div>

          {subTab === 'archive' ? (
            <div className="drawer-tab-pane">
              <div className="drawer-search-wrap">
                <span className="drawer-search-icon" aria-hidden="true">🔍</span>
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Cari catatan, tag, teks..."
                  autoComplete="off"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults(null);
                    }}
                    title="Hapus pencarian"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="drawer-quick-date">
                <label htmlFor="drawer-date-jump">📅 Buka Tanggal:</label>
                <input
                  id="drawer-date-jump"
                  type="date"
                  className="modern-input drawer-date-input"
                  value={currentDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      switchView('journal', { date: e.target.value });
                      setDrawerOpen(false);
                    }
                  }}
                />
              </div>

              {searchQuery.trim() && (
                <div className="drawer-search-status">
                  Ditemukan <strong>{visibleArchive.length}</strong> catatan untuk &ldquo;{searchQuery.trim()}&rdquo;
                </div>
              )}

              <div className="drawer-entries-scroll">
                {visibleArchive.length === 0 ? (
                  <div className="onthisday-empty">
                    <span className="onthisday-empty-icon" aria-hidden="true">🗒️</span>
                    <span>
                      {searchQuery ? `Tidak ada hasil untuk "${searchQuery}"` : 'Belum ada catatan tersimpan'}
                    </span>
                  </div>
                ) : (
                  visibleArchive.map((item) => {
                    const moodVal = Math.max(0, Math.min(5, Math.round(item.mood || 0)));
                    const displayTitle = item.title || item.focus || 'Catatan Tanpa Judul';
                    const showFocusSubline = Boolean(
                      item.focus && item.focus.trim() && item.focus.trim() !== displayTitle.trim(),
                    );
                    const tagsList = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
                    const imagesCount = Array.isArray(item.images) ? item.images.length : 0;

                    return (
                      <div
                        key={item.date}
                        className={`journal-entry-item ${item.date === currentDate ? 'active' : ''}`}
                        onClick={() => {
                          switchView('journal', { date: item.date });
                          setDrawerOpen(false);
                        }}
                      >
                        <div className="entry-header-row">
                          <span className="entry-date">
                            {item.date === currentDate && <span className="entry-active-dot" aria-hidden="true" />}
                            {formatFriendlyDate(item.date)}
                          </span>
                          <div className="entry-header-badges">
                            {imagesCount > 0 && (
                              <span className="entry-photo-badge" title={`${imagesCount} foto terlampir`}>
                                🖼️ {imagesCount}
                              </span>
                            )}
                            {moodVal > 0 && (
                              <span className="entry-mood-stars" aria-label={`Suasana hati ${moodVal} dari 5`}>
                                {'★'.repeat(moodVal)}
                                <span className="entry-mood-empty">{'☆'.repeat(5 - moodVal)}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="entry-title">
                          {highlightQueryParts(displayTitle, searchQuery).map((p, idx) =>
                            p.match ? (
                              <mark key={idx} className="search-match">
                                {p.text}
                              </mark>
                            ) : (
                              <React.Fragment key={idx}>{p.text}</React.Fragment>
                            ),
                          )}
                        </div>

                        {showFocusSubline && (
                          <div className="entry-focus-line">
                            <span aria-hidden="true">🎯</span>
                            <span className="entry-focus-text">
                              {highlightQueryParts(item.focus, searchQuery).map((p, idx) =>
                                p.match ? (
                                  <mark key={idx} className="search-match">
                                    {p.text}
                                  </mark>
                                ) : (
                                  <React.Fragment key={idx}>{p.text}</React.Fragment>
                                ),
                              )}
                            </span>
                          </div>
                        )}

                        {item.snippet && (
                          <div className="entry-snippet">
                            {highlightQueryParts(item.snippet, searchQuery).map((p, idx) =>
                              p.match ? (
                                <mark key={idx} className="search-match">
                                  {p.text}
                                </mark>
                              ) : (
                                <React.Fragment key={idx}>{p.text}</React.Fragment>
                              ),
                            )}
                          </div>
                        )}

                        {tagsList.length > 0 && (
                          <div className="entry-mini-tags">
                            {tagsList.slice(0, 3).map((tag) => (
                              <span key={tag} className="entry-mini-tag">
                                #{tag.replace(/^#/, '')}
                              </span>
                            ))}
                            {tagsList.length > 3 && (
                              <span className="entry-mini-tag entry-mini-tag-more">+{tagsList.length - 3}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="drawer-tab-pane drawer-memori-pane">
              <div className="drawer-memori-intro">
                Memori catatan di tanggal yang sama pada tahun-tahun sebelumnya:
              </div>
              <div className="onthisday-entries-scroll">
                {onThisDayEntries.length === 0 ? (
                  <div className="onthisday-empty">
                    <span className="onthisday-empty-icon" aria-hidden="true">🕰️</span>
                    <span>Belum ada kenangan di tanggal ini pada tahun-tahun sebelumnya.</span>
                  </div>
                ) : (
                  onThisDayEntries.map((m) => (
                    <div
                      key={m.date}
                      className="onthisday-item"
                      onClick={() => {
                        switchView('journal', { date: m.date });
                        setDrawerOpen(false);
                      }}
                    >
                      <div className="onthisday-year-badge">{formatDateDisplay(m.date)}</div>
                      <div className="onthisday-title">{m.title || 'Catatan Tanpa Judul'}</div>
                      {m.snippet && <div className="onthisday-snippet">{m.snippet}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Floating Formatting Toolbar */}
        <div id="editor-toolbar">
          <div className="toolbar-group">
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('bold')}>
              <b>B</b>
            </button>
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('italic')}>
              <i>I</i>
            </button>
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('underline')}>
              <u>U</u>
            </button>
          </div>
          <div className="toolbar-separator" />
          <div className="toolbar-group">
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('formatBlock', 'h1')}>
              H1
            </button>
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('formatBlock', 'h2')}>
              H2
            </button>
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('formatBlock', 'blockquote')}>
              " Quote
            </button>
            <button type="button" className="toolbar-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => formatDoc('insertUnorderedList')}>
              • List
            </button>
          </div>
          <div className="toolbar-separator" />
          <div className="toolbar-group">
            <button type="button" className="toolbar-btn btn-highlight" onClick={() => photoInputRef.current?.click()}>
              <span>📷 Foto</span>
            </button>
            <button type="button" className="toolbar-btn btn-highlight" onClick={() => void handleEmbedLink()}>
              <span>🔗 Link Card</span>
            </button>
          </div>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadAndInsertPhoto(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* Scrollable Document Area */}
        <div
          className="editor-scroll-container"
          id="editor-area"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={(e) => {
            e.preventDefault();
            const files = Array.from(e.dataTransfer?.files || []);
            const imgs = files.filter((f) => f && f.type && f.type.startsWith('image/'));
            if (imgs.length === 0 && files.length > 0) {
              showToast('⚠️ Hanya file gambar yang dapat diunggah.');
              return;
            }
            imgs.forEach((f) => void uploadAndInsertPhoto(f));
          }}
        >
          <div className="editor-paper">
            {/* Card 0: Header, Meta, Mood, Tags */}
            <div className="journal-block-card card-meta">
              <div className="card-meta-top">
                <div className="card-date-badge">{formatLongDateDisplay(currentDate)}</div>
                <div className="card-status-pill">Catatan Harian</div>
              </div>

              <input
                type="text"
                className="journal-title-modern"
                placeholder="Judul Jurnal (Opsional)..."
                autoComplete="off"
                spellCheck={false}
                value={entry.title}
                onChange={(e) => updateField('title', e.target.value)}
              />

              <div className="journal-meta-bar">
                <div className="meta-tag-input">
                  <span className="meta-icon">📍</span>
                  <input
                    type="text"
                    placeholder="Lokasi (cth: Tanah Sareal, Bogor)"
                    spellCheck={false}
                    value={entry.location}
                    onChange={(e) => updateField('location', e.target.value)}
                  />
                </div>
                <div className="meta-tag-input">
                  <span className="meta-icon">🌤️</span>
                  <input
                    type="text"
                    placeholder="Cuaca (cth: 28°C Cerah)"
                    spellCheck={false}
                    value={entry.weather}
                    onChange={(e) => updateField('weather', e.target.value)}
                  />
                </div>
                <button type="button" className="meta-sync-btn" onClick={handleSyncWeather} title="Salin cuaca terkini ke catatan ini">
                  ⚡ Sync Cuaca
                </button>
              </div>

              <div className="mood-selector-block">
                <div className="mood-header-row">
                  <div className="mood-title-wrap">
                    <span className="mood-icon">Suasana Hati:</span>
                  </div>
                  <span className="mood-status-text">{MOOD_LABELS[activeMood] || 'Pilih suasana hati'}</span>
                </div>
                <div className="star-rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      className={`star-btn ${star <= activeMood ? 'active' : ''}`}
                      onClick={() => {
                        playHapticSound('check');
                        updateField('mood', star);
                      }}
                      onMouseEnter={() => setHoverMood(star)}
                      onMouseLeave={() => setHoverMood(0)}
                      title={MOOD_LABELS[star]}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div className="journal-tags-strip">
                <div className="tags-list">
                  {entry.tags.map((tag, idx) => (
                    <span key={`${tag}-${idx}`} className="tag-pill">
                      <span>#{tag}</span>
                      <button
                        type="button"
                        className="tag-del"
                        title={`Hapus tag #${tag}`}
                        onClick={() => updateField('tags', entry.tags.filter((_, i) => i !== idx))}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
                <div className="tag-input-wrap">
                  <span className="tag-hash">#</span>
                  <input
                    type="text"
                    placeholder="Tambah tag (Enter)..."
                    className="tag-input"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = tagInput.trim().replace(/^#/, '');
                        if (clean && !entry.tags.includes(clean)) {
                          updateField('tags', [...entry.tags, clean]);
                        }
                        setTagInput('');
                      }
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Card 1: Focus */}
            <div className="journal-block-card card-focus">
              <div className="block-card-header">
                <span className="block-card-icon">🎯</span>
                <div className="block-card-title-group">
                  <h3 className="block-card-title">Fokus Utama Hari Ini (The One Thing)</h3>
                  <p className="block-card-subtitle">Apa satu hal terpenting yang harus selesai hari ini?</p>
                </div>
              </div>
              <div className="block-card-content">
                <input
                  type="text"
                  className="focus-main-input"
                  placeholder="Tuliskan 1 hal prioritas tertinggi hari ini..."
                  autoComplete="off"
                  spellCheck={false}
                  value={entry.focus}
                  onChange={(e) => updateField('focus', e.target.value)}
                />
              </div>
            </div>

            {/* Card 2: Gratitude */}
            <div className="journal-block-card card-gratitude">
              <div className="block-card-header gratitude-card-header">
                <div className="gratitude-header-left">
                  <span className="block-card-icon">🙏</span>
                  <div className="block-card-title-group">
                    <h3 className="block-card-title">3 Hal yang Saya Syukuri Hari Ini (Gratitude)</h3>
                    <p className="block-card-subtitle">
                      Sebutkan secara spesifik apa saja yang membuatmu bersyukur hari ini (afirmasi bersifat opsional)
                    </p>
                  </div>
                </div>
                <div className="gratitude-header-actions">
                  {insertedAffIdx === -1 ? (
                    <button
                      type="button"
                      id="btn-insert-affirmation"
                      className="btn-subtle-pill gratitude-affirmation-btn"
                      onClick={() => insertAffirmationIntoGratitude(activeAffirmation)}
                      title="Opsional: sisipkan 1 kalimat afirmasi syukur dari Visi Pasangan"
                    >
                      ✨ Sisip Afirmasi
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="btn-clear-affirmation"
                      className="btn-subtle-pill gratitude-affirmation-btn is-inserted"
                      onClick={() => {
                        const nextGrat = [...entry.gratitude];
                        nextGrat[insertedAffIdx] = '';
                        updateField('gratitude', nextGrat);
                        showToast('Baris afirmasi dikosongkan');
                      }}
                      title="Kosongkan baris afirmasi hari ini"
                    >
                      ✓ Tersisip (Hapus)
                    </button>
                  )}
                </div>
              </div>
              <div className="block-card-content gratitude-rows">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="gratitude-row">
                    <span className="gratitude-number">{i + 1}</span>
                    <input
                      type="text"
                      className="gratitude-input"
                      placeholder={
                        i === 0
                          ? 'Sebutkan secara spesifik, contoh: Obrolan hangat dengan teman saat makan siang'
                          : i === 1
                            ? 'Contoh: Kopi pagi yang enak dan menenangkan'
                            : 'Contoh: Selesai menyelesaikan tugas tepat waktu'
                      }
                      autoComplete="off"
                      value={entry.gratitude[i] || ''}
                      onChange={(e) => {
                        const nextGrat = [...entry.gratitude];
                        nextGrat[i] = e.target.value;
                        updateField('gratitude', nextGrat);
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Card 3: Free Writing & Attachments */}
            <div className="journal-block-card card-braindump">
              <div className="block-card-header">
                <span className="block-card-icon">💭</span>
                <div className="block-card-title-group">
                  <h3 className="block-card-title">Catatan Bebas / Brain Dump (Wild Card)</h3>
                  <p className="block-card-subtitle">Apa pun yang ada di pikiran, perasaan, atau kejadian menarik hari ini</p>
                </div>
                <div
                  className="block-card-stats-badge"
                  style={{
                    marginLeft: 'auto',
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    background: 'var(--bg-hover)',
                    padding: '4px 10px',
                    borderRadius: '999px',
                    fontWeight: 500,
                    display: 'flex',
                    gap: '6px',
                    alignItems: 'center',
                    border: '1px solid var(--border-light)',
                  }}
                >
                  <span>✍️</span>
                  <span>
                    <strong style={{ color: 'var(--text-main)' }}>{wordCount}</strong> kata
                  </span>
                  <span>•</span>
                  <span>{charCount} karakter</span>
                </div>
              </div>

              <div className="block-card-content">
                <div
                  ref={bodyRef}
                  id="journal-body"
                  className={bodyEmpty ? 'empty' : ''}
                  contentEditable
                  suppressContentEditableWarning
                  spellCheck={false}
                  data-placeholder="Tuliskan renungan, ide, atau kegiatan hari ini di sini... (bisa drag & drop foto langsung ke sini)"
                  onInput={() => {
                    updateBodyStats();
                    scheduleSave();
                  }}
                  onPaste={(e) => {
                    const cb = e.clipboardData;
                    if (!cb) return;
                    if (cb.items) {
                      for (const it of Array.from(cb.items)) {
                        if (it.kind === 'file' && it.type && it.type.startsWith('image/')) {
                          const imgFile = it.getAsFile();
                          if (imgFile) {
                            e.preventDefault();
                            void uploadAndInsertPhoto(imgFile);
                            return;
                          }
                        }
                      }
                    }
                    const plain = cb.getData('text/plain');
                    if (plain !== undefined && plain !== null) {
                      e.preventDefault();
                      document.execCommand('insertText', false, plain);
                      updateBodyStats();
                      scheduleSave();
                    }
                  }}
                />

                {entry.images.length > 0 && (
                  <div className="journal-attachments-section">
                    <div className="attachments-header">
                      <div className="attachments-title">
                        <span>🖼️</span>
                        <span>Lampiran Gambar</span>
                        <span className="attachments-count">{entry.images.length}</span>
                      </div>
                      <button type="button" className="btn-add-more-img" onClick={() => blockPhotoInputRef.current?.click()}>
                        + Tambah Foto
                      </button>
                    </div>
                    <div className="attachments-grid">
                      {entry.images.map((url, idx) => {
                        const safe = sanitizeSafeMediaUrl(url);
                        if (!safe) return null;
                        return (
                          <div key={`${safe}-${idx}`} className="attachment-card">
                            <img
                              src={safe}
                              alt="Lampiran Foto"
                              className="attachment-img"
                              title="Klik untuk buka ukuran penuh"
                              onClick={() => window.open(safe, '_blank', 'noopener,noreferrer')}
                            />
                            <button
                              type="button"
                              className="btn-remove-attachment"
                              title="Hapus foto ini"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateField(
                                  'images',
                                  entry.images.filter((_, i) => i !== idx),
                                );
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <input
                  ref={blockPhotoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadAttachment(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {/* Card 4: Reflections */}
            <div className="journal-block-card card-reflection">
              <div className="block-card-header">
                <span className="block-card-icon">🌙</span>
                <div className="block-card-title-group">
                  <h3 className="block-card-title">Refleksi Malam (Opsional)</h3>
                  <p className="block-card-subtitle">Jeda sejenak sebelum beristirahat untuk merenungi hari ini</p>
                </div>
              </div>
              <div className="block-card-content reflection-grid">
                <div className="reflection-field">
                  <label className="reflection-field-label">
                    <span className="field-icon">✨</span>
                    <span>Apa hal baik yang terjadi hari ini?</span>
                  </label>
                  <textarea
                    className="reflection-textarea"
                    rows={2}
                    placeholder="Hal menyenangkan, keberhasilan kecil, atau momen berharga hari ini..."
                    value={entry.reflection_good}
                    onChange={(e) => updateField('reflection_good', e.target.value)}
                  />
                </div>
                <div className="reflection-field">
                  <label className="reflection-field-label">
                    <span className="field-icon">🌱</span>
                    <span>Apa satu hal yang bisa saya lakukan lebih baik besok?</span>
                  </label>
                  <textarea
                    className="reflection-textarea"
                    rows={2}
                    placeholder="Evaluasi diri, perbaikan kebiasaan, atau rencana langkah ke depan..."
                    value={entry.reflection_better}
                    onChange={(e) => updateField('reflection_better', e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
