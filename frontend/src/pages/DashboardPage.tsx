import React, { useMemo, useState } from 'react';
import { WAJIB_PRAYERS } from '../data/presets';
import { useNowMs } from '../hooks/useLiveClock';
import { useApp } from '../state/AppContext';
import type { TaskFilterMode, TaskType } from '../types/models';
import { getCareerDailyStats, getCareerDailyStreakAndWeek } from '../utils/careerHelpers';
import {
  formatFriendlyDate,
  formatLongDateDisplay,
  getIsoWeekKey,
  getNowHHMM,
  getTodayDate,
  getYesterdayDate,
  hijriDate,
} from '../utils/date';
import { computeLivePrayerStatus, formatPrayerCountdownClock } from '../utils/prayerTimes';
import { getScheduleDayStats } from '../utils/scheduleHelpers';
import {
  buildSelfCompassAiContext,
  COMPASS_MODE_LIST,
  COMPASS_MODE_MAP,
} from '../utils/compassHelpers';
import { copyToClipboard } from '../utils/sound';
import { getTasksForSwitcher, TASK_SWITCHER_FILTERS, TASK_TYPE_META } from '../utils/taskHelpers';
import { IbadahChecklist } from '../components/shared/IbadahChecklist';

export const DashboardPage: React.FC = () => {
  const {
    switchView,
    setModal,
    schedule,
    toggleScheduleBlock,
    ibadahState,
    tasks,
    addTask,
    toggleTask,
    careerRoadmap,
    toggleCareerDailyTarget,
    healthRoadmap,
    toggleHealthActionItem,
    journalArchive,
    prayerTimes,
    selfCompass,
    setCompassMode,
    addSacralCheck,
    pmoData,
    showToast,
  } = useApp();

  const [quickTaskText, setQuickTaskText] = useState('');
  const [quickTaskType, setQuickTaskType] = useState<TaskType>('daily');
  const [taskFilter, setTaskFilter] = useState<TaskFilterMode>('all');
  const [sacralInput, setSacralInput] = useState('');
  const [sacralSaving, setSacralSaving] = useState(false);
  const nowMs = useNowMs(1000);
  const prayerLive = computeLivePrayerStatus(prayerTimes, nowMs);

  const today = getTodayDate();
  const currentWeekKey = getIsoWeekKey(today);
  const hour = new Date().getHours();
  let greeting = 'Selamat Malam';
  if (hour >= 4 && hour < 11) greeting = 'Selamat Pagi';
  else if (hour >= 11 && hour < 15) greeting = 'Selamat Siang';
  else if (hour >= 15 && hour < 18) greeting = 'Selamat Sore';

  const dateLabel = formatLongDateDisplay(today);
  const hijriLabel = hijriDate(new Date(`${today}T12:00:00`));

  // Live Schedule Strip
  const nowHHMM = getNowHHMM();
  const schStats = getScheduleDayStats(schedule, today);
  const activeBlock = schStats.blocks.find((b) => b.start_time <= nowHHMM && nowHHMM < b.end_time) || null;
  const nextBlock = schStats.blocks.find((b) => b.start_time > nowHHMM) || null;
  const freeHint =
    (schedule?.free_time_notes || '')
      .split('\n')
      .map((s) => s.trim())
      .find(Boolean) || 'Baca buku / istirahat bermanfaat';
  const isBedtime = !nextBlock && nowHHMM >= '21:45';

  // Ibadah stats
  const completedWajib = WAJIB_PRAYERS.filter((k) => !!ibadahState.sholat_wajib[k]).length;
  const ibadahPct = Math.round((completedWajib / WAJIB_PRAYERS.length) * 100);

  // Tasks stats
  const taskSwitchView = useMemo(
    () => getTasksForSwitcher(tasks, taskFilter, today, currentWeekKey),
    [currentWeekKey, taskFilter, tasks, today],
  );

  // Career daily stats
  const careerStats = getCareerDailyStats(careerRoadmap, today);
  const careerStreak = getCareerDailyStreakAndWeek(careerRoadmap, today).streak;
  const activeBranch = (careerRoadmap?.branches || []).find((b) => b.id === careerRoadmap?.active_branch);

  // Health weight & active phase
  const startW = healthRoadmap?.starting_weight || 104;
  const targetW = healthRoadmap?.target_weight || 70;
  const currW = healthRoadmap?.current_weight;
  const weightLabel =
    currW && Number(currW) !== Number(startW)
      ? `${currW} kg (dr ${startW}) ➔ ${targetW}–75 kg`
      : `${startW} kg ➔ ${targetW}–75 kg`;
  const activeHealthPhase =
    healthRoadmap?.phases?.find((p) => p.status === 'in_progress') || healthRoadmap?.phases?.[0];
  const healthItems = activeHealthPhase?.action_items || [];
  const healthDoneCount = healthItems.filter((it) => it.done).length;

  // Latest journal entry
  const lastJournal = journalArchive[0] || null;
  const clampedMood = lastJournal ? Math.max(0, Math.min(5, Math.round(lastJournal.mood || 0))) : 0;

  const handleQuickTask = () => {
    if (addTask(quickTaskText, quickTaskType, 'Tugas baru berhasil ditambahkan')) {
      setQuickTaskText('');
    }
  };

  const handleTaskFilterChange = (nextFilter: TaskFilterMode) => {
    setTaskFilter(nextFilter);
    if (nextFilter !== 'all') {
      setQuickTaskType(nextFilter);
    }
  };

  return (
    <div id="view-dashboard" className="app-view">
      <div id="dashboard-view" className="dashboard-hero-wrap">
        <div className="dash-hero-header">
          <h1 className="dash-hero-greeting">{greeting}</h1>
          <p className="dash-hero-sub">
            <span>{dateLabel}</span>
            <span className="dash-sub-sep">•</span>
            <span>{hijriLabel}</span>
          </p>
        </div>

        <div className="dash-primary-actions">
          <button type="button" className="btn-hero-primary" onClick={() => switchView('journal', { date: getTodayDate() })}>
            <span className="btn-icon">✍️</span>
            <span>Tulis Jurnal Hari Ini</span>
          </button>
          <button type="button" className="btn-hero-secondary" onClick={() => switchView('journal', { date: getYesterdayDate() })}>
            <span className="btn-icon">⏪</span>
            <span>Jurnal Kemarin</span>
          </button>
          <div className="dash-date-jump-pill">
            <span className="pill-icon">📅</span>
            <span className="pill-label">Pilih Tanggal:</span>
            <input
              type="date"
              className="dash-date-pill-input"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) switchView('journal', { date: e.target.value });
              }}
            />
          </div>
        </div>

        {/* Live Schedule Strip */}
        <div id="dash-schedule-strip" className={`dash-schedule-strip ${activeBlock ? 'has-active' : ''}`}>
          {!schedule ? (
            <div className="dash-sch-left">
              <span className="dash-sch-badge is-idle">📅 JADWAL</span>
              <div className="dash-sch-info">
                <div className="dash-sch-title">Memuat jadwal harian...</div>
                <div className="dash-sch-meta">Ritme harianmu akan tampil di sini</div>
              </div>
            </div>
          ) : activeBlock ? (
            <>
              <div className="dash-sch-left">
                <span className="dash-sch-badge">⏰ SEKARANG</span>
                <div className="dash-sch-info">
                  <div className="dash-sch-title">
                    {activeBlock.start_time}–{activeBlock.end_time} • {activeBlock.title}
                  </div>
                  <div className="dash-sch-meta">
                    {nextBlock ? `Berikutnya ${nextBlock.start_time}: ${nextBlock.title}` : 'Blok terakhir hari ini'} • Teratur hari ini:{' '}
                    <strong>
                      {schStats.doneCount}/{schStats.total}
                    </strong>{' '}
                    ({schStats.pct}%)
                  </div>
                </div>
              </div>
              <div className="dash-sch-actions">
                <button
                  type="button"
                  className={schStats.doneSet.has(activeBlock.id) ? 'btn-secondary' : 'btn-primary'}
                  onClick={() => void toggleScheduleBlock(activeBlock.id, today)}
                >
                  {schStats.doneSet.has(activeBlock.id) ? '✓ Sudah Selesai' : '✓ Tandai Selesai'}
                </button>
                <button type="button" className="btn-subtle-pill" onClick={() => switchView('schedule')}>
                  Kalender →
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="dash-sch-left">
                <span className="dash-sch-badge is-idle">{isBedtime ? '🌙 WAKTU TIDUR' : '💡 WAKTU LUANG'}</span>
                <div className="dash-sch-info">
                  <div className="dash-sch-title">
                    {nextBlock
                      ? `Sedang jeda sebelum ${nextBlock.start_time} (${nextBlock.title})`
                      : isBedtime
                        ? 'Sudah lewat jam tidur target (22:00) — waktunya istirahat'
                        : 'Tidak ada jadwal tersisa hari ini'}
                  </div>
                  <div className="dash-sch-meta">
                    {isBedtime ? 'Jaga konsistensi tidur malammu' : freeHint} • Teratur hari ini:{' '}
                    <strong>
                      {schStats.doneCount}/{schStats.total}
                    </strong>{' '}
                    ({schStats.pct}%)
                  </div>
                </div>
              </div>
              <div className="dash-sch-actions">
                <button type="button" className="btn-subtle-pill" onClick={() => switchView('schedule')}>
                  Buka Kalender →
                </button>
              </div>
            </>
          )}
        </div>

        {/* Quad Feature Grid */}
        <div className="dash-quad-grid">
          {/* Card 1: Ibadah */}
          <div className="dash-quad-card">
            <div className="dash-card-header">
              <div className="dash-card-title-group">
                <span className="dash-card-icon">🕌</span>
                <div>
                  <h3 className="dash-card-title">Sholat &amp; Ibadah Hari Ini</h3>
                  <span className="dash-card-sub">
                    {prayerTimes?.city ? `Jadwal ${prayerTimes.city} (Kemenag RI)` : 'Sholat 5 Waktu & Sunnah'}
                  </span>
                </div>
              </div>
              <span className="dash-card-counter-badge">{completedWajib}/5</span>
            </div>

            {prayerTimes && prayerLive && (
              <div className="dash-prayer-times-strip">
                <div className="dash-pt-head">
                  <span className={`dash-pt-next ${prayerLive.justEntered ? 'is-entered' : prayerLive.isUrgent ? 'is-urgent' : ''}`}>
                    {prayerLive.justEntered
                      ? `🕌 Masuk waktu ${prayerLive.justEnteredLabel}`
                      : `Berikutnya: ${prayerLive.nextLabel} (${prayerLive.nextTimeStr})`}
                  </span>
                  <span className="dash-pt-cd">{formatPrayerCountdownClock(prayerLive)}</span>
                </div>
                <div className="dash-pt-chips">
                  {(
                    [
                      ['subuh', 'Subuh', prayerTimes.timings.subuh],
                      ['dzuhur', new Date(nowMs).getDay() === 5 ? 'Jumat' : 'Dzuhur', prayerTimes.timings.dzuhur],
                      ['ashar', 'Ashar', prayerTimes.timings.ashar],
                      ['maghrib', 'Maghrib', prayerTimes.timings.maghrib],
                      ['isya', 'Isya', prayerTimes.timings.isya],
                    ] as const
                  ).map(([k, lbl, hhmm]) => {
                    const isDone = !!ibadahState.sholat_wajib[k];
                    const isNext = !prayerLive.nextIsTomorrow && (prayerLive.nextKey === k || (k === 'dzuhur' && prayerLive.nextKey === 'jumat'));
                    return (
                      <button
                        key={k}
                        type="button"
                        className={`dash-pt-chip ${isDone ? 'is-done' : ''} ${isNext ? 'is-next' : ''}`}
                        onClick={() => switchView('prayers', { sholatKey: k === 'dzuhur' && new Date(nowMs).getDay() === 5 ? 'jumat' : k })}
                        title={`Buka panduan ${lbl}`}
                      >
                        <span className="dash-pt-chip-name">{lbl}</span>
                        <span className="dash-pt-chip-time">{hhmm}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="progress-box" style={{ margin: '4px 0 12px' }}>
              <div className="progress-track">
                <div className="progress-bar-fill" style={{ width: `${ibadahPct}%` }} />
              </div>
            </div>

            <IbadahChecklist variant="dashboard" />

            <div className="dash-card-footer-action" onClick={() => switchView('prayers')}>
              <span>Buka Panduan Dzikir &amp; Doa Lengkap</span>
              <span className="footer-arrow">→</span>
            </div>
          </div>

          {/* Card 2: Tasks */}
          <div className="dash-quad-card">
            <div className="dash-card-header">
              <div className="dash-card-title-group">
                <span className="dash-card-icon">📋</span>
                <div>
                  <h3 className="dash-card-title">Tugas</h3>
                  <span className="dash-card-sub">Harian, Mingguan &amp; Sekali Kelar</span>
                </div>
              </div>
              <span className="dash-card-counter-badge">{taskSwitchView.pendingCount} belum beres</span>
            </div>

            <div className="task-switcher-bar" role="tablist" aria-label="Filter tipe tugas">
              {TASK_SWITCHER_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={taskFilter === f.key}
                  className={`task-switcher-pill ${taskFilter === f.key ? 'active' : ''}`}
                  onClick={() => handleTaskFilterChange(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="dash-task-quick-add">
              <input
                type="text"
                placeholder="Tambah tugas baru..."
                value={quickTaskText}
                onChange={(e) => setQuickTaskText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleQuickTask()}
              />
              <select
                className="priority-select"
                value={quickTaskType}
                onChange={(e) => setQuickTaskType(e.target.value as TaskType)}
                aria-label="Tipe tugas"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="once">Sekali</option>
              </select>
              <button type="button" className="btn-primary" onClick={handleQuickTask}>
                + Tambah
              </button>
            </div>

            <div className="dash-tasks-mini-list">
              {taskSwitchView.items.length === 0 ? (
                <div style={{ padding: '14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                  {taskFilter === 'all' ? 'Semua tugas beres! 🎉' : `Belum ada tugas ${TASK_TYPE_META[taskFilter].shortLabel.toLowerCase()}.`}
                </div>
              ) : (
                taskSwitchView.items.slice(0, 6).map((t) => {
                  const meta = TASK_TYPE_META[t.task_type];
                  return (
                    <div key={t.id} className={`dash-mini-task-item ${t.completed ? 'is-done' : ''}`}>
                      <div
                        className={`dash-mini-task-checkbox ${t.completed ? 'checked' : ''}`}
                        onClick={() => toggleTask(t.id)}
                      >
                        {t.completed ? '✓' : ''}
                      </div>
                      <span className={`task-type-pill ${meta.badgeCls}`}>{meta.shortLabel}</span>
                      <span className="dash-mini-task-title" title={t.text}>
                        {t.text}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="dash-card-footer-action" onClick={() => switchView('bank')}>
              <span>Buka Halaman Tugas &amp; Bank Task</span>
              <span className="footer-arrow">→</span>
            </div>
          </div>

          {/* Card 2.5: Career Daily Targets */}
          <div className="dash-quad-card dash-card-wide">
            <div className="dash-card-header" style={{ gap: '12px', flexWrap: 'wrap' }}>
              <div className="dash-card-title-group">
                <span className="dash-card-icon">🧭</span>
                <div>
                  <h3 className="dash-card-title">Target Karier Hari Ini</h3>
                  <span className="dash-card-sub">
                    Reset otomatis tiap hari • {activeBranch ? activeBranch.title : 'Fase 1: Fondasi Harian'}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="dash-card-pill-badge dash-career-streak-pill">🔥 {careerStreak} Hari</span>
                <span className="dash-card-counter-badge">
                  {careerStats.doneCount}/{careerStats.totalCount}
                </span>
              </div>
            </div>

            <div className="progress-box" style={{ margin: '2px 0 4px' }}>
              <div className="progress-track">
                <div className="progress-bar-fill" style={{ width: `${careerStats.pct}%` }} />
              </div>
            </div>

            <div className="dash-career-daily-grid">
              {!careerRoadmap ? (
                <div style={{ gridColumn: '1/-1', padding: '12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                  Memuat target harian karier...
                </div>
              ) : careerStats.targets.length === 0 ? (
                <div
                  style={{
                    gridColumn: '1/-1',
                    padding: '14px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: '0.82rem',
                    background: 'var(--bg-subtle)',
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                  }}
                  onClick={() => setModal({ type: 'careerTarget' })}
                >
                  Belum ada target harian karier. <strong>＋ Tambah target pertamamu</strong>
                </div>
              ) : (
                careerStats.targets.map((item) => {
                  const isDone = careerStats.doneSet.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`dash-career-target-chip ${isDone ? 'done' : ''}`}
                      onClick={() => void toggleCareerDailyTarget(item.id)}
                    >
                      <div className={`dash-health-checkbox ${isDone ? 'checked' : ''}`}>{isDone ? '✓' : ''}</div>
                      <div className="dash-career-chip-body">
                        {(item.tag || item.target_note) && (
                          <div className="dash-career-chip-meta">
                            {item.tag && <span className="dash-career-chip-tag">{item.tag}</span>}
                            {item.target_note && <span className="dash-career-chip-note">{item.target_note}</span>}
                          </div>
                        )}
                        <div className="dash-career-chip-title">{item.title}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div
              className="dash-card-footer-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 'auto',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-subtle)',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <div
                className="dash-card-footer-action"
                style={{ margin: 0, padding: 0, border: 'none' }}
                onClick={() => switchView('career')}
              >
                <span>Buka Mind Map Karier</span>
                <span className="footer-arrow">→</span>
              </div>
              <button
                type="button"
                className="btn-subtle-pill"
                onClick={() => setModal({ type: 'careerTarget' })}
                title="Tambah target harian baru ke Tahap 1"
              >
                <span>＋ Tambah Target</span>
              </button>
            </div>
          </div>

          {/* Card 3: Health Roadmap */}
          <div className="dash-quad-card">
            <div className="dash-card-header">
              <div className="dash-card-title-group">
                <span className="dash-card-icon">🩺</span>
                <div>
                  <h3 className="dash-card-title">Roadmap Kesehatan</h3>
                  <span className="dash-card-sub">{activeHealthPhase?.name || 'Fase 1: Fondasi Harian'}</span>
                </div>
              </div>
              <span className="dash-card-pill-badge">
                {healthItems.length > 0 ? `${healthDoneCount}/${healthItems.length} Target Tercapai` : 'Sedang Berjalan'}
              </span>
            </div>

            <div className="dash-health-target-row">
              <span className="health-target-icon">⚖️</span>
              <span className="health-target-text">
                Target Bobot: <strong>{weightLabel}</strong>
              </span>
            </div>

            <div className="dash-health-items-list">
              {healthItems.map((item) => (
                <div
                  key={item.id}
                  className={`dash-health-item ${item.done ? 'completed' : ''}`}
                  onClick={() => void toggleHealthActionItem(item.id)}
                >
                  <div className={`dash-health-checkbox ${item.done ? 'checked' : ''}`}>{item.done ? '✓' : ''}</div>
                  <div>
                    <strong>{item.category}:</strong> {item.text}
                  </div>
                </div>
              ))}
            </div>

            <div
              className="dash-card-footer-row"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 'auto',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-subtle)',
                gap: '6px',
                flexWrap: 'wrap',
              }}
            >
              <div
                className="dash-card-footer-action"
                style={{ margin: 0, padding: 0, border: 'none' }}
                onClick={() => switchView('health', { tab: 'roadmap' })}
              >
                <span>Detail 4 Fase</span>
                <span className="footer-arrow">→</span>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn-subtle-pill"
                  onClick={() => switchView('health', { tab: 'pmo' })}
                  title="Buka Tracker Bebas PMO & Pemulihan"
                >
                  <span>⚔️ No-PMO</span>
                </button>
                <button
                  type="button"
                  className="btn-subtle-pill"
                  onClick={() => switchView('health', { tab: 'immunity' })}
                  title="Buka 4 Pilar Peningkat Imunitas"
                >
                  <span>🛡️ Imun</span>
                </button>
              </div>
            </div>
          </div>

          {/* Card 4: Last Journal Entry */}
          <div className="dash-quad-card">
            <div className="dash-card-header">
              <div className="dash-card-title-group">
                <span className="dash-card-icon">📖</span>
                <div>
                  <h3 className="dash-card-title">Catatan Terakhir</h3>
                  <span className="dash-card-sub">
                    {lastJournal ? `📅 ${formatFriendlyDate(lastJournal.date)}` : 'Memori Terkini'}
                  </span>
                </div>
              </div>
              <span className="dash-card-pill-badge">
                {lastJournal && clampedMood ? '★'.repeat(clampedMood) + '☆'.repeat(5 - clampedMood) : 'Catatan'}
              </span>
            </div>

            <div className="dash-journal-snippet-box">
              <div className="dash-snippet-title">{lastJournal ? lastJournal.title || 'Catatan Tanpa Judul' : 'Mulai Menulis Jurnal'}</div>
              <div className="dash-snippet-body">
                {lastJournal
                  ? lastJournal.snippet || '(Klik untuk membuka atau melanjutkan catatan ini)'
                  : 'Belum ada catatan jurnal. Klik tombol "Tulis Jurnal Hari Ini" untuk memulai!'}
              </div>
              <div className="dash-snippet-tags">
                {lastJournal &&
                  Array.isArray(lastJournal.tags) &&
                  lastJournal.tags.map((tag) => (
                    <span
                      key={tag}
                      className="badge"
                      style={{
                        fontSize: '0.7rem',
                        padding: '2px 7px',
                        background: 'var(--accent-subtle)',
                        color: 'var(--accent-primary)',
                        borderRadius: '6px',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      #{tag}
                    </span>
                  ))}
              </div>
            </div>

            <div
              className="dash-card-footer-action"
              onClick={() => switchView('journal', { date: lastJournal ? lastJournal.date : getTodayDate() })}
            >
              <span>Lanjutkan Membaca / Edit Catatan</span>
              <span className="footer-arrow">→</span>
            </div>
          </div>

          {/* Card 5: Kompas Diri & Sacral Check */}
          {selfCompass && (
            <div className="dash-quad-card dash-card-wide dash-compass-card">
              <div className="dash-card-header" style={{ gap: '12px', flexWrap: 'wrap' }}>
                <div className="dash-card-title-group">
                  <span className="dash-card-icon">🧭</span>
                  <div>
                    <h3 className="dash-card-title">Kompas Diri — {selfCompass.human_design.type} {selfCompass.human_design.profile.split(' ')[0]}</h3>
                    <span className="dash-card-sub">
                      Double 7 • Gui Water • Sacral Authority &amp; Penawar Split Definition
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-subtle-pill"
                    onClick={() => {
                      const txt = buildSelfCompassAiContext({
                        compass: selfCompass,
                        pmoData,
                        ibadahState,
                        schedule,
                        careerRoadmap,
                        tasks,
                        latestJournal: lastJournal,
                      });
                      void copyToClipboard(txt).then((ok) =>
                        showToast(ok ? '🤖 Konteks Diri + Kondisi Hari Ini disalin!' : '⚠️ Gagal menyalin teks.'),
                      );
                    }}
                    title="Salin profil + kondisi Journal OS hari ini untuk ditempel ke AI"
                  >
                    🤖 Salin Konteks AI
                  </button>
                  <span className="dash-card-counter-badge">
                    {selfCompass.sacral_checks.length} Sacral Log
                  </span>
                </div>
              </div>

              <div className="compass-mode-pills">
                {COMPASS_MODE_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`compass-mode-pill is-sm ${m.toneCls} ${selfCompass.current_mode === m.id ? 'active' : ''}`}
                    onClick={() => void setCompassMode(m.id)}
                  >
                    <span>{m.icon}</span>
                    <span>{m.shortLabel}</span>
                  </button>
                ))}
              </div>

              {(() => {
                const activeMode = COMPASS_MODE_MAP[selfCompass.current_mode] || COMPASS_MODE_MAP.flow;
                return (
                  <div className={`dash-compass-advice ${activeMode.toneCls}`}>
                    <div className="dash-compass-advice-text">
                      <strong>{activeMode.icon} {activeMode.title}:</strong> {activeMode.immediateAction}
                    </div>
                    <button
                      type="button"
                      className="btn-subtle-pill"
                      style={{ flexShrink: 0 }}
                      onClick={() => switchView(activeMode.targetView)}
                    >
                      {activeMode.targetLabel}
                    </button>
                  </div>
                );
              })()}

              <div className="dash-sacral-quick-row">
                <input
                  type="text"
                  className="modern-input"
                  placeholder="Tes insting Sacral (cth: Lamar QA PT X / Kerjakan proyek Y)..."
                  value={sacralInput}
                  onChange={(e) => setSacralInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && sacralInput.trim() && !sacralSaving) {
                      setSacralSaving(true);
                      void addSacralCheck(sacralInput, 'gas').finally(() => {
                        setSacralInput('');
                        setSacralSaving(false);
                      });
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-sacral-gas is-compact"
                  disabled={sacralSaving}
                  onClick={() => {
                    if (sacralSaving) return;
                    setSacralSaving(true);
                    void addSacralCheck(sacralInput, 'gas').then((ok) => {
                      if (ok) setSacralInput('');
                    }).finally(() => setSacralSaving(false));
                  }}
                >
                  🔥 Gas
                </button>
                <button
                  type="button"
                  className="btn-sacral-berat is-compact"
                  disabled={sacralSaving}
                  onClick={() => {
                    if (sacralSaving) return;
                    setSacralSaving(true);
                    void addSacralCheck(sacralInput, 'berat').then((ok) => {
                      if (ok) setSacralInput('');
                    }).finally(() => setSacralSaving(false));
                  }}
                >
                  🧱 Berat
                </button>
              </div>

              <div className="dash-card-footer-action" onClick={() => switchView('compass')}>
                <span>Buka Blueprint 7 Sistem, Human Design &amp; Shadow Protocol</span>
                <span className="footer-arrow">→</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
