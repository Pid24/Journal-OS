import React, { useEffect, useState } from 'react';
import { SHOLAT_ORDER } from '../data/presets';
import { useNowMs } from '../hooks/useLiveClock';
import { useApp } from '../state/AppContext';
import type { BacaanSunnahItem } from '../types/models';
import { buildPrayerSlots, computeLivePrayerStatus, formatPrayerCountdownClock } from '../utils/prayerTimes';
import { copyToClipboard } from '../utils/sound';

const PRAYER_FALLBACK_META: Record<string, { name: string; icon: string }> = {
  subuh: { name: 'Sholat Subuh', icon: '🌅' },
  dzuhur: { name: 'Sholat Dzuhur', icon: '☀️' },
  ashar: { name: 'Sholat Ashar', icon: '🌤️' },
  maghrib: { name: 'Sholat Maghrib', icon: '🌆' },
  isya: { name: 'Sholat Isya', icon: '🌌' },
  tahajud: { name: 'Sholat Tahajud (+ Witir)', icon: '🌙' },
  dhuha: { name: 'Sholat Dhuha', icon: '🌅' },
  hajat: { name: 'Sholat Hajat', icon: '🎯' },
  taubat: { name: 'Sholat Taubat', icon: '🌿' },
  jumat: { name: 'Sholat Jumat', icon: '🕌' },
};

function renderInlineEmphasis(text: string): React.ReactNode[] {
  // Parse **bold** and *italic* safely in React without raw HTML injection
  const parts = text.split(/(\*\*.*?\*\*|\*.*?\*)/g);
  return parts.map((chunk, i) => {
    if (chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4) {
      return <strong key={i}>{chunk.slice(2, -2)}</strong>;
    }
    if (chunk.startsWith('*') && chunk.endsWith('*') && chunk.length > 2) {
      return <em key={i}>{chunk.slice(1, -1)}</em>;
    }
    return <React.Fragment key={i}>{chunk}</React.Fragment>;
  });
}

function isDzikirSection(sec?: string): boolean {
  return String(sec || '').toUpperCase().startsWith('DZIKIR BA');
}

function formatBacaanCopyBlock(items: BacaanSunnahItem[]): string {
  let out = '';
  let lastSec: string | null = null;
  items.forEach((item, idx) => {
    if (item.section && item.section !== lastSec) {
      lastSec = item.section;
      out += `[ ${item.section} ]\n`;
    }
    const rawTitle = String(item.title || `Bacaan ${idx + 1}`);
    out += (/^\d+\.\s/.test(rawTitle) ? rawTitle : `${idx + 1}. ${rawTitle}`) + '\n';
    const rawLatin = String(item.latin || '');
    out += (rawLatin.startsWith('"') || rawLatin.startsWith('(') || rawLatin.startsWith('-') || rawLatin.startsWith('*')
      ? rawLatin
      : `"${rawLatin}"`) + '\n';
    if (item.arti && !rawLatin.includes(item.arti)) {
      out += `Artinya: ${item.arti}\n`;
    }
    out += '\n';
  });
  return out;
}

