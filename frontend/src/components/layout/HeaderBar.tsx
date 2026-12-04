import React, { useRef, useState } from 'react';
import { computePmoBreakdown, useNowMs } from '../../hooks/useLiveClock';
import { useApp } from '../../state/AppContext';
import {
  formatDateDisplay,
  formatDayLabel,
  formatLongDateDisplay,
  getOffsetDate,
  getTodayDate,
  hijriDate,
} from '../../utils/date';
import { computeLivePrayerStatus, formatPrayerCountdownCompact } from '../../utils/prayerTimes';
import { copyToClipboard } from '../../utils/sound';

function formatCompactWeatherLabel(liveWeatherString: string, isDetectingLocation: boolean): string {
  if (isDetectingLocation) return 'Mendeteksi...';
  const raw = String(liveWeatherString || '').trim();
  if (!raw) return 'Lokasi';

  const dotIdx = raw.indexOf('•');
  if (dotIdx === -1) {
    return raw.toLowerCase().includes('memuat') ? 'Lokasi...' : raw;
  }

  const locRaw = raw.slice(0, dotIdx).trim();
  const weatherRaw = raw.slice(dotIdx + 1).trim();
  const shortLoc = locRaw.split(',')[0].trim() || locRaw;

  const lowerWeather = weatherRaw.toLowerCase();
  if (!weatherRaw || lowerWeather.includes('tidak tersedia') || lowerWeather.includes('memuat')) {
    return shortLoc;
  }

  const tempOnly = weatherRaw.split('—')[0].trim();
  return tempOnly ? `${shortLoc} • ${tempOnly}` : shortLoc;
}

function formatCompactPmoLabel(days: number, hours: number, minutes: number): string {
  if (days > 0) {
    return `${days}h ${String(hours).padStart(2, '0')}j`;
  }
  if (hours > 0) {
    return `${hours}j ${String(minutes).padStart(2, '0')}m`;
  }
  return `${minutes}m`;
}

