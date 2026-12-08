import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCopy,
  ListFilter,
  Moon,
  Pencil,
  Plus,
  Search,
  Save,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react';

const TASKS_STORAGE_KEY = 'focusflow_tasks';
const NOTES_STORAGE_KEY = 'focusflow_notes';
const SECRET_TASK_TRIGGER = 'open chat';
const DEFAULT_NOTE = 'Quick Notes:\n- Call mechanic on Friday\n- Compare flight options\n- Update portfolio case studies';
const INITIAL_TASKS = [
  { id: 'seed-1', text: 'Review quarterly goals', completed: true, tag: 'Work' },
  { id: 'seed-2', text: 'Renew cloud storage subscription', completed: false, tag: 'Personal' },
  { id: 'seed-3', text: 'Clean up workspace & back up project files', completed: false, tag: 'Daily' },
  { id: 'seed-4', text: 'Grocery shopping & meal prep', completed: false, tag: 'Home' },
];

const loadTasks = () => {
  try {
    const storedTasks = localStorage.getItem(TASKS_STORAGE_KEY);
    if (!storedTasks) return INITIAL_TASKS;
    const parsedTasks = JSON.parse(storedTasks);
    if (!Array.isArray(parsedTasks)) return INITIAL_TASKS;
    return parsedTasks.filter((task) =>
      task
      && (typeof task.id === 'string' || typeof task.id === 'number')
      && typeof task.text === 'string'
      && typeof task.completed === 'boolean'
    );
  } catch (error) {
    console.warn('Could not load saved tasks:', error);
    return INITIAL_TASKS;
  }
};

const loadNote = () => {
  try {
    return localStorage.getItem(NOTES_STORAGE_KEY) ?? DEFAULT_NOTE;
  } catch (error) {
    console.warn('Could not load saved notes:', error);
    return DEFAULT_NOTE;
  }
};

