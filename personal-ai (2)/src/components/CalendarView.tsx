import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Plus, Bell, CheckSquare, Clock } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function CalendarView() {
  const { reminders, tasks, addReminder, editReminder, editTask, pushToast } = usePersona();

  const today = new Date();
  const todayKey = formatDateKey(today);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('09:00');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [saving, setSaving] = useState(false);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDayOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ dateKey: key, dayNum: day });
    }
    return cells;
  }, [viewMonth, viewYear]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, { reminders: typeof reminders; tasks: typeof tasks }>();
    const ensure = (k: string) => {
      let entry = map.get(k);
      if (!entry) {
        entry = { reminders: [], tasks: [] };
        map.set(k, entry);
      }
      return entry;
    };

    for (const r of reminders) {
      const datePart = (r.dueAt || '').slice(0, 10);
      if (datePart.length === 10) {
        ensure(datePart).reminders.push(r);
      }
    }
    for (const t of tasks) {
      const datePart = (t.dueDate || '').slice(0, 10);
      if (datePart.length === 10) {
        ensure(datePart).tasks.push(t);
      }
    }
    return map;
  }, [reminders, tasks]);

  const selectedItems = eventsByDate.get(selectedDate) || { reminders: [], tasks: [] };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    try {
      await addReminder({
        title: newTitle.trim().slice(0, 200),
        notes: '',
        dueAt: `${selectedDate}T${newTime}`,
        recurrence: 'once',
        priority: newPriority,
        status: 'pending',
        category: 'calendar',
      });
      setNewTitle('');
      pushToast('success', `Scheduled on ${selectedDate} at ${newTime}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Monthly Grid */}
      <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold">{monthLabel}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setViewYear(today.getFullYear());
                setViewMonth(today.getMonth());
                setSelectedDate(todayKey);
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-slate-500 dark:text-[#8EA6C5]">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1.5">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateKey || !cell.dayNum) {
              return <div key={`empty_${idx}`} className="h-16 sm:h-20 rounded-lg" />;
            }
            const bucket = eventsByDate.get(cell.dateKey);
            const totalCount = (bucket?.reminders.length || 0) + (bucket?.tasks.length || 0);
            const isSelected = cell.dateKey === selectedDate;
            const isToday = cell.dateKey === todayKey;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDate(cell.dateKey!)}
                className={`h-16 sm:h-20 p-2 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-blue-600 bg-blue-600/10'
                    : isToday
                      ? 'border-blue-500/40 bg-slate-50 dark:bg-[#090E1C]'
                      : 'border-slate-200/70 dark:border-[#263851]/80 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <span
                  className={`text-xs font-mono tabular-nums ${
                    isSelected || isToday
                      ? 'font-semibold text-[#0284C7] dark:text-[#38D9FF]'
                      : 'text-slate-700 dark:text-[#B9CCE3]'
                  }`}
                >
                  {cell.dayNum}
                </span>
                {totalCount > 0 && (
                  <span className="text-[11px] font-mono text-slate-500 dark:text-[#8EA6C5] tabular-nums truncate">
                    {totalCount} {totalCount === 1 ? 'item' : 'items'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Day Agenda & Quick Schedule */}
      <div className="lg:col-span-4 space-y-5">
        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Selected Day</p>
            <h3 className="font-display text-base font-semibold font-mono tabular-nums mt-0.5">
              {selectedDate}
            </h3>
          </div>

          {selectedItems.reminders.length === 0 && selectedItems.tasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-4">
              Nothing scheduled for this day yet. Add an event or reminder below.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedItems.reminders.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] flex items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Bell className="w-3.5 h-3.5 text-[#38D9FF] shrink-0" />
                      <span className="font-mono tabular-nums">
                        {r.dueAt.includes('T') ? r.dueAt.split('T')[1].slice(0, 5) : 'All day'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{r.priority}</span>
                    </div>
                    <p
                      className={`font-medium text-sm ${
                        r.status === 'completed'
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-[#F4F7FF]'
                      }`}
                    >
                      {r.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void editReminder(r.id, {
                        status: r.status === 'completed' ? 'pending' : 'completed',
                      })
                    }
                    className="text-xs text-[#0284C7] dark:text-[#38D9FF] hover:underline shrink-0 cursor-pointer"
                  >
                    {r.status === 'completed' ? 'Undo' : 'Done'}
                  </button>
                </div>
              ))}

              {selectedItems.tasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] flex items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <CheckSquare className="w-3.5 h-3.5 text-[#00D68F] shrink-0" />
                      <span className="capitalize">{t.workspace} task</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{t.priority}</span>
                    </div>
                    <p
                      className={`font-medium text-sm ${
                        t.status === 'done'
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-[#F4F7FF]'
                      }`}
                    >
                      {t.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void editTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' })
                    }
                    className="text-xs text-[#0284C7] dark:text-[#38D9FF] hover:underline shrink-0 cursor-pointer"
                  >
                    {t.status === 'done' ? 'Reopen' : 'Done'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <form
          onSubmit={handleQuickAdd}
          className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-display font-semibold">
            <Clock className="w-4 h-4 text-[#0284C7] dark:text-[#38D9FF]" />
            <span>Schedule on {selectedDate}</span>
          </div>
          <input
            type="text"
            required
            maxLength={200}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Meeting, deadline, or reminder..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] font-mono"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as 'low' | 'medium' | 'high')}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving || !newTitle.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Scheduling...' : 'Add to Calendar'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
