import React, { useEffect, useState } from 'react';
import { useApp } from '../../state/AppContext';
import type { ScheduleWeekday } from '../../types/models';
import { getTodayDate, SCH_WEEKDAY_ORDER } from '../../utils/date';

const DAY_CHIPS: Array<{ code: ScheduleWeekday; label: string }> = [
  { code: 'sen', label: 'Sen' },
  { code: 'sel', label: 'Sel' },
  { code: 'rab', label: 'Rab' },
  { code: 'kam', label: 'Kam' },
  { code: 'jum', label: 'Jum' },
  { code: 'sab', label: 'Sab' },
  { code: 'min', label: 'Min' },
];

export const ScheduleBlockModal: React.FC = () => {
  const { modal, setModal, schedule, upsertScheduleBlock, deleteScheduleBlock, showToast } = useApp();
  const isOpen = modal.type === 'scheduleBlock';
  const existing =
    isOpen && modal.blockId && schedule ? schedule.blocks.find((b) => b.id === modal.blockId) : undefined;

  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [category, setCategory] = useState('karier');
  const [repeatType, setRepeatType] = useState<'weekly' | 'once'>('weekly');
  const [days, setDays] = useState<Set<ScheduleWeekday>>(() => new Set(SCH_WEEKDAY_ORDER));
  const [dateVal, setDateVal] = useState(getTodayDate());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (existing) {
      setTitle(existing.title || '');
      setStartTime(existing.start_time || '08:00');
      setEndTime(existing.end_time || '09:00');
      setCategory(existing.category || 'karier');
      setRepeatType(existing.repeat_type === 'once' ? 'once' : 'weekly');
      setDays(new Set(existing.days && existing.days.length ? existing.days : SCH_WEEKDAY_ORDER));
      setDateVal(existing.date || getTodayDate());
      setNotes(existing.notes || '');
    } else {
      const targetDate = modal.targetDate || '';
      setTitle('');
      setStartTime('09:00');
      setEndTime('10:00');
      setCategory('karier');
      setRepeatType(targetDate ? 'once' : 'weekly');
      setDays(new Set(SCH_WEEKDAY_ORDER));
      setDateVal(targetDate || getTodayDate());
      setNotes('');
    }
    setSubmitting(false);
  }, [existing, isOpen, modal]);

  if (!isOpen) return null;

  const applyPreset = (preset: 'all' | 'tue_fri' | 'mon_sat' | 'sun') => {
    const map: Record<typeof preset, ScheduleWeekday[]> = {
      all: ['sen', 'sel', 'rab', 'kam', 'jum', 'sab', 'min'],
      tue_fri: ['sel', 'rab', 'kam', 'jum'],
      mon_sat: ['sen', 'sab'],
      sun: ['min'],
    };
    setDays(new Set(map[preset]));
  };

  const toggleDay = (d: ScheduleWeekday) => {
    setDays((prev) => {
      const next = new Set(prev);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Nama kegiatan wajib diisi.');
      return;
    }
    if (!startTime || !endTime || endTime <= startTime) {
      showToast('Jam selesai harus lebih akhir dari jam mulai.');
      return;
    }
    if (repeatType === 'weekly' && days.size === 0) {
      showToast('Pilih minimal 1 hari pengulangan.');
      return;
    }
    if (repeatType === 'once' && !dateVal) {
      showToast('Pilih tanggal agenda terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      await upsertScheduleBlock({
        ...(existing ? { id: existing.id } : {}),
        title: cleanTitle,
        start_time: startTime,
        end_time: endTime,
        category,
        repeat_type: repeatType,
        days: repeatType === 'weekly' ? SCH_WEEKDAY_ORDER.filter((d) => days.has(d)) : [],
        date: repeatType === 'once' ? dateVal : '',
        notes: notes.trim(),
      });
      setModal({ type: 'none' });
    } catch {
      showToast('Gagal menyimpan jadwal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!existing || submitting) return;
    setSubmitting(true);
    try {
      const deleted = await deleteScheduleBlock(existing.id);
      if (deleted) setModal({ type: 'none' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-schedule-block"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sch-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '520px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="sch-modal-title" className="comic-modal-title">
              {existing ? '✎ Edit Blok Jadwal' : '📅 Tambah Blok Jadwal'}
            </h3>
            <p className="comic-modal-subtitle">Atur jam rutin berulang atau agenda khusus untuk 1 tanggal</p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="comic-modal-body">
            <div className="modal-form-group">
              <label className="modal-label">
                Nama Kegiatan / Jadwal <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                type="text"
                className="modern-input"
                placeholder="cth: 📘 Belajar CPNS / 🚗 Latihan Nyetir"
                required
                maxLength={120}
                autoFocus
                autoComplete="off"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label">
                  Jam Mulai <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input type="time" className="modern-input" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </div>
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label">
                  Jam Selesai <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input type="time" className="modern-input" required value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </div>
              <div className="modal-form-group" style={{ flex: 1.2 }}>
                <label className="modal-label">Kategori</label>
                <select className="modern-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="karier">💼 Karier &amp; Belajar</option>
                  <option value="ibadah">🕌 Ibadah</option>
                  <option value="kesehatan">🩺 Kesehatan &amp; Tidur</option>
                  <option value="agenda">🚗 Agenda / Keluarga</option>
                  <option value="santai">📚 Santai / Hiburan</option>
                  <option value="pribadi">📝 Pribadi</option>
                </select>
              </div>
            </div>

            <div className="modal-form-group">
              <label className="modal-label">Tipe Pengulangan</label>
              <div className="sch-repeat-toggle">
                <button
                  type="button"
                  className={`sch-repeat-opt ${repeatType === 'weekly' ? 'active' : ''}`}
                  onClick={() => setRepeatType('weekly')}
                >
                  🔁 Rutin Mingguan
                </button>
                <button
                  type="button"
                  className={`sch-repeat-opt ${repeatType === 'once' ? 'active' : ''}`}
                  onClick={() => setRepeatType('once')}
                >
                  📌 Khusus 1 Tanggal
                </button>
              </div>
            </div>

            {repeatType === 'weekly' ? (
              <div className="modal-form-group">
                <div className="sch-day-presets">
                  <button type="button" className="btn-subtle-pill" onClick={() => applyPreset('all')}>
                    Setiap Hari
                  </button>
                  <button type="button" className="btn-subtle-pill" onClick={() => applyPreset('tue_fri')}>
                    Sel–Jum
                  </button>
                  <button type="button" className="btn-subtle-pill" onClick={() => applyPreset('mon_sat')}>
                    Sen &amp; Sab
                  </button>
                  <button type="button" className="btn-subtle-pill" onClick={() => applyPreset('sun')}>
                    Minggu
                  </button>
                </div>
                <div className="sch-weekday-picker">
                  {DAY_CHIPS.map((d) => (
                    <button
                      key={d.code}
                      type="button"
                      className={`sch-day-chip ${days.has(d.code) ? 'active' : ''}`}
                      onClick={() => toggleDay(d.code)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="modal-form-group">
                <label className="modal-label">
                  Tanggal Agenda <span style={{ color: 'var(--danger)' }}>*</span>
                </label>
                <input type="date" className="modern-input" value={dateVal} onChange={(e) => setDateVal(e.target.value)} />
              </div>
            )}

            <div className="modal-form-group">
              <label className="modal-label">Catatan Singkat (Opsional)</label>
              <input
                type="text"
                className="modern-input"
                placeholder="cth: Kalau tidak jadi nganter, pakai buat baca buku..."
                maxLength={300}
                autoComplete="off"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="comic-modal-footer">
            {existing && (
              <button
                type="button"
                id="sch-modal-delete-btn"
                className="btn-secondary is-danger-outline"
                onClick={() => void handleDelete()}
                disabled={submitting}
                style={{ marginRight: 'auto' }}
              >
                🗑️ Hapus Jadwal
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              Simpan Jadwal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