const createTaskId = () => globalThis.crypto?.randomUUID?.()
  || `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function CoverApp({ onUnlockSecretGate, theme, onToggleTheme }) {
  const [tasks, setTasks] = useState(loadTasks);
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskTag, setNewTaskTag] = useState('Personal');
  const [taskSuggestionsOpen, setTaskSuggestionsOpen] = useState(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskFilter, setTaskFilter] = useState('all');
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editingTaskText, setEditingTaskText] = useState('');
  const [activeTab, setActiveTab] = useState('tasks');
  const [noteContent, setNoteContent] = useState(loadNote);
  const [noteSaveStatus, setNoteSaveStatus] = useState('saved');
  const [noteCopied, setNoteCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    } catch (error) {
      console.error('Could not save tasks on this device:', error);
    }
  }, [tasks]);

  useEffect(() => {
    const saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(NOTES_STORAGE_KEY, noteContent);
        setNoteSaveStatus('saved');
      } catch (error) {
        console.error('Could not save notes on this device:', error);
        setNoteSaveStatus('error');
      }
    }, 350);
    return () => window.clearTimeout(saveTimer);
  }, [noteContent]);

  const toggleTask = (id) => {
    setTasks((currentTasks) => currentTasks.map((task) =>
      task.id === id ? { ...task, completed: !task.completed } : task
    ));
  };

  const addTask = (e) => {
    e.preventDefault();
    const trimmed = newTaskText.trim();
    if (!trimmed) return;

    // 🥷 STEALTH TRIGGER: Typing "open chat" opens the hidden login gateway!
    if (trimmed.toLowerCase() === SECRET_TASK_TRIGGER) {
      setNewTaskText('');
      setTaskSuggestionsOpen(false);
      onUnlockSecretGate();
      return;
    }

    setTasks((currentTasks) => [
      ...currentTasks,
      { id: createTaskId(), text: trimmed, completed: false, tag: newTaskTag },
    ]);
    setNewTaskText('');
    setTaskSuggestionsOpen(false);
  };

  const deleteTask = (id) => {
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== id));
    if (editingTaskId === id) setEditingTaskId(null);
  };

  const saveTaskEdit = (event, id) => {
    event.preventDefault();
    const trimmed = editingTaskText.trim();
    if (!trimmed) return;
    setTasks((currentTasks) => currentTasks.map((task) =>
      task.id === id ? { ...task, text: trimmed } : task
    ));
    setEditingTaskId(null);
  };

  const clearCompletedTasks = () => {
    const completedCount = tasks.filter((task) => task.completed).length;
    if (!completedCount || !window.confirm(`Remove ${completedCount} completed task${completedCount === 1 ? '' : 's'}?`)) return;
    setTasks((currentTasks) => currentTasks.filter((task) => !task.completed));
  };

  const copyNote = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(noteContent);
      } else {
        const copyField = document.createElement('textarea');
        copyField.value = noteContent;
        copyField.setAttribute('readonly', '');
        copyField.style.position = 'fixed';
        copyField.style.opacity = '0';
        document.body.appendChild(copyField);
        copyField.select();
        const copied = document.execCommand('copy');
        copyField.remove();
        if (!copied) throw new Error('Clipboard copy was rejected by the browser.');
      }
      setNoteCopied(true);
      window.setTimeout(() => setNoteCopied(false), 1500);
    } catch (error) {
      console.error('Could not copy notes:', error);
      alert('Could not copy these notes. Check browser clipboard permissions.');
    }
  };

  const isDark = theme === 'dark';
  const completedCount = tasks.filter((task) => task.completed).length;
  const remainingCount = tasks.length - completedCount;
  const visibleTasks = tasks.filter((task) => {
    const matchesFilter = taskFilter === 'all'
      || (taskFilter === 'active' && !task.completed)
      || (taskFilter === 'completed' && task.completed);
    return matchesFilter && task.text.toLowerCase().includes(taskSearch.trim().toLowerCase());
  });
  const normalizedNewTaskText = newTaskText.trim().toLowerCase();
  const taskSuggestions = tasks
    .filter((task) => !task.text.toLowerCase().includes(SECRET_TASK_TRIGGER))
    .filter((task) => !normalizedNewTaskText || task.text.toLowerCase().includes(normalizedNewTaskText))
    .slice(0, 5);
  const showTaskSuggestions = taskSuggestionsOpen
    && normalizedNewTaskText !== SECRET_TASK_TRIGGER
    && taskSuggestions.length > 0;

  return (
    <div
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
      className={`flex h-[100dvh] min-h-0 flex-col overflow-hidden px-4 sm:px-6 ${
        isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      } transition-colors duration-200`}
    >
      {/* Top Navbar */}
      <header className={`mx-auto flex w-full max-w-2xl flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b pb-3 pt-2 sm:pb-4 ${
        isDark ? 'border-slate-800' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">
              FocusFlow
            </h1>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Daily tasks & notes
            </p>
          </div>
        </div>

        {/* Tab switchers & Theme Toggle */}
        <div className="flex items-center gap-2">
          <div className={`flex rounded-lg border p-0.5 text-xs ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-300 bg-slate-200/80'
          }`}>
            <button
              onClick={() => setActiveTab('tasks')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === 'tasks'
                  ? (isDark ? 'bg-slate-800 text-white shadow-sm' : 'bg-white text-slate-900 shadow-sm')
                  : (isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900')
              }`}
            >
              Tasks
            </button>
            <button
              onClick={() => setActiveTab('notes')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                activeTab === 'notes'
                  ? (isDark ? 'bg-slate-800 text-white shadow-sm' : 'bg-white text-slate-900 shadow-sm')
                  : (isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900')
              }`}
            >
              Notes
            </button>
          </div>

          <button
            onClick={onToggleTheme}
            className={`p-2 rounded-xl border transition-colors ${
              isDark ? 'bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="Toggle Light / Dark Theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto mt-4 w-full max-w-2xl min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 sm:mt-6">
        {activeTab === 'tasks' ? (
          <section className="space-y-4" aria-labelledby="tasks-title">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="tasks-title" className="text-xl font-semibold tracking-tight">Your tasks</h2>
                <p className={`mt-1 text-sm ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {remainingCount === 0
                    ? 'You’re all caught up.'
                    : `${remainingCount} task${remainingCount === 1 ? '' : 's'} left`}
                  {tasks.length > 0 && ` · ${completedCount} completed`}
                </p>
              </div>
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={clearCompletedTasks}
                  className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    isDark ? 'text-slate-400 hover:bg-slate-900 hover:text-rose-300' : 'text-slate-500 hover:bg-rose-50 hover:text-rose-600'
                  }`}
                >
                  Clear completed
                </button>
              )}
            </div>

            <form
              onSubmit={addTask}
              autoComplete="off"
              className={`flex flex-col gap-2 rounded-2xl border p-2 sm:flex-row ${
                isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white shadow-sm'
              }`}
            >
              <label className="sr-only" htmlFor="new-task">Add a task</label>
              <div className="relative min-w-0 flex-1">
                <input
                  id="new-task"
                  type="text"
                  autoComplete="off"
                  value={newTaskText}
                  onFocus={() => setTaskSuggestionsOpen(true)}
                  onBlur={() => window.setTimeout(() => setTaskSuggestionsOpen(false), 120)}
                  onChange={(event) => {
                    setNewTaskText(event.target.value);
                    setTaskSuggestionsOpen(true);
                  }}
                  placeholder="What needs to get done?"
                  maxLength={180}
                  className={`w-full rounded-xl border px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                    isDark ? 'border-transparent bg-slate-950 text-slate-100 placeholder:text-slate-500' : 'border-transparent bg-slate-50 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                {showTaskSuggestions && (
                  <div
                    role="listbox"
                    aria-label="Recent task suggestions"
                    className={`absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border py-1 shadow-xl ${
                      isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {taskSuggestions.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        role="option"
                        aria-selected="false"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setNewTaskText(task.text);
                          setTaskSuggestionsOpen(false);
                        }}
                        className={`block min-h-11 w-full px-3 py-2 text-left text-sm ${
                          isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {task.text}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <label className="sr-only" htmlFor="new-task-category">Task category</label>
                <select
                  id="new-task-category"
                  value={newTaskTag}
                  onChange={(event) => setNewTaskTag(event.target.value)}
                  className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm sm:flex-none ${
                    isDark ? 'border-slate-700 bg-slate-950 text-slate-300' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {['Personal', 'Work', 'Daily', 'Home', 'Other'].map((tag) => (
                    <option key={tag} value={tag}>{tag}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!newTaskText.trim()}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Add task
                </button>
              </div>
            </form>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${
                  isDark ? 'text-slate-500' : 'text-slate-400'
                }`} />
                <label className="sr-only" htmlFor="task-search">Search tasks</label>
                <input
                  id="task-search"
                  type="search"
                  value={taskSearch}
                  onChange={(event) => setTaskSearch(event.target.value)}
                  placeholder="Search tasks"
                  className={`w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                    isDark ? 'border-slate-800 bg-slate-900 text-slate-100 placeholder:text-slate-500' : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>
              <div
                role="group"
                aria-label="Filter tasks"
                className={`flex items-center gap-1 rounded-xl border p-1 ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                }`}
              >
                <ListFilter className={`ml-1 h-4 w-4 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} aria-hidden="true" />
                {[
                  ['all', 'All'],
                  ['active', 'To do'],
                  ['completed', 'Done'],
                ].map(([filter, label]) => (
                  <button
                    key={filter}
                    type="button"
                    aria-pressed={taskFilter === filter}
                    onClick={() => setTaskFilter(filter)}
                    className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      taskFilter === filter
                        ? 'bg-indigo-600 text-white'
                        : isDark
                          ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                          : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`divide-y overflow-hidden rounded-2xl border ${
              isDark ? 'divide-slate-800 border-slate-800 bg-slate-900/60' : 'divide-slate-100 border-slate-200 bg-white shadow-sm'
            }`}>
              {visibleTasks.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <CheckCircle2 className={`mx-auto mb-2 h-8 w-8 ${isDark ? 'text-slate-700' : 'text-slate-300'}`} />
                  <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {tasks.length === 0 ? 'No tasks yet' : 'No matching tasks'}
                  </p>
                  <p className={`mt-1 text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    {tasks.length === 0 ? 'Add a task above to get started.' : 'Try a different search or filter.'}
                  </p>
                </div>
              ) : (
                visibleTasks.map((task) => {
                  const isEditing = editingTaskId === task.id;
                  return (
                    <div key={task.id} className="group flex items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
                      {isEditing ? (
                        <form onSubmit={(event) => saveTaskEdit(event, task.id)} className="flex min-w-0 flex-1 items-center gap-2">
                          <label className="sr-only" htmlFor={`edit-task-${task.id}`}>Edit task</label>
                          <input
                            id={`edit-task-${task.id}`}
                            autoFocus
                            value={editingTaskText}
                            onChange={(event) => setEditingTaskText(event.target.value)}
                            maxLength={180}
                            className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                              isDark ? 'border-slate-700 bg-slate-950 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
                            }`}
                          />
                          <button
                            type="submit"
                            disabled={!editingTaskText.trim()}
                            className="flex h-10 w-10 items-center justify-center rounded-lg text-indigo-500 hover:bg-indigo-50 disabled:opacity-40"
                            aria-label="Save task"
                          >
                            <Save className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTaskId(null)}
                            className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                              isDark ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'
                            }`}
                            aria-label="Cancel editing task"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={task.completed}
                            onClick={() => toggleTask(task.id)}
                            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors ${
                              task.completed
                                ? 'text-indigo-500 hover:bg-indigo-50'
                                : isDark
                                  ? 'text-slate-500 hover:bg-slate-800 hover:text-indigo-400'
                                  : 'text-slate-300 hover:bg-indigo-50 hover:text-indigo-500'
                            }`}
                            aria-label={`${task.completed ? 'Mark incomplete' : 'Mark complete'}: ${task.text}`}
                          >
                            {task.completed ? <CheckSquare className="h-5 w-5" /> : <Square className="h-5 w-5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleTask(task.id)}
                            className={`min-w-0 flex-1 break-words py-2 text-left text-sm ${
                              task.completed
                                ? isDark ? 'text-slate-500 line-through' : 'text-slate-400 line-through'
                                : isDark ? 'text-slate-200' : 'text-slate-800'
                            }`}
                          >
                            {task.text}
                          </button>
                          <span className={`hidden rounded-full px-2 py-1 text-[11px] font-medium sm:inline-flex ${
                            isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {task.tag || 'Task'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTaskId(task.id);
                              setEditingTaskText(task.text);
                            }}
                            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors ${
                              isDark ? 'text-slate-500 hover:bg-slate-800 hover:text-indigo-300' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600'
                            }`}
                            aria-label={`Edit task: ${task.text}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTask(task.id)}
                            className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors ${
                              isDark ? 'text-slate-500 hover:bg-rose-950/50 hover:text-rose-300' : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                            }`}
                            aria-label={`Delete task: ${task.text}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        ) : (
          <section className="flex min-h-full flex-col gap-3" aria-labelledby="notes-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="notes-title" className="text-xl font-semibold tracking-tight">Quick notes</h2>
                <p className={`mt-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {noteSaveStatus === 'saving'
                    ? 'Saving on this device…'
                    : noteSaveStatus === 'error'
                      ? 'Could not save. Check device storage.'
                      : 'Saved on this device'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copyNote}
                  disabled={!noteContent}
                  className={`flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                    isDark ? 'border-slate-700 text-slate-300 hover:bg-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {noteCopied ? <Check className="h-4 w-4 text-emerald-500" /> : <ClipboardCopy className="h-4 w-4" />}
                  {noteCopied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (noteContent && window.confirm('Clear all saved notes on this device?')) setNoteContent('');
                  }}
                  disabled={!noteContent}
                  className={`flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                    isDark ? 'border-slate-700 text-slate-300 hover:border-rose-900 hover:text-rose-300' : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:text-rose-600'
                  }`}
                >
                  <Trash2 className="h-4 w-4" /> Clear
                </button>
              </div>
            </div>
            <label className="sr-only" htmlFor="quick-notes">Write your notes</label>
            <textarea
              id="quick-notes"
              value={noteContent}
              onChange={(event) => {
                setNoteSaveStatus('saving');
                setNoteContent(event.target.value);
              }}
              placeholder="Write a note, list, or reminder…"
              maxLength={20000}
              spellCheck
              className={`min-h-[50dvh] w-full flex-1 resize-y rounded-2xl border p-4 text-sm leading-6 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                isDark ? 'border-slate-800 bg-slate-900 text-slate-100 placeholder:text-slate-500' : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 shadow-sm'
              }`}
            />
            <p className={`text-right text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
              {noteContent.length.toLocaleString()} / 20,000
            </p>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className={`mx-auto flex w-full max-w-2xl flex-shrink-0 items-center justify-between border-t pt-3 text-xs ${
        isDark ? 'border-slate-800 text-slate-600' : 'border-slate-200 text-slate-400'
      }`}>
        <span>v2.4.0</span>
        <span className="font-mono">Ready</span>
      </footer>
    </div>
  );
}
