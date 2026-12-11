import React, { useMemo, useState } from 'react';
import { WAJIB_PRAYERS } from '../../data/presets';
import { useApp } from '../../state/AppContext';
import type { TaskFilterMode, TaskType } from '../../types/models';
import { getIsoWeekKey, getTodayDate } from '../../utils/date';
import { getTasksForSwitcher, TASK_SWITCHER_FILTERS, TASK_TYPE_META } from '../../utils/taskHelpers';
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
  const [newTaskType, setNewTaskType] = useState<TaskType>('daily');
  const [taskFilter, setTaskFilter] = useState<TaskFilterMode>('all');

  const today = getTodayDate();
  const currentWeek = getIsoWeekKey(today);

  const wajibCount = useMemo(
    () => WAJIB_PRAYERS.filter((k) => !!ibadahState.sholat_wajib[k]).length,
    [ibadahState],
  );
  const wajibPct = Math.round((wajibCount / WAJIB_PRAYERS.length) * 100);

  const taskSwitchView = useMemo(
    () => getTasksForSwitcher(tasks, taskFilter, today, currentWeek),
    [currentWeek, taskFilter, tasks, today],
  );

  const handleAdd = () => {
    if (addTask(newTaskText, newTaskType)) {
      setNewTaskText('');
    }
  };

  const handleFilterChange = (nextFilter: TaskFilterMode) => {
    setTaskFilter(nextFilter);
    if (nextFilter !== 'all') {
      setNewTaskType(nextFilter);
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
              <span className="module-title">Tugas</span>
            </div>
            <div className="module-header-actions">
              <button
                type="button"
                className="btn-bank-task"
                onClick={() => switchView('bank', { tab: 'archive' })}
                title="Buka Bank Task (Riwayat Tugas Selesai)"
              >
                <span>🏦 Bank</span>
                <span className="bank-task-badge">{taskSwitchView.bankCount}</span>
              </button>
              <span className="module-badge" title="Tugas belum selesai">
                {taskSwitchView.pendingCount}
              </span>
            </div>
          </div>

          <div className="task-switcher-bar is-compact" role="tablist" aria-label="Filter tipe tugas">
            {TASK_SWITCHER_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={taskFilter === f.key}
                className={`task-switcher-pill ${taskFilter === f.key ? 'active' : ''}`}
                onClick={() => handleFilterChange(f.key)}
              >
                {f.label}
              </button>
            ))}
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
                value={newTaskType}
                onChange={(e) => setNewTaskType(e.target.value as TaskType)}
                aria-label="Tipe tugas"
              >
                <option value="daily">☀️ Harian (Daily)</option>
                <option value="weekly">📆 Mingguan (Weekly)</option>
                <option value="once">🎯 Sekali Kelar</option>
              </select>
              <button type="button" className="btn-primary" onClick={handleAdd}>
                + Tambah
              </button>
            </div>
          </div>

          <div className="tasks-scroll">
            {taskSwitchView.items.length === 0 ? (
              taskSwitchView.bankCount > 0 && taskFilter === 'all' ? (
                <div className="onthisday-empty">
                  Semua tugas beres! 🎉
                  <br />
                  <span
                    style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', cursor: 'pointer', fontWeight: 600 }}
                    onClick={() => switchView('bank', { tab: 'archive' })}
                  >
                    Lihat {taskSwitchView.bankCount} tugas di Bank Task →
                  </span>
                </div>
              ) : (
                <div className="onthisday-empty">
                  {taskFilter === 'all'
                    ? 'Semua tugas beres! 🎉'
                    : `Belum ada tugas ${TASK_TYPE_META[taskFilter].shortLabel.toLowerCase()}`}
                </div>
              )
            ) : (
              taskSwitchView.items.map((task) => {
                const meta = TASK_TYPE_META[task.task_type];
                return (
                  <div key={task.id} className={`task-item ${task.completed ? 'completed' : ''}`}>
                    <div className="task-checkbox-wrapper" onClick={() => toggleTask(task.id)}>
                      <div className={`modern-checkbox ${task.completed ? 'checked' : ''}`} />
                    </div>
                    <span className={`task-type-pill ${meta.badgeCls}`}>{meta.shortLabel}</span>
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
