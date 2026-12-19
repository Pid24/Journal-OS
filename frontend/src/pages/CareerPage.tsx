import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import {
  getCareerDailyStats,
  getCareerDailyStreakAndWeek,
  getCareerPathConnections,
  getMuaraId,
} from '../utils/careerHelpers';
import { formatDateDisplay, formatFriendlyDate, getTodayDate } from '../utils/date';

interface SvgLineData {
  paths: Array<{ cls: string; d: string; key: string }>;
  dots: Array<{ cls: string; cx: number; cy: number; key: string }>;
  width: number;
  height: number;
}

export const CareerPage: React.FC = () => {
  const {
    careerRoadmap,
    careerNotesDirtyRef,
    saveCareerRoadmapData,
    toggleCareerDailyTarget,
    deleteCareerDailyTarget,
    deleteCareerBranch,
    selectCareerBranch,
    setModal,
  } = useApp();

  const [selectedNode, setSelectedNode] = useState<string>('fase1');
  const [notesDraft, setNotesDraft] = useState('');
  const [svgLines, setSvgLines] = useState<SvgLineData>({ paths: [], dots: [], width: 0, height: 0 });

  const boardRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const notesTimerRef = useRef<number | null>(null);
  const careerRoadmapRef = useRef(careerRoadmap);
  const latestNotesRef = useRef('');

  useEffect(() => {
    careerRoadmapRef.current = careerRoadmap;
  }, [careerRoadmap]);

  // Keep notes draft synchronized cleanly unless dirty
  useEffect(() => {
    if (careerRoadmap && !careerNotesDirtyRef.current) {
      const nextNotes = careerRoadmap.notes || '';
      latestNotesRef.current = nextNotes;
      setNotesDraft(nextNotes);
    }
  }, [careerNotesDirtyRef, careerRoadmap]);

  useEffect(() => {
    return () => {
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
        const latestRoadmap = careerRoadmapRef.current;
        if (latestRoadmap && careerNotesDirtyRef.current) {
          void saveCareerRoadmapData({ ...latestRoadmap, notes: latestNotesRef.current });
        }
      }
    };
  }, [careerNotesDirtyRef, saveCareerRoadmapData]);

  // Reset invalid selected node if branch deleted
  useEffect(() => {
    if (!careerRoadmap) return;
    const validIds = new Set([
      'fase1',
      'visi',
      ...(careerRoadmap.branches || []).map((b) => b.id),
      ...((careerRoadmap.phase3 && careerRoadmap.phase3.paths) || []).map((p) => getMuaraId(p)),
    ]);
    if (!validIds.has(selectedNode)) setSelectedNode('fase1');
  }, [careerRoadmap, selectedNode]);

  const computeSvgLines = useCallback(() => {
    const board = boardRef.current;
    if (!board || !careerRoadmap) return;
    const boardRect = board.getBoundingClientRect();
    if (boardRect.width === 0 || boardRect.height === 0) return;

    const { edges } = getCareerPathConnections(careerRoadmap, selectedNode);
    const paths: SvgLineData['paths'] = [];
    const dots: SvgLineData['dots'] = [];

    edges.forEach((edge, idx) => {
      const fromEl = nodeRefs.current[edge.from];
      const toEl = nodeRefs.current[edge.to];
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
        edge.isSecondary ? 'is-secondary' : '',
      ]
        .filter(Boolean)
        .join(' ');

      paths.push({
        key: `p-${edge.from}-${edge.to}-${idx}`,
        cls,
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      });

      const dotCls = [
        'mm-port-dot',
        edge.isActive ? 'is-active' : !edge.isSecondary && edge.isInspected ? 'is-inspected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      dots.push({ key: `d-${edge.from}-${edge.to}-${idx}`, cls: dotCls, cx: x2, cy: y2 });
    });

    setSvgLines({ paths, dots, width: boardRect.width, height: boardRect.height });
  }, [careerRoadmap, selectedNode]);

  useLayoutEffect(() => {
    const raf = window.requestAnimationFrame(computeSvgLines);
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(raf);
    }
    const ro = new ResizeObserver(() => {
      window.requestAnimationFrame(computeSvgLines);
    });
    ro.observe(board);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [computeSvgLines]);

  const handleNotesChange = (val: string) => {
    latestNotesRef.current = val;
    setNotesDraft(val);
    careerNotesDirtyRef.current = true;
    if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
    notesTimerRef.current = window.setTimeout(() => {
      notesTimerRef.current = null;
      const latestRoadmap = careerRoadmapRef.current;
      if (!latestRoadmap) return;
      void saveCareerRoadmapData({ ...latestRoadmap, notes: val });
    }, 500);
  };

  if (!careerRoadmap) {
    return (
      <div id="view-career" className="app-view">
        <div className="page-container career-page-container">
          <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>Memuat Mind Map Karier...</div>
        </div>
      </div>
    );
  }

  const branches = careerRoadmap.branches || [];
  const phase1 = careerRoadmap.phase1 || { daily_targets: [] };
  const p3 = careerRoadmap.phase3 || { paths: [] };
  const p3Paths = p3.paths || [];
  const vision = careerRoadmap.vision_3_5 || [];
  const today = getTodayDate();

  const { targets, doneSet, doneCount, totalCount, pct } = getCareerDailyStats(careerRoadmap, today);
  const { streak, week } = getCareerDailyStreakAndWeek(careerRoadmap, today);
  const { activeTargetMuaras } = getCareerPathConnections(careerRoadmap, selectedNode);
  const activeBrId = careerRoadmap.active_branch || 'fase1';
  const activeBr = branches.find((b) => b.id === activeBrId);

  const inspectedBranch = branches.find((b) => b.id === selectedNode);
  const inspectedMuara = p3Paths.find((p) => getMuaraId(p) === selectedNode);

  return (
    <div id="view-career" className="app-view">
      <div className="page-container career-page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🧭</span>
              <div>
                <h1 className="page-title">Mind Map &amp; Roadmap Karier</h1>
                <p className="page-subtitle">
                  Klik node di peta menyamping untuk melihat detail rencana, checklist, serta perbandingan Pros &amp; Cons tiap cabang
                </p>
              </div>
            </div>
          </div>
          <div className="page-header-actions" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="career-eval-pill">⏱️ Evaluasi Pivot: {careerRoadmap.eval_deadline || 'Mei 2027'}</span>
            <span className="career-active-pill">
              {activeBr ? `${activeBr.icon || '🔀'} Jalur Aktif: ${activeBr.title}` : '🔥 Aktif: Fase 1 (Target Harian)'}
            </span>
          </div>
        </div>

        <div className="career-roadmap-root">
          <div className="career-mindmap-wrap">
            <div className="career-mindmap-hint-bar">
              <span>🖱️ Klik node mana saja untuk melihat &amp; mengedit detailnya di panel bawah</span>
              <div className="mm-legend">
                <span className="mm-legend-item">
                  <span className="mm-legend-line active" /> Jalur Aktif
                </span>
                <span className="mm-legend-item">
                  <span className="mm-legend-line dashed" /> Jalur Pivot / Jembatan
                </span>
                <span className="mm-legend-item">
                  <span className="mm-legend-line" /> Opsi Jalur
                </span>
              </div>
            </div>

            <div ref={boardRef} id="career-mindmap-board" className="career-mindmap-board">
              <svg
                id="career-mindmap-svg"
                className="career-mindmap-svg"
                aria-hidden="true"
                viewBox={`0 0 ${Math.max(1, svgLines.width)} ${Math.max(1, svgLines.height)}`}
                width={svgLines.width || undefined}
                height={svgLines.height || undefined}
              >
                {svgLines.paths.map((p) => (
                  <path key={p.key} className={p.cls} d={p.d} />
                ))}
                {svgLines.dots.map((d) => (
                  <circle key={d.key} className={d.cls} cx={d.cx} cy={d.cy} r={3.5} />
                ))}
              </svg>

              <div className="mindmap-columns">
                {/* Col 1: Fase 1 */}
                <div className="mm-col">
                  <div className="mm-col-label">1. Posisi Sekarang</div>
                  <button
                    ref={(el) => {
                      nodeRefs.current.fase1 = el;
                    }}
                    type="button"
                    className={`mm-node ${selectedNode === 'fase1' ? 'is-inspected' : ''} ${activeBrId === 'fase1' ? 'is-active-path' : ''}`}
                    onClick={() => setSelectedNode('fase1')}
                  >
                    <div className="mm-node-head">
                      <div className="mm-node-title-row">
                        <span className="mm-node-icon">🔥</span>
                        <span className="mm-node-title">{phase1.title || 'Fase 1: Fondasi & Target Harian'}</span>
                      </div>
                    </div>
                    <div className="mm-node-sub">
                      {totalCount > 0 ? `${totalCount} target harian • reset otomatis tiap hari` : 'Atur target harian pertamamu'}
                    </div>
                    <div className="mm-node-pills">
                      <span className="mm-pill mm-pill-period">{phase1.period || '0–6 Bln'}</span>
                      <span className="mm-pill mm-pill-pivot" title="Hari berturut-turut target harian terisi">
                        🔥 Streak {streak} Hr
                      </span>
                    </div>
                    <div className="mm-node-progress">
                      <div className="mm-progress-bar">
                        <div className="mm-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="mm-progress-text">
                        {doneCount}/{totalCount} Hari Ini
                      </span>
                    </div>
                  </button>
                </div>

                {/* Col 2: Branches */}
                <div className="mm-col">
                  <div className="mm-col-label">2. Titik Cabang ({branches.length} Opsi)</div>
                  {branches.map((br) => {
                    const isAct = activeBrId === br.id;
                    const isInsp = selectedNode === br.id;
                    return (
                      <button
                        key={br.id}
                        ref={(el) => {
                          nodeRefs.current[br.id] = el;
                        }}
                        type="button"
                        className={`mm-node ${isInsp ? 'is-inspected' : ''} ${isAct ? 'is-active-path' : ''} ${br.is_pivot ? 'is-pivot-node' : ''}`}
                        onClick={() => setSelectedNode(br.id)}
                      >
                        <div className="mm-node-head">
                          <div className="mm-node-title-row">
                            <span className="mm-node-icon">{br.icon || '🔀'}</span>
                            <span className="mm-node-title">{br.title}</span>
                          </div>
                          {isAct && <span className="mm-pill mm-pill-active">Aktif</span>}
                        </div>
                        <div className="mm-node-sub">{br.subtitle || br.badge || ''}</div>
                        <div className="mm-node-pills">
                          <span className={`mm-pill ${br.is_pivot ? 'mm-pill-pivot' : 'mm-pill-period'}`}>
                            {br.badge || (br.is_pivot ? 'Pivot' : 'Jalur')}
                          </span>
                          <span className="mm-pill mm-pill-pro">✅ {(br.pros || []).length}</span>
                          <span className="mm-pill mm-pill-con">⚠️ {(br.cons || []).length}</span>
                        </div>
                      </button>
                    );
                  })}
                  <button type="button" className="mm-branch-add-node" onClick={() => setModal({ type: 'careerBranch' })}>
                    <span>＋</span>
                    <span>Tambah Cabang Baru</span>
                  </button>
                </div>

                {/* Col 3: Muara */}
                <div className="mm-col">
                  <div className="mm-col-label">3. Muara (Thn 3–5)</div>
                  {p3Paths.map((p) => {
                    const pid = getMuaraId(p);
                    const isAct = activeTargetMuaras.has(pid);
                    const isInsp = selectedNode === pid;
                    return (
                      <button
                        key={pid}
                        ref={(el) => {
                          nodeRefs.current[pid] = el;
                        }}
                        type="button"
                        className={`mm-node ${isInsp ? 'is-inspected' : ''} ${isAct ? 'is-active-path' : ''}`}
                        onClick={() => setSelectedNode(pid)}
                      >
                        <div className="mm-node-head">
                          <div className="mm-node-title-row">
                            <span className="mm-node-icon">{p.icon || '🚀'}</span>
                            <span className="mm-node-title">{p.label}</span>
                          </div>
                        </div>
                        <div className="mm-node-sub">
                          {p.subtitle || (pid === 'muara_pns' ? 'Stabilitas & Pangkat' : 'Mid–Senior QA / Engineer')}
                        </div>
                        <div className="mm-node-pills">
                          <span className="mm-pill mm-pill-period">{p3.period || 'Tahun 3–5'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Col 4: Visi Utama */}
                <div className="mm-col">
                  <div className="mm-col-label">4. Visi Utama</div>
                  <button
                    ref={(el) => {
                      nodeRefs.current.visi = el;
                    }}
                    type="button"
                    className={`mm-node ${selectedNode === 'visi' ? 'is-inspected' : ''}`}
                    onClick={() => setSelectedNode('visi')}
                  >
                    <div className="mm-node-head">
                      <div className="mm-node-title-row">
                        <span className="mm-node-icon">🌟</span>
                        <span className="mm-node-title">Visi 3–5 Tahun</span>
                      </div>
                    </div>
                    <div className="mm-node-sub">
                      {vision.map((v) => `${v.icon || ''} ${v.title}`).join(' • ')}
                    </div>
                    <div className="mm-node-pills">
                      <span className="mm-pill mm-pill-pro">💼 Karier Stabil</span>
                      <span className="mm-pill mm-pill-period">🚗 Toyota 86</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Inspector & Side Stack */}
          <div className="career-bottom-grid">
            <div className="career-inspector-card">
              {selectedNode === 'fase1' && (
                <>
                  <div className="career-inspector-top">
                    <div className="career-inspector-title-wrap">
                      <span className="career-inspector-icon">🔥</span>
                      <div>
                        <div className="career-inspector-kicker">
                          TAHAP 1 • TARGET HARIAN KARIER ({formatFriendlyDate(today)})
                        </div>
                        <h2 className="career-inspector-title">{phase1.title || 'Fase 1: Fondasi & Target Harian'}</h2>
                        <p className="career-inspector-sub">
                          {phase1.focus || 'Eksekusi target harian secara konsisten (reset otomatis tiap hari).'}
                        </p>
                      </div>
                    </div>
                    <div className="career-inspector-actions">
                      <span className="mm-pill mm-pill-pro" style={{ fontSize: '0.74rem', padding: '5px 10px' }}>
                        {doneCount}/{totalCount} Hari Ini
                      </span>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                        onClick={() => setModal({ type: 'careerTarget' })}
                      >
                        ＋ Tambah Target
                      </button>
                    </div>
                  </div>

                  <div className="career-daily-summary-bar">
                    <div className="career-streak-info">
                      <span className="career-streak-main">🔥 Streak Aktif: {streak} Hari</span>
                      <span className="career-streak-sub">Riwayat konsistensi 7 hari terakhir (sinkron dengan Beranda)</span>
                    </div>
                    <div className="career-week-strip" title="Riwayat 7 hari terakhir">
                      {week.map((day) => (
                        <div
                          key={day.date}
                          className={`career-day-pill ${day.isToday ? 'is-today' : ''}`}
                          title={`${formatDateDisplay(day.date)}: ${day.doneCount}/${day.totalCount} target`}
                        >
                          <span className="career-day-label">{day.dayShort}</span>
                          <span className={`career-day-dot is-${day.status}`}>
                            {day.status === 'full' ? '✓' : day.status === 'partial' ? day.doneCount : '·'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="career-checklist">
                    {targets.length === 0 ? (
                      <div
                        style={{
                          padding: '18px',
                          textAlign: 'center',
                          color: 'var(--text-muted)',
                          fontSize: '0.83rem',
                          background: 'var(--bg-subtle)',
                          border: '1px dashed var(--border-light)',
                          borderRadius: 'var(--radius-md)',
                        }}
                      >
                        Belum ada target harian. Klik <strong>＋ Tambah Target</strong> di kanan atas untuk membuat target harian pertamamu.
                      </div>
                    ) : (
                      targets.map((item) => {
                        const isDone = doneSet.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className={`career-check-item ${isDone ? 'done' : ''}`}
                            onClick={() => void toggleCareerDailyTarget(item.id)}
                          >
                            <div className={`modern-checkbox ${isDone ? 'checked' : ''}`} />
                            <div className="career-check-body">
                              {(item.tag || item.target_note) && (
                                <div className="career-check-meta-row">
                                  {item.tag && <span className="career-check-cat">{item.tag}</span>}
                                  {item.target_note && <span className="career-daily-note-pill">{item.target_note}</span>}
                                </div>
                              )}
                              <div className="career-check-text">{item.title}</div>
                            </div>
                            <div className="career-check-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="btn-check-icon"
                                title="Edit target harian"
                                onClick={() => setModal({ type: 'careerTarget', targetId: item.id })}
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                className="btn-check-icon is-danger"
                                title="Hapus target harian"
                                onClick={() => void deleteCareerDailyTarget(item.id)}
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}

              {inspectedBranch && (
                <>
                  <div className="career-inspector-top">
                    <div className="career-inspector-title-wrap">
                      <span className="career-inspector-icon">{inspectedBranch.icon || '🔀'}</span>
                      <div>
                        <div className="career-inspector-kicker">
                          {inspectedBranch.badge || 'Cabang Karier'} • Muara:{' '}
                          {inspectedBranch.target_muara === 'muara_pns'
                            ? '🏛️ Jalur PNS'
                            : inspectedBranch.target_muara === 'both'
                              ? '🔀 PNS & Swasta'
                              : '🚀 Jalur Swasta'}
                        </div>
                        <h2 className="career-inspector-title">{inspectedBranch.title}</h2>
                        <p className="career-inspector-sub">
                          {inspectedBranch.subtitle || ''}
                          {inspectedBranch.condition && (
                            <>
                              {' '}
                              • Kondisi: <strong>{inspectedBranch.condition}</strong>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="career-inspector-actions">
                      <button
                        type="button"
                        className={`btn-branch-select ${activeBrId === inspectedBranch.id ? 'is-active' : ''}`}
                        onClick={() => void selectCareerBranch(inspectedBranch.id)}
                      >
                        {activeBrId === inspectedBranch.id ? '✓ Jalur Aktif Saat Ini' : 'Pilih Jadi Jalur Aktif'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                        onClick={() => setModal({ type: 'careerBranch', branchId: inspectedBranch.id })}
                      >
                        ✏️ Edit
                      </button>
                      {branches.length > 1 && (
                        <button
                          type="button"
                          className="btn-secondary is-danger-outline"
                          style={{ padding: '5px 10px', fontSize: '0.75rem', color: 'var(--danger)' }}
                          onClick={() => void deleteCareerBranch(inspectedBranch.id)}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      🗺️ Rencana Eksekusi (Tahun 1 – Tahun 2)
                    </div>
                    <ul className="career-branch-steps">
                      {(inspectedBranch.steps || []).length > 0 ? (
                        inspectedBranch.steps.map((s, idx) => <li key={idx}>{s}</li>)
                      ) : (
                        <li>Belum ada rincian langkah.</li>
                      )}
                    </ul>
                  </div>

                  <div className="career-pros-cons">
                    <div className="career-pros-box">
                      <div className="pros-cons-heading">✅ PROS (Kelebihan Jalur Ini)</div>
                      <ul className="pros-cons-list">
                        {(inspectedBranch.pros || []).length > 0 ? (
                          inspectedBranch.pros.map((p, idx) => <li key={idx}>{p}</li>)
                        ) : (
                          <li>Belum diisi</li>
                        )}
                      </ul>
                    </div>
                    <div className="career-cons-box">
                      <div className="pros-cons-heading">⚠️ CONS (Risiko &amp; Tantangan)</div>
                      <ul className="pros-cons-list">
                        {(inspectedBranch.cons || []).length > 0 ? (
                          inspectedBranch.cons.map((c, idx) => <li key={idx}>{c}</li>)
                        ) : (
                          <li>Belum diisi</li>
                        )}
                      </ul>
                    </div>
                  </div>
                </>
              )}

              {inspectedMuara && (() => {
                const pid = getMuaraId(inspectedMuara);
                const feedingBranches = branches.filter(
                  (b) => b.target_muara === pid || b.target_muara === 'both' || b.secondary_muara === pid,
                );
                return (
                  <>
                    <div className="career-inspector-top">
                      <div className="career-inspector-title-wrap">
                        <span className="career-inspector-icon">{inspectedMuara.icon || '🚀'}</span>
                        <div>
                          <div className="career-inspector-kicker">FASE 3 • MUARA JALUR ({p3.period || 'Tahun 3–5'})</div>
                          <h2 className="career-inspector-title">{inspectedMuara.label}</h2>
                          <p className="career-inspector-sub">{inspectedMuara.subtitle || 'Akselerasi & Realisasi Target'}</p>
                        </div>
                      </div>
                    </div>
                    <div className="career-vision-box">
                      <div className="career-vision-row">{inspectedMuara.text}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
                        🔀 Cabang yang Mengarah ke Muara Ini
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {feedingBranches.map((fb) => (
                          <button
                            key={fb.id}
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                            onClick={() => setSelectedNode(fb.id)}
                          >
                            {fb.icon || '🔀'} {fb.title}
                            {fb.secondary_muara === pid && fb.target_muara !== pid ? ' (Pivot/Lanjutan)' : ''} →
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()}

              {selectedNode === 'visi' && (
                <>
                  <div className="career-inspector-top">
                    <div className="career-inspector-title-wrap">
                      <span className="career-inspector-icon">🌟</span>
                      <div>
                        <div className="career-inspector-kicker">NORTH STAR • TUJUAN AKHIR</div>
                        <h2 className="career-inspector-title">Visi 3–5 Tahun ke Depan</h2>
                        <p className="career-inspector-sub">Muara dari semua jalur karier di mind map ini</p>
                      </div>
                    </div>
                  </div>
                  <div className="career-vision-box">
                    {vision.map((v, idx) => (
                      <div key={v.key || idx} className="career-vision-row">
                        <strong>
                          {v.icon || '•'} {v.title}:
                        </strong>{' '}
                        {v.text}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="career-side-stack">
              <div className="career-matrix-card">
                <h3 className="career-section-heading">📊 Peta Cepat Kondisi ➔ Cabang</h3>
                <div className="career-matrix-list">
                  {branches.map((br) => (
                    <button
                      key={br.id}
                      type="button"
                      className={`career-matrix-row-btn ${selectedNode === br.id ? 'is-selected' : ''}`}
                      onClick={() => setSelectedNode(br.id)}
                    >
                      <span className="career-matrix-cond">{br.condition || br.badge || 'Opsi'}</span>
                      <span className="career-matrix-branch">
                        {br.icon || '🔀'} {br.title}
                      </span>
                      <span className="career-matrix-focus">{br.steps?.[0] || br.subtitle || ''}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="career-matrix-card">
                <h3 className="career-section-heading">📝 Catatan Progres &amp; Evaluasi Karier</h3>
                <textarea
                  className="career-notes-textarea"
                  placeholder="Catat progres Web CPNS & Journal OS, feedback lamaran Plan B, atau evaluasi try out SKD di sini (tersimpan otomatis)..."
                  value={notesDraft}
                  onChange={(e) => handleNotesChange(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
