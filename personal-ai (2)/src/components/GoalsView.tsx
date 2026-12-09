import React, { useState } from 'react';
import { Plus, Flame, Trash2, CheckCircle2 } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { GoalItem } from '../types/persona';

export function GoalsView() {
  const { goals, addGoal, editGoal, removeGoal, pushToast } = usePersona();
  const [title, setTitle] = useState('');
  const [horizon, setHorizon] = useState<GoalItem['horizon']>('daily');
  const [targetValue, setTargetValue] = useState(5);
  const [unit, setUnit] = useState('sessions');
  const [filter, setFilter] = useState<'all' | GoalItem['horizon']>('all');

  const today = new Date().toISOString().slice(0, 10);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addGoal({
      title: title.trim(),
      horizon,
      targetValue: Math.max(1, targetValue),
      currentValue: 0,
      unit: unit.trim() || 'units',
      streak: 0,
      lastCheckedDate: '',
      status: 'active',
    });
    setTitle('');
    pushToast('success', 'Goal created.');
  };

  const incrementGoal = async (g: GoalItem) => {
    const nextVal = Math.min(g.targetValue, g.currentValue + 1);
    const nextStreak = g.lastCheckedDate === today ? g.streak : g.streak + 1;
    await editGoal(g.id, {
      currentValue: nextVal,
      streak: nextStreak,
      lastCheckedDate: today,
      status: nextVal >= g.targetValue ? 'completed' : 'active',
    });
    pushToast('success', `Updated progress on "${g.title}".`);
  };

  const filtered = goals.filter((g) => (filter === 'all' ? true : g.horizon === filter));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4"
      >
        <h2 className="font-display font-semibold text-base">Create Goal or Habit</h2>
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Goal / Habit Title</label>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Solve 5 algorithm problems"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Horizon</label>
            <select
              value={horizon}
              onChange={(e) => setHorizon(e.target.value as GoalItem['horizon'])}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="daily">Daily Goal</option>
              <option value="weekly">Weekly Goal</option>
              <option value="monthly">Monthly Goal</option>
              <option value="habit">Recurring Habit</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Target</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={targetValue}
                onChange={(e) => setTargetValue(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Unit</label>
              <input
                type="text"
                maxLength={40}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="hours / days / pages"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
          </div>
        </div>
        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Goal
        </button>
      </form>

      <div className="lg:col-span-8 space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851] w-fit">
          {(['all', 'daily', 'weekly', 'monthly', 'habit'] as const).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setFilter(h)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                filter === h
                  ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                  : 'text-slate-600 dark:text-[#8EA6C5]'
              }`}
            >
              {h}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-8 text-center text-xs text-slate-500">
            No goals or habits yet. Add your first measurable target on the left.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((g) => {
              const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
              return (
                <div
                  key={g.id}
                  className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display font-semibold text-sm truncate">{g.title}</h3>
                      <p className="text-xs text-slate-500 capitalize">
                        {g.horizon} · {g.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeGoal(g.id)}
                      aria-label="Delete goal"
                      className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span>
                        {g.currentValue} / {g.targetValue} {g.unit}
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-[#101A2B] overflow-hidden">
                      <div
                        className={`h-full transition-all ${g.status === 'completed' ? 'bg-emerald-600' : 'bg-blue-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#263851]">
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-[#D97706] dark:text-[#FFB547] tabular-nums">
                      <Flame className="w-3.5 h-3.5" />
                      {g.streak} day streak
                    </span>
                    {g.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#059669] dark:text-[#00D68F]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void incrementGoal(g)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg nx-btn-cyan cursor-pointer"
                      >
                        +1 Check-In
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
