import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../state/AppContext';
import type { SelfCompassData } from '../types/models';
import { buildSelfCompassAiContext } from '../utils/compassHelpers';
import { copyToClipboard } from '../utils/sound';
import { sanitizeSafeMediaUrl } from '../utils/text';

export const KompasPage: React.FC = () => {
  const {
    selfCompass,
    saveSelfCompassData,
    pmoData,
    ibadahState,
    schedule,
    careerRoadmap,
    tasks,
    journalArchive,
    showToast,
  } = useApp();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<SelfCompassData | null>(null);
  const [chartImgError, setChartImgError] = useState(false);
  const chartFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selfCompass && !editing) {
      setDraft(selfCompass);
    }
  }, [editing, selfCompass]);

  if (!selfCompass) {
    return (
      <div id="view-compass" className="app-view">
        <div className="page-container">
          <div className="analytics-loading-card">Memuat Profil &amp; Kompas Diri...</div>
        </div>
      </div>
    );
  }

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
    showToast(ok ? '🤖 Konteks Profil Diri + Kondisi Hari Ini disalin!' : '⚠️ Gagal menyalin ke clipboard.');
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

  return (
    <div id="view-compass" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🧭</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Kompas Diri (Profil Kepribadian)</h1>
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
              title="Salin profil kepribadian + ringkasan kondisi Journal OS untuk ditempel ke AI"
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
                  setEditing(true);
                }
              }}
            >
              <span>{editing ? '📖 Mode Baca' : '✏️ Edit Profil'}</span>
            </button>
          </div>
        </div>

        <div className="compass-tab-pane">
          {editing && draft ? (
            <form className="compass-edit-card" onSubmit={(e) => void handleSaveManual(e)}>
              <div className="compass-edit-head">
                <h3>✏️ Edit Profil &amp; Catatan Pribadi</h3>
                <p>Sesuaikan ringkasan karakter atau tambahkan catatan baru tentang dirimu sendiri.</p>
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
                  <label className="modal-label">🔥 Cara Ambil Keputusan (Sacral Authority)</label>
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
                  <label className="modal-label">📝 Catatan Pribadi Tambahan</label>
                  <textarea
                    className="modern-input"
                    rows={3}
                    placeholder="Tambahkan pola atau pengamatan baru tentang dirimu..."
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
                  {saving ? 'Menyimpan...' : '💾 Simpan Profil'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* 1. Ringkasan Inti */}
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

              {/* 2. Manual Cara Kerja */}
              <section className="compass-card">
                <div className="compass-card-head">
                  <div>
                    <h2 className="compass-card-title">📖 Gambaran &amp; Cara Menyikapiku</h2>
                    <p className="compass-card-sub">Referensi ringkas karakter pribadi — pola kerja, keputusan, rezeki, dan komunikasi</p>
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

              {/* 3. Ringkasan Peta Kepribadian */}
              <section className="compass-card">
                <div className="compass-card-head">
                  <div>
                    <h2 className="compass-card-title">🗺️ Ringkasan {selfCompass.systems_overview.length} Sistem Kepribadian</h2>
                    <p className="compass-card-sub">Data referensi lintas sistem berdasarkan kelahiran {selfCompass.identity.birth_date}</p>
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

                <details className="compass-details-disclosure">
                  <summary className="compass-details-summary">Lihat rincian tiap sistem &amp; 4 Pilar BaZi</summary>
                  <div className="compass-details-body">
                    <div className="compass-systems-grid">
                      {selfCompass.systems_overview.map((sys) => (
                        <div key={sys.key} className="compass-manual-item">
                          <div className="manual-label">
                            {sys.icon} {sys.name}
                          </div>
                          <ul className="compass-detail-list">
                            {sys.details.map((d, idx) => (
                              <li key={idx}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>

                    <div className="compass-table-wrap" style={{ marginTop: '12px' }}>
                      <table className="compass-table">
                        <thead>
                          <tr>
                            <th>Pilar BaZi</th>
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
                  </div>
                </details>
              </section>

              {/* 4. Human Design & Chart */}
              <div className="compass-hd-layout">
                <section className="compass-card">
                  <div className="compass-card-head">
                    <div>
                      <h2 className="compass-card-title">⚡ Human Design ({selfCompass.human_design.type} {selfCompass.human_design.profile.split(' ')[0]})</h2>
                      <p className="compass-card-sub">Jovian Archive • {selfCompass.identity.birth_date}</p>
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
                  </div>

                  <details className="compass-details-disclosure">
                    <summary className="compass-details-summary">Lihat Channel Terdefinisi &amp; 4 Open Centers</summary>
                    <div className="compass-details-body">
                      <p className="compass-split-note" style={{ marginBottom: '8px' }}>
                        {selfCompass.human_design.split_note}
                      </p>
                      <ul className="compass-detail-list" style={{ marginBottom: '12px' }}>
                        {selfCompass.human_design.defined_channels.map((ch, idx) => (
                          <li key={idx}>{ch}</li>
                        ))}
                      </ul>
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
                    </div>
                  </details>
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

              {/* 5. Shadow Side (Bacaan Referensi Statis) */}
              <section className="compass-card">
                <div className="compass-card-head">
                  <div>
                    <h2 className="compass-card-title">🛡️ Sisi Bayangan (Shadow Side) yang Perlu Diwaspadai</h2>
                    <p className="compass-card-sub">Pola jebakan alami dan pengingat cara mengatasinya</p>
                  </div>
                </div>
                <div className="compass-shadow-grid">
                  {selfCompass.shadow_protocols.map((sh) => (
                    <div key={sh.id} className="compass-manual-item">
                      <div className="manual-label">
                        {sh.icon} {sh.title}
                      </div>
                      <div className="compass-sys-result" style={{ marginBottom: '6px' }}>
                        {sh.sources}
                      </div>
                      <p style={{ marginBottom: '8px' }}>{sh.symptom}</p>
                      <ol className="compass-shadow-steps">
                        {sh.steps.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
