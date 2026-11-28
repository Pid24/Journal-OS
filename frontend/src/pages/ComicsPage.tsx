import React, { useMemo, useState } from 'react';
import { COMIC_STATUS_LABELS } from '../data/presets';
import { useApp } from '../state/AppContext';
import type { ComicItem } from '../types/models';
import { formatFriendlyDate, getTodayDate } from '../utils/date';
import { copyToClipboard, playHapticSound } from '../utils/sound';
import { normalizeBtName } from '../utils/text';

export const ComicsPage: React.FC = () => {
  const {
    comics,
    comicTab,
    setComicTab,
    setModal,
    changeComicChapter,
    setComicChapter,
    deleteComicItem,
    comicBt,
    addComicBt,
    deleteComicBt,
    clearAllComicBt,
    showToast,
  } = useApp();

  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // BT state
  const [btInput, setBtInput] = useState('');
  const [btDuplicateId, setBtDuplicateId] = useState<string | null>(null);
  const [btDupName, setBtDupName] = useState<string | null>(null);
  const [submittingBt, setSubmittingBt] = useState(false);

  const counts = useMemo(
    () => ({
      all: comics.length,
      manhwa: comics.filter((c) => (c.type || '').toLowerCase() === 'manhwa').length,
      manhua: comics.filter((c) => (c.type || '').toLowerCase() === 'manhua').length,
      manga: comics.filter((c) => (c.type || '').toLowerCase() === 'manga').length,
    }),
    [comics],
  );

  const groupedSections = useMemo(() => {
    let filtered = [...comics];
    if (typeFilter !== 'all') {
      filtered = filtered.filter((c) => (c.type || '').toLowerCase() === typeFilter.toLowerCase());
    }
    if (statusFilter !== 'all') {
      filtered = filtered.filter((c) => (c.status || 'reading').toLowerCase() === statusFilter.toLowerCase());
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(
        (c) => (c.title || '').toLowerCase().includes(q) || (c.notes || '').toLowerCase().includes(q),
      );
    }

    const typePriority: Record<string, number> = { manhwa: 1, manhua: 2, manga: 3, comic: 4 };
    filtered.sort((a, b) => {
      const pA = typePriority[(a.type || '').toLowerCase()] || 99;
      const pB = typePriority[(b.type || '').toLowerCase()] || 99;
      if (pA !== pB) return pA - pB;
      return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
    });

    const groups: Record<string, ComicItem[]> = {};
    filtered.forEach((c) => {
      const raw = (c.type || 'Manhwa').trim();
      const norm = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
      if (!groups[norm]) groups[norm] = [];
      groups[norm].push(c);
    });

    const orderedKeys = [
      'Manhwa',
      'Manhua',
      'Manga',
      'Comic',
      ...Object.keys(groups).filter((k) => !['Manhwa', 'Manhua', 'Manga', 'Comic'].includes(k)),
    ];

    return orderedKeys
      .map((k) => ({ key: k, items: groups[k] || [] }))
      .filter((s) => s.items.length > 0);
  }, [comics, searchQuery, statusFilter, typeFilter]);

  const handlePromptChapter = (comic: ComicItem) => {
    const raw = window.prompt(`Masukkan nomor chapter untuk "${comic.title}":`, String(comic.last_chapter || 1));
    if (raw === null) return;
    const num = parseInt(raw, 10);
    if (isNaN(num) || num < 1) {
      showToast('Nomor chapter harus berupa angka positif.');
      return;
    }
    void setComicChapter(comic.id, num);
  };

  // BT live duplicate matching
  const normBtQuery = normalizeBtName(btInput);
  const btIndexed = useMemo(() => comicBt.items.map((item, idx) => ({ item, orderNum: idx + 1 })), [comicBt.items]);
  const btExactMatch = normBtQuery
    ? btIndexed.find(({ item }) => (item.normalized_name || normalizeBtName(item.name)) === normBtQuery)
    : undefined;
  const btVisible = normBtQuery
    ? btIndexed.filter(
        ({ item }) =>
          (item.normalized_name || normalizeBtName(item.name)).includes(normBtQuery) ||
          (item.name || '').toLowerCase().includes(btInput.trim().toLowerCase()),
      )
    : btIndexed;

  const isDupState = !!(btDuplicateId || btExactMatch);

  const handleSubmitBt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingBt) return;
    if (!btInput.trim()) {
      showToast('Masukkan nama atau username dulu.');
      return;
    }
    setSubmittingBt(true);
    try {
      const res = await addComicBt(btInput.trim());
      if (res.duplicate && res.item) {
        setBtDuplicateId(res.item.id);
        setBtDupName(res.item.name);
        showToast(`⚠️ "${res.item.name}" sudah tercatat BT hari ini!`);
      } else {
        setBtDuplicateId(null);
        setBtDupName(null);
        setBtInput('');
      }
    } catch {
      showToast('Gagal menyimpan catatan BT.');
    } finally {
      setSubmittingBt(false);
    }
  };

  const formatBtExportText = () => {
    const dateLabel = formatFriendlyDate(comicBt.date || getTodayDate());
    return [
      `Daftar Barter Upvote (BT) — ${dateLabel}`,
      `Total: ${comicBt.items.length} Nama`,
      '----------------------------------------',
      ...comicBt.items.map((item, idx) => {
        const tl = item.time || (item.created_at ? String(item.created_at).slice(11, 16) : '');
        return `${idx + 1}. ${item.name}${tl ? ` (${tl})` : ''}`;
      }),
    ].join('\n');
  };

  const handleCopyBt = async () => {
    if (comicBt.items.length === 0) return;
    const ok = await copyToClipboard(formatBtExportText());
    if (ok) {
      playHapticSound('check');
      showToast(`📋 ${comicBt.items.length} nama berhasil disalin!`);
    } else {
      showToast('Gagal menyalin ke clipboard.');
    }
  };

  const handleExportBt = () => {
    if (comicBt.items.length === 0) return;
    const text = formatBtExportText();
    const dateStr = comicBt.date || getTodayDate();
    const filename = `bt_komik_${dateStr}.txt`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    playHapticSound('check');
    showToast(`📥 Berhasil export ${comicBt.items.length} nama (${filename})`);
  };

  const handleClearAllBt = async () => {
    if (comicBt.items.length === 0) return;
    if (!window.confirm(`Kosongkan seluruh (${comicBt.items.length}) catatan BT hari ini?`)) return;
    await clearAllComicBt();
  };

  return (
    <div id="view-comics" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">📚</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Tracker Komik &amp; Bacaan</h1>
                  <span className="comic-total-badge">{counts.all} Judul</span>
                </div>
                <p className="page-subtitle">
                  Pantau progres chapter Manhwa, Manhua, &amp; Manga harian tanpa ribet unduh cover
                </p>
              </div>
            </div>
          </div>

          <div className="page-header-actions">
            {comicTab === 'list' && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setModal({ type: 'comic' })}
                title="Tambah komik baru ke daftar"
              >
                <span>➕ Tambah Komik</span>
              </button>
            )}
          </div>
        </div>

        <div className="health-subnav-bar comics-subnav-bar">
          <button
            type="button"
            className={`health-subnav-btn ${comicTab === 'list' ? 'active' : ''}`}
            onClick={() => setComicTab('list')}
          >
            <span>📚 Daftar Komik</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${comicTab === 'bt' ? 'active' : ''}`}
            onClick={() => setComicTab('bt')}
          >
            <span>🤝 Barter Upvote (BT)</span>
          </button>
        </div>

        {comicTab === 'list' ? (
          <div className="comics-tab-pane">
            <div className="comics-stats-banner">
              {[
                ['all', '📖', counts.all, 'Semua Komik'],
                ['Manhwa', '🇰🇷', counts.manhwa, 'Manhwa'],
                ['Manhua', '🇨🇳', counts.manhua, 'Manhua'],
                ['Manga', '🇯🇵', counts.manga, 'Manga'],
              ].map(([key, icon, num, label]) => (
                <div
                  key={String(key)}
                  className={`comic-stat-card ${typeFilter === key ? 'active' : ''}`}
                  onClick={() => setTypeFilter(String(key))}
                >
                  <div className="stat-icon">{icon}</div>
                  <div className="stat-info">
                    <span className="stat-num">{num}</span>
                    <span className="stat-name">{label}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="comics-toolbar">
              <div className="comics-search-wrap">
                <span className="comics-search-icon">🔍</span>
                <input
                  type="text"
                  className="comics-search-input"
                  placeholder="Cari judul atau catatan komik..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button type="button" className="comics-search-clear" onClick={() => setSearchQuery('')}>
                    ✕
                  </button>
                )}
              </div>

              <div className="comics-filter-group">
                <div className="comics-type-pills">
                  {[
                    ['all', 'Semua'],
                    ['Manhwa', '🇰🇷 Manhwa'],
                    ['Manhua', '🇨🇳 Manhua'],
                    ['Manga', '🇯🇵 Manga'],
                    ['Comic', '🇺🇸 Comic'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`comic-type-btn ${typeFilter === k ? 'active' : ''}`}
                      onClick={() => setTypeFilter(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <select
                  className="comics-status-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">Semua Status</option>
                  <option value="reading">📖 Sedang Dibaca</option>
                  <option value="hiatus">⏸️ Hiatus</option>
                  <option value="completed">✅ Tamat</option>
                  <option value="planned">📌 Rencana Baca</option>
                </select>
              </div>
            </div>

            <div className="comics-sections-wrap">
              {groupedSections.length === 0 ? (
                <div
                  style={{
                    padding: '48px 20px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    background: 'var(--bg-surface)',
                    border: '1px dashed var(--border-light)',
                    borderRadius: 'var(--radius-lg)',
                    width: '100%',
                  }}
                >
                  <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    Tidak ada komik yang sesuai
                  </div>
                  <p style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                    Coba ubah kata kunci pencarian atau ganti filter kategori.
                  </p>
                </div>
              ) : (
                groupedSections.map((sec) => {
                  const low = sec.key.toLowerCase();
                  const flag =
                    low === 'manhwa' ? '🇰🇷' : low === 'manhua' ? '🇨🇳' : low === 'manga' ? '🇯🇵' : low === 'comic' ? '🇺🇸' : '📚';
                  const display =
                    low === 'manhwa'
                      ? 'Manhwa (Korea)'
                      : low === 'manhua'
                        ? 'Manhua (China)'
                        : low === 'manga'
                          ? 'Manga (Jepang)'
                          : low === 'comic'
                            ? 'Western Comic'
                            : sec.key;
                  return (
                    <section key={sec.key} className="comic-type-section">
                      <div className="comic-section-header">
                        <div className="comic-section-title-wrap">
                          <span className="comic-section-flag">{flag}</span>
                          <h3 className="comic-section-title">{display}</h3>
                          <span className="comic-section-count">{sec.items.length} Judul</span>
                        </div>
                      </div>
                      <div className="comics-grid-container">
                        {sec.items.map((c) => {
                          const tLow = (c.type || 'manhwa').toLowerCase();
                          const cFlag =
                            tLow === 'manhwa'
                              ? '🇰🇷'
                              : tLow === 'manhua'
                                ? '🇨🇳'
                                : tLow === 'manga'
                                  ? '🇯🇵'
                                  : tLow === 'comic'
                                    ? '🇺🇸'
                                    : '📚';
                          const statusKey = (c.status || 'reading').toLowerCase();
                          const statusLabel = COMIC_STATUS_LABELS[statusKey] || COMIC_STATUS_LABELS.reading;
                          const safeUrl = c.url && /^https?:\/\//i.test(c.url.trim()) ? c.url.trim() : '';
                          return (
                            <div key={c.id} className="comic-card">
                              <div className="comic-card-header">
                                <span className={`comic-badge comic-badge-${tLow}`}>
                                  {cFlag} {c.type || 'Manhwa'}
                                </span>
                                <div className="comic-card-actions">
                                  <button
                                    type="button"
                                    className="btn-comic-action"
                                    title="Edit Komik"
                                    onClick={() => setModal({ type: 'comic', comicId: c.id })}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M12 20h9" />
                                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                    </svg>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-comic-action delete"
                                    title="Hapus Komik"
                                    onClick={() => {
                                      if (window.confirm(`Hapus "${c.title}" dari daftar komik?`)) {
                                        void deleteComicItem(c.id);
                                      }
                                    }}
                                  >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                      <polyline points="3 6 5 6 21 6" />
                                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                    </svg>
                                  </button>
                                </div>
                              </div>

                              <div className="comic-title" title={c.title}>
                                {c.title}
                              </div>

                              {(statusKey !== 'reading' || safeUrl || c.notes) && (
                                <>
                                  <div className="comic-meta-row">
                                    {statusKey !== 'reading' && (
                                      <span className={`comic-status-badge status-${statusKey}`}>{statusLabel}</span>
                                    )}
                                    {safeUrl && (
                                      <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="comic-link-btn">
                                        🔗 Baca ↗
                                      </a>
                                    )}
                                  </div>
                                  {c.notes && <div className="comic-meta-notes">{c.notes}</div>}
                                </>
                              )}

                              <div className="comic-chapter-row">
                                <div className="comic-stepper">
                                  <button
                                    type="button"
                                    className="btn-stepper"
                                    title="Kurang 1 Chapter"
                                    onClick={() => void changeComicChapter(c.id, -1)}
                                  >
                                    -
                                  </button>
                                  <div
                                    className="comic-chapter-display"
                                    title="Klik untuk ubah chapter langsung"
                                    onClick={() => handlePromptChapter(c)}
                                  >
                                    Ch. {c.last_chapter || 1}
                                  </div>
                                  <button
                                    type="button"
                                    className="btn-stepper plus"
                                    title="Tambah 1 Chapter"
                                    onClick={() => void changeComicChapter(c.id, 1)}
                                  >
                                    +1 Ch
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="comics-tab-pane">
            <div className="bt-hero-bar">
              <div className="bt-hero-info">
                <div className="bt-hero-title-row">
                  <h2 className="bt-hero-title">🤝 Daftar Sudah BT Hari Ini</h2>
                  <span className="bt-date-pill">{formatFriendlyDate(comicBt.date || getTodayDate())}</span>
                  <span className="bt-total-pill">{comicBt.items.length} Nama</span>
                </div>
                <p className="bt-hero-subtitle">
                  Ketik nama untuk cek duplikat atau langsung catat — otomatis reset bersih jadi 0 setiap ganti hari.
                </p>
              </div>
              <div className="bt-hero-actions">
                <button
                  type="button"
                  className="btn-secondary bt-action-btn"
                  disabled={comicBt.items.length === 0}
                  onClick={() => void handleCopyBt()}
                >
                  📋 Salin
                </button>
                <button
                  type="button"
                  className="btn-secondary bt-action-btn"
                  disabled={comicBt.items.length === 0}
                  onClick={handleExportBt}
                >
                  📥 Export
                </button>
                <button
                  type="button"
                  className="btn-secondary bt-clear-btn"
                  disabled={comicBt.items.length === 0}
                  onClick={() => void handleClearAllBt()}
                >
                  🧹 Kosongkan Semua
                </button>
              </div>
            </div>

            <div className="bt-input-card">
              <form className="bt-input-form" onSubmit={(e) => void handleSubmitBt(e)}>
                <div className="comics-search-wrap bt-input-wrap">
                  <span className="comics-search-icon">🔍</span>
                  <input
                    type="text"
                    className="comics-search-input bt-input-field"
                    placeholder="Ketik atau paste nama / @username untuk cek & catat BT (lalu tekan Enter)..."
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={120}
                    value={btInput}
                    onChange={(e) => {
                      setBtInput(e.target.value);
                      setBtDuplicateId(null);
                      setBtDupName(null);
                    }}
                  />
                  {btInput && (
                    <button
                      type="button"
                      className="comics-search-clear"
                      onClick={() => {
                        setBtInput('');
                        setBtDuplicateId(null);
                        setBtDupName(null);
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button type="submit" className={`btn-primary bt-submit-btn ${isDupState ? 'is-dup' : ''}`} disabled={submittingBt}>
                  {isDupState ? '⚠️ Sudah BT!' : '+ Catat BT'}
                </button>
              </form>

              {normBtQuery && (isDupState || btVisible.length > 0) && (
                <div className={`bt-feedback-bar ${isDupState ? 'is-duplicate' : 'is-safe'}`} role="status">
                  {isDupState ? (
                    <>
                      ⚠️ <strong>Sudah pernah BT hari ini!</strong> Nama{' '}
                      <strong>{btDupName || btExactMatch?.item.name}</strong> tercatat di urutan{' '}
                      {btExactMatch ? `#${btExactMatch.orderNum}` : 'daftar'}.
                    </>
                  ) : (
                    <>✨ Belum ada kecocokan tepat — tekan Enter untuk mencatat &ldquo;{btInput.trim()}&rdquo;.</>
                  )}
                </div>
              )}
            </div>

            <div className="bt-list-container">
              {btVisible.length === 0 ? (
                <div className="bt-empty-state">
                  <div className="bt-empty-icon">🤝</div>
                  <h3 className="bt-empty-title">
                    {normBtQuery ? 'Tidak ada nama BT yang cocok' : 'Belum ada catatan BT hari ini'}
                  </h3>
                  <p className="bt-empty-desc">
                    {normBtQuery
                      ? 'Nama belum ada di daftar hari ini — tekan Enter untuk menambahkannya.'
                      : 'Mulai ketik atau paste nama partner Barter Upvote di kotak atas.'}
                  </p>
                </div>
              ) : (
                btVisible.map(({ item, orderNum }) => {
                  const itemNorm = item.normalized_name || normalizeBtName(item.name);
                  const isExact = (btDuplicateId && item.id === btDuplicateId) || (!!normBtQuery && itemNorm === normBtQuery);
                  const tl = item.time || (item.created_at ? String(item.created_at).slice(11, 16) : '');
                  return (
                    <div key={item.id} className={`bt-row ${isExact ? 'bt-row-exact' : ''}`}>
                      <div className="bt-row-main">
                        <span className="bt-row-num">#{orderNum}</span>
                        <span className="bt-row-name" title={item.name}>
                          {item.name}
                        </span>
                      </div>
                      <div className="bt-row-meta">
                        {tl && <span className="bt-row-time">{tl}</span>}
                        <button
                          type="button"
                          className="bt-row-del"
                          title="Hapus dari daftar hari ini"
                          onClick={() => void deleteComicBt(item.id)}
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
        )}
      </div>
    </div>
  );
};
