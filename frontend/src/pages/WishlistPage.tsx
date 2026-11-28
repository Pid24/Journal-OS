import React, { useRef, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../state/AppContext';
import { sanitizeSafeMediaUrl } from '../utils/text';

export const WishlistPage: React.FC = () => {
  const { wishlist, addWishlistItem, toggleWishlistAcquired, deleteWishlistItem, updateWishlistPhoto, showToast } =
    useApp();

  const [filterTab, setFilterTab] = useState<'all' | 'pending' | 'acquired'>('all');
  const [name, setName] = useState('');
  const [cost, setCost] = useState('');
  const [imgInput, setImgInput] = useState('');
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);

  const formFileRef = useRef<HTMLInputElement | null>(null);
  const cardFileRef = useRef<HTMLInputElement | null>(null);

  const totalCount = wishlist.length;
  const acquiredCount = wishlist.filter((w) => w.acquired).length;
  const pendingCount = totalCount - acquiredCount;

  const filtered =
    filterTab === 'pending'
      ? wishlist.filter((w) => !w.acquired)
      : filterTab === 'acquired'
        ? wishlist.filter((w) => w.acquired)
        : wishlist;

  const handleAdd = () => {
    if (addWishlistItem({ name, cost, image_url: imgInput })) {
      setName('');
      setCost('');
      setImgInput('');
    }
  };

  const handleFormUpload = async (file: File) => {
    try {
      const res = await api.uploadMedia(file);
      if (res.url) {
        setImgInput(res.url);
        showToast('✓ Foto barang berhasil diunggah!');
      }
    } catch {
      showToast('⚠️ Gagal mengunggah foto');
    }
  };

  const handleCardUpload = async (file: File) => {
    if (!uploadTargetId) return;
    const tid = uploadTargetId;
    try {
      const res = await api.uploadMedia(file);
      if (res.url) {
        updateWishlistPhoto(tid, res.url);
      }
    } catch {
      showToast('⚠️ Gagal mengunggah foto');
    }
  };

  const previewUrl = sanitizeSafeMediaUrl(imgInput);

  return (
    <div id="view-wishlist" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🎯</span>
              <div>
                <h1 className="page-title">Wishlist &amp; Vision Board</h1>
                <p className="page-subtitle">
                  Visualisasi barang &amp; target impian. Begitu rezeki siap, langsung kita eksekusi.
                </p>
              </div>
            </div>
          </div>

          <div className="wishlist-stats-banner">
            <div className="wishlist-stat-box">
              <span className="stat-number">{totalCount}</span>
              <span className="stat-label">Total Impian</span>
            </div>
            <div className="wishlist-stat-box">
              <span className="stat-number stat-pending" style={{ color: 'var(--accent-primary, #60a5fa)' }}>
                {pendingCount}
              </span>
              <span className="stat-label">Diimpikan</span>
            </div>
            <div className="wishlist-stat-box">
              <span className="stat-number stat-success">{acquiredCount}</span>
              <span className="stat-label">Terwujud 🎉</span>
            </div>
          </div>
        </div>

        <div className="wishlist-add-box-page">
          <div className="wishlist-add-title">➕ Tambah Barang Impian Baru</div>
          <div className="wishlist-form-wrap">
            <div className="wishlist-input-row">
              <div className="wishlist-field-group" style={{ flex: 2 }}>
                <label className="wishlist-input-label">Nama Barang / Impian</label>
                <input
                  type="text"
                  placeholder="cth: iPhone 18 Pro Max, MacBook Pro M4..."
                  className="modern-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                />
              </div>
              <div className="wishlist-field-group" style={{ flex: 1.2 }}>
                <label className="wishlist-input-label">Estimasi Harga</label>
                <input
                  type="text"
                  placeholder="cth: Rp 25.000.000 atau 25 Juta"
                  className="modern-input"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                />
              </div>
            </div>

            <div className="wishlist-input-row" style={{ marginTop: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div
                className="wishlist-field-group"
                style={{ flex: 2, minWidth: '280px', display: 'flex', flexDirection: 'row', gap: '8px', alignItems: 'center' }}
              >
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => formFileRef.current?.click()}
                  style={{ flexShrink: 0 }}
                >
                  📷 Unggah Foto
                </button>
                <input
                  ref={formFileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFormUpload(f);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={cardFileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleCardUpload(f);
                    e.target.value = '';
                  }}
                />
                <input
                  type="text"
                  placeholder="Atau paste URL gambar barang..."
                  className="modern-input"
                  style={{ flex: 1 }}
                  value={imgInput}
                  onChange={(e) => setImgInput(e.target.value)}
                />
              </div>

              {previewUrl && (
                <div className="wishlist-preview-wrap" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <img
                    src={previewUrl}
                    alt="Preview"
                    style={{ width: '38px', height: '38px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-light)' }}
                  />
                  <button
                    type="button"
                    className="btn-delete"
                    style={{ width: '24px', height: '24px' }}
                    onClick={() => setImgInput('')}
                    title="Hapus foto"
                  >
                    ✕
                  </button>
                </div>
              )}

              <button type="button" className="btn-primary" onClick={handleAdd} style={{ padding: '10px 24px', flexShrink: 0, marginLeft: 'auto' }}>
                + Simpan Impian
              </button>
            </div>
          </div>
        </div>

        <div className="wishlist-filter-bar">
          <button
            type="button"
            className={`wishlist-filter-chip ${filterTab === 'all' ? 'active' : ''}`}
            onClick={() => setFilterTab('all')}
          >
            ✨ Semua Impian ({totalCount})
          </button>
          <button
            type="button"
            className={`wishlist-filter-chip ${filterTab === 'pending' ? 'active' : ''}`}
            onClick={() => setFilterTab('pending')}
          >
            ⏳ Sedang Diimpikan ({pendingCount})
          </button>
          <button
            type="button"
            className={`wishlist-filter-chip ${filterTab === 'acquired' ? 'active' : ''}`}
            onClick={() => setFilterTab('acquired')}
          >
            🎉 Sudah Terwujud ({acquiredCount})
          </button>
        </div>

        <div className="wishlist-grid-container">
          {filtered.length === 0 ? (
            <div className="wishlist-empty-state">
              <span style={{ fontSize: '2.2rem' }}>🎯</span>
              <p style={{ margin: 0, fontWeight: 500, fontSize: '0.95rem' }}>
                {filterTab === 'pending'
                  ? 'Luar biasa! Semua barang impianmu sudah terwujud 🎉'
                  : filterTab === 'acquired'
                    ? 'Belum ada impian yang ditandai terwujud. Semangat ikhtiar! 💪'
                    : 'Belum ada barang impian di Vision Board'}
              </p>
            </div>
          ) : (
            filtered.map((item) => {
              let costDisplay = (item.cost || '').trim();
              if (costDisplay && !costDisplay.toLowerCase().startsWith('rp') && !costDisplay.startsWith('~')) {
                costDisplay = `Rp ${costDisplay}`;
              }
              const displayImg = sanitizeSafeMediaUrl(item.image_url);
              return (
                <div key={item.id} className={`wishlist-card ${item.acquired ? 'acquired' : ''}`}>
                  <div className="wishlist-card-media">
                    {displayImg ? (
                      <img src={displayImg} alt={item.name} className="wishlist-card-img" />
                    ) : (
                      <div className="wishlist-img-placeholder">✨</div>
                    )}
                    <button
                      type="button"
                      className="btn-card-edit-photo"
                      title="Ubah / Pasang Foto"
                      onClick={(e) => {
                        e.stopPropagation();
                        setUploadTargetId(item.id);
                        cardFileRef.current?.click();
                      }}
                    >
                      📷
                    </button>
                    <span className={`wishlist-status-badge ${item.acquired ? 'badge-acquired' : 'badge-pending'}`}>
                      {item.acquired ? '🎉 Terwujud' : '⏳ Diimpikan'}
                    </span>
                  </div>

                  <div className="wishlist-card-body">
                    <h3 className="wishlist-card-title">{item.name}</h3>
                    <div className="wishlist-card-price">
                      <span className="price-icon">💰</span>
                      <span className="price-val">{costDisplay || 'Estimasi belum diisi'}</span>
                    </div>
                  </div>

                  <div className="wishlist-card-footer">
                    <button
                      type="button"
                      className={`btn-toggle-acquire ${item.acquired ? 'is-acquired' : ''}`}
                      onClick={() => toggleWishlistAcquired(item.id)}
                    >
                      {item.acquired ? '✓ Sudah Terwujud' : '🎉 Tandai Terbeli'}
                    </button>
                    <button
                      type="button"
                      className="btn-delete-wishlist"
                      title="Hapus impian"
                      onClick={() => deleteWishlistItem(item.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
