import React from 'react';
import { api } from '../../api/client';
import { useApp } from '../../state/AppContext';
import type { ViewName } from '../../types/models';
import { getTodayDate } from '../../utils/date';

interface NavDef {
  id: ViewName;
  label: string;
  icon: React.ReactNode;
}

interface NavSection {
  id: string;
  label?: string;
  items: NavDef[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    id: 'core',
    items: [
      {
        id: 'dashboard',
        label: 'Beranda',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
        ),
      },
      {
        id: 'analytics',
        label: 'Analitik & Insight',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3v18h18" />
            <path d="m19 9-5 5-4-4-3 3" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'daily',
    label: 'Aktivitas Harian',
    items: [
      {
        id: 'journal',
        label: 'Jurnal Harian',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
        ),
      },
      {
        id: 'schedule',
        label: 'Jadwal',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="18" height="18" x="3" y="4" rx="2" />
            <line x1="16" x2="16" y1="2" y2="6" />
            <line x1="8" x2="8" y1="2" y2="6" />
            <line x1="3" x2="21" y1="10" y2="10" />
          </svg>
        ),
      },
      {
        id: 'prayers',
        label: 'Doa & Ibadah',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            <path d="M19 3v4" />
            <path d="M21 5h-4" />
          </svg>
        ),
      },
      {
        id: 'bank',
        label: 'Tugas',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="18" height="18" x="3" y="3" rx="2" />
            <path d="m9 12 2 2 4-4" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'growth',
    label: 'Target & Koleksi',
    items: [
      {
        id: 'career',
        label: 'Karier',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
          </svg>
        ),
      },
      {
        id: 'health',
        label: 'Kesehatan & PMO',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
          </svg>
        ),
      },
      {
        id: 'wishlist',
        label: 'Wishlist',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="6" />
            <circle cx="12" cy="12" r="2" />
          </svg>
        ),
      },
      {
        id: 'comics',
        label: 'Komik & BT',
        icon: (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m16 6 4 14" />
            <path d="M12 6v14" />
            <path d="M8 8v12" />
            <path d="M4 4v16" />
          </svg>
        ),
      },
    ],
  },
];

export const Sidebar: React.FC = () => {
  const { currentView, switchView, mobileSidebarOpen, setMobileSidebarOpen, showToast, tasks } = useApp();
  const activeTasksCount = tasks.filter((t) => !t.completed).length;

  const handleBackup = async () => {
    showToast('Sedang menyiapkan unduhan backup .ZIP...');
    try {
      const blob = await api.downloadBackupZip();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `journal_os_backup_${getTodayDate()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('✓ Unduhan backup .ZIP dimulai!');
    } catch {
      showToast('⚠️ Gagal membuat file backup .ZIP');
    }
  };

  return (
    <>
      <aside id="left-col" className={mobileSidebarOpen ? 'mobile-open' : ''}>
        <div className="sidebar-brand" onClick={() => switchView('dashboard')} style={{ cursor: 'pointer' }} title="Kembali ke Beranda">
          <div className="sidebar-brand-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="6" />
              <path d="M2.1 13.5a13.8 13.8 0 0 0 19.8 0" />
              <path d="M4.5 9.5a13.8 13.8 0 0 1 15 0" />
            </svg>
          </div>
          <div className="sidebar-brand-info">
            <span className="sidebar-brand-title">Journal OS</span>
            <span className="sidebar-brand-subtitle">Personal Sanctuary</span>
          </div>
        </div>

        <nav className="sidebar-nav-menu" aria-label="Menu utama">
          {NAV_SECTIONS.map((sec) => (
            <div key={sec.id} className="sidebar-nav-section">
              {sec.label && <div className="sidebar-section-label">{sec.label}</div>}
              <div className="sidebar-section-items">
                {sec.items.map((item) => {
                  const isActive = currentView === item.id;
                  const showTaskBadge = item.id === 'bank' && activeTasksCount > 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`nav-item ${isActive ? 'active' : ''}`}
                      onClick={() => switchView(item.id)}
                    >
                      <span className="nav-item-icon">{item.icon}</span>
                      <span className="nav-item-label">{item.label}</span>
                      {showTaskBadge && (
                        <span className="nav-item-badge" aria-label={`${activeTasksCount} tugas aktif`}>
                          {activeTasksCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-backup-btn"
            onClick={() => void handleBackup()}
            title="Download seluruh catatan & data ke file .ZIP"
          >
            <span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
            </span>
            <span>Cadangkan Data (ZIP)</span>
          </button>
          <div className="sidebar-shortcuts-hint">
            <span>
              <kbd>⌘S</kbd> Simpan
            </span>
            <span>•</span>
            <span>
              <kbd>⌘K</kbd> Cari
            </span>
          </div>
        </div>
      </aside>
      <div
        className={`left-drawer-backdrop ${mobileSidebarOpen ? '' : 'hidden'}`}
        onClick={() => setMobileSidebarOpen(false)}
      />
    </>
  );
};
