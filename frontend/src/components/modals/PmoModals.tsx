import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useApp } from '../../state/AppContext';
import { getLocalIsoOffsetSuffix } from '../../utils/date';
import { playHapticSound } from '../../utils/sound';

function toLocalDateTimeInputValue(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export const PmoRelapseModal: React.FC = () => {
  const { modal, setModal, loadPmoTracker, showToast } = useApp();
  const isOpen = modal.type === 'pmoRelapse';

  const [dtVal, setDtVal] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [trigger, setTrigger] = useState('Bosan / Tidak ada aktivitas terarah');
  const [mood, setMood] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDtVal(toLocalDateTimeInputValue(new Date()));
    setMood('');
    setNotes('');
    setSubmitting(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dtVal || submitting) return;
    setSubmitting(true);
    try {
      await api.logPmoRelapse({
        relapse_at: dtVal + getLocalIsoOffsetSuffix(),
        trigger,
        mood_before: mood.trim(),
        notes: notes.trim(),
      });
      setModal({ type: 'none' });
      playHapticSound('lock');
      showToast('Relapse dicatat. Tarik napas dalam-dalam, segera bangkit & pulihkan fokus!');
      await loadPmoTracker();
    } catch {
      showToast('Gagal mencatat relapse.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-pmo-relapse"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pmo-relapse-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '480px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="pmo-relapse-title" className="comic-modal-title" style={{ color: 'var(--danger, #ef4444)' }}>
              ⚠️ Catat Relapse PMO
            </h3>
            <p className="comic-modal-subtitle">
              Jujur pada diri sendiri. Relapse adalah data evaluasi, bukan vonis gagal.
            </p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="comic-modal-body">
            <div className="modal-form-group">
              <label className="modal-label">
                Tanggal &amp; Waktu Relapse <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input type="datetime-local" className="modern-input" required value={dtVal} onChange={(e) => setDtVal(e.target.value)} />
            </div>
            <div className="modal-form-group">
              <label className="modal-label">
                Pemicu Utama (Trigger) <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <select className="modern-input" required value={trigger} onChange={(e) => setTrigger(e.target.value)}>
                <option value="Bosan / Tidak ada aktivitas terarah">🥱 Bosan / Menganggur tanpa target jelas</option>
                <option value="Kelelahan fisik / Kurang tidur / Begadang">🌙 Kelelahan fisik / Kurang tidur / Begadang</option>
                <option value="Stres / Cemas masa depan & CPNS / Overthinking">🧠 Stres / Overthinking masa depan / Cemas CPNS</option>
                <option value="Scrolling medsos / Trigger visual konten vulgar">📱 Scrolling medsos / Trigger visual tidak sengaja</option>
                <option value="Sendirian di kamar tertutup bersama HP/Laptop">🚪 Sendirian di kamar tertutup bersama HP</option>
                <option value="Chaser effect (dorongan berulang pasca relapse baru)">⚡ Chaser effect (dorongan berulang 1-3 hari pertama)</option>
                <option value="Kesepian / Kebutuhan emosional belum tersalurkan">💭 Kesepian / Butuh teman bicara</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div className="modal-form-group">
              <label className="modal-label">Suasana Hati Sebelum Kejadian</label>
              <input
                type="text"
                className="modern-input"
                placeholder="Misal: Lelah, suntuk, kesepian, overthinking..."
                value={mood}
                onChange={(e) => setMood(e.target.value)}
              />
            </div>
            <div className="modal-form-group">
              <label className="modal-label">Catatan Refleksi &amp; Rencana Perbaikan</label>
              <textarea
                className="modern-input"
                rows={3}
                placeholder="Apa yang terjadi dan bagaimana mengantisipasinya ke depan?"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="comic-modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={submitting}
              style={{ background: 'var(--danger, #ef4444)', borderColor: 'var(--danger, #ef4444)' }}
            >
              Simpan &amp; Reset Timer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PmoSosModal: React.FC = () => {
  const { modal, setModal, showToast } = useApp();
  const isOpen = modal.type === 'pmoSos';
  const [phase, setPhase] = useState<'inhale' | 'hold' | 'exhale'>('inhale');

  useEffect(() => {
    if (!isOpen) return;
    playHapticSound('check');
    let timerId = 0;
    let state = 0;

    const run = () => {
      if (state === 0) {
        setPhase('inhale');
        state = 1;
        timerId = window.setTimeout(run, 4000);
      } else if (state === 1) {
        setPhase('hold');
        state = 2;
        timerId = window.setTimeout(run, 7000);
      } else {
        setPhase('exhale');
        state = 0;
        timerId = window.setTimeout(run, 8000);
      }
    };
    run();
    return () => window.clearTimeout(timerId);
  }, [isOpen]);

  if (!isOpen) return null;

  const phaseText =
    phase === 'inhale'
      ? 'Tarik Napas... (4s)'
      : phase === 'hold'
        ? 'Tahan Napas... (7s)'
        : 'Hembuskan Perlahan... (8s)';

  return (
    <div
      id="modal-pmo-sos"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pmo-sos-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card pmo-sos-card" style={{ maxWidth: '500px' }}>
        <div className="comic-modal-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div className="comic-modal-title-wrap">
            <h3 id="pmo-sos-title" className="comic-modal-title" style={{ color: '#f59e0b' }}>
              🚨 Bantuan Darurat Nafsu (SOS Urge)
            </h3>
            <p className="comic-modal-subtitle">
              Dorongan dopamin memuncak hanya 10–15 menit. Tahan dan alihkan sekarang!
            </p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <div className="comic-modal-body" style={{ paddingTop: '10px' }}>
          <div className="pmo-breathing-wrap">
            <div className={`pmo-breathing-circle ${phase}`}>
              <span className="breathing-phase-text">{phaseText}</span>
            </div>
            <span className="breathing-instruction">Metode 4-7-8: Tenangkan sistem saraf simpatikmu</span>
          </div>

          <div className="pmo-sos-actions-box">
            <div className="sos-action-item">
              <span className="sos-num">1</span>
              <div className="sos-text">
                <strong>Tinggalkan Kasur / Ruangan:</strong> Letakkan HP di meja luar, buka pintu, dan berdiri sekarang juga.
              </div>
            </div>
            <div className="sos-action-item">
              <span className="sos-num">2</span>
              <div className="sos-text">
                <strong>Thermal Shock (Air Dingin / Wudhu):</strong> Basuh muka dengan air dingin atau ambil air wudhu untuk memutus siklus arousal.
              </div>
            </div>
            <div className="sos-action-item">
              <span className="sos-num">3</span>
              <div className="sos-text">
                <strong>Bakar Energi (15x Wall Push-up):</strong> Alihkan darah dari area genital ke otot motorik besar tubuhmu.
              </div>
            </div>
            <div className="sos-action-item">
              <span className="sos-num">4</span>
              <div className="sos-text">
                <strong>Ingat Impianmu:</strong> Kutil HPV sembuh total, berat badan bugar 70kg, lolos CPNS, dan memuliakan calon istri kelak!
              </div>
            </div>
          </div>
        </div>

        <div className="comic-modal-footer">
          <button
            type="button"
            className="btn-primary"
            style={{ width: '100%' }}
            onClick={() => {
              setModal({ type: 'none' });
              playHapticSound('unlock');
              showToast('🏆 Luar biasa! Kamu berhasil menaklukkan dorongan nafsu dan tetap istiqomah!');
            }}
          >
            ✓ Saya Berhasil Melewati Dorongan Ini!
          </button>
        </div>
      </div>
    </div>
  );
};

export const PmoResetModal: React.FC = () => {
  const { modal, setModal, pmoData, loadPmoTracker, showToast } = useApp();
  const isOpen = modal.type === 'pmoReset';
  const [dtVal, setDtVal] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (pmoData?.clean_since) {
      const cd = new Date(pmoData.clean_since);
      if (!isNaN(cd.getTime())) {
        setDtVal(toLocalDateTimeInputValue(cd));
        return;
      }
    }
    setDtVal(toLocalDateTimeInputValue(new Date()));
  }, [isOpen, pmoData]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dtVal || submitting) return;
    setSubmitting(true);
    try {
      await api.resetPmoCleanSince(dtVal + getLocalIsoOffsetSuffix());
      setModal({ type: 'none' });
      showToast('✓ Waktu awal bersih berhasil diperbarui!');
      await loadPmoTracker();
    } catch {
      showToast('Gagal memperbarui waktu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-pmo-reset"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pmo-reset-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '420px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="pmo-reset-title" className="comic-modal-title">⏱️ Sesuaikan Waktu Bersih</h3>
            <p className="comic-modal-subtitle">Ubah tanggal &amp; jam awal mula bersih dari PMO</p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="comic-modal-body">
            <div className="modal-form-group">
              <label className="modal-label">
                Waktu Awal Bersih (Clean Since) <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input type="datetime-local" className="modern-input" required value={dtVal} onChange={(e) => setDtVal(e.target.value)} />
            </div>
          </div>
          <div className="comic-modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              Perbarui Waktu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
