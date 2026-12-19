import React, { useEffect, useRef, useState } from 'react';
import { SCH_CATEGORY_META, SCH_SYNC_LINKS } from '../data/presets';
import { useNowMs } from '../hooks/useLiveClock';
import { useApp } from '../state/AppContext';
import {
  formatDateDisplay,
  formatLocalYYYYMMDD,
  getMonthLabel,
  getNowHHMM,
  parseLocalYYYYMMDD,
} from '../utils/date';
import { computeLivePrayerStatus, formatPrayerCountdownCompact } from '../utils/prayerTimes';
import {
  formatScheduleDaysTag,
  getEarliestTrackedScheduleDate,
  getScheduleDayStats,
  getScheduleStreak,
} from '../utils/scheduleHelpers';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const SHORT_DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const SchedulePage: React.FC = () => {
  const {
    schedule,
    scheduleTab,
    setScheduleTab,
    toggleScheduleBlock,
    deleteScheduleBlock,
    scheduleNotesDirtyRef,
    saveScheduleNotesImmediate,
    setModal,
    prayerTimes,
    switchView,
  } = useApp();

  const nowMs = useNowMs(1000);
  const todayStr = formatLocalYYYYMMDD(new Date(nowMs));
  const [selectedDate, setSelectedDate] = useState<string>(() => todayStr);
  const [viewYear, setViewYear] = useState<number>(() => new Date(nowMs).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date(nowMs).getMonth());
  const [notesDraft, setNotesDraft] = useState('');
  const [notesStatus, setNotesStatus] = useState('Tersimpan');
  const notesTimerRef = useRef<number | null>(null);
  const latestNotesRef = useRef('');
  const prevTodayRef = useRef(todayStr);
  const prayerLive = computeLivePrayerStatus(prayerTimes, nowMs);

  useEffect(() => {
    if (todayStr !== prevTodayRef.current) {
      const prevToday = prevTodayRef.current;
      prevTodayRef.current = todayStr;
      if (selectedDate === prevToday) {
        setSelectedDate(todayStr);
        const dt = parseLocalYYYYMMDD(todayStr);
        setViewYear(dt.getFullYear());
        setViewMonth(dt.getMonth());
      }
    }
  }, [selectedDate, todayStr]);

  useEffect(() => {
    if (schedule && !scheduleNotesDirtyRef.current) {
      const nextVal = schedule.free_time_notes || '';
      latestNotesRef.current = nextVal;
      setNotesDraft(nextVal);
    }
  }, [schedule, scheduleNotesDirtyRef]);

  useEffect(() => {
    return () => {
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
        if (scheduleNotesDirtyRef.current) {
          void saveScheduleNotesImmediate(latestNotesRef.current).catch(() => {});
        }
      }
    };
  }, [saveScheduleNotesImmediate, scheduleNotesDirtyRef]);

  const selectDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    const dt = parseLocalYYYYMMDD(dateStr);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const changeMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const changeWeek = (deltaDays: number) => {
    const d = parseLocalYYYYMMDD(selectedDate);
    d.setDate(d.getDate() + deltaDays);
    selectDate(formatLocalYYYYMMDD(d));
  };

  const handleNotesInput = (val: string) => {
    latestNotesRef.current = val;
    setNotesDraft(val);
    scheduleNotesDirtyRef.current = true;
    setNotesStatus('Menyimpan...');
    if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
    const sentVal = val;
    notesTimerRef.current = window.setTimeout(() => {
      notesTimerRef.current = null;
      void saveScheduleNotesImmediate(sentVal)
        .then(() => {
          if (sentVal === latestNotesRef.current && !notesTimerRef.current) {
            scheduleNotesDirtyRef.current = false;
            setNotesStatus('✓ Tersimpan');
          }
        })
        .catch(() => setNotesStatus('Gagal menyimpan'));
    }, 500);
  };

  const streak = getScheduleStreak(schedule);
  const nowHHMM = getNowHHMM();

  // Calendar grid generation
  const firstDay = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const leadingEmpty = (firstDay.getDay() + 6) % 7;
  const earliestTracked = getEarliestTrackedScheduleDate(schedule);

  let disciplinedDays = 0;
  const monthDays: Array<{ day: number; dStr: string; heatClass: string; doneCount: number; total: number }> = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dStr = formatLocalYYYYMMDD(new Date(viewYear, viewMonth, day));
    const st = getScheduleDayStats(schedule, dStr);
    if (st.total > 0 && st.pct >= 80) disciplinedDays += 1;
    let heatClass = 'heat-none';
    if (st.doneCount > 0) {
      heatClass = st.pct >= 80 ? 'heat-high' : st.pct >= 50 ? 'heat-mid' : 'heat-low';
    } else if (earliestTracked && dStr >= earliestTracked && dStr < todayStr && st.total > 0) {
      heatClass = 'heat-low';
    }
    monthDays.push({ day, dStr, heatClass, doneCount: st.doneCount, total: st.total });
  }

  // Timeline stats for selectedDate
  const selDt = parseLocalYYYYMMDD(selectedDate);
  const isSelToday = selectedDate === todayStr;
  const selStats = getScheduleDayStats(schedule, selectedDate);
  const scoreCls = selStats.pct >= 80 ? 'score-high' : selStats.pct >= 50 ? 'score-mid' : 'score-low';

  // Weekly columns (Monday .. Sunday containing selectedDate)
  const mondayOffset = (selDt.getDay() + 6) % 7;
  const monday = new Date(selDt);
  monday.setDate(selDt.getDate() - mondayOffset);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const weekCols = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const dStr = formatLocalYYYYMMDD(dt);
    return {
      dt,
      dStr,
      dayShort: SHORT_DAYS[i],
      isToday: dStr === todayStr,
      ...getScheduleDayStats(schedule, dStr),
    };
  });

  return (
    <div id="view-schedule" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">📅</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Jadwal &amp; Kalender Keteraturan</h1>
                  <span className="comic-total-badge">🔥 {streak} Hari Teratur</span>
                </div>
                <p className="page-subtitle">
                  Ritme terstruktur dari bangun Subuh sampai tidur jam 22:00 • Cek warna kalender &amp; waktu luangmu
                </p>
              </div>
            </div>
          </div>
          <div className="page-header-actions">
            <button type="button" className="btn-primary" onClick={() => setModal({ type: 'scheduleBlock' })}>
              <span>＋ Tambah Jadwal</span>
            </button>
          </div>
        </div>

        <div className="health-subnav-bar comics-subnav-bar">
          <button
            type="button"
            className={`health-subnav-btn ${scheduleTab === 'monthly' ? 'active' : ''}`}
            onClick={() => setScheduleTab('monthly')}
          >
            <span>📅 Bulanan + Harian</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${scheduleTab === 'weekly' ? 'active' : ''}`}
            onClick={() => setScheduleTab('weekly')}
          >
            <span>🗓️ Mingguan (Sen–Min)</span>
          </button>
        </div>

        {scheduleTab === 'monthly' ? (
          <div className="schedule-tab-pane">
            <div className="schedule-layout-grid">
              <div className="schedule-left-col">
                <div className="schedule-card schedule-cal-card">
                  <div className="sch-cal-header">
                    <button type="button" className="sch-nav-btn" onClick={() => changeMonth(-1)} title="Bulan Sebelumnya">
                      ‹
                    </button>
                    <div className="sch-cal-title-wrap">
                      <h3 className="sch-cal-month-title">{getMonthLabel(viewYear, viewMonth)}</h3>
                      <span className="sch-cal-month-sub">{disciplinedDays} hari disiplin (≥80%) bulan ini</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button type="button" className="btn-subtle-pill" onClick={() => selectDate(todayStr)} title="Kembali ke Hari Ini">
                        Hari Ini
                      </button>
                      <button type="button" className="sch-nav-btn" onClick={() => changeMonth(1)} title="Bulan Berikutnya">
                        ›
                      </button>
                    </div>
                  </div>

                  <div className="sch-weekdays-row">
                    <span>Sn</span>
                    <span>Sl</span>
                    <span>Rb</span>
                    <span>Km</span>
                    <span>Jm</span>
                    <span>Sb</span>
                    <span>Mg</span>
                  </div>

                  <div className="sch-cal-grid">
                    {Array.from({ length: leadingEmpty }, (_, i) => (
                      <div key={`empty-${i}`} className="sch-cal-empty" />
                    ))}
                    {monthDays.map((cell) => (
                      <button
                        key={cell.dStr}
                        type="button"
                        className={`sch-cal-day ${cell.dStr === todayStr ? 'is-today' : ''} ${cell.dStr === selectedDate ? 'is-selected' : ''}`}
                        onClick={() => selectDate(cell.dStr)}
                        title={`${cell.dStr}${cell.total > 0 ? ` (${cell.doneCount}/${cell.total} terlaksana)` : ''}`}
                      >
                        <span>{cell.day}</span>
                        <span className={`sch-dot ${cell.heatClass}`} />
                      </button>
                    ))}
                  </div>

                  <div className="sch-cal-legend">
                    <span className="sch-legend-item">
                      <span className="sch-dot heat-high" /> ≥80% Disiplin
                    </span>
                    <span className="sch-legend-item">
                      <span className="sch-dot heat-mid" /> 50–79%
                    </span>
                    <span className="sch-legend-item">
                      <span className="sch-dot heat-low" /> &lt;50%
                    </span>
                  </div>
                </div>

                <div className="schedule-card schedule-freenotes-card">
                  <div className="sch-freenotes-header">
                    <div className="sch-freenotes-title-wrap">
                      <span className="sch-freenotes-icon">💡</span>
                      <div>
                        <h3 className="sch-freenotes-title">Notes Waktu Kosong &amp; Jeda</h3>
                        <span className="sch-freenotes-sub">Daftar aktivitas bermanfaat saat jam luang</span>
                      </div>
                    </div>
                    <span className="sch-notes-status">{notesStatus}</span>
                  </div>
                  <textarea
                    className="sch-freenotes-textarea"
                    rows={6}
                    placeholder="Tulis ide kegiatan bermanfaat saat waktu luang (misal: baca buku, review materi, jalan santai...)"
                    value={notesDraft}
                    onChange={(e) => handleNotesInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="schedule-right-col">
                <div className="schedule-card schedule-timeline-card">
                  <div className="sch-timeline-header">
                    <div>
                      <div className="sch-timeline-title-row">
                        <h2 className="sch-timeline-title">
                          {DAY_NAMES[selDt.getDay()]}, {formatDateDisplay(selectedDate)}
                          {isSelToday ? ' (Hari Ini)' : ''}
                        </h2>
                        <span className={`sch-score-pill ${scoreCls}`}>{selStats.pct}% Teratur</span>
                      </div>
                      <p className="sch-timeline-sub">
                        {selStats.doneCount}/{selStats.total} blok jadwal terlaksana
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-subtle-pill"
                      onClick={() => setModal({ type: 'scheduleBlock', targetDate: selectedDate })}
                    >
                      ＋ Tambah di Tanggal Ini
                    </button>
                  </div>

                  <div className="progress-box" style={{ margin: '0 0 14px' }}>
                    <div className="progress-track">
                      <div className="progress-bar-fill" style={{ width: `${selStats.pct}%` }} />
                    </div>
                  </div>

                  {isSelToday && prayerTimes && prayerLive && (
                    <div className="schedule-prayer-ref-strip">
                      <div className="sch-pr-left">
                        <span className="sch-pr-label">🕌 Adzan {prayerTimes.city || 'Hari Ini'}:</span>
                        <span className="sch-pr-times">
                          Subuh <strong>{prayerTimes.timings.subuh}</strong> • Dzuhur <strong>{prayerTimes.timings.dzuhur}</strong> • Ashar <strong>{prayerTimes.timings.ashar}</strong> • Maghrib <strong>{prayerTimes.timings.maghrib}</strong> • Isya <strong>{prayerTimes.timings.isya}</strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        className="sch-pr-next-btn"
                        onClick={() => switchView('prayers', { sholatKey: prayerLive.nextTabKey })}
                        title="Lihat jadwal lengkap & panduan doa"
                      >
                        {prayerLive.justEntered
                          ? `Masuk ${prayerLive.justEnteredLabel}!`
                          : `${prayerLive.nextLabel.replace(' (Besok)', '')} ${formatPrayerCountdownCompact(prayerLive)}`}
                      </button>
                    </div>
                  )}

                  <div className="sch-timeline-list">
                    {selStats.total === 0 ? (
                      <div className="bt-empty-state">
                        <div className="bt-empty-icon">📅</div>
                        <h3 className="bt-empty-title">Belum ada blok jadwal di tanggal ini</h3>
                        <p className="bt-empty-desc">
                          Klik <strong>＋ Tambah di Tanggal Ini</strong> untuk menjadwalkan kegiatan.
                        </p>
                      </div>
                    ) : (
                      selStats.blocks.map((b) => {
                        const isDone = selStats.doneSet.has(b.id);
                        const isActiveNow = isSelToday && b.start_time <= nowHHMM && nowHHMM < b.end_time;
                        const catMeta = SCH_CATEGORY_META[b.category] || SCH_CATEGORY_META.pribadi;
                        const repeatTag = formatScheduleDaysTag(b);
                        const syncMeta = SCH_SYNC_LINKS[b.id];
                        return (
                          <div
                            key={b.id}
                            className={`sch-block-row ${isActiveNow ? 'is-active-now' : ''} ${isDone ? 'is-done' : ''}`}
                          >
                            <div className="sch-block-left" onClick={() => void toggleScheduleBlock(b.id, selectedDate)}>
                              <span className={`sch-check-btn ${isDone ? 'checked' : ''}`}>{isDone ? '✓' : ''}</span>
                              <div className="sch-block-body">
                                <div className="sch-block-top">
                                  <span className="sch-time-label">
                                    {b.start_time} – {b.end_time}
                                  </span>
                                  {isActiveNow && <span className="sch-now-pill">SEKARANG</span>}
                                  <span className={`sch-cat-tag ${catMeta.cls}`}>{catMeta.label}</span>
                                  {syncMeta && (
                                    <span
                                      className="sch-sync-pill"
                                      title={`Sinkron otomatis 2 arah dengan ${syncMeta.label}`}
                                    >
                                      🔗 {syncMeta.label}
                                    </span>
                                  )}
                                  <span className="sch-time-label" style={{ fontWeight: 500, fontSize: '0.7rem' }}>
                                    • {repeatTag}
                                  </span>
                                </div>
                                <div className="sch-block-title">{b.title}</div>
                                {b.notes && <div className="sch-block-note">{b.notes}</div>}
                              </div>
                            </div>
                            <div className="sch-block-right">
                              <button
                                type="button"
                                className="btn-check-icon"
                                title="Edit Jadwal"
                                onClick={() => setModal({ type: 'scheduleBlock', blockId: b.id })}
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                className="btn-check-icon is-danger"
                                title="Hapus Jadwal"
                                onClick={() => void deleteScheduleBlock(b.id)}
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="schedule-tab-pane">
            <div className="schedule-card">
              <div className="sch-weekly-toolbar">
                <div>
                  <h2 className="sch-timeline-title">
                    {formatDateDisplay(formatLocalYYYYMMDD(monday))} – {formatDateDisplay(formatLocalYYYYMMDD(sunday))}
                  </h2>
                  <p className="sch-timeline-sub">
                    Klik blok jadwal untuk tandai selesai, edit/hapus lewat tombol di kartu, atau klik tanggal untuk detail timeline
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button type="button" className="sch-nav-btn" onClick={() => changeWeek(-7)} title="Minggu Sebelumnya">
                    ‹
                  </button>
                  <button type="button" className="btn-subtle-pill" onClick={() => selectDate(todayStr)}>
                    Minggu Ini
                  </button>
                  <button type="button" className="sch-nav-btn" onClick={() => changeWeek(7)} title="Minggu Berikutnya">
                    ›
                  </button>
                </div>
              </div>

              <div className="sch-weekly-grid">
                {weekCols.map((col) => (
                  <div key={col.dStr} className={`sch-week-col ${col.isToday ? 'is-today' : ''}`}>
                    <div
                      className="sch-week-col-head"
                      title={`Lihat detail ${col.dStr}`}
                      onClick={() => {
                        selectDate(col.dStr);
                        setScheduleTab('monthly');
                      }}
                    >
                      <div className="sch-week-day-name">
                        {col.dayShort} {col.dt.getDate()}
                      </div>
                      <div className="sch-week-day-pct">
                        {col.total > 0 ? `${col.doneCount}/${col.total} (${col.pct}%)` : '0 blok'}
                      </div>
                    </div>

                    {col.blocks.length === 0 ? (
                      <div className="sch-block-note" style={{ textAlign: 'center', padding: '8px 0' }}>
                        Kosong
                      </div>
                    ) : (
                      col.blocks.map((b) => {
                        const isDone = col.doneSet.has(b.id);
                        return (
                          <div
                            key={b.id}
                            className={`sch-week-slot ${isDone ? 'is-done' : ''}`}
                            title={`${b.start_time}–${b.end_time}: ${b.title}`}
                            onClick={() => void toggleScheduleBlock(b.id, col.dStr)}
                          >
                            <div className="sch-week-slot-head">
                              <span className="sch-week-slot-time">
                                {b.start_time} {isDone ? '✓' : ''}
                              </span>
                              <div className="sch-week-slot-actions" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className="sch-week-act-btn"
                                  title="Edit Jadwal"
                                  aria-label={`Edit ${b.title}`}
                                  onClick={() => setModal({ type: 'scheduleBlock', blockId: b.id })}
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  className="sch-week-act-btn is-danger"
                                  title="Hapus Jadwal"
                                  aria-label={`Hapus ${b.title}`}
                                  onClick={() => void deleteScheduleBlock(b.id)}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                            <span className="sch-week-slot-title">{b.title}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