export const HeaderBar: React.FC = () => {
  const {
    theme,
    toggleTheme,
    lockApp,
    currentView,
    currentDate,
    switchView,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    rightDrawerOpen,
    setRightDrawerOpen,
    syncStatus,
    liveWeatherString,
    isDetectingLocation,
    openLocationModal,
    prayerTimes,
    pmoData,
    showToast,
  } = useApp();

  const [clockFormat, setClockFormat] = useState<'24h' | '12h'>(() =>
    localStorage.getItem('journal_clock_format') === '12h' ? '12h' : '24h',
  );
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const nowMs = useNowMs(1000);
  const nowDate = new Date(nowMs);

  let hours = nowDate.getHours();
  const minutes = String(nowDate.getMinutes()).padStart(2, '0');
  const seconds = String(nowDate.getSeconds()).padStart(2, '0');
  let badgeText = 'WIB';
  if (clockFormat === '12h') {
    badgeText = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
  }
  const hoursStr = String(hours).padStart(2, '0');

  const pmo = computePmoBreakdown(pmoData.clean_since, nowMs);
  const prayerLive = computeLivePrayerStatus(prayerTimes, nowMs);
  const pmoHeaderLabel = formatCompactPmoLabel(pmo.days, pmo.hours, pmo.minutes);

  const isJournal = currentView === 'journal';
  const shownDate = isJournal ? currentDate : getTodayDate();
  const dayUpper = formatDayLabel(shownDate).split(' ')[0];
  const hijriStr = hijriDate(new Date(`${shownDate}T12:00:00`));
  const longGregStr = formatLongDateDisplay(shownDate);
  const compactWeatherLabel = formatCompactWeatherLabel(liveWeatherString, isDetectingLocation);

  const syncLower = String(syncStatus || '').toLowerCase();
  const isSyncWorking =
    syncLower.includes('menyimpan') || syncLower.includes('mengunggah') || syncLower.includes('memuat');
  const isSyncError = syncLower.includes('gagal');
  const syncStateClass = isSyncError ? 'is-error' : isSyncWorking ? 'is-syncing' : 'is-idle';

  const toggleClockFormat = () => {
    const next = clockFormat === '24h' ? '12h' : '24h';
    setClockFormat(next);
    try {
      localStorage.setItem('journal_clock_format', next);
    } catch {
      // ignore
    }
    showToast(next === '24h' ? 'Format Jam: 24 Jam (WIB)' : 'Format Jam: 12 Jam (AM/PM)');
  };

  const handleCopyClock = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const str = `${String(nowDate.getHours()).padStart(2, '0')}:${minutes}:${seconds}`;
    const ok = await copyToClipboard(str);
    showToast(ok ? `✓ Jam disalin: ${str}` : `Jam saat ini: ${str}`);
  };

  const handleDatePillClick = () => {
    if (!isJournal) return;
    const picker = dateInputRef.current;
    if (!picker) return;
    try {
      if (typeof picker.showPicker === 'function') {
        picker.showPicker();
        return;
      }
    } catch {
      // ignore
    }
    picker.focus();
  };

  return (
    <header id="app-header">
      <div className="header-left">
        <button
          type="button"
          id="mobile-menu-btn"
          className="header-btn header-icon-btn mobile-only-btn"
          onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
          title="Menu Navigasi"
          aria-label="Menu Navigasi"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <div className={`header-date-nav ${!isJournal ? 'is-static' : ''}`} id="header-date-nav">
          <button
            type="button"
            className="btn-header-arrow"
            onClick={() => isJournal && switchView('journal', { date: getOffsetDate(currentDate, -1) })}
            title="Hari Sebelumnya (Kemarin)"
            aria-label="Hari sebelumnya"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div
            className="header-date-pill"
            onClick={handleDatePillClick}
            title={
              isJournal
                ? `${longGregStr} • ${hijriStr} — Klik untuk pilih tanggal Jurnal`
                : `${longGregStr} • ${hijriStr}`
            }
          >
            <span className="header-day-tag">{dayUpper}</span>
            <span className="header-date">{formatDateDisplay(shownDate)}</span>
            <input
              ref={dateInputRef}
              type="date"
              className="hidden-date-input"
              value={shownDate}
              onChange={(e) => {
                if (e.target.value && isJournal) switchView('journal', { date: e.target.value });
              }}
              aria-label="Pilih tanggal jurnal"
            />
          </div>

          <button
            type="button"
            className="btn-header-arrow"
            onClick={() => isJournal && switchView('journal', { date: getOffsetDate(currentDate, 1) })}
            title="Hari Berikutnya (Besok)"
            aria-label="Hari berikutnya"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="header-center">
        <div
          className={`weather-pill ${isDetectingLocation ? 'loading' : ''}`}
          id="header-weather-cell"
          onClick={openLocationModal}
          title={`${liveWeatherString || 'Lokasi & Cuaca'} — Klik untuk cek sumber lokasi, deteksi ulang, atau ganti wilayah manual`}
        >
          <span className="weather-icon">{isDetectingLocation ? '🛰️' : '📍'}</span>
          <span id="weather-display">{compactWeatherLabel}</span>
        </div>
      </div>

      <div className="header-right">
        <div className="header-time-sync-pill">
          <div
            className={`sync-pill ${syncStateClass}`}
            id="sync-status"
            title={`Status Sinkronisasi: ${syncStatus}`}
          >
            <span className="sync-indicator" aria-hidden="true" />
            <span className="sync-text">{syncStatus}</span>
          </div>

          <div
            id="digital-clock"
            className="digital-clock-pill"
            onClick={toggleClockFormat}
            onDoubleClick={(e) => void handleCopyClock(e)}
            title={`Waktu Saat Ini: ${hoursStr}:${minutes}:${seconds} ${badgeText} • Klik untuk ubah format (24 Jam / 12 Jam) • Dobel klik untuk salin`}
          >
            <div className="digital-clock-display">
              <span className="clock-num">{hoursStr}</span>
              <span className="clock-colon">:</span>
              <span className="clock-num">{minutes}</span>
            </div>
            <span className="clock-format-badge">{badgeText}</span>
          </div>
        </div>

        {prayerLive && (
          <div
            id="header-prayer-pill"
            className={`header-prayer-pill ${prayerLive.justEntered ? 'is-entered' : prayerLive.isUrgent ? 'is-urgent' : ''}`}
            onClick={() =>
              switchView('prayers', {
                sholatKey: prayerLive.justEntered ? prayerLive.justEnteredLabel.toLowerCase() : prayerLive.nextTabKey,
              })
            }
            title={`Jadwal Sholat (${prayerTimes?.city || 'Lokal'} • ${prayerTimes?.method || 'Kemenag RI'}): ${
              prayerLive.justEntered
                ? `Telah masuk waktu ${prayerLive.justEnteredLabel}`
                : `${prayerLive.nextLabel} pukul ${prayerLive.nextTimeStr}`
            } • Klik untuk buka Doa & Ibadah`}
          >
            <span className="header-prayer-icon" aria-hidden="true">🕌</span>
            <span className="header-prayer-name">
              {prayerLive.justEntered ? prayerLive.justEnteredLabel : prayerLive.nextLabel.replace(' (Besok)', '')}
            </span>
            <span className="header-prayer-cd">{formatPrayerCountdownCompact(prayerLive, false)}</span>
          </div>
        )}

        <div
          id="header-pmo-pill"
          className="header-pmo-pill"
          onClick={() => switchView('health', { tab: 'pmo' })}
          title={`Bebas PMO Live: ${pmo.days} hari ${pmo.hours} jam ${pmo.minutes} menit • Klik untuk buka Tracker & Bantuan Darurat`}
        >
          <span className="header-pmo-icon">⚔️</span>
          <span className="header-pmo-label">{pmoHeaderLabel}</span>
        </div>

        <div className="header-actions-divider" />

        <button
          type="button"
          className="header-btn header-icon-btn"
          onClick={() => setRightDrawerOpen(!rightDrawerOpen)}
          title="Sembunyikan / Tampilkan Panel Harian"
        >
          <span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="18" height="18" x="3" y="3" rx="2" />
              <path d="M15 3v18" />
            </svg>
          </span>
          <span className="sr-only">{rightDrawerOpen ? 'Tutup Panel' : 'Panel Harian'}</span>
        </button>

        <button
          type="button"
          className="header-btn header-icon-btn"
          onClick={toggleTheme}
          title="Ganti Mode Terang / Gelap"
        >
          <span>
            {theme === 'dark' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </span>
          <span className="sr-only">{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <button type="button" className="header-btn header-icon-btn" onClick={lockApp} title="Kunci Aplikasi (Kata Sandi)">
          <span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          <span className="sr-only">Kunci</span>
        </button>
      </div>
    </header>
  );
};
