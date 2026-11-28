import React, { useEffect, useState } from 'react';
import { SHOLAT_ORDER } from '../data/presets';
import { useApp } from '../state/AppContext';
import { copyToClipboard } from '../utils/sound';

const PRAYER_FALLBACK_META: Record<string, { name: string; icon: string }> = {
  subuh: { name: 'Sholat Subuh', icon: '🌅' },
  dzuhur: { name: 'Sholat Dzuhur', icon: '☀️' },
  ashar: { name: 'Sholat Ashar', icon: '🌤️' },
  maghrib: { name: 'Sholat Maghrib', icon: '🌆' },
  isya: { name: 'Sholat Isya', icon: '🌙' },
  tahajud: { name: 'Sholat Tahajud', icon: '🌌' },
  dhuha: { name: 'Sholat Dhuha', icon: '🌞' },
  hajat: { name: 'Sholat Hajat', icon: '🤲' },
  taubat: { name: 'Sholat Taubat', icon: '💧' },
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

export const PrayersPage: React.FC = () => {
  const { prayers, activePrayerKey, setActivePrayerKey, saveCustomPrayer, showToast } = useApp();
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  const cur = prayers[activePrayerKey];

  useEffect(() => {
    setEditing(false);
    setDraftText(cur?.doa_khusus || '');
  }, [activePrayerKey, cur?.doa_khusus]);

  const penutup = cur?.doa_penutup || {
    title: 'Doa Sapu Jagat (QS. Al-Baqarah: 201)',
    latin: "Rabbana atina fid-dunya hasanah, wa fil-akhirati hasanah, wa qina 'adzaban-nar.",
    arti: 'Ya Tuhan kami, berikanlah kami kebaikan di dunia dan kebaikan di akhirat, dan lindungilah kami dari siksa api neraka.',
  };

  const handleCopyAll = async () => {
    if (!cur) return;
    const titleName = String(cur.name || activePrayerKey || 'Sholat').toUpperCase();
    let text = `=== PANDUAN BACAAN & DOA: ${titleName} ===\n`;
    if (cur.theme) text += `Tema: ${cur.theme}\n\n`;

    if (Array.isArray(cur.bacaan_sunnah) && cur.bacaan_sunnah.length > 0) {
      let lastSection: string | null = null;
      const hasExplicitSections = cur.bacaan_sunnah.some((it) => it?.section);
      if (!hasExplicitSections) text += '[ DZIKIR & DOA SUNNAH (LATIN) ]\n';

      cur.bacaan_sunnah.forEach((item, idx) => {
        if (item.section && item.section !== lastSection) {
          lastSection = item.section;
          text += `[ ${item.section} ]\n`;
        }
        const rawTitle = String(item.title || `Bacaan ${idx + 1}`);
        text += (/^\d+\.\s/.test(rawTitle) ? rawTitle : `${idx + 1}. ${rawTitle}`) + '\n';
        const rawLatin = String(item.latin || '');
        text += (rawLatin.startsWith('"') || rawLatin.startsWith('(') || rawLatin.startsWith('-') ? rawLatin : `"${rawLatin}"`) + '\n';
        if (item.arti && !rawLatin.includes(item.arti)) text += `Artinya: ${item.arti}\n`;
        text += '\n';
      });
    }

    if (cur.pembuka_doa && activePrayerKey === 'ashar') {
      text += `[ DOA KHUSUS PRIBADI ]\n(Pembuka: "${cur.pembuka_doa}")\n\n`;
      if (cur.doa_khusus) text += `${cur.doa_khusus}\n\n`;
    } else {
      if (cur.pembuka_doa) text += `[ PEMBUKA DOA ]\n"${cur.pembuka_doa}"\n\n`;
      if (cur.doa_khusus) text += `[ DOA KHUSUS PRIBADI ]\n${cur.doa_khusus}\n\n`;
    }

    const isDzuhur = cur.theme && cur.theme.includes('CPNS, Kepasrahan');
    text += `${isDzuhur ? '[ DOA PENUTUP (DOA SAPU JAGAT — QS. AL-BAQARAH: 201) ]' : '[ DOA PENUTUP ]'}\n`;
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

  let lastSection: string | null = null;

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
                  {cur ? `Dzikir sunnah & doa pribadi pasca ${cur.name.toLowerCase()}` : 'Dzikir sunnah & curahan doa pribadi terpadu pasca sholat'}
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
          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge">DZIKIR &amp; DOA SUNNAH (LATIN)</span>
              <span className="section-hint">Dibaca sesudah salam</span>
            </div>
            <div className="prayer-cards-list">
              {Array.isArray(cur?.bacaan_sunnah) && cur.bacaan_sunnah.length > 0 ? (
                cur.bacaan_sunnah.map((item, idx) => {
                  const showHeader = item.section && item.section !== lastSection;
                  if (item.section) lastSection = item.section;
                  return (
                    <React.Fragment key={`${idx}-${item.title}`}>
                      {showHeader && <div className="sunnah-section-header">{item.section}</div>}
                      <div className="sunnah-prayer-card">
                        <div className="sunnah-card-title">{item.title}</div>
                        <div className="sunnah-card-latin" style={{ whiteSpace: 'pre-line' }}>
                          {item.latin}
                        </div>
                        {item.arti && !item.latin.includes(item.arti) && (
                          <div className="sunnah-card-arti">Artinya: {item.arti}</div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              ) : (
                <div className="onthisday-empty">Belum ada catatan dzikir sunnah untuk sholat ini</div>
              )}
            </div>
          </div>

          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge badge-personal">DOA KHUSUS PRIBADIMU</span>
              <span className="section-hint">Hajat &amp; curahan hati pribadi</span>
            </div>

            {cur?.pembuka_doa && (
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

          <div className="prayer-section">
            <div className="prayer-section-header">
              <span className="section-badge badge-closing">🤲 DOA PENUTUP (DOA SAPU JAGAT)</span>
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
        </div>
      </div>
    </div>
  );
};
