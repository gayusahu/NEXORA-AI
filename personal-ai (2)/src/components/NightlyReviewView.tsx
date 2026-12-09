import React, { useState } from 'react';
import { MoonStar, Volume2, Save, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { callNightlyReviewAI, type NightlyReviewResponse } from '../lib/api';

export function NightlyReviewView() {
  const {
    profile,
    saveProfilePatch,
    activities,
    tasks,
    reminders,
    goals,
    reviews,
    upsertReview,
    recordAudit,
    pushToast,
  } = usePersona();

  const today = new Date().toISOString().slice(0, 10);
  const existingToday = reviews.find((r) => r.reviewDate === today);

  const [reviewDate, setReviewDate] = useState(today);
  const [generating, setGenerating] = useState(false);
  const [report, setReport] = useState<NightlyReviewResponse | null>(null);
  const [journalNotes, setJournalNotes] = useState(existingToday?.journalNotes || '');
  const [tomorrowPlan, setTomorrowPlan] = useState(existingToday?.tomorrowPlan || '');

  if (!profile) return null;

  const dayActivities = activities.filter((a) => a.activityDate === reviewDate);
  const completedTasks = tasks.filter((t) => t.status === 'done');
  const pendingTasks = tasks.filter((t) => t.status !== 'done');
  const missedOrPendingRem = reminders.filter((r) => r.status === 'pending');

  const generateReview = async () => {
    setGenerating(true);
    try {
      const snapshot = JSON.stringify({
        date: reviewDate,
        loggedActivities: dayActivities.map((a) => ({
          title: a.title,
          category: a.category,
          durationMinutes: a.durationMinutes,
          notes: a.notes,
        })),
        completedTasksCount: completedTasks.length,
        completedTasks: completedTasks.slice(0, 10).map((t) => t.title),
        pendingTasksCount: pendingTasks.length,
        pendingTasks: pendingTasks.slice(0, 10).map((t) => ({ title: t.title, priority: t.priority, workspace: t.workspace })),
        pendingReminders: missedOrPendingRem.slice(0, 8).map((r) => ({ title: r.title, dueAt: r.dueAt })),
        activeGoals: goals.slice(0, 8).map((g) => ({ title: g.title, progress: `${g.currentValue}/${g.targetValue} ${g.unit}`, streak: g.streak })),
      });

      const res = await callNightlyReviewAI({
        assistantName: profile.assistantName,
        language: profile.preferredLanguage,
        reviewDate,
        snapshot,
      });

      setReport(res);
      setTomorrowPlan(res.tomorrowPlan);

      await upsertReview({
        reviewDate,
        summary: `${res.greeting}\n\n${res.summary}`,
        journalNotes,
        completedCount: completedTasks.length,
        pendingCount: pendingTasks.length,
        gapsNoted: res.missingDataNotes,
        tomorrowPlan: res.tomorrowPlan,
      });

      await recordAudit({
        eventType: 'nightly_review_generated',
        category: 'ai_access',
        severity: 'info',
        summary: `Generated Nightly AI Review for ${reviewDate} from verified user records.`,
      });
      pushToast('success', 'Nightly AI Review generated and saved.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed generating review.');
    } finally {
      setGenerating(false);
    }
  };

  const saveJournal = async () => {
    await upsertReview({
      reviewDate,
      summary: report ? `${report.greeting}\n\n${report.summary}` : existingToday?.summary || '',
      journalNotes,
      completedCount: completedTasks.length,
      pendingCount: pendingTasks.length,
      gapsNoted: report?.missingDataNotes || existingToday?.gapsNoted || '',
      tomorrowPlan,
    });
    pushToast('success', 'Daily journal & tomorrow plan saved.');
  };

  const speakSummary = () => {
    const text = report ? `${report.greeting} ${report.summary} ${report.tomorrowPlan}` : existingToday?.summary || '';
    if (!text || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = profile.voiceSpeed ?? 1;
    u.volume = profile.voiceVolume ?? 0.9;
    window.speechSynthesis.speak(u);
  };

  return (
    <div className="space-y-6">
      {/* Header & Schedule Config */}
      <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold">AI Nightly Review</h2>
          <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
            Synthesizes your verified daily activities, completed tasks, pending reminders, and explicitly notes any missing tracking periods.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="review-time" className="text-slate-500">Scheduled Time</label>
            <input
              id="review-time"
              type="time"
              value={profile.nightlyReviewTime || '21:30'}
              onChange={(e) => void saveProfilePatch({ nightlyReviewTime: e.target.value })}
              className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>

          <input
            type="date"
            value={reviewDate}
            onChange={(e) => setReviewDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />

          <button
            type="button"
            disabled={generating}
            onClick={() => void generateReview()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <MoonStar className="w-4 h-4" />}
            {generating ? 'Preparing Review...' : 'Generate AI Review'}
          </button>
        </div>
      </div>

      {/* Live Snapshot Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-4">
          <p className="text-xs text-slate-500">Activities on {reviewDate}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{dayActivities.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-4">
          <p className="text-xs text-slate-500">Completed Tasks</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{completedTasks.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-4">
          <p className="text-xs text-slate-500">Pending Tasks</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{pendingTasks.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-4">
          <p className="text-xs text-slate-500">Open Reminders</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">{missedOrPendingRem.length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Generated AI Report */}
        <div className="lg:col-span-7 space-y-5">
          {report ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono text-[#0284C7] dark:text-[#38D9FF]">
                    {profile.assistantName} Evening Briefing · {reviewDate}
                  </p>
                  <h3 className="font-display text-lg font-semibold mt-1">{report.greeting}</h3>
                </div>
                <button
                  type="button"
                  onClick={speakSummary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Voice Summary
                </button>
              </div>

              <p className="text-sm text-slate-700 dark:text-[#B9CCE3] leading-relaxed">{report.summary}</p>

              {report.completedHighlights.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#059669] dark:text-[#00D68F]">Completed Highlights</h4>
                  <ul className="space-y-1.5 text-sm text-slate-700 dark:text-[#B9CCE3]">
                    {report.completedHighlights.map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#00D68F] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {report.pendingItems.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#D97706] dark:text-[#FFB547]">Pending Items</h4>
                  <ul className="space-y-1 text-sm text-slate-700 dark:text-[#B9CCE3] list-disc pl-5">
                    {report.pendingItems.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#B9CCE3]">
                  <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
                  <span>Missing or Unlogged Data Transparency</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-[#8EA6C5] leading-relaxed">
                  {report.missingDataNotes}
                </p>
              </div>

              {report.proactiveSuggestions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#263851]">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-[#B9CCE3]">Proactive Tomorrow Suggestions</h4>
                  <div className="space-y-2">
                    {report.proactiveSuggestions.map((s, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-slate-50 dark:bg-[#090E1C] text-xs space-y-0.5">
                        <p className="font-semibold text-slate-900 dark:text-[#F4F7FF]">{s.title}</p>
                        <p className="text-slate-600 dark:text-[#8EA6C5]">{s.reason}</p>
                        <p className="text-[#0284C7] dark:text-[#38D9FF]">Suggested: {s.suggestedAction}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-8 space-y-3">
              <h3 className="font-display font-semibold text-base">Ready for Tonight’s Review</h3>
              <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
                Click “Generate AI Review” above to compile an honest summary based strictly on your real logged activities, tasks, reminders, and goals for {reviewDate}.
              </p>
            </div>
          )}

          {/* Historical Reviews */}
          {reviews.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3">
              <h3 className="font-display font-semibold text-sm">Saved Daily Reviews</h3>
              <div className="divide-y divide-slate-100 dark:divide-[#263851]">
                {reviews.slice(0, 6).map((rev) => (
                  <div key={rev.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                      <span>{rev.reviewDate}</span>
                      <span className="tabular-nums">
                        {rev.completedCount} completed · {rev.pendingCount} pending
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-[#B9CCE3] line-clamp-2">{rev.summary || rev.journalNotes}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Daily Journal & Tomorrow Planning */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4">
          <h3 className="font-display font-semibold text-sm">Daily Journal & Tomorrow Plan</h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Personal Reflection ({reviewDate})</label>
              <textarea
                rows={5}
                value={journalNotes}
                onChange={(e) => setJournalNotes(e.target.value)}
                placeholder="What went well today? What felt challenging?"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Tomorrow’s Priorities</label>
              <textarea
                rows={4}
                value={tomorrowPlan}
                onChange={(e) => setTomorrowPlan(e.target.value)}
                placeholder="Top 3 outcomes for tomorrow..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void saveJournal()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 dark:bg-[#101A2B] text-white hover:bg-slate-700 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Journal & Plan
          </button>
        </div>
      </div>
    </div>
  );
}
