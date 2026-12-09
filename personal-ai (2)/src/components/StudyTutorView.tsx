import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  XCircle,
  Loader2,
  BookmarkPlus,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { callStudyTutorAI, type StudyGuideData, type MCQQuestion } from '../lib/api';
import type { LanguageCode } from '../types/persona';

export function StudyTutorView() {
  const { profile, addMemory, pushToast } = usePersona();

  const [mode, setMode] = useState<'guide' | 'mcq'>('guide');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<LanguageCode>(profile?.preferredLanguage || 'English');
  const [level, setLevel] = useState('Undergraduate');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [guide, setGuide] = useState<StudyGuideData | null>(null);
  const [quizTopic, setQuizTopic] = useState('');
  const [questions, setQuestions] = useState<MCQQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [submittedQuiz, setSubmittedQuiz] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTopic = topic.trim();
    if (!cleanTopic || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callStudyTutorAI({
        mode,
        topic: cleanTopic,
        language,
        level,
      });
      if (mode === 'guide' && res.guide) {
        setGuide(res.guide);
      } else if (mode === 'mcq' && res.data?.questions) {
        setQuizTopic(res.data.topic || cleanTopic);
        setQuestions(res.data.questions);
        setSelectedAnswers({});
        setSubmittedQuiz(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate study material right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveGuideToNotes = async () => {
    if (!guide) return;
    const summaryText = [
      `Introduction: ${guide.introduction}`,
      `Definition: ${guide.definition}`,
      `Stages: ${guide.mainStages.map((s) => `${s.title} - ${s.detail}`).join('; ')}`,
      `Key Points: ${guide.importantPoints.join('; ')}`,
      `Summary: ${guide.shortSummary}`,
    ].join('\n\n');

    await addMemory({
      title: `Study Guide: ${guide.topic}`,
      content: summaryText.slice(0, 4800),
      category: 'context',
      source: 'ai-study-tutor',
      pinned: false,
    });
    pushToast('success', `Saved "${guide.topic}" study notes to Notes & Memory.`);
  };

  const score = questions.reduce(
    (sum, q, idx) => sum + (selectedAnswers[idx] === q.correctIndex ? 1 : 0),
    0
  );

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header & Single-Topic Input */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
              AI Study Tutor
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-1">
              Enter any subject or exam topic to generate a structured 7-section study guide or a 5-question practice quiz.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-100/80 dark:bg-[#090E1C] self-start">
            <button
              type="button"
              onClick={() => setMode('guide')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'guide'
                  ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]'
                  : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Complete Study Guide
            </button>
            <button
              type="button"
              onClick={() => setMode('mcq')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'mcq'
                  ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]'
                  : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Topic Quiz
            </button>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              maxLength={160}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder='Enter a topic (e.g. "Disaster Management Cycle", "Photosynthesis", "OS Deadlocks")'
              className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] focus:outline-none focus:border-[#38D9FF]"
            />
            <button
              type="submit"
              disabled={loading || !topic.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer shrink-0"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'Generating...' : mode === 'guide' ? 'Generate Guide' : 'Start Quiz'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-500 dark:text-[#8EA6C5]">
              <span>Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-800 dark:text-[#F4F7FF]"
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
                <option value="Hinglish">Hinglish</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-500 dark:text-[#8EA6C5]">
              <span>Level</span>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-800 dark:text-[#F4F7FF]"
              >
                <option value="School">School</option>
                <option value="Undergraduate">Undergraduate</option>
                <option value="Competitive Exam">Competitive Exam</option>
                <option value="Quick Revision">Quick Revision</option>
              </select>
            </label>
          </div>
        </form>

        {error && <p className="text-xs text-[#E11D48] dark:text-[#FF5C70]">{error}</p>}
      </section>

      {/* Complete 7-Section Study Guide */}
      {mode === 'guide' && guide && (
        <article className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/95 dark:bg-[#14243A]/95 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#263851]">
            <div>
              <p className="text-xs text-[#0284C7] dark:text-[#38D9FF] font-medium">
                Structured Study Guide · {language} · {level}
              </p>
              <h3 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F4F7FF] mt-1">
                {guide.topic}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveGuideToNotes()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] text-xs font-medium text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/60 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save to Notes
            </button>
          </div>

          <section className="space-y-1.5">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              1. Introduction
            </h4>
            <p className="text-sm text-slate-700 dark:text-[#B9CCE3] leading-relaxed">
              {guide.introduction}
            </p>
          </section>

          <section className="space-y-1.5">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              2. Definition
            </h4>
            <p className="text-sm text-slate-800 dark:text-[#F4F7FF] leading-relaxed rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50/80 dark:bg-[#090E1C]/80 p-4">
              {guide.definition}
            </p>
          </section>

          <section className="space-y-3">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              3. Main Stages &amp; Concepts
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {guide.mainStages.map((stage, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50/60 dark:bg-[#090E1C]/70 p-4 space-y-1"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                    {idx + 1}. {stage.title}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-[#B9CCE3] leading-relaxed">
                    {stage.detail}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              4. Important Points
            </h4>
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-[#B9CCE3] list-disc pl-5">
              {guide.importantPoints.map((pt, idx) => (
                <li key={idx} className="leading-relaxed">
                  {pt}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              5. Real-World Examples
            </h4>
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-[#B9CCE3] list-disc pl-5">
              {guide.examples.map((ex, idx) => (
                <li key={idx} className="leading-relaxed">
                  {ex}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-[#38D9FF]" />
              6. Important Questions &amp; Answers
            </h4>
            <div className="space-y-3">
              {guide.importantQA.map((qa, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-[#263851] p-4 space-y-1.5"
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                    Q{idx + 1}: {qa.question}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-[#B9CCE3] leading-relaxed">
                    {qa.answer}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-[#263851]">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
              7. Short Revision Summary
            </h4>
            <p className="text-sm text-slate-700 dark:text-[#B9CCE3] leading-relaxed">
              {guide.shortSummary}
            </p>
          </section>
        </article>
      )}

      {/* Interactive 5-Question Topic Quiz */}
      {mode === 'mcq' && questions.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/95 dark:bg-[#14243A]/95 p-6 space-y-6">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#263851]">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F4F7FF]">
                Quiz: {quizTopic}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                {questions.length} multiple-choice questions
              </p>
            </div>
            {submittedQuiz && (
              <span className="text-sm font-semibold text-[#0284C7] dark:text-[#38D9FF]">
                Score: {score} / {questions.length}
              </span>
            )}
          </div>

          <div className="space-y-5">
            {questions.map((q, qIdx) => {
              const chosen = selectedAnswers[qIdx];
              return (
                <div key={qIdx} className="space-y-2.5">
                  <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF]">
                    {qIdx + 1}. {q.question}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oIdx) => {
                      const isChosen = chosen === oIdx;
                      const isCorrect = q.correctIndex === oIdx;
                      let stateClass =
                        'border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 text-slate-700 dark:text-[#B9CCE3]';
                      if (submittedQuiz) {
                        if (isCorrect) {
                          stateClass =
                            'border-emerald-500 bg-[#00D68F]/10 text-emerald-700 dark:text-emerald-300';
                        } else if (isChosen && !isCorrect) {
                          stateClass = 'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300';
                        }
                      } else if (isChosen) {
                        stateClass = 'border-[#38D9FF]/60 bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF]';
                      }
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={submittedQuiz}
                          onClick={() => setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                          className={`text-left px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm transition-colors cursor-pointer disabled:cursor-default ${stateClass}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {submittedQuiz && (
                    <p className="text-xs text-slate-500 dark:text-[#8EA6C5] flex items-start gap-1.5 pt-1">
                      {chosen === q.correctIndex ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#00D68F] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-[#FF5C70] shrink-0 mt-0.5" />
                      )}
                      <span>{q.explanation}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {!submittedQuiz && (
            <button
              type="button"
              onClick={() => setSubmittedQuiz(true)}
              disabled={Object.keys(selectedAnswers).length < questions.length}
              className="px-5 py-2.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
            >
              Check Answers
            </button>
          )}
        </section>
      )}

      {/* Clean Empty Prompt State */}
      {mode === 'guide' && !guide && !loading && (
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/80 p-10 text-center space-y-2">
          <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-[#F4F7FF]">
            Ready to build your structured study guide
          </p>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] max-w-md mx-auto">
            Try entering a topic like &ldquo;Disaster Management Cycle&rdquo; for Introduction, Definition, Stages, Key Points, Examples, Q&amp;A, and Revision Summary.
          </p>
        </div>
      )}
    </div>
  );
}
