import React, { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { TaskPriority } from '../types/models';
import { formatCompletionMeta, isCompletedToday } from '../utils/date';
import { highlightQueryParts } from '../utils/text';

export const TasksPage: React.FC = () => {
  const {
    tasks,
    tasksSubTab,
    setTasksSubTab,
    addTask,
    toggleTask,
    deleteTask,
    restoreBankTask,
    deleteBankTaskPermanent,
    clearBankTasks,
  } = useApp();

  const [newText, setNewText] = useState('');
  const [newPrio, setNewPrio] = useState<TaskPriority>('P1');
  const [bankFilter, setBankFilter] = useState<'all' | 'today' | 'P0' | 'P1' | 'P2'>('all');
  const [bankSearch, setBankSearch] = useState('');

  const activeTasks = useMemo(() => {
    const order: Record<string, number> = { P0: 0, P1: 1, P2: 2 };
    return tasks
      .filter((t) => !t.completed)
      .sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3));
  }, [tasks]);

  const completedTasks = useMemo(() => tasks.filter((t) => t.completed), [tasks]);

  const filteredBank = useMemo(() => {
    let list = [...completedTasks].sort((a, b) => {
      const da = a.completed_at ? new Date(a.completed_at).getTime() : 0;
      const db = b.completed_at ? new Date(b.completed_at).getTime() : 0;
      return db - da;
    });
    if (bankFilter === 'today') list = list.filter((t) => isCompletedToday(t.completed_at));
    else if (bankFilter !== 'all') list = list.filter((t) => t.priority === bankFilter);
    if (bankSearch.trim()) {
      const q = bankSearch.trim().toLowerCase();
      list = list.filter((t) => (t.text || '').toLowerCase().includes(q));
    }
    return list;
  }, [bankFilter, bankSearch, completedTasks]);

  const handleAddActive = () => {
    if (addTask(newText, newPrio, '✓ Tugas baru ditambahkan')) {
      setNewText('');
    }
  };

  return (
    <div id="view-bank" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">🏦</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Tugas &amp; Bank Task</h1>
                  <span className="bank-page-badge">
                    {activeTasks.length} Aktif • {completedTasks.length} Selesai
                  </span>
                </div>
                <p className="page-subtitle">
                  Kelola daftar tugas aktif harian dan arsip pencapaian tugas yang telah selesai
                </p>
              </div>
            </div>
          </div>

          <div className="page-header-actions">
            {tasksSubTab === 'archive' && completedTasks.length > 0 && (
              <button
                type="button"
                className="btn-clear-bank"
                onClick={clearBankTasks}
                title="Hapus semua riwayat tugas selesai"
              >
                🗑️ Bersihkan Semua
              </button>
            )}
          </div>
        </div>

        <div className="health-subnav-bar comics-subnav-bar">
          <button
            type="button"
            className={`health-subnav-btn ${tasksSubTab === 'active' ? 'active' : ''}`}
            onClick={() => setTasksSubTab('active')}
          >
            <span>📋 Tugas Aktif</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${tasksSubTab === 'archive' ? 'active' : ''}`}
            onClick={() => setTasksSubTab('archive')}
          >
            <span>🏦 Riwayat Selesai (Bank)</span>
          </button>
        </div>

        {tasksSubTab === 'active' ? (
          <div className="comics-tab-pane">
            <div className="dash-task-quick-add" style={{ marginBottom: '16px' }}>
              <input
                type="text"
                placeholder="Tambah tugas aktif baru (P0 / P1 / P2)..."
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddActive()}
              />
              <select
                className="priority-select"
                value={newPrio}
                onChange={(e) => setNewPrio(e.target.value as TaskPriority)}
              >
                <option value="P0">P0 Urgent</option>
                <option value="P1">P1 Penting</option>
                <option value="P2">P2 Normal</option>
              </select>
              <button type="button" className="btn-primary" onClick={handleAddActive}>
                + Tambah
              </button>
            </div>

            <div className="bank-task-list">
              {activeTasks.length === 0 ? (
                <div className="bank-empty-state">
                  <div className="bank-empty-title">Semua tugas aktif beres! 🎉</div>
                  <div className="bank-empty-desc">
                    Tambahkan tugas baru di kotak atas, atau cek tab Riwayat Selesai (Bank).
                  </div>
                </div>
              ) : (
                activeTasks.map((task) => {
                  const badgeText =
                    task.priority === 'P0' ? 'P0 Urgent' : task.priority === 'P1' ? 'P1 Penting' : 'P2 Normal';
                  return (
                    <div key={task.id} className="bank-task-item">
                      <div
                        className="modern-checkbox"
                        style={{ cursor: 'pointer' }}
                        title="Tandai selesai"
                        onClick={() => toggleTask(task.id)}
                      />
                      <div className="bank-task-content">
                        <div className="bank-task-title-row">
                          <span className={`task-badge-pill ${task.priority}`}>{badgeText}</span>
                          <span className="bank-task-text">{task.text}</span>
                        </div>
                      </div>
                      <div className="bank-task-actions">
                        <button type="button" className="btn-bank-del" title="Hapus tugas" onClick={() => deleteTask(task.id)}>
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="comics-tab-pane">
            <div className="bank-toolbar">
              <div className="bank-search-wrap">
                <span className="bank-search-icon">🔍</span>
                <input
                  type="text"
                  className="bank-search-input"
                  placeholder="Cari riwayat tugas selesai..."
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                />
                {bankSearch && (
                  <button type="button" className="bank-search-clear" onClick={() => setBankSearch('')}>
                    ✕
                  </button>
                )}
              </div>

              <div className="bank-filter-pills">
                {(
                  [
                    ['all', 'Semua'],
                    ['today', 'Hari Ini'],
                    ['P0', 'P0 Urgent'],
                    ['P1', 'P1 Penting'],
                    ['P2', 'P2 Normal'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`bank-filter-btn ${bankFilter === key ? 'active' : ''}`}
                    onClick={() => setBankFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bank-task-list">
              {filteredBank.length === 0 ? (
                <div className="bank-empty-state">
                  <div className="bank-empty-title">
                    {bankSearch || bankFilter !== 'all' ? 'Tidak ada hasil yang cocok' : 'Bank Task Masih Kosong'}
                  </div>
                  <div className="bank-empty-desc">
                    {bankSearch || bankFilter !== 'all'
                      ? 'Coba ubah kata kunci pencarian atau filter prioritas.'
                      : 'Tugas yang kamu selesaikan di daftar prioritas akan otomatis masuk dan tersimpan rapi di sini.'}
                  </div>
                </div>
              ) : (
                filteredBank.map((task) => {
                  const badgeText =
                    task.priority === 'P0' ? 'P0 Urgent' : task.priority === 'P1' ? 'P1 Penting' : 'P2 Normal';
                  return (
                    <div key={task.id} className="bank-task-item">
                      <div className="bank-check-icon">✓</div>
                      <div className="bank-task-content">
                        <div className="bank-task-title-row">
                          <span className={`task-badge-pill ${task.priority}`}>{badgeText}</span>
                          <span className="bank-task-text">
                            {highlightQueryParts(task.text, bankSearch).map((p, idx) =>
                              p.match ? (
                                <mark key={idx} className="search-highlight">
                                  {p.text}
                                </mark>
                              ) : (
                                <React.Fragment key={idx}>{p.text}</React.Fragment>
                              ),
                            )}
                          </span>
                        </div>
                        <span className="bank-task-meta">{formatCompletionMeta(task.completed_at)}</span>
                      </div>
                      <div className="bank-task-actions">
                        <button
                          type="button"
                          className="btn-bank-restore"
                          title="Kembalikan ke daftar tugas aktif"
                          onClick={() => restoreBankTask(task.id)}
                        >
                          <span>↩️</span>
                          <span>Pulihkan</span>
                        </button>
                        <button
                          type="button"
                          className="btn-bank-del"
                          title="Hapus permanen dari riwayat"
                          onClick={() => deleteBankTaskPermanent(task.id)}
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
