import React, { useEffect, useState } from 'react';
import { useApp } from '../../state/AppContext';

export const ComicModal: React.FC = () => {
  const { modal, setModal, comics, saveComicItem, showToast } = useApp();
  const isOpen = modal.type === 'comic';
  const existing = isOpen && modal.comicId ? comics.find((c) => c.id === modal.comicId) : undefined;

  const [title, setTitle] = useState('');
  const [type, setType] = useState('Manhwa');
  const [chapter, setChapter] = useState(1);
  const [status, setStatus] = useState('reading');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (existing) {
      setTitle(existing.title || '');
      setType(existing.type || 'Manhwa');
      setChapter(Math.max(1, existing.last_chapter || 1));
      setStatus(existing.status || 'reading');
      setUrl(existing.url || '');
      setNotes(existing.notes || '');
    } else {
      setTitle('');
      setType('Manhwa');
      setChapter(1);
      setStatus('reading');
      setUrl('');
      setNotes('');
    }
    setSubmitting(false);
  }, [existing, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Judul komik tidak boleh kosong.');
      return;
    }
    setSubmitting(true);
    try {
      await saveComicItem({
        ...(existing ? { id: existing.id } : {}),
        title: cleanTitle,
        type,
        last_chapter: Math.max(1, Number(chapter) || 1),
        status,
        url: url.trim(),
        notes: notes.trim(),
      });
      setModal({ type: 'none' });
    } catch {
      showToast('Gagal menyimpan komik.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="modal-comic"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comic-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card">
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="comic-modal-title" className="comic-modal-title">
              {existing ? `✏️ Edit ${existing.title}` : '➕ Tambah Komik Baru'}
            </h3>
            <p className="comic-modal-subtitle">Pantau progress bacaan chapter komik favoritmu</p>
          </div>
          <button type="button" className="btn-modal-close" onClick={() => setModal({ type: 'none' })} title="Tutup Modal">
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="comic-modal-body">
            <div className="modal-form-group">
              <label className="modal-label">
                Judul Komik <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                type="text"
                className="modern-input"
                placeholder="Contoh: Solo Leveling : Ragnarok"
                required
                autoFocus
                autoComplete="off"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1.1 }}>
                <label className="modal-label">Tipe Komik</label>
                <select className="modern-input" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="Manhwa">🇰🇷 Manhwa</option>
                  <option value="Manhua">🇨🇳 Manhua</option>
                  <option value="Manga">🇯🇵 Manga</option>
                  <option value="Comic">🇺🇸 Western Comic</option>
                </select>
              </div>
              <div className="modal-form-group" style={{ flex: 0.7 }}>
                <label className="modal-label">Chapter Terakhir</label>
                <input
                  type="number"
                  className="modern-input"
                  min={1}
                  required
                  value={chapter}
                  onChange={(e) => setChapter(Math.max(1, parseInt(e.target.value, 10) || 1))}
                />
              </div>
            </div>

            <div className="modal-form-row">
              <div className="modal-form-group" style={{ flex: 1 }}>
                <label className="modal-label">Status Baca</label>
                <select className="modern-input" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="reading">📖 Sedang Dibaca</option>
                  <option value="hiatus">⏸️ Hiatus</option>
                  <option value="completed">✅ Tamat</option>
                  <option value="planned">📌 Rencana Baca</option>
                </select>
              </div>
              <div className="modal-form-group" style={{ flex: 1.4 }}>
                <label className="modal-label">Link Baca (Opsional)</label>
                <input
                  type="url"
                  className="modern-input"
                  placeholder="https://..."
                  autoComplete="off"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-form-group">
              <label className="modal-label">Catatan (Opsional)</label>
              <input
                type="text"
                className="modern-input"
                placeholder="Arc favorit, jadwal rilis, atau kesan cerita..."
                autoComplete="off"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="comic-modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
              Batal
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              Simpan Komik
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
