import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../state/AppContext';
import type { CompassTab, SacralResponse, SelfCompassData } from '../types/models';
import { buildSelfCompassAiContext, COMPASS_MODE_LIST, COMPASS_MODE_MAP } from '../utils/compassHelpers';
import { getShortWibDateTime } from '../utils/date';
import { copyToClipboard } from '../utils/sound';
import { sanitizeSafeMediaUrl } from '../utils/text';

const COMPASS_TABS: Array<{ key: CompassTab; label: string }> = [
  { key: 'manual', label: '🧭 Manual & Sacral' },
  { key: 'systems', label: '🧬 7 Peta Kepribadian' },
  { key: 'hd', label: '⚡ Human Design (5/1)' },
  { key: 'shadow', label: '🛡️ Shadow Side & Protokol' },
];

export const KompasPage: React.FC = () => {
  const {
    selfCompass,
    compassTab,
    setCompassTab,
    saveSelfCompassData,
    setCompassMode,
    addSacralCheck,
    deleteSacralCheck,
    pmoData,
    ibadahState,
    schedule,
    careerRoadmap,
    tasks,
    journalArchive,
    switchView,
    showToast,
  } = useApp();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<SelfCompassData | null>(null);
  const [sacralQ, setSacralQ] = useState('');
  const [sacralNote, setSacralNote] = useState('');
  const [sacralBusy, setSacralBusy] = useState(false);
  const [chartImgError, setChartImgError] = useState(false);
  const chartFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selfCompass && !editing) {
      setDraft(selfCompass);
    }
  }, [editing, selfCompass]);

  const sacralStats = useMemo(() => {
    const checks = selfCompass?.sacral_checks || [];
    const gas = checks.filter((c) => c.response === 'gas').length;
    const berat = checks.filter((c) => c.response === 'berat').length;
    return { total: checks.length, gas, berat, checks };
  }, [selfCompass]);

  if (!selfCompass) {
    return (
      <div id="view-compass" className="app-view">
        <div className="page-container">
          <div className="analytics-loading-card">Memuat Kompas Diri &amp; Blueprint Kepribadian...</div>
        </div>
      </div>
    );
  }

  const activeMode = COMPASS_MODE_MAP[selfCompass.current_mode] || COMPASS_MODE_MAP.flow;
  const chartImgUrl = sanitizeSafeMediaUrl(selfCompass.identity.hd_chart_image) || '/media/hd_chart_rofid.jpg';

  const handleCopyAiContext = async () => {
    const txt = buildSelfCompassAiContext({
      compass: selfCompass,
      pmoData,
      ibadahState,
      schedule,
      careerRoadmap,
      tasks,
      latestJournal: journalArchive[0] || null,
    });
    const ok = await copyToClipboard(txt);
    showToast(ok ? '🤖 Konteks Diri + Kondisi Hari Ini disalin untuk AI!' : '⚠️ Gagal menyalin ke clipboard.');
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    try {
      const ok = await saveSelfCompassData({
        identity: draft.identity,
        operating_manual: draft.operating_manual,
      });
      if (ok) setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleChartUpload = async (file: File) => {
    try {
      const res = await api.uploadMedia(file);
      const safe = sanitizeSafeMediaUrl(res.url);
      if (!safe) return;
      setChartImgError(false);
      await saveSelfCompassData({
        identity: {
          ...selfCompass.identity,
          hd_chart_image: safe,
        },
      });
    } catch {
      showToast('⚠️ Gagal mengunggah gambar chart.');
    }
  };

  const handleSacralSubmit = async (resp: SacralResponse) => {
    if (sacralBusy) return;
    setSacralBusy(true);
    try {
      const ok = await addSacralCheck(sacralQ, resp, sacralNote);
      if (ok) {
        setSacralQ('');
        setSacralNote('');
      }
    } finally {
      setSacralBusy(false);
    }
  };

  return (
    <div id="view-compass" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🧭</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Kompas Diri &amp; Blueprint</h1>
                  <span className="compass-header-badge">
                    {selfCompass.human_design.type} {selfCompass.human_design.profile.split(' ')[0]} • Double 7 • Gui Water
                  </span>
                </div>
                <p className="page-subtitle">
                  {selfCompass.identity.full_name} • {selfCompass.identity.birth_date} ({selfCompass.identity.birth_time}) •{' '}
                  {selfCompass.identity.birth_place} • Gol. {selfCompass.identity.blood_type}
                </p>
              </div>
            </div>
          </div>

          <div className="page-header-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void handleCopyAiContext()}
              title="Salin profil kepribadian + kondisi Journal OS hari ini untuk AI (Gemini/ChatGPT)"
            >
              <span>🤖 Salin Konteks AI</span>
            </button>
            <button
              type="button"
              className={editing ? 'btn-primary' : 'btn-secondary'}
              onClick={() => {
                if (editing) {
                  setDraft(selfCompass);
                  setEditing(false);
                } else {
                  setDraft(selfCompass);
                  setCompassTab('manual');
                  setEditing(true);
                }
              }}
            >
              <span>{editing ? '📖 Mode Baca' : '✏️ Edit Manual'}</span>
            </button>
          </div>
        </div>

        <div className="health-subnav-bar comics-subnav-bar">
          {COMPASS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`health-subnav-btn ${compassTab === t.key ? 'active' : ''}`}
              onClick={() => setCompassTab(t.key)}
            >
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: MANUAL & SACRAL */}
        {compassTab === 'manual' && (
          <div className="compass-tab-pane">
            {editing && draft ? (
              <form className="compass-edit-card" onSubmit={(e) => void handleSaveManual(e)}>
                <div className="compass-edit-head">
                  <h3>✏️ Edit Manual Cara Kerja &amp; Catatan Diri</h3>
                  <p>Sesuaikan aturan main, catatan pribadi, atau aturan emas seiring pengenalan dirimu bertumbuh.</p>
                </div>

                <div className="compass-edit-grid">
                  <div className="modal-form-group">
                    <label className="modal-label">Kontras Inti Kepribadian</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.identity.core_contrast}
                      onChange={(e) =>
                        setDraft({ ...draft, identity: { ...draft.identity, core_contrast: e.target.value } })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">Aturan Emas (Benang Merah Elemen Kayu)</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.identity.golden_rule}
                      onChange={(e) =>
                        setDraft({ ...draft, identity: { ...draft.identity, golden_rule: e.target.value } })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">🔥 Aturan Keputusan (Sacral Authority)</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.operating_manual.decision_rule}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, decision_rule: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">⚙️ Gaya Kerja &amp; Karier</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.operating_manual.work_style}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, work_style: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">💰 Jalur Rezeki (Jupiter H4 + Kayu)</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.operating_manual.money_channel}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, money_channel: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">🌉 Jembatan Split Definition</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.operating_manual.energy_bridge}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, energy_bridge: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">💬 Komunikasi &amp; Open Solar Plexus</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      value={draft.operating_manual.relationship_rule}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, relationship_rule: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="modal-form-group">
                    <label className="modal-label">📝 Catatan &amp; Pengamatan Pribadi Tambahan</label>
                    <textarea
                      className="modern-input"
                      rows={3}
                      placeholder="Tambahkan pola baru yang kamu sadari tentang dirimu..."
                      value={draft.operating_manual.custom_notes}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          operating_manual: { ...draft.operating_manual, custom_notes: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>

                <div className="compass-edit-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setDraft(selfCompass);
                      setEditing(false);
                    }}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Menyimpan...' : '💾 Simpan Manual Diri'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="compass-hero-grid">
                  <div className="compass-hero-card">
                    <div className="compass-kicker">🧬 POLA PALING MENCOLOK</div>
                    <p className="compass-hero-text">{selfCompass.identity.core_contrast}</p>
                  </div>
                  <div className="compass-hero-card is-gold">
                    <div className="compass-kicker">🪵 ATURAN EMAS (ELEMEN KAYU)</div>
                    <p className="compass-hero-text">{selfCompass.identity.golden_rule}</p>
                  </div>
                </div>

                {/* Current State & Adaptive Action */}
                <section className="compass-card">
                  <div className="compass-card-head">
                    <div>
                      <h2 className="compass-card-title">🎛️ Kondisi Diriku Saat Ini &amp; Cara Menyikapinya</h2>
                      <p className="compass-card-sub">
                        Pilih kondisimu sekarang agar Journal OS mengingatkan langkah paling pas sesuai desain dirimu
                      </p>
                    </div>
                  </div>

                  <div className="compass-mode-pills">
                    {COMPASS_MODE_LIST.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`compass-mode-pill ${m.toneCls} ${selfCompass.current_mode === m.id ? 'active' : ''}`}
                        onClick={() => void setCompassMode(m.id)}
                      >
                        <span>{m.icon}</span>
                        <span>{m.shortLabel}</span>
                      </button>
                    ))}
                  </div>

                  <div className={`compass-mode-callout ${activeMode.toneCls}`}>
                    <div className="compass-callout-main">
                      <div className="compass-callout-title">
                        <span>{activeMode.icon}</span>
                        <strong>{activeMode.title}</strong>
                      </div>
                      <p className="compass-callout-diag">{activeMode.diagnosis}</p>
                      <div className="compass-callout-action-box">
                        <span className="callout-badge">Langkah Sekarang</span>
                        <span>{activeMode.immediateAction}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ flexShrink: 0 }}
                      onClick={() => switchView(activeMode.targetView)}
                    >
                      {activeMode.targetLabel}
                    </button>
                  </div>
                </section>

                {/* Operating Manual */}
                <section className="compass-card">
                  <div className="compass-card-head">
                    <div>
                      <h2 className="compass-card-title">📖 Manual Cara Kerja Diriku</h2>
                      <p className="compass-card-sub">Panduan praktis bagaimana dirimu bekerja optimal tanpa melawan kodrat alami</p>
                    </div>
                  </div>
                  <div className="compass-manual-grid">
                    <div className="compass-manual-item">
                      <div className="manual-label">🔥 Cara Ambil Keputusan (Sacral)</div>
                      <p>{selfCompass.operating_manual.decision_rule}</p>
                    </div>
                    <div className="compass-manual-item">
                      <div className="manual-label">⚙️ Gaya Kerja &amp; Karier (5/1 Prevention)</div>
                      <p>{selfCompass.operating_manual.work_style}</p>
                    </div>
                    <div className="compass-manual-item">
                      <div className="manual-label">💰 Jalur Rezeki (Jupiter H4 + Kayu)</div>
                      <p>{selfCompass.operating_manual.money_channel}</p>
                    </div>
                    <div className="compass-manual-item">
                      <div className="manual-label">🌉 Mengakali Split Definition</div>
                      <p>{selfCompass.operating_manual.energy_bridge}</p>
                    </div>
                    <div className="compass-manual-item">
                      <div className="manual-label">💬 Relasi &amp; Open Solar Plexus</div>
                      <p>{selfCompass.operating_manual.relationship_rule}</p>
                    </div>
                    {selfCompass.operating_manual.custom_notes.trim() && (
                      <div className="compass-manual-item is-custom">
                        <div className="manual-label">📝 Catatan Pribadiku</div>
                        <p>{selfCompass.operating_manual.custom_notes}</p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Sacral Authority Check */}
                <section className="compass-card">
                  <div className="compass-card-head">
                    <div>
                      <h2 className="compass-card-title">🔥 Tes Insting Sacral (Wait to Respond)</h2>
                      <p className="compass-card-sub">
                        Berhenti berdebat di Ajna: hadapkan dirimu pada 1 opsi nyata, lalu catat respons perut spontanmu
                      </p>
                    </div>
                    <span className="compass-header-badge">
                      {sacralStats.gas} Gas • {sacralStats.berat} Berat
                    </span>
                  </div>

                  <div className="compass-sacral-form">
                    <input
                      type="text"
                      className="modern-input"
                      placeholder="cth: Lamar posisi Jr QA di PT X / Ambil kursus automation ini..."
                      value={sacralQ}
                      onChange={(e) => setSacralQ(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && sacralQ.trim()) {
                          void handleSacralSubmit('gas');
                        }
                      }}
                    />
                    <input
                      type="text"
                      className="modern-input"
                      placeholder="Catatan singkat alasan/konteks (opsional)..."
                      value={sacralNote}
                      onChange={(e) => setSacralNote(e.target.value)}
                    />
                    <div className="compass-sacral-btns">
                      <button
                        type="button"
                        className="btn-sacral-gas"
                        disabled={sacralBusy}
                        onClick={() => void handleSacralSubmit('gas')}
                      >
                        🔥 Gas (Satisfied)
                      </button>
                      <button
                        type="button"
                        className="btn-sacral-berat"
                        disabled={sacralBusy}
                        onClick={() => void handleSacralSubmit('berat')}
                      >
                        🧱 Berat (Frustrated)
                      </button>
                    </div>
                  </div>

                  <div className="compass-sacral-list">
                    {sacralStats.checks.length === 0 ? (
                      <div className="tasks-group-empty">
                        Belum ada catatan Sacral Check. Saat bingung memilih opsi nyata, tes respons perutmu di atas!
                      </div>
                    ) : (
                      sacralStats.checks.map((item) => (
                        <div key={item.id} className={`compass-sacral-row is-${item.response}`}>
                          <span className={`sacral-pill is-${item.response}`}>
                            {item.response === 'gas' ? '🔥 GAS' : '🧱 BERAT'}
                          </span>
                          <div className="sacral-row-body">
                            <div className="sacral-row-q">{item.question}</div>
                            {(item.note || item.created_at) && (
                              <div className="sacral-row-meta">
                                {item.note && <span>{item.note}</span>}
                                {item.note && item.created_at && <span> • </span>}
                                {item.created_at && <span>{getShortWibDateTime(item.created_at)}</span>}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn-bank-del"
                            title="Hapus catatan"
                            onClick={() => void deleteSacralCheck(item.id)}
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {/* TAB 2: 7 PETA KEPRIBADIAN */}
        {compassTab === 'systems' && (
          <div className="compass-tab-pane">
            <section className="compass-card">
              <div className="compass-card-head">
                <div>
                  <h2 className="compass-card-title">🗺️ Ringkasan Peta Dasar Lintas Sistem</h2>
                  <p className="compass-card-sub">Sintesis lengkap dari data kelahiran {selfCompass.identity.birth_date}</p>
                </div>
              </div>
              <div className="compass-table-wrap">
                <table className="compass-table">
                  <thead>
                    <tr>
                      <th>Sistem</th>
                      <th>Hasil Utama</th>
                      <th>Kata Kunci Inti</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selfCompass.systems_overview.map((sys) => (
                      <tr key={sys.key}>
                        <td>
                          <strong>
                            {sys.icon} {sys.name}
                          </strong>
                        </td>
                        <td>{sys.result}</td>
                        <td>{sys.keywords}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="compass-systems-grid">
              {selfCompass.systems_overview.map((sys) => (
                <section key={sys.key} className="compass-card">
                  <div className="compass-sys-head">
                    <span className="compass-sys-icon">{sys.icon}</span>
                    <div>
                      <h3 className="compass-sys-title">{sys.name}</h3>
                      <div className="compass-sys-result">{sys.result}</div>
                    </div>
                  </div>
                  <ul className="compass-detail-list">
                    {sys.details.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <section className="compass-card">
              <div className="compass-card-head">
                <div>
                  <h2 className="compass-card-title">🌊 Empat Pilar BaZi (Four Pillars of Destiny)</h2>
                  <p className="compass-card-sub">
                    Day Master Gui Water (Air Yin) • Pola Air Kuat vs Api Kuat • Penyeimbang: Elemen Kayu
                  </p>
                </div>
              </div>
              <div className="compass-table-wrap">
                <table className="compass-table">
                  <thead>
                    <tr>
                      <th>Pilar</th>
                      <th>Batang Langit (Stem)</th>
                      <th>Cabang Bumi (Branch)</th>
                      <th>Elemen &amp; Peran</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selfCompass.bazi_pillars.map((row) => (
                      <tr key={row.pillar}>
                        <td>
                          <strong>{row.pillar}</strong>
                        </td>
                        <td>{row.stem}</td>
                        <td>{row.branch}</td>
                        <td>{row.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: HUMAN DESIGN 5/1 */}
        {compassTab === 'hd' && (
          <div className="compass-tab-pane">
            <div className="compass-hd-layout">
              <section className="compass-card">
                <div className="compass-card-head">
                  <div>
                    <h2 className="compass-card-title">⚡ Properti Human Design</h2>
                    <p className="compass-card-sub">Jovian Archive • 24 Juni 2002, 00:30 WIB • Bengkulu</p>
                  </div>
                </div>

                <div className="compass-hd-props-grid">
                  <div className="hd-prop-box">
                    <span className="hd-prop-lbl">Type &amp; Strategy</span>
                    <strong>
                      {selfCompass.human_design.type} — {selfCompass.human_design.strategy}
                    </strong>
                  </div>
                  <div className="hd-prop-box">
                    <span className="hd-prop-lbl">Authority</span>
                    <strong>{selfCompass.human_design.authority}</strong>
                  </div>
                  <div className="hd-prop-box">
                    <span className="hd-prop-lbl">Signature / Not-Self</span>
                    <strong>
                      {selfCompass.human_design.signature} / {selfCompass.human_design.not_self}
                    </strong>
                  </div>
                  <div className="hd-prop-box">
                    <span className="hd-prop-lbl">Profile &amp; Definition</span>
                    <strong>
                      {selfCompass.human_design.profile} • {selfCompass.human_design.definition}
                    </strong>
                  </div>
                  <div className="hd-prop-box is-wide">
                    <span className="hd-prop-lbl">Incarnation Cross</span>
                    <strong>{selfCompass.human_design.incarnation_cross}</strong>
                  </div>
                  <div className="hd-prop-box is-wide">
                    <span className="hd-prop-lbl">Variable</span>
                    <strong>{selfCompass.human_design.variable}</strong>
                  </div>
                </div>

                <div className="compass-subblock">
                  <h3>🔌 Channel Terdefinisi &amp; Split Definition</h3>
                  <p className="compass-split-note">{selfCompass.human_design.split_note}</p>
                  <ul className="compass-detail-list">
                    {selfCompass.human_design.defined_channels.map((ch, idx) => (
                      <li key={idx}>{ch}</li>
                    ))}
                  </ul>
                </div>
              </section>

              <section className="compass-card compass-chart-card">
                <div className="compass-card-head">
                  <div>
                    <h2 className="compass-card-title">🖼️ Bodygraph Chart</h2>
                    <p className="compass-card-sub">Klik gambar untuk lihat ukuran penuh</p>
                  </div>
                  <button
                    type="button"
                    className="btn-subtle-pill"
                    onClick={() => chartFileInputRef.current?.click()}
                  >
                    📷 Ganti Chart
                  </button>
                  <input
                    ref={chartFileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleChartUpload(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                {!chartImgError ? (
                  <img
                    src={chartImgUrl}
                    alt="Human Design Bodygraph Rofid Nasif Annafie"
                    className="compass-hd-image"
                    onClick={() => window.open(chartImgUrl, '_blank', 'noopener,noreferrer')}
                    onError={() => setChartImgError(true)}
                  />
                ) : (
                  <div className="tasks-group-empty">
                    Gambar Bodygraph belum tersedia di media. Klik <strong>📷 Ganti Chart</strong> untuk mengunggahnya.
                  </div>
                )}
              </section>
            </div>

            <section className="compass-card">
              <div className="compass-card-head">
                <div>
                  <h2 className="compass-card-title">🫧 4 Pusat Energi Terbuka (Open Centers)</h2>
                  <p className="compass-card-sub">Area paling sensitif terhadap pengondisian lingkungan &amp; relasi</p>
                </div>
              </div>
              <div className="compass-open-grid">
                {selfCompass.human_design.open_centers.map((oc) => (
                  <div key={oc.name} className="compass-open-card">
                    <div className="open-center-title">{oc.name}</div>
                    <p className="open-center-trap">
                      <strong>Jebakan:</strong> {oc.trap}
                    </p>
                    <p className="open-center-remedy">
                      <strong>Penawar:</strong> {oc.remedy}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: SHADOW SIDE & PROTOKOL */}
        {compassTab === 'shadow' && (
          <div className="compass-tab-pane">
            <div className="compass-shadow-grid">
              {selfCompass.shadow_protocols.map((sh) => {
                const isActiveMode = selfCompass.current_mode === sh.id;
                return (
                  <section key={sh.id} className={`compass-card compass-shadow-card ${isActiveMode ? 'is-active-shadow' : ''}`}>
                    <div className="compass-shadow-head">
                      <div className="compass-sys-head">
                        <span className="compass-sys-icon">{sh.icon}</span>
                        <div>
                          <h3 className="compass-sys-title">{sh.title}</h3>
                          <div className="compass-sys-result">{sh.sources}</div>
                        </div>
                      </div>
                      {isActiveMode && <span className="compass-active-flag">Aktif Sekarang</span>}
                    </div>

                    <p className="compass-shadow-symptom">{sh.symptom}</p>

                    <ol className="compass-shadow-steps">
                      {sh.steps.map((st, idx) => (
                        <li key={idx}>{st}</li>
                      ))}
                    </ol>

                    <div className="compass-shadow-actions">
                      <button
                        type="button"
                        className="btn-subtle-pill"
                        onClick={() => {
                          if (
                            sh.id === 'paralysis' ||
                            sh.id === 'impulsive' ||
                            sh.id === 'emotional_wall' ||
                            sh.id === 'safe_vs_free'
                          ) {
                            void setCompassMode(sh.id);
                          }
                        }}
                      >
                        {isActiveMode ? '✓ Sedang Dipantau' : 'Tandakan Kondisi Ini'}
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => switchView(sh.action_view)}
                      >
                        {sh.action_label} →
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
