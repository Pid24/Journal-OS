import React, { useEffect, useState } from 'react';
import { PARTNER_AFFIRMATION_PRESETS } from '../../data/presets';
import { useApp } from '../../state/AppContext';
import type { PartnerVisionData } from '../../types/models';
import { copyToClipboard } from '../../utils/sound';

export const PartnerVisionModal: React.FC = () => {
  const {
    modal,
    setModal,
    currentView,
    partnerVision,
    savePartnerVisionData,
    triggerInsertPartnerAffirmation,
    showToast,
  } = useApp();

  const isOpen = modal.type === 'partnerVision';
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<PartnerVisionData>(partnerVision);

  useEffect(() => {
    if (!isOpen) return;
    setEditing(false);
    setSaving(false);
    setDraft(partnerVision);
  }, [isOpen, partnerVision]);

  if (!isOpen) return null;

  const activeAffirmation = (partnerVision.affirmation || PARTNER_AFFIRMATION_PRESETS[0]).trim();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const ok = await savePartnerVisionData(draft);
      if (ok) {
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInsertNow = () => {
    const inserted = triggerInsertPartnerAffirmation(activeAffirmation);
    if (inserted) {
      setModal({ type: 'none' });
    }
  };

  const handleCopyAffirmation = async () => {
    const ok = await copyToClipboard(activeAffirmation);
    showToast(ok ? '✓ Kalimat afirmasi disalin ke clipboard!' : 'Gagal menyalin teks.');
  };

  const formatUpdatedLabel = (iso?: string): string => {
    if (!iso) return 'Draft awal — silakan sesuaikan kapan saja';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return `Diperbarui: ${iso}`;
    return `Terakhir diperbarui: ${dt.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} WIB`;
  };

  return (
    <div
      id="modal-partner-vision"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="partner-vision-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card partner-vision-modal-card">
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="partner-vision-title" className="comic-modal-title">
              🕊️ Visi Pasangan &amp; Kesiapan Diri
            </h3>
            <p className="comic-modal-subtitle">
              Ditulis sekali, diperbarui seperlunya — dibaca dengan tenang dan ikhlas.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn-secondary pv-mode-toggle-btn"
              onClick={() => {
                if (editing) {
                  setDraft(partnerVision);
                  setEditing(false);
                } else {
                  setDraft(partnerVision);
                  setEditing(true);
                }
              }}
            >
              {editing ? '📖 Mode Baca' : '✏️ Mode Edit'}
            </button>
            <button
              type="button"
              className="btn-modal-close"
              onClick={() => setModal({ type: 'none' })}
              title="Tutup Modal"
            >
              ✕
            </button>
          </div>
        </div>

        {!editing ? (
          <>
            <div className="comic-modal-body partner-vision-body">
              <div className="pv-affirmation-box">
                <div className="pv-affirmation-top">
                  <span className="pv-section-kicker">✨ Kalimat Afirmasi Harian (Opsional untuk Jurnal)</span>
                  <div className="pv-affirmation-actions">
                    <button
                      type="button"
                      className="btn-subtle-pill"
                      onClick={() => void handleCopyAffirmation()}
                      title="Salin kalimat afirmasi"
                    >
                      📋 Salin
                    </button>
                    {currentView === 'journal' && (
                      <button
                        type="button"
                        className="btn-primary pv-btn-insert-journal"
                        onClick={handleInsertNow}
                      >
                        ✨ Tempel ke Jurnal Hari Ini
                      </button>
                    )}
                  </div>
                </div>
                <p className="pv-affirmation-quote">"{activeAffirmation}"</p>
              </div>

              <div className="pv-grid">
                <div className="pv-card">
                  <div className="pv-card-label">1. Nilai Inti &amp; Karakter</div>
                  <div className="pv-card-text">
                    {partnerVision.core_values?.trim() || 'Belum diisi.'}
                  </div>
                </div>
                <div className="pv-card">
                  <div className="pv-card-label">2. Keseharian &amp; Kecocokan</div>
                  <div className="pv-card-text">
                    {partnerVision.daily_fit?.trim() || 'Belum diisi.'}
                  </div>
                </div>
                <div className="pv-card">
                  <div className="pv-card-label">3. Preferensi Wajar (Opsional)</div>
                  <div className="pv-card-text">
                    {partnerVision.physical_pref?.trim() || 'Belum diisi.'}
                  </div>
                </div>
                <div className="pv-card">
                  <div className="pv-card-label">4. Komitmen Kesiapan Diriku</div>
                  <div className="pv-card-text">
                    {partnerVision.self_readiness?.trim() || 'Belum diisi.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="comic-modal-footer partner-vision-footer">
              <span className="pv-updated-hint">{formatUpdatedLabel(partnerVision.updated_at)}</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setDraft(partnerVision);
                    setEditing(true);
                  }}
                >
                  ✏️ Edit Blok Ini
                </button>
                <button type="button" className="btn-primary" onClick={() => setModal({ type: 'none' })}>
                  Tutup
                </button>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void handleSave(e)}>
            <div className="comic-modal-body partner-vision-body">
              <div className="modal-form-group">
                <label className="modal-label">
                  ✨ Kalimat Afirmasi Harian (1 kalimat singkat untuk tombol ✨ Sisip Afirmasi)
                </label>
                <input
                  type="text"
                  className="modern-input"
                  maxLength={400}
                  placeholder="Tuliskan 1 kalimat syukur kesiapan dirimu..."
                  value={draft.affirmation}
                  onChange={(e) => setDraft((p) => ({ ...p, affirmation: e.target.value }))}
                />
                <div className="pv-preset-row">
                  <span className="pv-preset-label">Pilihan cepat:</span>
                  {PARTNER_AFFIRMATION_PRESETS.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="btn-subtle-pill"
                      onClick={() => setDraft((p) => ({ ...p, affirmation: preset }))}
                      title={preset}
                    >
                      Variasi {idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pv-grid">
                <div className="modal-form-group">
                  <label className="modal-label">1. Nilai Inti &amp; Karakter</label>
                  <textarea
                    rows={4}
                    className="modern-input pv-textarea"
                    value={draft.core_values}
                    onChange={(e) => setDraft((p) => ({ ...p, core_values: e.target.value }))}
                  />
                </div>
                <div className="modal-form-group">
                  <label className="modal-label">2. Keseharian &amp; Kecocokan</label>
                  <textarea
                    rows={4}
                    className="modern-input pv-textarea"
                    value={draft.daily_fit}
                    onChange={(e) => setDraft((p) => ({ ...p, daily_fit: e.target.value }))}
                  />
                </div>
                <div className="modal-form-group">
                  <label className="modal-label">3. Preferensi Wajar (Opsional)</label>
                  <textarea
                    rows={3}
                    className="modern-input pv-textarea"
                    value={draft.physical_pref}
                    onChange={(e) => setDraft((p) => ({ ...p, physical_pref: e.target.value }))}
                  />
                </div>
                <div className="modal-form-group">
                  <label className="modal-label">4. Komitmen Kesiapan Diriku</label>
                  <textarea
                    rows={3}
                    className="modern-input pv-textarea"
                    value={draft.self_readiness}
                    onChange={(e) => setDraft((p) => ({ ...p, self_readiness: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div className="comic-modal-footer partner-vision-footer">
              <span className="pv-updated-hint">Tersimpan privat di SQLite lokal &amp; ikut backup .ZIP</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setDraft(partnerVision);
                    setEditing(false);
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : '💾 Simpan & Kembali ke Mode Baca'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
