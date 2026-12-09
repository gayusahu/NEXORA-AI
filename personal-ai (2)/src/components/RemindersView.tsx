import React, { useState, useMemo } from 'react';
import { Plus, Bell, Check, Clock, Trash2, Volume2 } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { ReminderItem } from '../types/persona';

export function RemindersView() {
  const { profile, reminders, addReminder, editReminder, removeReminder, pushToast } = usePersona();
  const [filter, setFilter] = useState<'pending' | 'completed' | 'snoozed' | 'all'>('pending');
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600_000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [recurrence, setRecurrence] = useState<ReminderItem['recurrence']>('once');
  const [priority, setPriority] = useState<ReminderItem['priority']>('medium');
  const [notes, setNotes] = useState('');
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const filtered = useMemo(
    () =>
      reminders
        .filter((r) => (filter === 'all' ? true : r.status === filter))
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [filter, reminders]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addReminder({
      title: title.trim(),
      notes: notes.trim(),
      dueAt,
      recurrence,
      priority,
      status: 'pending',
      category: 'personal',
    });
    setTitle('');
    setNotes('');
    pushToast('success', 'Smart reminder scheduled.');
  };

  const snoozeOneHour = async (rem: ReminderItem) => {
    const base = Date.parse(rem.dueAt);
    const next = Number.isNaN(base) ? Date.now() + 3600_000 : base + 3600_000;
    const formatted = new Date(next - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await editReminder(rem.id, { dueAt: formatted, status: 'snoozed' });
    pushToast('info', `Postponed "${rem.title}" by 1 hour.`);
  };

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      pushToast('warning', 'Browser notifications are not supported here.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    pushToast(perm === 'granted' ? 'success' : 'warning', `Notification permission: ${perm}`);
  };

  const speakMorningBriefing = () => {
    if (!('speechSynthesis' in window)) return;
    const pending = reminders.filter((r) => r.status === 'pending');
    const briefing =
      pending.length === 0
        ? `Good morning ${profile?.displayName.split(' ')[0] || ''}. You have no pending reminders right now.`
        : `Good morning ${profile?.displayName.split(' ')[0] || ''}. You have ${pending.length} pending reminders. Your next reminder is ${pending[0].title} scheduled for ${pending[0].dueAt.replace('T', ' at ')}.`;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(briefing);
    u.rate = profile?.voiceSpeed ?? 1;
    u.volume = profile?.voiceVolume ?? 0.9;
    window.speechSynthesis.speak(u);
    pushToast('info', 'Playing Morning Briefing.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Create Reminder Form */}
      <form
        onSubmit={handleCreate}
        className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4"
      >
        <h2 className="font-display font-semibold text-base">New Smart Reminder</h2>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Task / Reminder Title</label>
            <input
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Submit Machine Learning assignment"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Date & Time</label>
            <input
              type="datetime-local"
              required
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Recurrence</label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as ReminderItem['recurrence'])}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              >
                <option value="once">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ReminderItem['priority'])}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional details or links..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Schedule Reminder
        </button>

        <div className="pt-3 border-t border-slate-100 dark:border-[#263851] space-y-2">
          <button
            type="button"
            onClick={speakMorningBriefing}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Play Voice Morning Briefing
          </button>
          <button
            type="button"
            onClick={requestNotifications}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Browser Alerts: {notifPerm}
          </button>
        </div>
      </form>

      {/* Reminders Queue */}
      <div className="lg:col-span-8 space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851] w-fit">
          {(['pending', 'snoozed', 'completed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                  : 'text-slate-600 dark:text-[#8EA6C5]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] divide-y divide-slate-100 dark:divide-[#263851]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No {filter === 'all' ? '' : filter} reminders found.
            </div>
          ) : (
            filtered.map((rem) => (
              <div key={rem.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className={`text-sm font-medium ${rem.status === 'completed' ? 'line-through text-slate-400' : ''}`}>
                    {rem.title}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {rem.dueAt.replace('T', ' ')} · {rem.recurrence} · {rem.priority} priority · {rem.status}
                  </p>
                  {rem.notes && <p className="text-xs text-slate-600 dark:text-[#8EA6C5]">{rem.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {rem.status !== 'completed' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void snoozeOneHour(rem)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" /> +1h
                      </button>
                      <button
                        type="button"
                        onClick={() => void editReminder(rem.id, { status: 'completed' })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)] hover:bg-emerald-700 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Done
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void removeReminder(rem.id)}
                    aria-label="Delete reminder"
                    className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
