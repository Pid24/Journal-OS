import React, { useEffect, useRef, useState } from 'react';
import { APP_LOCK_PASS } from '../../data/presets';
import { useApp } from '../../state/AppContext';
import { playHapticSound } from '../../utils/sound';

export const AppLockOverlay: React.FC = () => {
  const { isLocked, unlockApp } = useApp();
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isLocked) {
      setPassword('');
      setShowPwd(false);
      setError(false);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isLocked]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim() === APP_LOCK_PASS) {
      setPassword('');
      setShowPwd(false);
      setError(false);
      unlockApp();
    } else {
      playHapticSound('error');
      setError(true);
      setShakeKey((k) => k + 1);
      setPassword('');
      inputRef.current?.focus();
    }
  };

  if (!isLocked) return null;

  return (
    <div id="lock-overlay" className="lock-overlay active" aria-modal="true" aria-labelledby="lock-overlay-title" role="dialog">
      <div key={shakeKey} className={`lock-card ${shakeKey > 0 ? 'shake' : ''}`}>
        <div className="lock-avatar-wrap">
          <div className="lock-icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
        </div>
        <h2 id="lock-overlay-title" className="lock-title">Journal OS Terkunci</h2>
        <p className="lock-subtitle">Masukkan kata sandi untuk membuka catatan pribadimu</p>

        <form onSubmit={handleSubmit} className="lock-form">
          <div className="lock-input-group">
            <input
              ref={inputRef}
              type={showPwd ? 'text' : 'password'}
              className="lock-input"
              placeholder="Masukkan kata sandi..."
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="lock-pwd-toggle"
              onClick={() => setShowPwd((v) => !v)}
              title="Lihat / Sembunyikan Sandi"
              aria-label="Lihat atau sembunyikan kata sandi"
            >
              <span>{showPwd ? '🙈' : '👁️'}</span>
            </button>
          </div>
          {error && <div className="lock-error">Kata sandi salah. Silakan coba lagi.</div>}
          <button type="submit" className="lock-submit-btn">
            <span>Buka Kunci</span>
            <span className="lock-btn-arrow">→</span>
          </button>
        </form>
        <div className="lock-footer-hint">Keamanan Privasi Personal • Password Aktif</div>
      </div>
    </div>
  );
};
