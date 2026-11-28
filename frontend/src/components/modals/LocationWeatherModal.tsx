import React, { useState } from 'react';
import { api } from '../../api/client';
import { formatIndonesianAdminName, INDONESIA_PRESET_CITIES } from '../../data/presets';
import { useApp } from '../../state/AppContext';
import type { SearchLocationItem } from '../../types/models';

export const LocationWeatherModal: React.FC = () => {
  const {
    modal,
    setModal,
    cachedLocation,
    locationNameOnly,
    lastDetectedIpLocation,
    forceGpsLocationRefresh,
    useIpNetworkLocation,
    selectManualLocation,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ name: string; sub: string; lat: number; lon: number }>>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');

  if (modal.type !== 'location') return null;

  const activeName = cachedLocation ? cachedLocation.cityName : locationNameOnly || 'Belum terdeteksi';
  let activeMeta = 'Belum ada cache lokasi tersimpan.';
  if (cachedLocation) {
    const srcLabel =
      cachedLocation.source === 'GPS'
        ? 'GPS Browser (CoreLocation/Wi-Fi)'
        : cachedLocation.source === 'Jaringan'
          ? 'IP Jaringan ISP'
          : cachedLocation.source === 'Manual'
            ? 'Pin Manual'
            : cachedLocation.source;
    const coordTxt = `${Number(cachedLocation.lat).toFixed(4)}, ${Number(cachedLocation.lon).toFixed(4)}`;
    const timeTxt = cachedLocation.updatedAt
      ? new Date(cachedLocation.updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      : '-';
    const ipHint = lastDetectedIpLocation?.city
      ? ` • Deteksi IP jaringan saat ini: ${formatIndonesianAdminName(lastDetectedIpLocation.city)}`
      : '';
    activeMeta = `Sumber: ${srcLabel} • (${coordTxt}) • Update ${timeTxt}${ipHint}`;
  }

  const ipBtnLabel = lastDetectedIpLocation?.city
    ? `🌐 Pakai IP (${formatIndonesianAdminName(lastDetectedIpLocation.city)})`
    : '🌐 Pakai Lokasi IP Jaringan';

  const handleSearch = async () => {
    const clean = query.trim();
    if (clean.length < 2) {
      showToast('Ketik minimal 2 huruf nama kecamatan atau kota.');
      return;
    }
    setSearching(true);
    setSearchMessage('');
    try {
      const items: SearchLocationItem[] = await api.searchLocation(clean);
      if (Array.isArray(items) && items.length > 0) {
        setResults(
          items.map((it) => ({
            name: it.location_name,
            sub: it.display_name || '',
            lat: Number(it.lat),
            lon: Number(it.lon),
          })),
        );
      } else {
        const lower = clean.toLowerCase();
        const presets = INDONESIA_PRESET_CITIES.filter((c) => c.name.toLowerCase().includes(lower)).slice(0, 5);
        if (presets.length > 0) {
          setResults(
            presets.map((c) => ({
              name: c.name,
              sub: c.tag || 'Indonesia',
              lat: c.lat,
              lon: c.lon,
            })),
          );
        } else {
          setResults([]);
          setSearchMessage('Wilayah tidak ditemukan. Coba nama kota atau kecamatan terdekat.');
        }
      }
    } catch {
      setResults([]);
      setSearchMessage('Gagal mencari wilayah.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      id="modal-location-weather"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loc-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal({ type: 'none' });
      }}
    >
      <div className="comic-modal-card" style={{ maxWidth: '480px' }}>
        <div className="comic-modal-header">
          <div className="comic-modal-title-wrap">
            <h3 id="loc-modal-title" className="comic-modal-title">📍 Lokasi &amp; Cuaca Terkini</h3>
            <p className="comic-modal-subtitle">
              Cek sumber lokasi aktif, bandingkan GPS vs IP jaringan, atau pilih wilayah manual
            </p>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => setModal({ type: 'none' })}
            title="Tutup Modal"
          >
            ✕
          </button>
        </div>

        <div className="comic-modal-body">
          <div className="loc-status-box">
            <div className="loc-status-main">{activeName}</div>
            <div className="loc-status-meta">{activeMeta}</div>
          </div>

          <div className="loc-action-grid">
            <button type="button" className="btn-primary" onClick={() => void forceGpsLocationRefresh()}>
              🛰️ Paksa Cek Ulang GPS
            </button>
            <button type="button" className="btn-secondary" onClick={() => void useIpNetworkLocation()}>
              {ipBtnLabel}
            </button>
          </div>

          <div className="modal-form-group" style={{ marginTop: '14px' }}>
            <label className="modal-label">Cari Kecamatan / Kota Manual (Indonesia)</label>
            <div className="loc-search-row">
              <input
                type="text"
                className="modern-input"
                placeholder="cth: Bekasi Selatan, Serpong, Tebet, Bandung..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                autoComplete="off"
              />
              <button type="button" className="btn-secondary" onClick={() => void handleSearch()}>
                🔍 Cari
              </button>
            </div>
            <div className="loc-search-results">
              {searching && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '6px 0' }}>
                  Mencari wilayah...
                </div>
              )}
              {!searching && searchMessage && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '6px 0' }}>
                  {searchMessage}
                </div>
              )}
              {!searching &&
                results.map((r) => (
                  <button
                    key={`${r.name}-${r.lat}-${r.lon}`}
                    type="button"
                    className="loc-result-item"
                    onClick={() => void selectManualLocation(r.name, r.lat, r.lon)}
                  >
                    <span className="loc-result-name">📍 {r.name}</span>
                    <span className="loc-result-sub">{r.sub}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>

        <div className="comic-modal-footer">
          <button type="button" className="btn-secondary" onClick={() => setModal({ type: 'none' })}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
