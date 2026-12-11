import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../state/AppContext';
import type {
  AnalyticsDailyPoint,
  AnalyticsHeatmapDay,
  AnalyticsRange,
  AnalyticsResponse,
} from '../types/models';
import { formatDateDisplay, formatFriendlyDate, formatLongDateDisplay } from '../utils/date';
import { copyToClipboard } from '../utils/sound';

const RANGE_OPTIONS: { key: AnalyticsRange; label: string }[] = [
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: '90d', label: '90 Hari' },
  { key: 'all', label: 'Semua' },
];

type SeriesKey = 'consistency' | 'mood' | 'wajib' | 'schedule';

const SERIES_META: Record<SeriesKey, { label: string; color: string }> = {
  consistency: { label: 'Konsistensi (%)', color: '#3b82f6' },
  mood: { label: 'Mood (1–5)', color: '#f59e0b' },
  wajib: { label: 'Sholat Wajib (/5)', color: '#10b981' },
  schedule: { label: 'Jadwal (%)', color: '#8b5cf6' },
};

const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HEATMAP_DAY_LABELS = ['Sen', '', 'Rab', '', 'Jum', '', 'Min'];

function formatDurationCompact(totalHours: number): string {
  if (!Number.isFinite(totalHours) || totalHours <= 0) return '0j';
  if (totalHours < 24) return `${Math.round(totalHours)}j`;
  const days = Math.floor(totalHours / 24);
  const remHours = Math.floor(totalHours % 24);
  return remHours > 0 ? `${days}h ${remHours}j` : `${days}h`;
}

function shortAxisDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  return `${parseInt(parts[2], 10)} ${MONTH_SHORT_ID[monthIdx]}`;
}