export const PrayersPage: React.FC = () => {
  const {
    prayers,
    activePrayerKey,
    setActivePrayerKey,
    saveCustomPrayer,
    showToast,
    prayerTimes,
    prayerReminderEnabled,
    togglePrayerReminder,
    loadPrayerTimes,
  } = useApp();
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [refreshingTimes, setRefreshingTimes] = useState(false);
  const nowMs = useNowMs(1000);
  const prayerLive = computeLivePrayerStatus(prayerTimes, nowMs);
  const prayerSlots = prayerTimes ? buildPrayerSlots(prayerTimes, new Date(nowMs).getDay() === 5) : [];

  const cur = prayers[activePrayerKey];

  useEffect(() => {
    setEditing(false);
    setDraftText(cur?.doa_khusus || '');
  }, [activePrayerKey, cur?.doa_khusus]);

  const penutup = cur?.doa_penutup || {
    title: 'Doa Penutup',
    latin:
      '"Rabbana atina fid-dunya hasanah, wa fil-akhirati hasanah, wa qina \'adzaban-nar."\n"Washallallahu \'ala nabiyyina Muhammad, walhamdulillahi rabbil \'alamin. Aamiin."',
    arti: 'Ya Tuhan kami, berikanlah kami kebaikan di dunia dan kebaikan di akhirat, dan lindungilah kami dari siksa api neraka. Semoga shalawat tercurah kepada Nabi kami Muhammad, dan segala puji bagi Allah Tuhan semesta alam.',
  };

  const allBacaan = Array.isArray(cur?.bacaan_sunnah) ? cur.bacaan_sunnah : [];
  const hasUnifiedSplit = allBacaan.some((it) => isDzikirSection(it?.section)) && allBacaan.some((it) => it?.section && !isDzikirSection(it.section));
  const dzikirItems = hasUnifiedSplit ? allBacaan.filter((it) => isDzikirSection(it?.section)) : allBacaan;
  const doaSunnahItems = hasUnifiedSplit ? allBacaan.filter((it) => !isDzikirSection(it?.section)) : [];
  const doaSunnahLabel = doaSunnahItems[0]?.section || 'DOA SUNNAH PILIHAN';

  const handleCopyAll = async () => {
    if (!cur) return;
    const titleName = String(cur.name || activePrayerKey || 'Sholat').toUpperCase();
    let text = `=== PANDUAN BACAAN & DOA: ${titleName} ===\n`;
    if (cur.theme) text += `Tema: ${cur.theme}\n\n`;

    if (hasUnifiedSplit) {
      if (dzikirItems.length > 0) {
        text += formatBacaanCopyBlock(dzikirItems);
      }
      if (cur.pembuka_doa) {
        text += `[ PEMBUKA DOA ]\n"${cur.pembuka_doa}"\n\n`;
      }
      if (doaSunnahItems.length > 0) {
        text += formatBacaanCopyBlock(doaSunnahItems);
      }
      if (cur.doa_khusus) {
        text += `[ DOA KHUSUS PRIBADI ]\n${cur.doa_khusus}\n\n`;
      }
    } else {
      if (allBacaan.length > 0) {
        if (!allBacaan.some((it) => it?.section)) text += '[ DZIKIR & DOA SUNNAH (LATIN) ]\n';
        text += formatBacaanCopyBlock(allBacaan);
      }
      if (cur.pembuka_doa) text += `[ PEMBUKA DOA ]\n"${cur.pembuka_doa}"\n\n`;
      if (cur.doa_khusus) text += `[ DOA KHUSUS PRIBADI ]\n${cur.doa_khusus}\n\n`;
    }

    text += '[ DOA PENUTUP ]\n';
    const pLatin = String(penutup.latin || '');
    text += (pLatin.startsWith('"') || pLatin.startsWith('-') ? pLatin : `"${pLatin}"`) + '\n';
    if (penutup.arti) {
      const pArti = String(penutup.arti);
      text += `Artinya: ${pArti.startsWith('"') ? pArti : `"${pArti}"`}\n\n`;
    } else {
      text += '\n';
    }
    text += '— Journal OS Prayer Guide —';

    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedFeedback(true);
      showToast(`✓ Bacaan & Doa ${cur.name || activePrayerKey} berhasil disalin!`);
      window.setTimeout(() => setCopiedFeedback(false), 2500);
    } else {
      showToast('Gagal menyalin doa ke clipboard.');
    }
  };

  const renderBacaanCards = (items: BacaanSunnahItem[], showSubSections: boolean) => {
    let lastSec: string | null = null;
    return items.map((item, idx) => {
      const showHeader = showSubSections && item.section && item.section !== lastSec;
      if (item.section) lastSec = item.section;
      return (
        <React.Fragment key={`${idx}-${item.title}`}>
          {showHeader && <div className="sunnah-section-header">{item.section}</div>}
          <div className="sunnah-prayer-card">
            <div className="sunnah-card-title">{renderInlineEmphasis(item.title)}</div>
            <div className="sunnah-card-latin" style={{ whiteSpace: 'pre-line' }}>
              {renderInlineEmphasis(item.latin)}
            </div>
            {item.arti && !item.latin.includes(item.arti) && (
              <div className="sunnah-card-arti">Artinya: {renderInlineEmphasis(item.arti)}</div>
            )}
          </div>
        </React.Fragment>
      );
    });
  };

  return (
    <div id="view-prayers" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">{cur?.icon || '🌅'}</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">{cur?.name || 'Panduan Bacaan & Doa'}</h1>
                  <span className="prayer-theme-badge">{cur?.theme || 'Doa Lengkap'}</span>
                </div>
                <p className="page-subtitle">
                  {cur ? `Urutan Sunnah Ba'da ${cur.name}: Dzikir → Pembuka → Doa Sunnah → Doa Pribadi → Penutup` : 'Dzikir sunnah & curahan doa pribadi terpadu pasca sholat'}
                </p>
              </div>
            </div>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className={`btn-copy-prayer ${copiedFeedback ? 'copied' : ''}`}
              onClick={() => void handleCopyAll()}
              title="Salin seluruh bacaan & doa sholat ini"
            >
              <span className="btn-icon">📋</span>
              <span>{copiedFeedback ? '✓ Tersalin ke Clipboard!' : 'Salin Semua Doa (Copas)'}</span>
            </button>
            <button
              type="button"
              className="btn-edit-doa"
              onClick={() => {
                setEditing((v) => !v);
                setDraftText(cur?.doa_khusus || '');
              }}
              title="Edit doa pribadimu untuk sholat ini"
            >
              <span className="btn-icon">✏️</span>
              <span>{editing ? 'Batal Edit' : 'Edit Doa Khusus'}</span>
            </button>
          </div>
        </div>

        {prayerTimes && prayerLive && (
          <section className="prayer-live-schedule-card" aria-label="Jadwal Sholat Real-Time">
            <div className="prayer-live-top">
              <div className="prayer-live-meta">
                <div className="prayer-live-loc-row">
                  <span className="prayer-live-loc">📍 {prayerTimes.city || 'Wilayah Aktif'}</span>
                  <span className="prayer-live-method">{prayerTimes.method}</span>
                  <span className="prayer-live-window">{prayerLive.currentWindowLabel}</span>
                </div>
                <div className="prayer-live-actions">
                  <button
                    type="button"
                    className={`prayer-live-action-btn ${prayerReminderEnabled ? 'active' : ''}`}
                    onClick={() => void togglePrayerReminder()}
                    title="Aktifkan/nonaktifkan pengingat toast & notifikasi saat masuk waktu sholat"
                  >
                    <span>{prayerReminderEnabled ? '🔔 Pengingat Aktif' : '🔕 Pengingat Mati'}</span>
                  </button>
                  <button
                    type="button"
                    className="prayer-live-action-btn"
                    disabled={refreshingTimes}
                    onClick={() => {
                      setRefreshingTimes(true);
                      void loadPrayerTimes(undefined, undefined, undefined, true).finally(() => {
                        setRefreshingTimes(false);
                        showToast('✓ Jadwal sholat disinkronkan!');
                      });
                    }}
                    title="Muat ulang jadwal sholat dari Kemenag RI"
                  >
                    <span>{refreshingTimes ? '↻ ...' : '↻ Sinkronkan'}</span>
                  </button>
                </div>
              </div>

              <div className={`prayer-live-countdown-box ${prayerLive.justEntered ? 'is-entered' : prayerLive.isUrgent ? 'is-urgent' : ''}`}>
                <div className="prayer-live-cd-label">
                  {prayerLive.justEntered
                    ? `🕌 Baru saja masuk waktu ${prayerLive.justEnteredLabel}`
                    : `Menuju ${prayerLive.nextLabel} (${prayerLive.nextTimeStr})`}
                </div>
                <div className="prayer-live-cd-clock">{formatPrayerCountdownClock(prayerLive)}</div>
              </div>
            </div>

            <div className="prayer-live-slots-grid">
              {prayerSlots.map((slot) => {
                const isNext =
                  !prayerLive.nextIsTomorrow &&
                  slot.isWajib &&
                  (prayerLive.nextKey === slot.key || (slot.key === 'dzuhur' && prayerLive.nextKey === 'jumat'));
                const isPassed = slot.isWajib && prayerLive.passedWajibKeys.has(slot.key);
                const isSelected = slot.prayerTabKey && slot.prayerTabKey === activePrayerKey;
                return (
                  <button
                    key={slot.key}
                    type="button"
                    disabled={!slot.prayerTabKey}
                    className={`prayer-slot-tile ${isNext ? 'is-next' : ''} ${isPassed ? 'is-passed' : ''} ${isSelected ? 'is-tab-selected' : ''} ${!slot.prayerTabKey ? 'is-ref-only' : ''}`}
                    onClick={() => {
                      if (slot.prayerTabKey) setActivePrayerKey(slot.prayerTabKey);
                    }}
                    title={slot.prayerTabKey ? `Lihat panduan bacaan ${slot.label}` : `${slot.label} pukul ${slot.timeStr}`}
                  >
                    <span className="prayer-slot-head">
                      <span>{slot.icon}</span>
                      <span className="prayer-slot-name">{slot.shortLabel}</span>
                    </span>
                    <span className="prayer-slot-time">{slot.timeStr}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <div className="prayer-tabs-bar">
          {SHOLAT_ORDER.map((key) => {
            const p = prayers[key] || PRAYER_FALLBACK_META[key];
            if (!p) return null;
            return (
              <button
                key={key}
                type="button"
                className={`prayer-tab-btn ${key === activePrayerKey ? 'active' : ''}`}
                onClick={() => setActivePrayerKey(key)}
              >
                <span>{p.icon || '🕌'}</span>
                <span>{p.name.replace('Sholat ', '')}</span>
              </button>
            );
          })}
        </div>

        <div className="prayer-page-body">
          {activePrayerKey === 'jumat' && (
            <div className="prayer-jumat-reminder">
              <strong>💡 Pengingat Hari Jumat:</strong> Cicil bacaan <strong>Surah Al-Kahfi</strong> sejak Kamis malam hingga Jumat sore, dan luangkan 5 menit di{' '}
              <strong>waktu mustajab ba&apos;da Ashar menjelang Maghrib</strong> untuk mengulang doa-doa utamamu.
            </div>
          )}

          {/* Langkah 1: Dzikir Ba'da Sholat */}
          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge">1. 📿 DZIKIR BA&apos;DA SHOLAT</span>
              <span className="section-hint">Dibaca langsung setelah salam, tanpa perlu pembuka doa</span>
            </div>
            <div className="prayer-cards-list">
              {dzikirItems.length > 0 ? (
                renderBacaanCards(dzikirItems, !hasUnifiedSplit)
              ) : (
                <div className="onthisday-empty">Belum ada catatan dzikir sunnah untuk sholat ini</div>
              )}
            </div>
          </div>

          {/* Langkah 2: Pembuka Doa (dalam urutan Sunnah setelah Dzikir) */}
          {hasUnifiedSplit && cur?.pembuka_doa && (
            <div className="prayer-section">
              <div className="prayer-section-header">
                <span className="section-badge">2. 🤲 PEMBUKA DOA (HAMDALAH &amp; SHALAWAT)</span>
                <span className="section-hint">Mengawali rangkaian doa</span>
              </div>
              <div className="pembuka-doa-box" style={{ marginBottom: 0 }}>
                <p className="pembuka-doa-text">"{cur.pembuka_doa}"</p>
              </div>
            </div>
          )}

          {/* Langkah 3: Doa Sunnah Pilihan */}
          {doaSunnahItems.length > 0 && (
            <div className="prayer-section">
              <div className="prayer-section-header">
                <span className="section-badge">3. ✨ {doaSunnahLabel}</span>
                <span className="section-hint">Sesuai tema &amp; waktu sholat</span>
              </div>
              <div className="prayer-cards-list">{renderBacaanCards(doaSunnahItems, false)}</div>
            </div>
          )}

          {/* Langkah 4: Doa Khusus Pribadi */}
          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge badge-personal">
                {hasUnifiedSplit ? '4. 💛 DOA KHUSUS PRIBADIMU' : 'DOA KHUSUS PRIBADIMU'}
              </span>
              <span className="section-hint">Hajat &amp; curahan hati pribadi</span>
            </div>

            {!hasUnifiedSplit && cur?.pembuka_doa && (
              <div className="pembuka-doa-box">
                <span className="pembuka-doa-label">PEMBUKA DOA</span>
                <p className="pembuka-doa-text">"{cur.pembuka_doa}"</p>
              </div>
            )}

            {!editing ? (
              <div className="personal-prayer-view" style={{ whiteSpace: 'pre-line' }}>
                {cur?.doa_khusus
                  ? renderInlineEmphasis(cur.doa_khusus)
                  : '(Belum ada doa khusus. Klik "Edit Doa Khusus" untuk menambahkan doa pribadimu.)'}
              </div>
            ) : (
              <div className="personal-prayer-edit-box">
                <textarea
                  className="personal-prayer-textarea"
                  rows={8}
                  placeholder="Tuliskan doa pribadimu di sini..."
                  autoFocus
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                />
                <div className="editor-action-row">
                  <button
                    type="button"
                    className="btn-save-prayer"
                    onClick={() => void saveCustomPrayer(activePrayerKey, draftText).then((ok) => ok && setEditing(false))}
                  >
                    💾 Simpan Perubahan
                  </button>
                  <button type="button" className="btn-cancel-prayer" onClick={() => setEditing(false)}>
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Langkah 5: Doa Penutup */}
          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge badge-closing">
                {hasUnifiedSplit ? '5. 🕊️ DOA PENUTUP (SAPU JAGAT + SHALAWAT)' : '🤲 DOA PENUTUP (DOA SAPU JAGAT)'}
              </span>
              <span className="section-hint">QS. Al-Baqarah: 201 • Pengunci Seluruh Hajat</span>
            </div>
            <div className="closing-prayer-card">
              <div className="closing-card-latin" style={{ whiteSpace: 'pre-line' }}>
                {penutup.latin.startsWith('"') ? penutup.latin : `"${penutup.latin}"`}
              </div>
              {penutup.arti && (
                <div className="closing-card-arti">
                  Artinya: {penutup.arti.startsWith('"') ? penutup.arti : `"${penutup.arti}"`}
                </div>
              )}
            </div>
          </div>

          {/* Catatan Praktik Harian */}
          <div className="prayer-practice-card">
            <div className="prayer-practice-title">🌟 Catatan Penguat Ijabah Doa (Praktik Harian)</div>
            <ul className="prayer-practice-list">
              <li>
                <strong>Titipkan 1–2 Hajat Inti di Dalam Sholat:</strong> Selipkan doa kesembuhan Ibu dan kelulusan CPNS saat{' '}
                <strong>sujud terakhir</strong> dan <strong>setelah tasyahud akhir sebelum salam</strong> (waktu paling dekat dan mustajab).
              </li>
              <li>
                <strong>Awali dengan Syukur &amp; Akhiri dengan <em>Detachment</em>:</strong> Berdoa dengan keyakinan penuh (<em>husnudzon</em>) dari rasa cukup dan syukur, lalu lepaskan kendali soal &ldquo;kapan&rdquo; dan &ldquo;lewat jalan mana&rdquo; sepenuhnya kepada ilmu Allah.
              </li>
              <li>
                <strong>Manfaatkan Jeda Adzan &amp; Iqamah:</strong> Baca singkat 1 tema doa yang paling mendesak saat menunggu iqamah.
              </li>
              <li>
                <strong>Jaga Kehadiran Hati (<em>Hudhurul Qalb</em>):</strong> Lebih utama membaca versi lebih singkat dengan penghayatan penuh daripada cepat tanpa meresapi maknanya.
              </li>
              <li>
                <strong>Kuatkan dengan Sedekah Subuh:</strong> Rutinkan sedekah pagi semampunya (misalnya via Kitabisa secara anonim) dengan niat ikhlas untuk kesembuhan Ibu dan kelapangan rezeki.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
