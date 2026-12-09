import React, { useState, useMemo } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Clock,
  CheckCheck,
  X,
  Activity,
  Mic,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';

export function ActivityView() {
  const {
    tasks,
    addTask,
    editTask,
    removeTask,
    reminders,
    addReminder,
    editReminder,
    removeReminder,
    activities,
    addActivity,
    removeActivity,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    dismissNotification,
    browserNotificationPermission,
    requestBrowserNotifications,
    pushToast,
  } = usePersona();

  // Unified quick-add for Tasks or Timed Reminders
  const [entryType, setEntryType] = useState<'task' | 'reminder' | 'activity'>('task');
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [submitting, setSubmitting] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    try {
      if (entryType === 'task') {
        await addTask({
          title: clean.slice(0, 140),
          workspace: 'personal',
          priority,
          status: 'todo',
          dueDate: today,
        });
        pushToast('success', `Task added: "${clean}"`);
      } else if (entryType === 'reminder') {
        await addReminder({
          title: clean.slice(0, 140),
          notes: '',
          dueAt: new Date(dueAt).toISOString(),
          recurrence: 'once',
          priority,
          status: 'pending',
          category: 'personal',
        });
        pushToast('success', `Reminder scheduled: "${clean}"`);
      } else {
        await addActivity({
          title: clean.slice(0, 140),
          category: 'work',
          durationMinutes: Math.max(5, Math.min(600, durationMinutes)),
          notes: '',
          activityDate: today,
          source: 'manual',
        });
        pushToast('success', `Activity logged: "${clean}"`);
      }
      setTitle('');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);
  const completedTasks = useMemo(() => tasks.filter((t) => t.status === 'done'), [tasks]);
  const activeReminders = useMemo(
    () =>
      [...reminders]
        .filter((r) => r.status === 'pending')
        .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()),
    [reminders]
  );

  return (
    <div className="space-y-6">
      {/* Real-Time Notification Center */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-5 h-5 text-[#38D9FF]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F4F7FF]">
                Real-Time Notification Center
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                {unreadNotificationsCount > 0
                  ? `${unreadNotificationsCount} unread notification${unreadNotificationsCount === 1 ? '' : 's'}`
                  : 'All caught up'} · Reminder alerts fire automatically in real time
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {browserNotificationPermission !== 'granted' && browserNotificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void requestBrowserNotifications()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] text-xs font-medium hover:bg-blue-700 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                Enable Browser Alerts
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-slate-600 dark:text-[#B9CCE3] hover:border-slate-400 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark All Read
              </button>
            )}
          </div>
        </div>

        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-2">
            No active alerts. Scheduled reminders, due tasks, and security notices appear here in real time.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-[#263851] max-h-56 overflow-y-auto">
            {notifications.slice(0, 10).map((item) => (
              <div
                key={item.id}
                className="py-3 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    {!item.read && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                    <span className="font-semibold text-slate-900 dark:text-[#F4F7FF]">{item.title}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-400">
                      {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-[#B9CCE3]">{item.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissNotification(item.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Add Bar (Task / Timed Reminder / Daily Activity) */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-100/80 dark:bg-[#090E1C]">
            {(
              [
                { id: 'task', label: 'Daily Task' },
                { id: 'reminder', label: 'Timed Reminder' },
                { id: 'activity', label: 'Log Activity' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEntryType(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  entryType === tab.id
                    ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]'
                    : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#8EA6C5]">
            <Mic className="w-3.5 h-3.5 text-[#38D9FF]" />
            Voice tip: Say &ldquo;Remind me to complete my assignment at 6 PM&rdquo;
          </span>
        </div>

        <form onSubmit={handleQuickAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
          <input
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              entryType === 'task'
                ? 'Add a daily task...'
                : entryType === 'reminder'
                  ? 'Reminder title (e.g. Complete my assignment)...'
                  : 'What did you work on today?'
            }
            className="sm:col-span-6 px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />

          {entryType === 'reminder' ? (
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          ) : entryType === 'activity' ? (
            <input
              type="number"
              min={5}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
              placeholder="Minutes"
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          ) : (
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
          )}

          <button
            type="submit"
            disabled={submitting || !title.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] font-semibold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>
      </section>

      {/* Two-Column Clean Layout: Daily Tasks & Reminders | Activity History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Tasks & Scheduled Reminders */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF]">
                Daily Tasks ({pendingTasks.length} pending · {completedTasks.length} done)
              </h3>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-3">
                No tasks added yet. Add one above or ask your assistant by voice.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]">
                {[...pendingTasks, ...completedTasks].slice(0, 15).map((task) => {
                  const done = task.status === 'done';
                  return (
                    <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          void editTask(task.id, { status: done ? 'todo' : 'done' })
                        }
                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-[#00D68F] shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-sm truncate ${
                              done
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-[#F4F7FF] font-medium'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                            {task.priority} priority {task.dueDate ? `· Due ${task.dueDate}` : ''}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeTask(task.id)}
                        aria-label="Delete task"
                        className="text-slate-400 hover:text-[#FF5C70] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#38D9FF]" />
              Scheduled Reminders ({activeReminders.length})
            </h3>
            {activeReminders.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-2">
                No upcoming reminders scheduled.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]">
                {activeReminders.map((rem) => {
                  const overdue = new Date(rem.dueAt).getTime() <= Date.now();
                  return (
                    <div key={rem.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF] truncate">
                          {rem.title}
                        </p>
                        <p
                          className={`text-xs ${
                            overdue
                              ? 'text-[#D97706] dark:text-[#FFB547] font-medium'
                              : 'text-slate-500 dark:text-[#8EA6C5]'
                          }`}
                        >
                          {overdue ? 'Due now · ' : ''}
                          {new Date(rem.dueAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void editReminder(rem.id, { status: 'completed' })}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-[#059669] dark:text-[#00D68F] hover:border-emerald-500 cursor-pointer"
                        >
                          Done
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeReminder(rem.id)}
                          aria-label="Delete reminder"
                          className="text-slate-400 hover:text-[#FF5C70] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Daily Activity History */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#00D68F]" />
            Daily Activity History ({activities.length})
          </h3>
          {activities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-3">
              No logged activities yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-[#263851] max-h-[520px] overflow-y-auto">
              {activities.slice(0, 20).map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF] truncate">
                      {act.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                      {act.activityDate} · {act.durationMinutes} min · {act.category}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeActivity(act.id)}
                    aria-label="Delete activity"
                    className="text-slate-400 hover:text-[#FF5C70] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
