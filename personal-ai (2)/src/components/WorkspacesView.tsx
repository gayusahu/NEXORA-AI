import React, { useState } from 'react';
import { Plus, Timer, CheckCircle2, Circle, Trash2, ArrowRight } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { WORKSPACE_PRESETS, type TaskItem, type WorkspaceId } from '../types/persona';

export function WorkspacesView() {
  const {
    profile,
    saveProfilePatch,
    tasks,
    addTask,
    editTask,
    removeTask,
    startFocusTimer,
    setActivePage,
    pushToast,
  } = usePersona();

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskItem['priority']>('medium');
  const [newTaskDue, setNewTaskDue] = useState(new Date().toISOString().slice(0, 10));

  if (!profile) return null;

  const activeWs = WORKSPACE_PRESETS.find((w) => w.id === profile.activeWorkspace) || WORKSPACE_PRESETS[0];
  const wsTasks = tasks.filter((t) => t.workspace === activeWs.id);

  const selectWorkspace = async (id: WorkspaceId) => {
    await saveProfilePatch({ activeWorkspace: id });
    const found = WORKSPACE_PRESETS.find((w) => w.id === id);
    pushToast('success', `Switched to ${found?.name || id}.`);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await addTask({
      title: newTaskTitle.trim(),
      workspace: activeWs.id,
      priority: newTaskPriority,
      status: 'todo',
      dueDate: newTaskDue,
    });
    setNewTaskTitle('');
    pushToast('success', `Added task to ${activeWs.name}.`);
  };

  const openWorkspaceTool = (toolName: string) => {
    const lower = toolName.toLowerCase();
    if (lower.includes('tutor')) setActivePage('study-tutor');
    else if (lower.includes('document')) setActivePage('documents');
    else if (lower.includes('vault')) setActivePage('vault');
    else if (lower.includes('reminder') || lower.includes('calendar')) setActivePage('reminders');
    else if (lower.includes('goal')) setActivePage('goals');
    else if (lower.includes('guardian')) setActivePage('guardian');
    else if (lower.includes('expense')) setActivePage('expenses');
    else if (lower.includes('workflow')) setActivePage('workflows');
    else if (lower.includes('review')) setActivePage('nightly-review');
    else if (lower.includes('focus')) startFocusTimer(activeWs.focusMinutes, `${activeWs.name} Focus`);
    else setActivePage('assistant');
  };

  return (
    <div className="space-y-6">
      {/* Workspace Selector Tabs */}
      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851] overflow-x-auto">
        {WORKSPACE_PRESETS.map((ws) => (
          <button
            key={ws.id}
            type="button"
            onClick={() => void selectWorkspace(ws.id)}
            className={`px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              activeWs.id === ws.id
                ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {ws.name}
          </button>
        ))}
      </div>

      {/* Active Workspace Header */}
      <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold">{activeWs.name}</h2>
          <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">{activeWs.summary}</p>
        </div>
        <button
          type="button"
          onClick={() => startFocusTimer(activeWs.focusMinutes, `${activeWs.name} Focus`)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg nx-btn-cyan whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Timer className="w-4 h-4" />
          Start {activeWs.focusMinutes}-Min Focus Session
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Workspace Tools & Shortcuts */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3">
          <h3 className="font-display font-semibold text-sm">Configured Workspace Tools</h3>
          <div className="divide-y divide-slate-100 dark:divide-[#263851]">
            {activeWs.apps.map((appName) => (
              <button
                key={appName}
                type="button"
                onClick={() => openWorkspaceTool(appName)}
                className="w-full py-3 flex items-center justify-between text-sm text-slate-700 dark:text-[#F4F7FF] hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
              >
                <span>{appName}</span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            ))}
          </div>
        </section>

        {/* Workspace Tasks */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm">
              {activeWs.name} Tasks ({wsTasks.filter((t) => t.status !== 'done').length} open)
            </h3>
          </div>

          <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add task to ${activeWs.name}...`}
              className="sm:col-span-6 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
            <select
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value as TaskItem['priority'])}
              className="sm:col-span-2 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <input
              type="date"
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              className="sm:col-span-2 px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg nx-btn-cyan cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          {wsTasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-4">
              No tasks in {activeWs.name} yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#263851]">
              {wsTasks.map((task) => {
                const done = task.status === 'done';
                return (
                  <li key={task.id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void editTask(task.id, { status: done ? 'todo' : 'done' })}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#00D68F] shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className={`text-sm truncate ${done ? 'line-through text-slate-400' : ''}`}>
                        {task.title}
                      </span>
                    </button>
                    <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
                      <span className={task.priority === 'high' ? 'text-[#D97706] dark:text-[#FFB547] font-medium' : ''}>
                        {task.priority}
                      </span>
                      {task.dueDate && <span className="font-mono tabular-nums">{task.dueDate}</span>}
                      <button
                        type="button"
                        onClick={() => void removeTask(task.id)}
                        aria-label="Delete task"
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
