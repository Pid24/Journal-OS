import React, { useMemo, useState } from 'react';
import { WAJIB_PRAYERS } from '../../data/presets';
import { useApp } from '../../state/AppContext';
import type { TaskPriority } from '../../types/models';
import { IbadahChecklist } from '../shared/IbadahChecklist';

export const RightDrawer: React.FC = () => {
  const {
    rightDrawerOpen,
    setRightDrawerOpen,
    ibadahState,
    tasks,
    addTask,
    toggleTask,
    deleteTask,
    switchView,
  } = useApp();

  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskPrio, setNewTaskPrio] = useState<TaskPriority>('P1');

  const wajibCount = useMemo(
    () => WAJIB_PRAYERS.filter((k) => !!ibadahState.sholat_wajib[k]).length,
    [ibadahState],
  );
  const wajibPct = Math.round((wajibCount / WAJIB_PRAYERS.length) * 100);

  const activeTasks = useMemo(() => {
    const order: Record<string, number> = { P0: 0, P1: 1, P2: 2 };
    return tasks
      .filter((t) => !t.completed)
      .sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3));
  }, [tasks]);

  const bankCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);

  const handleAdd = () => {
    if (addTask(newTaskText, newTaskPrio)) {
      setNewTaskText('');
    }
  };

  return (
    <>
      <aside id="right-col" className={`right-drawer ${rightDrawerOpen ? 'drawer-open' : ''}`}>
        <div className="drawer-header-bar">
          <div className="drawer-header-title">
            <span className="drawer-header-icon">📋</span>
            <span className="drawer-header-text">Panel Harian (Ibadah &amp; Tugas)</span>
          </div>
          <button
            type="button"
            className="btn-drawer-close"
            onClick={() => setRightDrawerOpen(false)}
            title="Tutup Panel"
          >
            ✕
          </button>
        </div>

        <div className="card-module">
          <div className="module-header">
            <div className="module-title-group">
              <span className="module-icon">🕌</span>
              <span className="module-title">Ibadah Harian</span>
            </div>
            <div className="module-header-actions">
              <button
                type="button"
                className="btn-prayer-guide"
                onClick={() => switchView('prayers')}
                title="Buka Panduan Dzikir & Doa Sholat"
              >
                <span>📖 Doa &amp; Dzikir</span>
              </button>
              <span className="module-badge">{wajibCount}/5</span>
            </div>
          </div>

          <IbadahChecklist variant="drawer" />

          <div className="progress-box">
            <div className="progress-track">
              <div className="progress-bar-fill" style={{ width: `${wajibPct}%` }} />
            </div>
            <span className="progress-label">{wajibCount}/5 Selesai</span>
          </div>
        </div>

        <div className="card-module flex-1">
          <div className="module-header">
            <div className="module-title-group">
              <span className="module-icon">📋</span>
              <span className="module-title">Tugas &amp; Prioritas</span>
            </div>
            <div className="module-header-actions">
              <button
                type="button"
                className="btn-bank-task"
                onClick={() => switchView('bank', { tab: 'archive' })}
                title="Buka Bank Task (Riwayat Tugas Selesai)"
              >
                <span>🏦 Bank</span>
                <span className="bank-task-badge">{bankCount}</span>
              </button>
              <span className="module-badge" title="Tugas aktif belum selesai">
                {activeTasks.length}
              </span>
            </div>
          </div>

          <div className="task-add-container">
            <input
              type="text"
              className="modern-input"
              placeholder="Tambah tugas baru..."
              value={newTaskText}
              onChange={(e) => setNewTaskText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            />
            <div className="task-add-controls">
              <select
                className="priority-select"
                value={newTaskPrio}
                onChange={(e) => setNewTaskPrio(e.target.value as TaskPriority)}
              >
                <option value="P0">P0 Urgent</option>
                <option value="P1">P1 Penting</option>
                <option value="P2">P2 Normal</option>
              </select>
              <button type="button" className="btn-primary" onClick={handleAdd}>
                + Tambah
              </button>
            </div>
          </div>

          <div className="tasks-scroll">
            {activeTasks.length === 0 ? (
              bankCount > 0 ? (
                <div className="onthisday-empty">
                  Semua tugas beres! 🎉
                  <br />
                  <span
                    style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', cursor: 'pointer', fontWeight: 600 }}
                    onClick={() => switchView('bank', { tab: 'archive' })}
                  >
                    Lihat {bankCount} tugas di Bank Task →
                  </span>
                </div>
              ) : (
                <div className="onthisday-empty">Belum ada tugas</div>
              )
            ) : (
              activeTasks.map((task) => {
                const badgeText =
                  task.priority === 'P0' ? 'P0 Urgent' : task.priority === 'P1' ? 'P1 Penting' : 'P2 Normal';
                return (
                  <div key={task.id} className="task-item">
                    <div className="task-checkbox-wrapper" onClick={() => toggleTask(task.id)}>
                      <div className="modern-checkbox" />
                    </div>
                    <span className={`task-badge-pill ${task.priority}`}>{badgeText}</span>
                    <span className="task-text">{task.text}</span>
                    <button
                      type="button"
                      className="btn-delete"
                      title="Hapus tugas"
                      onClick={() => deleteTask(task.id)}
                    >
                      ✕
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
      <div
        className={`drawer-backdrop ${rightDrawerOpen ? '' : 'hidden'}`}
        onClick={() => setRightDrawerOpen(false)}
      />
    </>
  );
};
