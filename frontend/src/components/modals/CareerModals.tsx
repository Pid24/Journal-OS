import React, { useEffect, useState } from 'react';
import { useApp } from '../../state/AppContext';
import { getCareerDailyTargets } from '../../utils/careerHelpers';
import { generateId } from '../../utils/text';

function linesToList(val: string): string[] {
  return val
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const CareerBranchModal: React.FC = () => {
  const { modal, setModal, careerRoadmap, upsertCareerBranch, showToast } = useApp();
  const isOpen = modal.type === 'careerBranch';
  const existing =
    isOpen && modal.branchId && careerRoadmap
      ? (careerRoadmap.branches || []).find((b) => b.id === modal.branchId)
      : undefined;

  const [icon, setIcon] = useState('🚀');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badge, setBadge] = useState('Jalur Alternatif');
  const [condition, setCondition] = useState('');
  const [targetMuara, setTargetMuara] = useState('muara_swasta');
  const [isPivot, setIsPivot] = useState(false);
  const [stepsText, setStepsText] = useState('');
  const [prosText, setProsText] = useState('');
  const [consText, setConsText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !careerRoadmap) return;
    if (existing) {
      setIcon(existing.icon || '🔀');
      setTitle(existing.title || '');
      setSubtitle(existing.subtitle || '');
      setBadge(existing.badge || '');
      setCondition(existing.condition || '');
      setTargetMuara(existing.target_muara || 'muara_swasta');
      setIsPivot(!!existing.is_pivot);
      setStepsText((existing.steps || []).join('\n'));
      setProsText((existing.pros || []).join('\n'));
      setConsText((existing.cons || []).join('\n'));
    } else {
      const nextLetter = String.fromCharCode(65 + (careerRoadmap.branches || []).length);
      setIcon('🚀');
      setTitle(`Cabang ${nextLetter} — `);
      setSubtitle('');
      setBadge('Jalur Alternatif');
      setCondition('');
      setTargetMuara('muara_swasta');
      setIsPivot(false);
      setStepsText('');
      setProsText('');
      setConsText('');
    }
    setSubmitting(false);
  }, [careerRoadmap, existing, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('⚠️ Judul cabang harus diisi');
      return;
    }
    setSubmitting(true);
    try {
      await upsertCareerBranch({
        id: existing?.id || `cabang_${generateId()}`,
        icon: icon.trim() || '🔀',
        title: cleanTitle,
        subtitle: subtitle.trim(),
        badge: badge.trim() || 'Jalur Opsi',
        condition: condition.trim(),
        target_muara: targetMuara || 'muara_swasta',
        is_pivot: isPivot,
        steps: linesToList(stepsText),
        pros: linesToList(prosText),
        cons: linesToList(consText),
      });
      setModal({ type: 'none' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-career-branch"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="career-branch-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '560px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="career-branch-modal-title" className="comic-modal-title">
              {existing ? `✏️ Edit ${existing.title}` : '🔀 Tambah Cabang Karier Baru'}
            </h3>
            <p className="comic-modal-subtitle">
              Cabang baru akan langsung tersambung ke diagram Mind Map beserta Pros &amp; Cons-nya
            </p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="comic-modal-body">
            <div className="modal-form-row">
              <div className="modal-form-group" style={{ width: '74px', flexShrink: 0 }}>
                <label className="modal-label">Ikon</label>
                <input type="text" className="modern-input" maxLength={4} value={icon} onChange={(e) => setIcon(e.target.value)} />
              </div>
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label">
                  Judul Cabang <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  className="modern-input"
                  placeholder="cth: Cabang D — Remote Startup Luar Negeri"
                  required
                  autoFocus
                  autoComplete="off"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1.2 }}>
                <label className="modal-label">Subjudul / Peran</label>
                <input
                  type="text"
                  className="modern-input"
                  placeholder="cth: Full-Stack / QA Remote USD"
                  autoComplete="off"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                />
              </div>
              <div className="modal-form-group" style={{ flex: 0.9 }}>
                <label className="modal-label">Label Badge</label>
                <input
                  type="text"
                  className="modern-input"
                  placeholder="cth: Eksplorasi Baru"
                  autoComplete="off"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1.2 }}>
                <label className="modal-label">Kondisi Pemicu (Kapan Diambil?)</label>
                <input
                  type="text"
                  className="modern-input"
                  placeholder="cth: Dapat tawaran remote / buka opsi luar"
                  autoComplete="off"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                />
              </div>
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label">Muara di Fase 3</label>
                <select className="modern-input" value={targetMuara} onChange={(e) => setTargetMuara(e.target.value)}>
                  <option value="muara_swasta">🚀 Jalur Swasta (Mid–Senior)</option>
                  <option value="muara_pns">🏛️ Jalur PNS / Stabilitas</option>
                  <option value="both">🔀 Keduanya (Jembatan Pivot)</option>
                </select>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={isPivot} onChange={(e) => setIsPivot(e.target.checked)} />
              <span>
                Tandai sebagai jalur <strong>Pivot / Jembatan Sementara</strong> (garis putus-putus)
              </span>
            </label>

            <div className="modal-form-group">
              <label className="modal-label">Langkah Eksekusi Tahun 1–2 (1 poin per baris)</label>
              <textarea className="modern-input" rows={3} value={stepsText} onChange={(e) => setStepsText(e.target.value)} />
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label" style={{ color: 'var(--success)' }}>✅ Pros / Kelebihan (1 poin per baris)</label>
                <textarea className="modern-input" rows={3} value={prosText} onChange={(e) => setProsText(e.target.value)} />
              </div>
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label" style={{ color: 'var(--warning)' }}>⚠️ Cons / Risiko (1 poin per baris)</label>
                <textarea className="modern-input" rows={3} value={consText} onChange={(e) => setConsText(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="comic-modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              Simpan Cabang
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const CareerDailyTargetModal: React.FC = () => {
  const { modal, setModal, careerRoadmap, upsertCareerDailyTarget, showToast } = useApp();
  const isOpen = modal.type === 'careerTarget';
  const existing =
    isOpen && modal.targetId && careerRoadmap
      ? getCareerDailyTargets(careerRoadmap).find((t) => t.id === modal.targetId)
      : undefined;

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tag, setTag] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (existing) {
      setTitle(existing.title || '');
      setNote(existing.target_note || '');
      setTag(existing.tag || '');
    } else {
      setTitle('');
      setNote('');
      setTag('');
    }
    setSubmitting(false);
  }, [existing, isOpen]);

  if (!isOpen) return null;

  const tagSuggestions = [
    ...new Set([
      'CPNS',
      'QA',
      'Dev',
      'Umum',
      ...((careerRoadmap?.branches || []).map((b) => b.title.split('—')[0].trim()).filter(Boolean)),
    ]),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const clean = title.trim();
    if (!clean) {
      showToast('⚠️ Judul target harian harus diisi');
      return;
    }
    setSubmitting(true);
    try {
      await upsertCareerDailyTarget({
        id: existing?.id || `dt_${generateId()}`,
        title: clean,
        target_note: note.trim(),
        tag: tag.trim(),
      });
      setModal({ type: 'none' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-career-daily-target"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="career-daily-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '480px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="career-daily-modal-title" className="comic-modal-title">
              {existing ? '✏️ Edit Target Harian' : '🎯 Tambah Target Harian Karier'}
            </h3>
            <p className="comic-modal-subtitle">
              Target ini muncul setiap hari di Beranda &amp; Tahap 1, lalu reset otomatis besok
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
                Target Harian <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                type="text"
                className="modern-input"
                placeholder="cth: Belajar materi & latihan soal CPNS"
                required
                autoFocus
                autoComplete="off"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1.2 }}>
                <label className="modal-label">Porsi / Durasi Harian (Opsional)</label>
                <input
                  type="text"
                  className="modern-input"
                  placeholder="cth: 1–2 jam fokus / Min. 1 lamaran"
                  autoComplete="off"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <div className="modal-form-group" style={{ flex: 0.9 }}>
                <label className="modal-label">Label / Cabang (Opsional)</label>
                <input
                  type="text"
                  className="modern-input"
                  list="cdt-tag-suggestions"
                  placeholder="cth: CPNS, QA, Dev"
                  autoComplete="off"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                />
                <datalist id="cdt-tag-suggestions">
                  {tagSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          <div className="comic-modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              Simpan Target
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