export const AnalyticsPage: React.FC = () => {
  const { switchView, showToast } = useApp();
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [activeMetrics, setActiveMetrics] = useState<Record<SeriesKey, boolean>>({
    consistency: true,
    mood: true,
    wajib: true,
    schedule: false,
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverHeatDay, setHoverHeatDay] = useState<AnalyticsHeatmapDay | null>(null);
  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = heatmapScrollRef.current;
    if (el && data?.heatmap.days.length) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [data?.heatmap.days]);

  const loadAnalytics = useCallback(async (selectedRange: AnalyticsRange) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const resp = await api.getAnalytics(selectedRange);
      setData(resp);
      setHoverIdx(resp.daily_series.length > 0 ? resp.daily_series.length - 1 : null);
      const lastActive = [...resp.heatmap.days].reverse().find((d) => d.level > 0) || resp.heatmap.days[resp.heatmap.days.length - 1] || null;
      setHoverHeatDay(lastActive);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat analitik lintas modul.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(range);
  }, [loadAnalytics, range]);

  const toggleMetric = (key: SeriesKey) => {
    setActiveMetrics((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  };

  const handleCopyReport = async () => {
    if (!data) return;
    const s = data.summary;
    const lines = [
      `=== LAPORAN ANALITIK JOURNAL OS (${RANGE_OPTIONS.find((r) => r.key === data.range)?.label || data.range}) ===`,
      `Rentang Data: ${s.tracked_days} hari terpantau (${s.active_days} hari aktif)`,
      `Skor Konsistensi Rata-rata: ${s.avg_consistency}%`,
      `Rata-rata Mood: ${s.avg_mood !== null ? `${s.avg_mood}/5` : '-'} (${s.mood_days} hari)`,
      `Sholat Wajib: ${s.wajib_completion_pct}% • Sunnah: ${s.total_sunnah} kali`,
      `Disiplin Jadwal: ${s.schedule_completion_pct}% • Target Karier: ${s.career_completion_pct}%`,
      `Streak Bebas PMO: ${formatDurationCompact(s.current_pmo_streak_hours)} (Rekor: ${s.longest_pmo_streak_days} hari)`,
      '',
      'Temuan Pola Utama:',
      ...data.insights.map((ins) => `- ${ins.title}: ${ins.text}`),
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    showToast(ok ? '✓ Ringkasan analitik disalin ke clipboard!' : '⚠️ Gagal menyalin laporan.');
  };

  // Multi-series SVG Chart geometry
  const chartGeom = useMemo(() => {
    const series = data?.daily_series || [];
    const width = 760;
    const height = 228;
    const padL = 38;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const count = series.length;

    const xFor = (i: number) => (count <= 1 ? padL + plotW / 2 : padL + (i / (count - 1)) * plotW);
    const yForPct = (pct: number) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    const buildLine = (getPct: (pt: AnalyticsDailyPoint) => number | null) => {
      const segments: string[] = [];
      let activePath = '';
      const dots: { x: number; y: number; idx: number }[] = [];

      series.forEach((pt, idx) => {
        const val = getPct(pt);
        if (val === null) {
          if (activePath) {
            segments.push(activePath);
            activePath = '';
          }
          return;
        }
        const x = Number(xFor(idx).toFixed(1));
        const y = Number(yForPct(val).toFixed(1));
        dots.push({ x, y, idx });
        activePath = activePath ? `${activePath} L ${x} ${y}` : `M ${x} ${y}`;
      });
      if (activePath) segments.push(activePath);
      return { segments, dots };
    };

    const consistencyLine = buildLine((pt) => (pt.has_activity ? pt.consistency_score : 0));
    const consistencyArea =
      count > 0
        ? `${consistencyLine.segments[0] || ''} L ${xFor(count - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const moodLine = buildLine((pt) => (pt.mood > 0 ? ((pt.mood - 1) / 4) * 100 : null));
    const wajibLine = buildLine((pt) => (pt.has_activity ? (pt.wajib_done / 5) * 100 : null));
    const scheduleLine = buildLine((pt) => (pt.has_activity ? pt.schedule_pct : null));

    const labelStep = count <= 10 ? 1 : count <= 31 ? 5 : 14;
    const xLabels = series
      .map((pt, idx) => ({ idx, label: shortAxisDate(pt.date), x: xFor(idx) }))
      .filter((item) => item.idx === 0 || item.idx === count - 1 || item.idx % labelStep === 0);

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      xFor,
      yForPct,
      consistencyLine,
      consistencyArea,
      moodLine,
      wajibLine,
      scheduleLine,
      xLabels,
    };
  }, [data?.daily_series]);

  // Heatmap week columns & month labels
  const heatmapGrid = useMemo(() => {
    const days = data?.heatmap.days || [];
    const weeksMap = new Map<number, AnalyticsHeatmapDay[]>();
    days.forEach((d, idx) => {
      const weekCol = Math.floor(idx / 7);
      const list = weeksMap.get(weekCol) || [];
      list.push(d);
      weeksMap.set(weekCol, list);
    });
    const columns = Array.from(weeksMap.entries()).map(([colIdx, colDays]) => {
      const firstDay = colDays[0];
      const prevColFirst = colIdx > 0 ? weeksMap.get(colIdx - 1)?.[0] : undefined;
      const monthCurr = firstDay ? firstDay.date.slice(0, 7) : '';
      const monthPrev = prevColFirst ? prevColFirst.date.slice(0, 7) : '';
      const monthLabel =
        firstDay && monthCurr !== monthPrev
          ? MONTH_SHORT_ID[Math.max(0, Math.min(11, parseInt(firstDay.date.slice(5, 7), 10) - 1))]
          : '';
      return { colIdx, monthLabel, days: colDays };
    });
    return columns;
  }, [data?.heatmap.days]);

  const series = data?.daily_series || [];
  const inspectedPoint = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : series[series.length - 1] || null;

  const summary = data?.summary;
  const maxMoodDist = Math.max(1, ...(data?.correlations.mood_distribution.map((m) => m.count) || [1]));
  const maxWeekdayScore = Math.max(1, ...(data?.correlations.weekday_profile.map((w) => w.avg_consistency) || [1]));
  const maxTriggerCount = Math.max(1, ...(data?.pmo_patterns.top_triggers.map((t) => t.count) || [1]));

  return (
    <div id="view-analytics" className="app-view">
      <div className="page-container analytics-page-container">
        <div className="page-header analytics-page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">📊</span>
              <div>
                <h1 className="page-title">Analitik &amp; Korelasi Lintas Modul</h1>
                <p className="page-subtitle">
                  Mengubah catatan harian, ibadah, jadwal, target karier, dan pemulihan PMO menjadi pola yang terbaca
                  {summary?.first_tracked_date
                    ? ` • Terpantau sejak ${formatDateDisplay(summary.first_tracked_date)} (${summary.active_days}/${summary.tracked_days} hari aktif)`
                    : ''}
                </p>
              </div>
            </div>
          </div>

          <div className="page-header-actions analytics-header-actions">
            <div className="analytics-range-pills" role="group" aria-label="Pilih rentang waktu">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={`analytics-range-btn ${range === opt.key ? 'active' : ''}`}
                  onClick={() => setRange(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void loadAnalytics(range)}
              disabled={loading}
              title="Muat ulang data analitik"
            >
              ↻ Segarkan
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void handleCopyReport()}
              disabled={!data}
              title="Salin ringkasan analitik"
            >
              📋 Salin Laporan
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="analytics-loading-card">Memproses data korelasi lintas modul dari SQLite...</div>
        ) : errorMsg && !data ? (
          <div className="analytics-error-card">
            <p>Gagal memuat data analitik: {errorMsg}</p>
            <button type="button" className="btn-primary" onClick={() => void loadAnalytics(range)}>
              Coba Lagi
            </button>
          </div>
        ) : data && summary ? (
          <>
            {/* 1. Top KPI Strip */}
            <div className="analytics-kpi-grid">
              <div className="analytics-kpi-card">
                <div className="analytics-kpi-label">Skor Konsistensi</div>
                <div className="analytics-kpi-value">{summary.avg_consistency}%</div>
                <div className="analytics-kpi-bar">
                  <div className="analytics-kpi-bar-fill is-blue" style={{ width: `${summary.avg_consistency}%` }} />
                </div>
                <div className="analytics-kpi-meta">
                  {summary.active_days} dari {summary.tracked_days} hari aktif
                </div>
              </div>

              <div className="analytics-kpi-card">
                <div className="analytics-kpi-label">Rata-rata Mood</div>
                <div className="analytics-kpi-value">
                  {summary.avg_mood !== null ? (
                    <>
                      {summary.avg_mood.toFixed(2)}
                      <span className="analytics-kpi-unit">/5</span>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
                <div className="analytics-kpi-stars" aria-hidden="true">
                  {'★'.repeat(Math.round(summary.avg_mood || 0))}
                  <span className="is-empty">{'☆'.repeat(5 - Math.round(summary.avg_mood || 0))}</span>
                </div>
                <div className="analytics-kpi-meta">Dari {summary.mood_days} hari berating mood</div>
              </div>

              <div className="analytics-kpi-card">
                <div className="analytics-kpi-label">Ibadah Wajib &amp; Sunnah</div>
                <div className="analytics-kpi-value">{summary.wajib_completion_pct}%</div>
                <div className="analytics-kpi-bar">
                  <div className="analytics-kpi-bar-fill is-green" style={{ width: `${summary.wajib_completion_pct}%` }} />
                </div>
                <div className="analytics-kpi-meta">
                  ✨ {summary.total_sunnah} sholat sunnah • {summary.ibadah_days} hari tercatat
                </div>
              </div>

              <div className="analytics-kpi-card">
                <div className="analytics-kpi-label">Jadwal &amp; Karier</div>
                <div className="analytics-kpi-value">
                  {summary.schedule_completion_pct}%
                  <span className="analytics-kpi-unit"> • {summary.career_completion_pct}%</span>
                </div>
                <div className="analytics-kpi-dual-bar">
                  <div className="analytics-kpi-bar">
                    <div className="analytics-kpi-bar-fill is-violet" style={{ width: `${summary.schedule_completion_pct}%` }} />
                  </div>
                  <div className="analytics-kpi-bar">
                    <div className="analytics-kpi-bar-fill is-cyan" style={{ width: `${summary.career_completion_pct}%` }} />
                  </div>
                </div>
                <div className="analytics-kpi-meta">Blok Jadwal (ungu) vs Target Karier (biru muda)</div>
              </div>

              <div className="analytics-kpi-card">
                <div className="analytics-kpi-label">Pemulihan PMO &amp; Jurnal</div>
                <div className="analytics-kpi-value">{formatDurationCompact(summary.current_pmo_streak_hours)}</div>
                <div className="analytics-kpi-meta" style={{ marginTop: 4 }}>
                  Rekor terbaik: <strong>{summary.longest_pmo_streak_days} hari</strong>
                </div>
                <div className="analytics-kpi-meta">
                  ✍️ {summary.journal_count} jurnal • {summary.total_words.toLocaleString('id-ID')} kata
                </div>
              </div>
            </div>

            {/* 2. Automated Cross-Module Insight Cards */}
            <section className="analytics-section">
              <div className="analytics-section-head">
                <div>
                  <h2 className="analytics-section-title">🧠 Temuan Pola &amp; Korelasi Otomatis</h2>
                  <p className="analytics-section-sub">
                    Dihitung langsung dari catatan aktual lintas modul pada periode terpilih
                  </p>
                </div>
              </div>
              <div className="analytics-insights-grid">
                {data.insights.map((ins, idx) => (
                  <div key={idx} className={`analytics-insight-card tone-${ins.tone}`}>
                    <div className="analytics-insight-icon">{ins.icon}</div>
                    <div className="analytics-insight-body">
                      <div className="analytics-insight-title">{ins.title}</div>
                      <p className="analytics-insight-text">{ins.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {Array.isArray(data.compass_insights) && data.compass_insights.length > 0 && (
              <section className="analytics-section">
                <div className="analytics-section-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h2 className="analytics-section-title">🧭 Pembacaan Berbasis Kompas Diri</h2>
                    <p className="analytics-section-sub">
                      Menghubungkan data aktualmu dengan pola Generator 5/1, Double 7, BaZi Elemen Kayu &amp; Open Solar Plexus
                    </p>
                  </div>
                  <button type="button" className="btn-subtle-pill" onClick={() => switchView('compass')}>
                    Buka Kompas Diri →
                  </button>
                </div>
                <div className="analytics-insights-grid">
                  {data.compass_insights.map((ins, idx) => (
                    <div key={`comp-${idx}`} className={`analytics-insight-card tone-${ins.tone}`}>
                      <div className="analytics-insight-icon">{ins.icon}</div>
                      <div className="analytics-insight-body">
                        <div className="analytics-insight-title">{ins.title}</div>
                        <p className="analytics-insight-text">{ins.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Interactive Multi-Metric Trend SVG Chart */}
            <section className="analytics-card">
              <div className="analytics-card-head">
                <div>
                  <h2 className="analytics-card-title">📈 Tren Harian Lintas Kebiasaan</h2>
                  <p className="analytics-card-sub">
                    Arahkan kursor untuk melihat rincian tanggal, klik titik untuk membuka Jurnal hari tersebut
                  </p>
                </div>
                <div className="analytics-legend-toggles">
                  {(Object.keys(SERIES_META) as SeriesKey[]).map((key) => {
                    const meta = SERIES_META[key];
                    const active = activeMetrics[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`analytics-series-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleMetric(key)}
                      >
                        <span className="series-dot" style={{ background: meta.color }} />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="analytics-chart-wrap">
                <svg
                  viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                  className="analytics-trend-svg"
                  role="img"
                  aria-label="Grafik tren harian konsistensi, mood, sholat wajib, dan jadwal"
                >
                  <defs>
                    <linearGradient id="consistencyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.26" />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Grid Lines */}
                  {[0, 25, 50, 75, 100].map((pct) => {
                    const y = chartGeom.yForPct(pct);
                    return (
                      <g key={pct}>
                        <line
                          x1={chartGeom.padL}
                          y1={y}
                          x2={chartGeom.width - chartGeom.padR}
                          y2={y}
                          className="analytics-grid-line"
                        />
                        <text x={chartGeom.padL - 8} y={y + 3.5} textAnchor="end" className="analytics-axis-label">
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {/* X-axis Labels */}
                  {chartGeom.xLabels.map((lbl) => (
                    <text
                      key={lbl.idx}
                      x={lbl.x}
                      y={chartGeom.height - 8}
                      textAnchor="middle"
                      className="analytics-axis-label"
                    >
                      {lbl.label}
                    </text>
                  ))}

                  {/* Hover Guide Line */}
                  {hoverIdx !== null && series[hoverIdx] && (
                    <line
                      x1={chartGeom.xFor(hoverIdx)}
                      y1={chartGeom.padT}
                      x2={chartGeom.xFor(hoverIdx)}
                      y2={chartGeom.padT + chartGeom.plotH}
                      className="analytics-hover-guide"
                    />
                  )}

                  {/* Active Hover Halo */}
                  {hoverIdx !== null && activeMetrics.consistency && chartGeom.consistencyLine.dots[hoverIdx] && (
                    <circle
                      cx={chartGeom.consistencyLine.dots[hoverIdx].x}
                      cy={chartGeom.consistencyLine.dots[hoverIdx].y}
                      r={9}
                      fill="rgba(59, 130, 246, 0.18)"
                    />
                  )}

                  {/* Series 1: Consistency */}
                  {activeMetrics.consistency && (
                    <g>
                      {chartGeom.consistencyArea && (
                        <path d={chartGeom.consistencyArea} fill="url(#consistencyAreaGrad)" />
                      )}
                      {chartGeom.consistencyLine.segments.map((d, i) => (
                        <path key={i} d={d} fill="none" stroke={SERIES_META.consistency.color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                      ))}
                      {series.length <= 35 &&
                        chartGeom.consistencyLine.dots.map((pt) => (
                          <circle
                            key={pt.idx}
                            cx={pt.x}
                            cy={pt.y}
                            r={hoverIdx === pt.idx ? 5 : 3}
                            fill={SERIES_META.consistency.color}
                            className="analytics-chart-dot"
                          />
                        ))}
                    </g>
                  )}

                  {/* Series 2: Schedule */}
                  {activeMetrics.schedule && (
                    <g>
                      {chartGeom.scheduleLine.segments.map((d, i) => (
                        <path
                          key={i}
                          d={d}
                          fill="none"
                          stroke={SERIES_META.schedule.color}
                          strokeWidth="2"
                          strokeDasharray="5 3"
                          strokeLinecap="round"
                        />
                      ))}
                      {series.length <= 35 &&
                        chartGeom.scheduleLine.dots.map((pt) => (
                          <circle
                            key={pt.idx}
                            cx={pt.x}
                            cy={pt.y}
                            r={hoverIdx === pt.idx ? 4.5 : 2.6}
                            fill={SERIES_META.schedule.color}
                          />
                        ))}
                    </g>
                  )}

                  {/* Series 3: Wajib */}
                  {activeMetrics.wajib && (
                    <g>
                      {chartGeom.wajibLine.segments.map((d, i) => (
                        <path key={i} d={d} fill="none" stroke={SERIES_META.wajib.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      ))}
                      {series.length <= 35 &&
                        chartGeom.wajibLine.dots.map((pt) => (
                          <circle
                            key={pt.idx}
                            cx={pt.x}
                            cy={pt.y}
                            r={hoverIdx === pt.idx ? 4.5 : 2.8}
                            fill={SERIES_META.wajib.color}
                          />
                        ))}
                    </g>
                  )}

                  {/* Series 4: Mood */}
                  {activeMetrics.mood && (
                    <g>
                      {chartGeom.moodLine.segments.map((d, i) => (
                        <path key={i} d={d} fill="none" stroke={SERIES_META.mood.color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                      ))}
                      {chartGeom.moodLine.dots.map((pt) => (
                        <circle
                          key={pt.idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={hoverIdx === pt.idx ? 5.2 : 3.2}
                          fill={SERIES_META.mood.color}
                          stroke="var(--bg-surface)"
                          strokeWidth="1.2"
                        />
                      ))}
                    </g>
                  )}

                  {/* PMO Relapse Diamond Markers */}
                  {series.map((pt, idx) =>
                    pt.pmo_relapses > 0 ? (
                      <polygon
                        key={`rel_${pt.date}`}
                        points={`${chartGeom.xFor(idx)},${chartGeom.padT + chartGeom.plotH - 9} ${chartGeom.xFor(idx) + 4.5},${chartGeom.padT + chartGeom.plotH - 4.5} ${chartGeom.xFor(idx)},${chartGeom.padT + chartGeom.plotH} ${chartGeom.xFor(idx) - 4.5},${chartGeom.padT + chartGeom.plotH - 4.5}`}
                        fill="#ef4444"
                        stroke="var(--bg-surface)"
                        strokeWidth="1"
                      />
                    ) : null,
                  )}

                  {/* Interactive Hover Columns */}
                  {series.map((pt, idx) => {
                    const colW = series.length > 1 ? chartGeom.plotW / (series.length - 1) : chartGeom.plotW;
                    const xCenter = chartGeom.xFor(idx);
                    return (
                      <rect
                        key={`hit_${pt.date}`}
                        x={Math.max(chartGeom.padL, xCenter - colW / 2)}
                        y={chartGeom.padT}
                        width={colW}
                        height={chartGeom.plotH}
                        fill="transparent"
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setHoverIdx(idx)}
                        onClick={() => switchView('journal', { date: pt.date })}
                      />
                    );
                  })}
                </svg>
              </div>

              {inspectedPoint && (
                <div className="analytics-inspector-bar">
                  <div className="analytics-inspector-date">
                    <strong>{formatLongDateDisplay(inspectedPoint.date)}</strong>
                    {inspectedPoint.pmo_relapses > 0 && (
                      <span className="analytics-relapse-badge">⚠️ {inspectedPoint.pmo_relapses}x Relapse</span>
                    )}
                  </div>
                  <div className="analytics-inspector-metrics">
                    <span>Skor Disiplin: <strong>{inspectedPoint.consistency_score}%</strong></span>
                    <span>•</span>
                    <span>Mood: <strong>{inspectedPoint.mood > 0 ? `${inspectedPoint.mood}/5 ★` : '—'}</strong></span>
                    <span>•</span>
                    <span>Ibadah: <strong>{inspectedPoint.wajib_done}/5 Wajib</strong> ({inspectedPoint.sunnah_done} Sunnah)</span>
                    <span>•</span>
                    <span>Jadwal: <strong>{inspectedPoint.schedule_pct}%</strong></span>
                    <span>•</span>
                    <span>Karier: <strong>{inspectedPoint.career_pct}%</strong></span>
                    <button
                      type="button"
                      className="analytics-jump-btn"
                      onClick={() => switchView('journal', { date: inspectedPoint.date })}
                    >
                      Buka Jurnal →
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 4. Contribution Consistency Heatmap */}
            <section className="analytics-card">
              <div className="analytics-card-head">
                <div className="analytics-card-head-main">
                  <h2 className="analytics-card-title">
                    🗓️ Peta Konsistensi ({data.heatmap.weeks} Minggu Terakhir)
                  </h2>
                  <p className="analytics-card-sub">
                    Gabungan skor ibadah wajib, jurnal harian, jadwal terlaksana, dan target karier per hari
                  </p>
                </div>
                <div className="analytics-heatmap-legend">
                  <span>Rendah</span>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <span key={lvl} className={`heat-cell heat-lvl-${lvl}`} />
                  ))}
                  <span>Tinggi</span>
                  <span className="analytics-legend-sep">•</span>
                  <span className="heat-cell heat-lvl-2 has-relapse" />
                  <span>Relapse</span>
                </div>
              </div>

              <div className="analytics-heatmap-scroll" ref={heatmapScrollRef}>
                <div className="analytics-heatmap-board">
                  <div className="analytics-heatmap-days-col">
                    <div className="analytics-heatmap-month-spacer" />
                    {HEATMAP_DAY_LABELS.map((lbl, i) => (
                      <span key={i} className="analytics-heatmap-day-lbl">
                        {lbl}
                      </span>
                    ))}
                  </div>
                  <div className="analytics-heatmap-weeks">
                    {heatmapGrid.map((col) => (
                      <div key={col.colIdx} className="analytics-heatmap-col">
                        <span className="analytics-heatmap-month-lbl">{col.monthLabel}</span>
                        <div className="analytics-heatmap-col-cells">
                          {col.days.map((d) => (
                            <button
                              key={d.date}
                              type="button"
                              className={`heat-cell heat-lvl-${d.level} ${d.pmo_relapses > 0 ? 'has-relapse' : ''} ${
                                hoverHeatDay?.date === d.date ? 'is-focused' : ''
                              }`}
                              title={`${formatDateDisplay(d.date)} • Skor ${d.score}%`}
                              aria-label={`${formatDateDisplay(d.date)}, skor konsistensi ${d.score}%`}
                              onMouseEnter={() => setHoverHeatDay(d)}
                              onFocus={() => setHoverHeatDay(d)}
                              onClick={() => switchView('journal', { date: d.date })}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {hoverHeatDay && (
                <div className="analytics-inspector-bar">
                  <div className="analytics-inspector-date">
                    <strong>{formatFriendlyDate(hoverHeatDay.date)}</strong>
                    {hoverHeatDay.pmo_relapses > 0 && (
                      <span className="analytics-relapse-badge">⚠️ {hoverHeatDay.pmo_relapses}x Relapse</span>
                    )}
                  </div>
                  <div className="analytics-inspector-metrics">
                    <span>Skor: <strong>{hoverHeatDay.score}%</strong></span>
                    <span>•</span>
                    <span>Jurnal: <strong>{hoverHeatDay.has_journal ? '✓ Ada' : 'Tidak'}</strong></span>
                    <span>•</span>
                    <span>Mood: <strong>{hoverHeatDay.mood > 0 ? `${hoverHeatDay.mood}/5` : '—'}</strong></span>
                    <span>•</span>
                    <span>Sholat: <strong>{hoverHeatDay.wajib_done}/5</strong> ({hoverHeatDay.sunnah_done} sunnah)</span>
                    <span>•</span>
                    <span>Jadwal: <strong>{hoverHeatDay.schedule_done}/{hoverHeatDay.schedule_total}</strong></span>
                    <span>•</span>
                    <span>Karier: <strong>{hoverHeatDay.career_done}/{hoverHeatDay.career_total}</strong></span>
                  </div>
                </div>
              )}
            </section>

            {/* 5. Deep Correlations Balanced 2-Column Stack */}
            <div className="analytics-masonry-cols">
              {/* Left Column Stack */}
              <div className="analytics-col-stack">
                {/* Panel A: Habit Impact Comparisons */}
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div className="analytics-card-head-main">
                      <h2 className="analytics-card-title">🔗 Korelasi Kebiasaan vs Mood &amp; Ibadah</h2>
                      <p className="analytics-card-sub">
                        Perbandingan rata-rata hasil pada hari kebiasaan tercapai vs terlewat
                      </p>
                    </div>
                  </div>
                  <div className="analytics-impacts-list">
                    {data.correlations.habit_impacts.map((comp) => {
                      const maxVal = comp.unit === '%' ? 100 : 5;
                      const pctA = comp.group_a.avg !== null ? Math.min(100, Math.round((comp.group_a.avg / maxVal) * 100)) : 0;
                      const pctB = comp.group_b.avg !== null ? Math.min(100, Math.round((comp.group_b.avg / maxVal) * 100)) : 0;
                      const diffPositive = comp.diff !== null && comp.diff > 0;
                      const diffNegative = comp.diff !== null && comp.diff < 0;

                      return (
                        <div key={comp.id} className="analytics-impact-item">
                          <div className="analytics-impact-top">
                            <div>
                              <div className="analytics-impact-title">{comp.title}</div>
                              <div className="analytics-impact-sub">{comp.subtitle}</div>
                            </div>
                            <div className="analytics-impact-badges">
                              {comp.pearson_r !== null && (
                                <span className="analytics-r-badge" title="Koefisien korelasi linear Pearson (-1 s.d +1)">
                                  r = {comp.pearson_r > 0 ? `+${comp.pearson_r.toFixed(2)}` : comp.pearson_r.toFixed(2)}
                                </span>
                              )}
                              {comp.diff !== null && (
                                <span
                                  className={`analytics-diff-badge ${
                                    diffPositive ? 'is-pos' : diffNegative ? 'is-neg' : 'is-neutral'
                                  }`}
                                >
                                  {diffPositive ? `+${comp.diff.toFixed(2)}` : comp.diff.toFixed(2)} {comp.unit}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="analytics-compare-bars">
                            <div className="analytics-compare-row">
                              <span className="compare-label">
                                {comp.group_a.label} <small>({comp.group_a.count}h)</small>
                              </span>
                              <div className="compare-track">
                                <div className="compare-fill is-primary" style={{ width: `${pctA}%` }} />
                              </div>
                              <span className="compare-val">
                                {comp.group_a.avg !== null ? `${comp.group_a.avg}${comp.unit}` : '—'}
                              </span>
                            </div>
                            <div className="analytics-compare-row">
                              <span className="compare-label">
                                {comp.group_b.label} <small>({comp.group_b.count}h)</small>
                              </span>
                              <div className="compare-track">
                                <div className="compare-fill is-secondary" style={{ width: `${pctB}%` }} />
                              </div>
                              <span className="compare-val">
                                {comp.group_b.avg !== null ? `${comp.group_b.avg}${comp.unit}` : '0 hari'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Panel D: Top Tags & 4 Pillars Snapshot */}
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div className="analytics-card-head-main">
                      <h2 className="analytics-card-title">🏷️ Tag Jurnal &amp; Ringkasan Pilar Lainnya</h2>
                      <p className="analytics-card-sub">
                        Topik paling sering ditulis beserta rata-rata mood &amp; status modul pendukung
                      </p>
                    </div>
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Top Tag Jurnal vs Rata-rata Mood</div>
                    {data.correlations.top_tags.length === 0 ? (
                      <div className="analytics-muted-note">Belum ada tag di catatan jurnal pada rentang ini.</div>
                    ) : (
                      <div className="analytics-tag-cloud">
                        {data.correlations.top_tags.map((t) => (
                          <div key={t.tag} className="analytics-tag-pill">
                            <span className="tag-name">#{t.tag}</span>
                            <span className="tag-count">{t.count}x</span>
                            {t.avg_mood !== null && <span className="tag-mood">★ {t.avg_mood.toFixed(1)}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Snapshot Lintas Modul</div>
                    <div className="analytics-pillars-grid">
                      <button type="button" className="analytics-pillar-tile" onClick={() => switchView('bank')}>
                        <div className="pillar-head">
                          <span className="pillar-title-label">✅ Tugas</span>
                          <strong>
                            {data.pillars_snapshot.tasks.done}/{data.pillars_snapshot.tasks.total}
                          </strong>
                        </div>
                        <div className="pillar-sub">
                          {data.pillars_snapshot.tasks.active} aktif • {data.pillars_snapshot.tasks.daily_done ?? 0}/
                          {data.pillars_snapshot.tasks.daily_total ?? 0} daily •{' '}
                          {data.pillars_snapshot.tasks.weekly_done ?? 0}/{data.pillars_snapshot.tasks.weekly_total ?? 0} weekly
                        </div>
                      </button>

                      <button type="button" className="analytics-pillar-tile" onClick={() => switchView('health')}>
                        <div className="pillar-head">
                          <span className="pillar-title-label">💪 Kesehatan</span>
                          <strong>
                            {data.pillars_snapshot.health.items_done}/{data.pillars_snapshot.health.items_total}
                          </strong>
                        </div>
                        <div className="pillar-sub">
                          BB {data.pillars_snapshot.health.current_weight} kg → {data.pillars_snapshot.health.target_weight} kg
                        </div>
                      </button>

                      <button type="button" className="analytics-pillar-tile" onClick={() => switchView('comics')}>
                        <div className="pillar-head">
                          <span className="pillar-title-label">📚 Komik</span>
                          <strong>{data.pillars_snapshot.comics.total} judul</strong>
                        </div>
                        <div className="pillar-sub">
                          {data.pillars_snapshot.comics.reading} dibaca • {data.pillars_snapshot.comics.total_chapters.toLocaleString('id-ID')} ch
                        </div>
                      </button>

                      <button type="button" className="analytics-pillar-tile" onClick={() => switchView('wishlist')}>
                        <div className="pillar-head">
                          <span className="pillar-title-label">🎯 Wishlist</span>
                          <strong>
                            {data.pillars_snapshot.wishlist.acquired}/{data.pillars_snapshot.wishlist.total}
                          </strong>
                        </div>
                        <div className="pillar-sub">{data.pillars_snapshot.wishlist.pending} target menanti</div>
                      </button>
                    </div>
                  </div>
                </section>
              </div>

              {/* Right Column Stack */}
              <div className="analytics-col-stack">
                {/* Panel B: Weekday Rhythm */}
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div className="analytics-card-head-main">
                      <h2 className="analytics-card-title">📆 Ritme Konsistensi &amp; Mood Per Hari</h2>
                      <p className="analytics-card-sub">
                        Mendeteksi hari paling produktif dan hari paling rawan drop dalam seminggu
                      </p>
                    </div>
                  </div>

                  <div className="analytics-weekday-bars">
                    {data.correlations.weekday_profile.map((w) => {
                      const isBest = w.avg_consistency > 0 && w.avg_consistency === maxWeekdayScore;
                      return (
                        <div key={w.weekday_idx} className={`analytics-wd-col ${isBest ? 'is-best' : ''}`}>
                          <div className="wd-score-lbl">{w.avg_consistency}%</div>
                          <div className="wd-bar-track">
                            <div className="wd-bar-fill" style={{ height: `${Math.max(4, w.avg_consistency)}%` }} />
                          </div>
                          <div className="wd-name">{w.short}</div>
                          <div className="wd-mood-pill" title={`Rata-rata mood hari ${w.name}`}>
                            {w.avg_mood !== null ? `★ ${w.avg_mood.toFixed(1)}` : '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Distribusi Suasana Hati ({summary.mood_days} hari)</div>
                    <div className="analytics-mood-dist">
                      {data.correlations.mood_distribution.map((m) => (
                        <div key={m.rating} className="mood-dist-row">
                          <span className="mood-dist-star">{m.rating} ★</span>
                          <div className="mood-dist-track">
                            <div
                              className="mood-dist-fill"
                              style={{ width: `${Math.round((m.count / maxMoodDist) * 100)}%` }}
                            />
                          </div>
                          <span className="mood-dist-count">{m.count}h</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Panel C: PMO Risk Window & Trigger Radar */}
                <section className="analytics-card">
                  <div className="analytics-card-head">
                    <div className="analytics-card-head-main">
                      <h2 className="analytics-card-title">🛡️ Radar Jam Rawan &amp; Pemicu PMO</h2>
                      <p className="analytics-card-sub">
                        Pemetaan waktu &amp; kondisi pemicu dari {data.pmo_patterns.total_relapses} riwayat catatan
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-subtle-pill analytics-head-action"
                      onClick={() => switchView('health', { tab: 'pmo' })}
                    >
                      Tracker PMO →
                    </button>
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Distribusi Jam Kejadian (WIB)</div>
                    <div className="analytics-window-list">
                      {data.pmo_patterns.time_windows.map((tw) => {
                        const isPeak = data.pmo_patterns.peak_window?.key === tw.key && tw.count > 0;
                        return (
                          <div key={tw.key} className={`analytics-window-row ${isPeak ? 'is-peak' : ''}`}>
                            <span className="window-lbl">{tw.label}</span>
                            <div className="window-track">
                              <div className="window-fill" style={{ width: `${tw.pct}%` }} />
                            </div>
                            <span className="window-stat">
                              {tw.count}x ({tw.pct}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Pemicu Terbanyak</div>
                    {data.pmo_patterns.top_triggers.length === 0 ? (
                      <div className="analytics-muted-note">Belum ada pemicu tercatat.</div>
                    ) : (
                      <div className="analytics-rank-list">
                        {data.pmo_patterns.top_triggers.map((t) => (
                          <div key={t.label} className="analytics-rank-item">
                            <div className="rank-row-head">
                              <span className="rank-label" title={t.label}>{t.label}</span>
                              <span className="rank-count">{t.count}x</span>
                            </div>
                            <div className="rank-track">
                              <div className="rank-fill" style={{ width: `${Math.round((t.count / maxTriggerCount) * 100)}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="analytics-subblock">
                    <div className="analytics-subblock-title">Emosi / Kondisi Sebelumnya</div>
                    {data.pmo_patterns.top_moods_before.length === 0 ? (
                      <div className="analytics-muted-note">Belum ada data emosi tercatat.</div>
                    ) : (
                      <div className="analytics-mood-before-list">
                        {data.pmo_patterns.top_moods_before.map((m) => (
                          <div key={m.label} className="analytics-mood-before-row">
                            <span className="mood-before-text">{m.label}</span>
                            <span className="mood-before-count">×{m.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
