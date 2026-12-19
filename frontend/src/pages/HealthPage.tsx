import React, { useState } from 'react';
import { api } from '../api/client';
import { PMO_MILESTONES } from '../data/presets';
import { computePmoBreakdown, useNowMs } from '../hooks/useLiveClock';
import { useApp } from '../state/AppContext';
import { getFormattedWibDateTime, getShortWibDateTime } from '../utils/date';
import { copyToClipboard } from '../utils/sound';

export const HealthPage: React.FC = () => {
  const {
    healthTab,
    setHealthTab,
    healthRoadmap,
    toggleHealthActionItem,
    updateHealthWeight,
    pmoData,
    loadPmoTracker,
    setModal,
    switchView,
    showToast,
  } = useApp();

  const [activePhaseIdx, setActivePhaseIdx] = useState(0);
  const nowMs = useNowMs(1000);
  const pmo = computePmoBreakdown(pmoData.clean_since, nowMs);

  const phases = healthRoadmap?.phases || [];
  const currentPhase = phases[activePhaseIdx] || phases[0];

  const startW = healthRoadmap?.starting_weight || 104;
  const targetW = healthRoadmap?.target_weight || 70;
  const currW = healthRoadmap?.current_weight;
  const weightLabel =
    currW && Number(currW) !== Number(startW)
      ? `${currW} kg (dr ${startW}) ➔ ${targetW}–75 kg`
      : `${startW} kg ➔ ${targetW}–75 kg`;

  const pmoStageBadge =
    pmo.days >= 90
      ? '🏆 Fase 4: Full Reboot & Konsistensi Permanen'
      : pmo.days >= 30
        ? '🧠 Fase 3: Remodeling Sirkuit Reward (30+ Hari)'
        : pmo.days >= 7
          ? '⚡ Fase 2: Stabilisasi Dopamin & Energi'
          : '⚔️ Fase 1: Detoks Awal & Chaser Effect';

  const nextMilestone =
    PMO_MILESTONES.find((m) => pmo.totalHours < m.hours) || PMO_MILESTONES[PMO_MILESTONES.length - 1];
  const milestoneIdx = PMO_MILESTONES.indexOf(nextMilestone);
  const prevHours = milestoneIdx > 0 ? PMO_MILESTONES[milestoneIdx - 1].hours : 0;
  const milestoneRange = Math.max(1, nextMilestone.hours - prevHours);
  const progressInMilestone = Math.max(0, Math.min(milestoneRange, pmo.totalHours - prevHours));
  const milestonePercent = Math.min(100, Math.round((progressInMilestone / milestoneRange) * 100));

  const longestHours = Math.max(pmo.totalHours, pmoData.longest_streak_hours || 0);
  const longestDays = Math.floor(longestHours / 24);
  const longestRemHours = Math.floor(longestHours % 24);

  const handleEditWeight = async () => {
    const existing = currW || startW || 103;
    const raw = window.prompt('Masukkan berat badan terkini (kg):', String(existing));
    if (raw === null) return;
    const num = parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(num) || num < 30 || num > 300) {
      showToast('⚠️ Masukkan berat badan yang valid (30–300 kg)');
      return;
    }
    await updateHealthWeight(num);
  };

  const handleCopySummary = async () => {
    if (!healthRoadmap && healthTab !== 'pmo') {
      showToast('Data kesehatan belum siap.');
      return;
    }

    let text = '';
    let successMsg = '✓ Ringkasan disalin ke clipboard!';

    if (healthTab === 'pmo') {
      const cleanDt = new Date(pmoData.clean_since);
      const valid = !isNaN(cleanDt.getTime());
      text =
        `=== TRACKER BEBAS PMO & RECOVERY ===\n` +
        `Streak Saat Ini: ${pmo.days} hari ${pmo.hours} jam\n` +
        `Rekor Terlama: ${Math.floor(longestHours / 24)} hari\n` +
        `Total Catatan Relapse: ${pmoData.total_relapses || 0} kali\n` +
        `Bersih Sejak: ${valid ? cleanDt.toLocaleString('id-ID') : '-'}`;
      successMsg = '✓ Ringkasan Bebas PMO disalin!';
    } else if (healthTab === 'immunity') {
      text = '=== 4 PILAR PENINGKAT IMUNITAS TUBUH ===\n';
      if (healthRoadmap?.immunity_intro) text += `${healthRoadmap.immunity_intro}\n\n`;
      (healthRoadmap?.immunity_pillars || []).forEach((p) => {
        text += `[ ${p.title} ]\n`;
        (p.points || []).forEach((pt) => {
          text += `• ${pt.heading}: ${pt.desc}\n`;
        });
        text += '\n';
      });
      successMsg = '✓ 4 Pilar Imunitas disalin ke clipboard!';
    } else if (healthTab === 'circadian') {
      const circ = healthRoadmap?.circadian_protocol;
      if (!circ) {
        showToast('Data sirkadian belum siap.');
        return;
      }
      text = `=== ${(circ.title || 'RITME SIRKADIAN & JAM BIOLOGIS').toUpperCase()} ===\n`;
      if (circ.intro) text += `${circ.intro}\n\n`;
      (circ.stages || []).forEach((st) => {
        text += `[ ${st.title} ] (${st.time || ''})\n`;
        (st.items || []).forEach((it) => {
          text += `• ${it.heading}: ${it.desc}\n`;
        });
        text += '\n';
      });
      if (circ.golden_rule) text += `[ PRINSIP PENYESUAIAN BERTAHAP ]\n${circ.golden_rule}\n`;
      successMsg = '✓ Protokol Ritme Sirkadian disalin ke clipboard!';
    } else {
      if (!phases.length) {
        showToast('Data roadmap belum siap.');
        return;
      }
      text = `=== ROADMAP KESEHATAN & PEMULIHAN FISIK ===\nTarget BB: ${startW} kg ➔ ${targetW} kg\n\n`;
      phases.forEach((p) => {
        text += `[ ${p.name.toUpperCase()} ]\nWaktu: ${p.period}\nFokus: ${p.focus}\nEstimasi Biaya: ${p.cost_estimate}\nLangkah Konkret:\n`;
        (p.action_items || []).forEach((item) => {
          text += `  ${item.done ? '[x]' : '[ ]'} ${item.category}: ${item.text}\n`;
        });
        if (p.notes) text += `Catatan: ${p.notes}\n`;
        text += '\n';
      });
      successMsg = '✓ Ringkasan roadmap kesehatan disalin ke clipboard!';
    }

    const ok = await copyToClipboard(text);
    showToast(ok ? successMsg : 'Gagal menyalin teks.');
  };

  const handleDeleteRelapse = async (id: string) => {
    if (!window.confirm('Hapus catatan relapse ini dari riwayat?')) return;
    try {
      await api.deletePmoRelapse(id);
      showToast('✓ Catatan relapse dihapus.');
      await loadPmoTracker();
    } catch {
      showToast('Gagal menghapus catatan.');
    }
  };

  let firstUnachievedFound = false;

  return (
    <div id="view-health" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🩺</span>
              <div>
                <h1 className="page-title">Roadmap Kesehatan &amp; Pemulihan Fisik</h1>
                <p className="page-subtitle">
                  Panduan langkah konkret: stabilisasi lambung (GERD), imun tubuh, cauter HPV, dan penurunan berat badan (2026–2027)
                </p>
              </div>
            </div>
          </div>
          <div className="page-header-actions">
            <button type="button" className="btn-secondary" onClick={() => void handleCopySummary()}>
              📋 Salin Ringkasan
            </button>
          </div>
        </div>

        <div className="health-subnav-bar">
          <button
            type="button"
            className={`health-subnav-btn ${healthTab === 'roadmap' ? 'active' : ''}`}
            onClick={() => setHealthTab('roadmap')}
          >
            <span>🗓️ Roadmap 4 Fase</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${healthTab === 'immunity' ? 'active' : ''}`}
            onClick={() => setHealthTab('immunity')}
          >
            <span>🛡️ 4 Pilar Imunitas Tubuh</span>
            <span className="subnav-pill-tag">Tips Praktis</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${healthTab === 'circadian' ? 'active' : ''}`}
            onClick={() => setHealthTab('circadian')}
          >
            <span>⏰ Ritme Tidur &amp; Sirkadian</span>
            <span className="subnav-pill-tag tag-blue">Jam Biologis</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${healthTab === 'pmo' ? 'active' : ''}`}
            onClick={() => setHealthTab('pmo')}
          >
            <span>⚔️ Tracker Bebas PMO</span>
            <span className="subnav-pill-tag tag-amber">
              {pmo.days > 0
                ? `${pmo.days} Hari`
                : `${String(pmo.hours).padStart(2, '0')}j ${String(pmo.minutes).padStart(2, '0')}m ${String(pmo.seconds).padStart(2, '0')}d`}
            </span>
          </button>
        </div>

        {/* TAB 1: ROADMAP 4 FASE */}
        {healthTab === 'roadmap' && (
          <div className="health-tab-pane">
            <div className="health-metrics-banner">
              <div className="health-metric-box">
                <span className="metric-icon">⚖️</span>
                <div className="metric-info">
                  <span className="metric-label">Target Berat Badan</span>
                  <span className="metric-value" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span>{weightLabel}</span>
                    <button
                      type="button"
                      className="btn-inline-edit-weight"
                      onClick={() => void handleEditWeight()}
                      title="Perbarui berat badan terkini"
                    >
                      ✏️
                    </button>
                  </span>
                </div>
              </div>
              <div className="health-metric-box">
                <span className="metric-icon">🔥</span>
                <div className="metric-info">
                  <span className="metric-label">Latihan Fisik</span>
                  <span className="metric-value">Wall Push-up 30x (Senin–Sabtu)</span>
                </div>
              </div>
              <div className="health-metric-box">
                <span className="metric-icon">🏥</span>
                <div className="metric-info">
                  <span className="metric-label">Jadwal Tindakan</span>
                  <span className="metric-value">Cauter Kutil HPV (Des 2026)</span>
                </div>
              </div>
              <div className="health-metric-box">
                <span className="metric-icon">💰</span>
                <div className="metric-info">
                  <span className="metric-label">Estimasi Biaya Utama</span>
                  <span className="metric-value">~Rp350.000 (+ obat luka)</span>
                </div>
              </div>
            </div>

            <div className="health-phase-stepper">
              {phases.map((p, idx) => {
                const items = p.action_items || [];
                const done = items.filter((it) => it.done).length;
                return (
                  <button
                    key={p.name}
                    type="button"
                    className={`health-step-btn ${idx === activePhaseIdx ? 'active' : ''}`}
                    onClick={() => setActivePhaseIdx(idx)}
                  >
                    <span>{p.name.split(':')[0]}</span>
                    <span className="health-step-pill-badge">
                      {done}/{items.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {phases.length === 0 ? (
              <div className="health-phase-body">
                <div className="health-phase-card-detail" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '28px 20px' }}>
                  Belum ada data fase roadmap kesehatan tersimpan pada database ini.
                </div>
              </div>
            ) : (
              currentPhase && (
              <div className="health-phase-body">
                <div className="health-phase-card-detail">
                  <div className="phase-detail-top">
                    <div className="phase-title-group">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="phase-detail-name">{currentPhase.name}</span>
                        <span
                          className={`health-phase-status ${
                            currentPhase.status === 'completed'
                              ? 'completed'
                              : currentPhase.status === 'in_progress'
                                ? 'in_progress'
                                : 'upcoming'
                          }`}
                        >
                          {currentPhase.status === 'completed'
                            ? currentPhase.status_label || 'Selesai'
                            : currentPhase.status === 'in_progress'
                              ? 'Sedang Berjalan'
                              : currentPhase.status_label || 'Mendatang'}
                        </span>
                      </div>
                      <span className="phase-detail-period">🗓️ {currentPhase.period}</span>
                    </div>
                    <div className="phase-cost-pill">💰 Estimasi: {currentPhase.cost_estimate}</div>
                  </div>

                  <div className="phase-focus-highlight">
                    🎯 <strong>Fokus Utama:</strong> {currentPhase.focus}
                  </div>

                  <table className="health-action-table">
                    <thead>
                      <tr>
                        <th className="health-check-cell" style={{ textAlign: 'center' }}>
                          Status
                        </th>
                        <th style={{ width: '22%' }}>Kategori Target</th>
                        <th>Langkah &amp; Rincian Konkret</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(currentPhase.action_items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="health-check-cell" style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={!!item.done}
                              onChange={() => void toggleHealthActionItem(item.id)}
                            />
                          </td>
                          <td>
                            <span className="health-category-pill">{item.category}</span>
                          </td>
                          <td>
                            <span className={`health-item-text ${item.done ? 'done' : ''}`}>{item.text}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {currentPhase.notes && (
                    <div className="phase-detail-notes">
                      💡 <strong>Catatan Strategis:</strong> {currentPhase.notes}
                    </div>
                  )}
                </div>
              </div>
              )
            )}
          </div>
        )}

        {/* TAB 2: 4 PILAR IMUNITAS TUBUH */}
        {healthTab === 'immunity' && (
          <div className="health-tab-pane">
            <div className="immunity-intro-card">
              <div className="intro-card-icon">🛡️</div>
              <div className="intro-card-text">
                <h4>Kenapa Imunitas Sangat Krusial?</h4>
                <p>
                  {healthRoadmap?.immunity_intro ||
                    'Saat imun sedang kuat, virus HPV lebih mudah ditekan agar tidak memicu lesi baru, lambung tidak gampang bereaksi, dan tubuh tidak gampang tumbang.'}
                </p>
              </div>
            </div>

            <div className="immunity-pillars-grid">
              {(healthRoadmap?.immunity_pillars || []).map((p, idx) => (
                <div key={p.id || idx} className="immunity-pillar-card">
                  <div className="pillar-header">
                    <div className="pillar-icon">{p.icon}</div>
                    <div className="pillar-title-wrap">
                      <h3 className="pillar-title">{p.title}</h3>
                      <span className="pillar-subtitle">{p.subtitle || ''}</span>
                    </div>
                  </div>
                  <div className="pillar-points-list">
                    {(p.points || []).map((pt, pidx) => (
                      <div key={pidx} className="pillar-point-item">
                        <span className="point-dot">•</span>
                        <div className="point-content">
                          <strong>{pt.heading}:</strong> {pt.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                  {p.id === 'pillar-1' && (
                    <div
                      className="pillar-quick-link"
                      onClick={() => setHealthTab('circadian')}
                      title="Buka detail jam biologis dari pagi hingga kasur"
                    >
                      <span>⏰ Buka Panduan Jam Biologis Lengkap →</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: RITME SIRKADIAN */}
        {healthTab === 'circadian' && (
          <div className="health-tab-pane">
            <div className="circadian-intro-card" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', flex: 1, minWidth: '240px' }}>
                <div className="circadian-intro-icon">⏰</div>
                <div className="circadian-intro-text">
                  <h4>Sinkronisasi Jam Biologis (Circadian Rhythm)</h4>
                  <p>
                    {healthRoadmap?.circadian_protocol?.intro ||
                      'Panduan kebiasaan harian dari pagi hingga kasur untuk memulihkan kualitas tidur, meredakan lendir sinus, dan menjaga asam lambung tenang.'}
                  </p>
                </div>
              </div>
              <button type="button" className="btn-primary" style={{ flexShrink: 0 }} onClick={() => switchView('schedule')}>
                <span>📅 Buka Jadwal Harian (Tidur 22:00) →</span>
              </button>
            </div>

            <div className="circadian-stages-container">
              {(healthRoadmap?.circadian_protocol?.stages || []).map((st, idx) => (
                <div key={idx} className="circadian-stage-card">
                  <div className="circadian-stage-header">
                    <div className="stage-title-wrap">
                      <div className="stage-icon">{st.icon || '⏰'}</div>
                      <div>
                        <div className="stage-title">{st.title}</div>
                      </div>
                    </div>
                    <span className="stage-badge">{st.time || st.badge || ''}</span>
                  </div>
                  <div className="stage-items-list">
                    {(st.items || []).map((it, iidx) => (
                      <div key={iidx} className="stage-item">
                        <span className="stage-item-dot">•</span>
                        <div className="stage-item-content">
                          <strong>{it.heading}:</strong> {it.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="circadian-golden-rule">
              <div className="golden-rule-icon">💡</div>
              <div className="golden-rule-text">
                <strong>Prinsip Penyesuaian Bertahap:</strong>{' '}
                <span>
                  {healthRoadmap?.circadian_protocol?.golden_rule ||
                    'Majukan jam tidurmu bertahap 20–30 menit lebih awal setiap 3 hari sekali sampai tubuhmu nyaman di durasi 7–8 jam.'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: TRACKER BEBAS PMO */}
        {healthTab === 'pmo' && (
          <div className="health-tab-pane">
            <div className="pmo-hero-card">
              <div className="pmo-hero-top">
                <div className="pmo-status-tag-row">
                  <span className="pmo-badge-clean">{pmoStageBadge}</span>
                  <span className="pmo-badge-since">Bersih Sejak: {getShortWibDateTime(pmoData.clean_since)}</span>
                </div>
                <div className="pmo-hero-actions">
                  <button
                    type="button"
                    className="btn-pmo-sos"
                    onClick={() => setModal({ type: 'pmoSos' })}
                    title="Aktifkan bantuan darurat saat nafsu/dorongan muncul"
                  >
                    <span>🚨 Darurat Nafsu (SOS)</span>
                  </button>
                  <button
                    type="button"
                    className="btn-pmo-relapse"
                    onClick={() => setModal({ type: 'pmoRelapse' })}
                    title="Catat jika terjadi relapse untuk evaluasi"
                  >
                    <span>⚠️ Catat Relapse</span>
                  </button>
                </div>
              </div>

              <div className="pmo-timer-container">
                <div className="pmo-timer-unit">
                  <span className="pmo-timer-num">{pmo.days}</span>
                  <span className="pmo-timer-label">HARI</span>
                </div>
                <span className="pmo-timer-colon">:</span>
                <div className="pmo-timer-unit">
                  <span className="pmo-timer-num">{String(pmo.hours).padStart(2, '0')}</span>
                  <span className="pmo-timer-label">JAM</span>
                </div>
                <span className="pmo-timer-colon">:</span>
                <div className="pmo-timer-unit">
                  <span className="pmo-timer-num">{String(pmo.minutes).padStart(2, '0')}</span>
                  <span className="pmo-timer-label">MENIT</span>
                </div>
                <span className="pmo-timer-colon">:</span>
                <div className="pmo-timer-unit">
                  <span className="pmo-timer-num pmo-timer-sec">{String(pmo.seconds).padStart(2, '0')}</span>
                  <span className="pmo-timer-label">DETIK</span>
                </div>
              </div>

              <div className="pmo-next-milestone-wrap">
                <div className="pmo-milestone-meta">
                  <span>
                    {pmo.totalHours >= 2160 ? (
                      <strong>🏆 Full Reboot 90 Hari Tercapai! Terus Istiqomah!</strong>
                    ) : (
                      <>
                        🎯 Target Terdekat: <strong>{nextMilestone.name}</strong>
                      </>
                    )}
                  </span>
                  <span>{milestonePercent}%</span>
                </div>
                <div className="progress-box">
                  <div className="progress-track">
                    <div className="progress-bar-fill" style={{ width: `${milestonePercent}%` }} />
                  </div>
                </div>
                <div className="pmo-hero-quote">
                  "Relapse adalah data evaluasi pemicu, bukan akhir dari segalanya. Tubuh dan otakmu langsung memulai proses pemulihan detik ini juga."
                </div>
              </div>
            </div>

            <div className="health-metrics-banner" style={{ marginTop: '18px' }}>
              <div className="health-metric-box">
                <span className="metric-icon">🔥</span>
                <div className="metric-info">
                  <span className="metric-label">Streak Saat Ini</span>
                  <span className="metric-value">
                    {pmo.days > 0 ? `${pmo.days}h ${pmo.hours}j` : `${Math.floor(pmo.totalHours)} Jam`}
                  </span>
                </div>
              </div>
              <div className="health-metric-box">
                <span className="metric-icon">🏆</span>
                <div className="metric-info">
                  <span className="metric-label">Rekor Terpanjang</span>
                  <span className="metric-value">
                    {longestDays > 0 ? `${longestDays}h ${longestRemHours}j` : `${Math.floor(longestHours)} Jam`}
                  </span>
                </div>
              </div>
              <div className="health-metric-box">
                <span className="metric-icon">📊</span>
                <div className="metric-info">
                  <span className="metric-label">Total Riwayat Relapse</span>
                  <span className="metric-value">{pmoData.total_relapses || 0} Kali</span>
                </div>
              </div>
              <div
                className="health-metric-box"
                style={{ cursor: 'pointer' }}
                onClick={() => setModal({ type: 'pmoReset' })}
                title="Klik untuk edit jam awal bersih"
              >
                <span className="metric-icon">⏱️</span>
                <div className="metric-info">
                  <span className="metric-label">Waktu Awal Bersih</span>
                  <span className="metric-value" style={{ fontSize: '0.8rem' }}>
                    {getShortWibDateTime(pmoData.clean_since)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pmo-section-card" style={{ marginTop: '18px' }}>
              <div className="pmo-section-header">
                <div className="pmo-section-title-wrap">
                  <h3 className="pmo-section-title">🧠 Tahapan Pemulihan Otak &amp; Fisik (Neuroplasticity Roadmap)</h3>
                  <p className="pmo-section-desc">
                    Pahami apa yang terjadi pada sistem biologis dan reseptor dopaminmu seiring berjalannya waktu bersih:
                  </p>
                </div>
              </div>
              <div className="pmo-milestones-grid">
                {PMO_MILESTONES.map((m) => {
                  const achieved = pmo.totalHours >= m.hours;
                  let activeTarget = false;
                  if (!achieved && !firstUnachievedFound) {
                    activeTarget = true;
                    firstUnachievedFound = true;
                  }
                  const cardCls = achieved ? 'achieved' : activeTarget ? 'active-target' : 'locked';
                  const badge = achieved ? '✓ Tercapai' : activeTarget ? '🔥 Target Saat Ini' : `🔒 ${m.badge}`;
                  return (
                    <div key={m.hours} className={`pmo-milestone-card ${cardCls}`}>
                      <div className="pmo-milestone-card-top">
                        <span className="pmo-milestone-badge">{badge}</span>
                        <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text-muted)' }}>
                          {m.hours} Jam
                        </span>
                      </div>
                      <div className="pmo-milestone-title">{m.name}</div>
                      <p className="pmo-milestone-desc">{m.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pmo-spiritual-callout">
              <div className="spiritual-icon-wrap">🤲</div>
              <div className="spiritual-content">
                <h4>Bimbingan Ruhani &amp; Pelepas Beban Dosa</h4>
                <p>
                  Rasa bersalah, sedih, dan letih pasca PMO adalah sinyal fitrah agar kembali mendekat kepada Allah. Ambil wudhu dan luapkan munajat penyesalanmu dalam sholat khusus:
                </p>
                <div className="spiritual-btn-group">
                  <button
                    type="button"
                    className="btn-subtle-pill"
                    onClick={() => switchView('prayers', { sholatKey: 'taubat' })}
                  >
                    <span>🕌 Buka Doa Sholat Taubat (Lepas PMO &amp; Sembuh HPV) →</span>
                  </button>
                  <button
                    type="button"
                    className="btn-subtle-pill"
                    onClick={() => switchView('prayers', { sholatKey: 'tahajud' })}
                  >
                    <span>🌙 Buka Doa Sholat Tahajud (Kesiapan Jodoh All-In) →</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pmo-section-card" style={{ marginTop: '18px' }}>
              <div className="pmo-section-header">
                <div className="pmo-section-title-wrap">
                  <h3 className="pmo-section-title">📝 Riwayat Relapse &amp; Evaluasi Pemicu</h3>
                  <p className="pmo-section-desc">
                    Identifikasi pola (jam rawan, pemicu scrolling, stres) agar bisa mengantisipasi sebelum dorongan membesar.
                  </p>
                </div>
              </div>
              <div className="pmo-relapse-history-list">
                {(pmoData.relapses || []).length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Belum ada riwayat relapse yang tercatat. Tetap kuat dan istiqomah!
                  </div>
                ) : (
                  pmoData.relapses.map((item) => {
                    const sh = Number(item.streak_before_hours) || 0;
                    const sd = Math.floor(sh / 24);
                    const srem = Math.floor(sh % 24);
                    const streakTxt =
                      sh > 0 ? (sd > 0 ? `Bertahan: ${sd} hari ${srem} jam` : `Bertahan: ${sh} jam`) : 'Titik Awal Catatan';
                    return (
                      <div key={item.id} className="pmo-relapse-item">
                        <div className="pmo-relapse-left">
                          <div className="pmo-relapse-header-line">
                            <span className="pmo-relapse-date">📅 {getFormattedWibDateTime(item.relapse_at)}</span>
                            <span className="pmo-relapse-trigger-pill">{item.trigger || 'Tidak disebutkan'}</span>
                            <span className="pmo-relapse-streak-badge">⏱️ {streakTxt}</span>
                          </div>
                          {item.notes && <div className="pmo-relapse-notes">💡 {item.notes}</div>}
                          {item.mood_before && (
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Suasana hati: {item.mood_before}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="pmo-relapse-delete-btn"
                          title="Hapus catatan ini"
                          onClick={() => void handleDeleteRelapse(item.id)}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
