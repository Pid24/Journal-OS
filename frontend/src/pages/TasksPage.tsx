import React, { useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { TaskItem, TaskType } from '../types/models';
import { formatCompletionMeta, getIsoWeekKey, getTodayDate, isCompletedToday } from '../utils/date';
import { partitionTasks, TASK_TYPE_META, TASK_TYPE_ORDER } from '../utils/taskHelpers';
import { highlightQueryParts } from '../utils/text';

export const TasksPage: React.FC = () => {
  const {
    tasks,
    tasksSubTab,
    setTasksSubTab,
    addTask,
    updateTask,
    toggleTask,
    deleteTask,
    restoreBankTask,
    deleteBankTaskPermanent,
    clearBankTasks,
  } = useApp();

  const [newText, setNewText] = useState('');
  const [newType, setNewType] = useState<TaskType>('daily');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editType, setEditType] = useState<TaskType>('once');
  const [bankFilter, setBankFilter] = useState<'all' | 'today'>('all');
  const [bankSearch, setBankSearch] = useState('');

  const today = getTodayDate();
  const currentWeek = getIsoWeekKey(today);

  const { daily, weekly, onceActive, bankCompleted, pendingTotalCount } = useMemo(
    () => partitionTasks(tasks, today, currentWeek),
    [currentWeek, tasks, today],
  );

  const filteredBank = useMemo(() => {
    let list = [...bankCompleted].sort((a, b) => {
      const da = a.completed_at ? new Date(a.completed_at).getTime() : 0;
      const db = b.completed_at ? new Date(b.completed_at).getTime() : 0;
      return db - da;
    });
    if (bankFilter === 'today') {
      list = list.filter((t) => isCompletedToday(t.completed_at));
    }
    if (bankSearch.trim()) {
      const q = bankSearch.trim().toLowerCase();
      list = list.filter((t) => (t.text || '').toLowerCase().includes(q));
    }
    return list;
  }, [bankCompleted, bankFilter, bankSearch]);

  const handleAddActive = () => {
    if (addTask(newText, newType, '✓ Tugas baru ditambahkan')) {
      setNewText('');
    }
  };

  const startEditing = (task: TaskItem) => {
    setEditingId(task.id);
    setEditText(task.text);
    setEditType(task.task_type);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText('');
  };

  const saveEditing = (id: string) => {
    if (updateTask(id, { text: editText, task_type: editType })) {
      setEditingId(null);
      setEditText('');
    }
  };

  const sections: Array<{
    type: TaskType;
    items: TaskItem[];
    badgeLabel: string;
    emptyText: string;
  }> = [
    {
      type: 'daily',
      items: daily,
      badgeLabel: `${daily.filter((t) => t.completed).length}/${daily.length} hari ini`,
      emptyText: 'Belum ada tugas harian. Tambahkan rutinitas harianmu di kotak atas.',
    },
    {
      type: 'weekly',
      items: weekly,
      badgeLabel: `${weekly.filter((t) => t.completed).length}/${weekly.length} minggu ini`,
      emptyText: 'Belum ada tugas mingguan (mis. bereskan debu kamar, ganti sprei).',
    },
    {
      type: 'once',
      items: onceActive,
      badgeLabel: `${onceActive.length} tersisa`,
      emptyText: 'Semua tugas sekali kelar beres! 🎉',
    },
  ];

  return (
    <div id="view-bank" className="app-view">
      <div className="page-container">
        <div className="page-header">
          <div className="page-title-group">
            <div className="page-title-row">
              <span className="page-title-icon">📋</span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h1 className="page-title">Tugas &amp; Bank Task</h1>
                  <span className="bank-page-badge">
                    {pendingTotalCount} Belum Beres • {bankCompleted.length} Bank
                  </span>
                </div>
                <p className="page-subtitle">
                  Kelola tugas rutin harian (reset 00:00 WIB), mingguan (reset Senin), dan tugas sekali kelar
                </p>
              </div>
            </div>
          </div>

          <div className="page-header-actions">
            {tasksSubTab === 'archive' && bankCompleted.length > 0 && (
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
            <span>📋 Tugas</span>
          </button>
          <button
            type="button"
            className={`health-subnav-btn ${tasksSubTab === 'archive' ? 'active' : ''}`}
            onClick={() => setTasksSubTab('archive')}
          >
            <span>🏦 Bank Task ({bankCompleted.length})</span>
          </button>
        </div>

        {tasksSubTab === 'active' ? (
          <div className="comics-tab-pane">
            <div className="dash-task-quick-add task-page-add-bar">
              <input
                type="text"
                placeholder="Tambah tugas baru (Harian / Mingguan / Sekali Kelar)..."
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddActive()}
              />
              <select
                className="priority-select"
                value={newType}
                onChange={(e) => setNewType(e.target.value as TaskType)}
                aria-label="Pilih tipe tugas"
              >
                {TASK_TYPE_ORDER.map((tt) => (
                  <option key={tt} value={tt}>
                    {TASK_TYPE_META[tt].icon} {TASK_TYPE_META[tt].label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn-primary" onClick={handleAddActive}>
                + Tambah
              </button>
            </div>

            <div className="tasks-sections-stack">
              {sections.map((sec) => {
                const meta = TASK_TYPE_META[sec.type];
                return (
                  <section key={sec.type} className="tasks-group-card">
                    <div className="tasks-group-header">
                      <div className="tasks-group-title-wrap">
                        <span className="tasks-group-icon">{meta.icon}</span>
                        <div>
                          <h2 className="tasks-group-title">{meta.label}</h2>
                          <span className="tasks-group-sub">{meta.resetHint}</span>
                        </div>
                      </div>
                      <span className={`task-type-pill ${meta.badgeCls}`}>{sec.badgeLabel}</span>
                    </div>

                    {sec.items.length === 0 ? (
                      <div className="tasks-group-empty">{sec.emptyText}</div>
                    ) : (
                      <div className="tasks-group-list">
                        {sec.items.map((task) => {
                          const isEditing = editingId === task.id;
                          return (
                            <div
                              key={task.id}
                              className={`tasks-row-item ${task.completed ? 'is-done' : ''}`}
                            >
                              {isEditing ? (
                                <div className="tasks-inline-edit-row">
                                  <input
                                    type="text"
                                    className="modern-input"
                                    value={editText}
                                    autoFocus
                                    onChange={(e) => setEditText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveEditing(task.id);
                                      if (e.key === 'Escape') cancelEditing();
                                    }}
                                  />
                                  <select
                                    className="priority-select"
                                    value={editType}
                                    onChange={(e) => setEditType(e.target.value as TaskType)}
                                    aria-label="Ubah tipe tugas"
                                  >
                                    {TASK_TYPE_ORDER.map((tt) => (
                                      <option key={tt} value={tt}>
                                        {TASK_TYPE_META[tt].shortLabel}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="btn-subtle-pill"
                                    onClick={() => saveEditing(task.id)}
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-check-icon"
                                    onClick={cancelEditing}
                                    title="Batal"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div
                                    className={`modern-checkbox ${task.completed ? 'checked' : ''}`}
                                    style={{ cursor: 'pointer', flexShrink: 0 }}
                                    title={task.completed ? 'Batalkan centang' : 'Tandai selesai'}
                                    onClick={() => toggleTask(task.id)}
                                  />
                                  <div
                                    className="tasks-row-content"
                                    onClick={() => toggleTask(task.id)}
                                    style={{ cursor: 'pointer' }}
                                  >
                                    <span className="tasks-row-text">{task.text}</span>
                                    {task.completed && (
                                      <span className="tasks-row-status">
                                        {task.task_type === 'daily' ? '✓ Selesai hari ini' : '✓ Selesai minggu ini'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="bank-task-actions">
                                    <button
                                      type="button"
                                      className="btn-check-icon"
                                      title="Edit / ubah tipe tugas"
                                      onClick={() => startEditing(task)}
                                    >
                                      ✎
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-bank-del"
                                      title="Hapus tugas"
                                      onClick={() => deleteTask(task.id)}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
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

            <div className="bank-task-list tasks-archive-list">
              {filteredBank.length === 0 ? (
                <div className="bank-empty-state">
                  <div className="bank-empty-title">
                    {bankSearch || bankFilter !== 'all' ? 'Tidak ada hasil yang cocok' : 'Bank Task Masih Kosong'}
                  </div>
                  <div className="bank-empty-desc">
                    {bankSearch || bankFilter !== 'all'
                      ? 'Coba ubah kata kunci pencarian atau filter waktu.'
                      : 'Tugas sekali kelar yang kamu selesaikan akan otomatis masuk dan tersimpan rapi di sini.'}
                  </div>
                </div>
              ) : (
                filteredBank.map((task) => (
                  <div key={task.id} className="bank-task-item">
                    <div className="bank-check-icon">✓</div>
                    <div className="bank-task-content">
                      <div className="bank-task-title-row">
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
                        title="Kembalikan ke daftar tugas sekali kelar"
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
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
