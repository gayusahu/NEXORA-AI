import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Lightbulb,
  Sparkles,
  Loader2,
  Send,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  FALLBACK_WORDS,
  FALLBACK_QUIZ_QUESTIONS,
  FALLBACK_RIDDLES,
  TWENTY_Q_SECRETS,
  evaluateRPS,
  chooseRPSAIMove,
  playGameSound,
  type RPSMove,
} from '../../lib/playzoneEngines';
import {
  callPlayZoneAI,
  type MCQQuestion,
  type PlayZoneRiddleData,
  type PlayZoneWordData,
} from '../../lib/api';
import type { GameSessionProps } from './BoardGames';

// ============================================================================
// 5. WORD PUZZLE (AI Clues & Progressive Hints)
// ============================================================================
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function WordPuzzleGame({
  difficulty,
  mode,
  soundEnabled,
  language,
  paused,
  seed,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [wordObj, setWordObj] = useState<PlayZoneWordData>(
    () => FALLBACK_WORDS[difficulty][seed % FALLBACK_WORDS[difficulty].length]
  );
  const [guessed, setGuessed] = useState<Set<string>>(new Set());
  const [hintIndex, setHintIndex] = useState(0);
  const [loadingAI, setLoadingAI] = useState(false);
  const [usedWords, setUsedWords] = useState<string[]>([]);
  const [recorded, setRecorded] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const target = wordObj.word.toUpperCase().replace(/[^A-Z]/g, '') || 'AURORA';
  const maxWrong = mode === 'challenge' ? 4 : 6;
  const wrongGuesses = [...guessed].filter((ch) => !target.includes(ch));
  const won = target.split('').every((ch) => guessed.has(ch));
  const lost = wrongGuesses.length >= maxWrong;

  const loadAIWord = useCallback(async () => {
    setLoadingAI(true);
    try {
      const res = await callPlayZoneAI<PlayZoneWordData>({
        action: 'word_puzzle',
        difficulty,
        language,
        previous: usedWords,
      });
      const cleanWord = (res.data.word || '').toUpperCase().replace(/[^A-Z]/g, '');
      if (cleanWord.length >= 4 && cleanWord.length <= 10) {
        setWordObj({ ...res.data, word: cleanWord });
        setUsedWords((prev) => [...prev.slice(-10), cleanWord]);
        setGuessed(new Set());
        setHintIndex(0);
        setRecorded(false);
      }
    } catch {
      const bank = FALLBACK_WORDS[difficulty];
      const next = bank[Math.floor(Math.random() * bank.length)];
      setWordObj(next);
      setGuessed(new Set());
      setHintIndex(0);
      setRecorded(false);
    } finally {
      setLoadingAI(false);
    }
  }, [difficulty, language, usedWords]);

  useEffect(() => {
    const bank = FALLBACK_WORDS[difficulty];
    setWordObj(bank[seed % bank.length]);
    setGuessed(new Set());
    setHintIndex(0);
    setRecorded(false);
  }, [difficulty, seed]);

  useEffect(() => {
    if ((!won && !lost) || recorded) return;
    setRecorded(true);
    if (won) {
      playGameSound('win', soundEnabled);
      speakLine(`Well done! You solved the word ${target}.`);
      onFinishGame({ outcome: 'win', score: `${target} (${wrongGuesses.length} misses)`, replaySeed: seed });
    } else {
      playGameSound('loss', soundEnabled);
      speakLine(`Out of tries! The hidden word was ${target}.`);
      onFinishGame({ outcome: 'loss', score: `Missed: ${target}`, replaySeed: seed });
    }
  }, [won, lost, recorded, target, wrongGuesses.length, soundEnabled, speakLine, onFinishGame, seed]);

  const pickLetter = useCallback(
    (ch: string) => {
      if (paused || won || lost || guessed.has(ch)) return;
      const next = new Set(guessed);
      next.add(ch);
      setGuessed(next);
      playGameSound(target.includes(ch) ? 'move' : 'error', soundEnabled);
    },
    [paused, won, lost, guessed, target, soundEnabled]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || won || lost) return;
      const ch = e.key.toUpperCase();
      if (/^[A-Z]$/.test(ch)) pickLetter(ch);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, won, lost, pickLetter]);

  const revealHint = useCallback(() => {
    if (hintIndex < wordObj.hints.length) {
      const text = wordObj.hints[hintIndex];
      setHintIndex((i) => i + 1);
      playGameSound('hint', soundEnabled);
      speakLine(`Hint: ${text}`);
    }
  }, [hintIndex, wordObj.hints, soundEnabled, speakLine]);

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') revealHint();
  }, [voiceSignal, revealHint]);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="nx-card p-6 space-y-5 text-center">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8EA6C5]">
          <span>Category: <strong className="text-[#38D9FF]">{wordObj.category}</strong></span>
          <span>
            Mistakes:{' '}
            <strong className={wrongGuesses.length >= maxWrong - 1 ? 'text-[#FF5C70]' : 'text-[#F4F7FF]'}>
              {wrongGuesses.length} / {maxWrong}
            </strong>
          </span>
        </div>

        <p className="text-sm text-[#F4F7FF]">{wordObj.clue}</p>

        {/* Letter Tiles */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 py-2">
          {target.split('').map((ch, idx) => {
            const show = guessed.has(ch) || lost;
            return (
              <div
                key={idx}
                className={`w-11 h-12 sm:w-12 sm:h-14 rounded-xl border-2 font-mono text-xl sm:text-2xl font-bold flex items-center justify-center transition-all ${
                  won
                    ? 'border-[#00D68F] bg-[#00D68F]/15 text-[#00D68F]'
                    : lost && !guessed.has(ch)
                      ? 'border-[#FF5C70] bg-[#FF5C70]/12 text-[#FF5C70]'
                      : show
                        ? 'border-[#38D9FF] bg-[#38D9FF]/15 text-[#F4F7FF]'
                        : 'border-[#263851] bg-[#090E1C]'
                }`}
              >
                {show ? ch : ''}
              </div>
            );
          })}
        </div>

        {/* Progressive Hints */}
        {hintIndex > 0 && (
          <div className="text-left rounded-lg border border-[#A78BFA]/35 bg-[#A78BFA]/10 p-3 space-y-1 text-xs text-[#F4F7FF]">
            {wordObj.hints.slice(0, hintIndex).map((h, i) => (
              <p key={i}>Hint {i + 1}: {h}</p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={hintIndex >= wordObj.hints.length || won || lost || paused}
            onClick={revealHint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-violet text-xs disabled:opacity-40 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            AI Hint ({hintIndex}/{wordObj.hints.length})
          </button>
          <button
            type="button"
            disabled={loadingAI}
            onClick={() => void loadAIWord()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs disabled:opacity-50 cursor-pointer"
          >
            {loadingAI ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            New AI Word
          </button>
        </div>
      </div>

      {/* Interactive A-Z Keyboard */}
      <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
        {ALPHABET.map((ch) => {
          const used = guessed.has(ch);
          const hit = used && target.includes(ch);
          return (
            <button
              key={ch}
              type="button"
              disabled={used || won || lost || paused}
              onClick={() => pickLetter(ch)}
              className={`w-9 h-10 sm:w-10 sm:h-11 rounded-lg border font-mono text-sm font-semibold transition-all cursor-pointer disabled:cursor-default ${
                hit
                  ? 'border-[#00D68F] bg-[#00D68F]/20 text-[#00D68F]'
                  : used
                    ? 'border-[#263851]/50 bg-[#090E1C]/50 text-[#8EA6C5]/35'
                    : 'border-[#263851] bg-[#14243A] text-[#F4F7FF] hover:border-[#38D9FF] hover:text-[#38D9FF]'
              }`}
            >
              {ch}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 6. AI QUIZ BATTLE (Compete Head-to-Head with NEXORA AI)
// ============================================================================
export function QuizBattleGame({
  difficulty,
  soundEnabled,
  language,
  paused,
  seed,
  assistantName,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [topic, setTopic] = useState('Science, Space & Tech');
  const [questions, setQuestions] = useState<MCQQuestion[]>(FALLBACK_QUIZ_QUESTIONS);
  const [qIndex, setQIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [aiPicked, setAiPicked] = useState<number | null>(null);
  const [userScore, setUserScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);
  const [loadingPack, setLoadingPack] = useState(false);
  const [finished, setFinished] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const current = questions[qIndex];

  const generateFreshQuiz = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoadingPack(true);
    try {
      const res = await callPlayZoneAI<{ topic: string; questions: MCQQuestion[] }>({
        action: 'quiz_pack',
        topic: topic.trim() || 'General Knowledge',
        difficulty,
        language,
      });
      if (Array.isArray(res.data?.questions) && res.data.questions.length > 0) {
        setQuestions(res.data.questions);
        setQIndex(0);
        setPicked(null);
        setAiPicked(null);
        setUserScore(0);
        setAiScore(0);
        setFinished(false);
        speakLine(`New AI Quiz Battle ready on ${res.data.topic || topic}. Question 1.`);
      }
    } catch {
      setQuestions(FALLBACK_QUIZ_QUESTIONS);
      setQIndex(0);
      setPicked(null);
      setAiPicked(null);
      setUserScore(0);
      setAiScore(0);
      setFinished(false);
    } finally {
      setLoadingPack(false);
    }
  };

  useEffect(() => {
    setQIndex(0);
    setPicked(null);
    setAiPicked(null);
    setUserScore(0);
    setAiScore(0);
    setFinished(false);
  }, [seed]);

  const handleSelectOption = (idx: number) => {
    if (paused || finished || picked !== null || !current) return;
    setPicked(idx);

    const userCorrect = idx === current.correctIndex;
    const aiAccuracy = difficulty === 'hard' ? 0.85 : difficulty === 'medium' ? 0.65 : 0.45;
    const aiRight = Math.random() < aiAccuracy;
    const wrongChoices = [0, 1, 2, 3].filter((i) => i !== current.correctIndex);
    const chosenAI = aiRight
      ? current.correctIndex
      : wrongChoices[Math.floor(Math.random() * wrongChoices.length)];
    setAiPicked(chosenAI);

    if (userCorrect) {
      setUserScore((s) => s + 1);
      playGameSound('win', soundEnabled);
    } else {
      playGameSound('error', soundEnabled);
    }
    if (aiRight) setAiScore((s) => s + 1);
  };

  const handleNext = useCallback(() => {
    if (picked === null || finished) return;
    if (qIndex + 1 < questions.length) {
      setQIndex((i) => i + 1);
      setPicked(null);
      setAiPicked(null);
      playGameSound('click', soundEnabled);
      speakLine(`Question ${qIndex + 2}. ${questions[qIndex + 1].question}`);
    } else {
      setFinished(true);
      const outcome = userScore > aiScore ? 'win' : userScore < aiScore ? 'loss' : 'draw';
      playGameSound(outcome === 'loss' ? 'loss' : 'win', soundEnabled);
      speakLine(`Quiz battle finished! Final score: You ${userScore}, ${assistantName} ${aiScore}.`);
      onFinishGame({ outcome, score: `You ${userScore} - ${aiScore} AI`, replaySeed: seed });
    }
  }, [picked, finished, qIndex, questions, soundEnabled, speakLine, userScore, aiScore, assistantName, onFinishGame, seed]);

  // Voice "Next question" command
  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'next_question') {
      handleNext();
    }
  }, [voiceSignal, handleNext]);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Topic Generator & Head-to-Head Scoreboard */}
      <div className="nx-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <form onSubmit={generateFreshQuiz} className="flex items-center gap-2 flex-1">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Quiz topic (e.g. Indian History, Space, AI)"
            className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-lg border border-[#263851] bg-[#090E1C] text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
          />
          <button
            type="submit"
            disabled={loadingPack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs shrink-0 cursor-pointer disabled:opacity-50"
          >
            {loadingPack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            AI Quiz
          </button>
        </form>

        <div className="flex items-center gap-4 text-xs shrink-0">
          <span>You: <strong className="font-mono text-base text-[#38D9FF]">{userScore}</strong></span>
          <span className="text-[#8EA6C5]">vs</span>
          <span>{assistantName}: <strong className="font-mono text-base text-[#A78BFA]">{aiScore}</strong></span>
        </div>
      </div>

      {finished ? (
        <div className="nx-card p-8 text-center space-y-3">
          <h3 className="font-display text-2xl font-bold text-[#F4F7FF]">
            {userScore > aiScore
              ? 'Victory! You outscored NEXORA AI'
              : userScore < aiScore
                ? `${assistantName} wins this battle`
                : 'Deadlock! Tie Match'}
          </h3>
          <p className="font-mono text-sm text-[#38D9FF]">
            Final Score — You {userScore} · {assistantName} {aiScore} (out of {questions.length})
          </p>
          <button
            type="button"
            onClick={() => void generateFreshQuiz()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Play Fresh AI Quiz
          </button>
        </div>
      ) : current ? (
        <div className="nx-card p-6 space-y-5">
          <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
            <span>Question {qIndex + 1} of {questions.length}</span>
            <span>Say &ldquo;Next question&rdquo; after answering</span>
          </div>

          <h3 className="font-display text-lg font-semibold text-[#F4F7FF] leading-snug">
            {current.question}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {current.options.map((opt, idx) => {
              const revealed = picked !== null;
              const isCorrect = idx === current.correctIndex;
              const isMine = idx === picked;
              const isAI = idx === aiPicked;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={revealed || paused}
                  onClick={() => handleSelectOption(idx)}
                  className={`text-left p-4 rounded-xl border text-sm transition-all cursor-pointer disabled:cursor-default ${
                    revealed && isCorrect
                      ? 'border-[#00D68F] bg-[#00D68F]/14 text-[#00D68F]'
                      : revealed && isMine && !isCorrect
                        ? 'border-[#FF5C70] bg-[#FF5C70]/14 text-[#FF5C70]'
                        : 'border-[#263851] bg-[#090E1C]/80 text-[#F4F7FF] hover:border-[#38D9FF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{opt}</span>
                    {revealed && isAI && (
                      <span className="text-[10px] font-mono text-[#A78BFA] shrink-0">AI</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {picked !== null && (
            <div className="pt-3 border-t border-[#263851] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#8EA6C5] flex items-start gap-2">
                {picked === current.correctIndex ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00D68F] shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#FF5C70] shrink-0 mt-0.5" />
                )}
                <span>{current.explanation}</span>
              </p>
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg nx-btn-cyan text-xs shrink-0 cursor-pointer"
              >
                {qIndex + 1 < questions.length ? 'Next Question' : 'Finish Battle'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// 7. RIDDLE CHALLENGE (AI-Generated Riddles + Layered Hints)
// ============================================================================
export function RiddleChallengeGame({
  difficulty,
  soundEnabled,
  language,
  paused,
  seed,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [riddle, setRiddle] = useState<PlayZoneRiddleData>(
    () => FALLBACK_RIDDLES[seed % FALLBACK_RIDDLES.length]
  );
  const [answerInput, setAnswerInput] = useState('');
  const [hintIdx, setHintIdx] = useState(0);
  const [streak, setStreak] = useState(0);
  const [solved, setSolved] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [loadingAI, setLoadingAI] = useState(false);
  const [seenAnswers, setSeenAnswers] = useState<string[]>([]);
  const lastSignalRef = useRef<string | null>(null);

  const fetchNextRiddle = useCallback(async () => {
    setLoadingAI(true);
    try {
      const res = await callPlayZoneAI<PlayZoneRiddleData>({
        action: 'riddle',
        difficulty,
        language,
        previous: seenAnswers,
      });
      if (res.data?.riddle && res.data?.answer) {
        setRiddle(res.data);
        setSeenAnswers((prev) => [...prev.slice(-8), res.data.answer]);
        setAnswerInput('');
        setHintIdx(0);
        setSolved(false);
        setRevealed(false);
        setFeedback('');
        speakLine(res.data.riddle);
      }
    } catch {
      const next = FALLBACK_RIDDLES[Math.floor(Math.random() * FALLBACK_RIDDLES.length)];
      setRiddle(next);
      setAnswerInput('');
      setHintIdx(0);
      setSolved(false);
      setRevealed(false);
      setFeedback('');
    } finally {
      setLoadingAI(false);
    }
  }, [difficulty, language, seenAnswers, speakLine]);

  useEffect(() => {
    setRiddle(FALLBACK_RIDDLES[seed % FALLBACK_RIDDLES.length]);
    setAnswerInput('');
    setHintIdx(0);
    setSolved(false);
    setRevealed(false);
    setFeedback('');
  }, [seed]);

  const checkAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (paused || solved || revealed || !answerInput.trim()) return;
    const norm = answerInput.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
    const accepted = [riddle.answer, ...(riddle.aliases || [])].map((a) =>
      a.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '')
    );
    const isMatch = accepted.some((a) => a && (norm === a || norm.includes(a)));
    if (isMatch) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setSolved(true);
      setFeedback(`Correct! ${riddle.explanation}`);
      playGameSound('win', soundEnabled);
      speakLine(`Correct! The answer is ${riddle.answer}.`);
      onFinishGame({ outcome: 'win', score: `Streak ${nextStreak} (${hintIdx} hints)`, replaySeed: seed });
    } else {
      playGameSound('error', soundEnabled);
      setFeedback('Not quite! Try another guess or tap AI Hint.');
    }
  };

  const giveHint = useCallback(() => {
    if (hintIdx < riddle.hints.length) {
      const text = riddle.hints[hintIdx];
      setHintIdx((h) => h + 1);
      playGameSound('hint', soundEnabled);
      speakLine(text);
    }
  }, [hintIdx, riddle.hints, soundEnabled, speakLine]);

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') giveHint();
    else if (voiceSignal.command === 'next_question') void fetchNextRiddle();
  }, [voiceSignal, giveHint, fetchNextRiddle]);

  return (
    <div className="max-w-2xl mx-auto nx-card p-6 space-y-5">
      <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
        <span>Riddle Streak: <strong className="font-mono text-[#00D68F]">{streak}</strong></span>
        <button
          type="button"
          disabled={loadingAI}
          onClick={() => void fetchNextRiddle()}
          className="inline-flex items-center gap-1.5 text-[#38D9FF] hover:underline cursor-pointer disabled:opacity-50"
        >
          {loadingAI ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          Generate Fresh AI Riddle
        </button>
      </div>

      <blockquote className="rounded-xl border border-[#263851] bg-[#090E1C]/85 p-5 text-base sm:text-lg font-display text-[#F4F7FF] leading-relaxed">
        “{riddle.riddle}”
      </blockquote>

      {hintIdx > 0 && (
        <div className="rounded-lg border border-[#A78BFA]/35 bg-[#A78BFA]/10 p-3.5 space-y-1 text-xs text-[#F4F7FF]">
          {riddle.hints.slice(0, hintIdx).map((h, idx) => (
            <p key={idx}>Hint {idx + 1}: {h}</p>
          ))}
        </div>
      )}

      <form onSubmit={checkAnswer} className="flex gap-2">
        <input
          type="text"
          disabled={solved || revealed || paused}
          value={answerInput}
          onChange={(e) => setAnswerInput(e.target.value)}
          placeholder="Type your answer..."
          className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-[#263851] bg-[#090E1C] text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
        />
        <button
          type="submit"
          disabled={solved || revealed || paused || !answerInput.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Check
        </button>
      </form>

      {feedback && (
        <p className={`text-xs sm:text-sm ${solved ? 'text-[#00D68F]' : revealed ? 'text-[#FFB547]' : 'text-[#FF5C70]'}`}>
          {feedback}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#263851]">
        <button
          type="button"
          disabled={hintIdx >= riddle.hints.length || solved || revealed || paused}
          onClick={giveHint}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-violet text-xs disabled:opacity-40 cursor-pointer"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          Hint ({hintIdx}/{riddle.hints.length})
        </button>
        {!solved && !revealed && (
          <button
            type="button"
            onClick={() => {
              setRevealed(true);
              setStreak(0);
              setFeedback(`Answer: ${riddle.answer} — ${riddle.explanation}`);
              playGameSound('loss', soundEnabled);
              onFinishGame({ outcome: 'loss', score: `Revealed: ${riddle.answer}`, replaySeed: seed });
            }}
            className="px-3.5 py-2 rounded-lg border border-[#263851] text-xs text-[#8EA6C5] hover:text-[#F4F7FF] cursor-pointer"
          >
            Reveal Answer
          </button>
        )}
        {(solved || revealed) && (
          <button
            type="button"
            disabled={loadingAI}
            onClick={() => void fetchNextRiddle()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg nx-btn-cyan text-xs cursor-pointer ml-auto"
          >
            Next Riddle
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 8. ROCK PAPER SCISSORS (Adaptive AI + Voice Moves + Local 2-Player)
// ============================================================================
const RPS_CHOICES: Array<{ id: RPSMove; label: string; glyph: string }> = [
  { id: 'rock', label: 'Rock', glyph: '✊' },
  { id: 'paper', label: 'Paper', glyph: '✋' },
  { id: 'scissors', label: 'Scissors', glyph: '✌️' },
];

export function RockPaperScissorsGame({
  difficulty,
  mode,
  soundEnabled,
  paused,
  seed,
  assistantName,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [scores, setScores] = useState({ player: 0, opponent: 0, draws: 0 });
  const [playerHistory, setPlayerHistory] = useState<RPSMove[]>([]);
  const [p1HiddenPick, setP1HiddenPick] = useState<RPSMove | null>(null);
  const [lastRound, setLastRound] = useState<{ p: RPSMove; o: RPSMove; res: 'win' | 'loss' | 'draw' } | null>(null);
  const [matchOver, setMatchOver] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const targetWins = mode === 'challenge' ? 5 : 3;
  const oppLabel = mode === 'multiplayer' ? 'Player 2' : assistantName;

  useEffect(() => {
    setScores({ player: 0, opponent: 0, draws: 0 });
    setPlayerHistory([]);
    setP1HiddenPick(null);
    setLastRound(null);
    setMatchOver(false);
  }, [seed, mode, difficulty]);

  const playMove = useCallback(
    (move: RPSMove) => {
      if (paused || matchOver) return;

      if (mode === 'multiplayer') {
        if (!p1HiddenPick) {
          setP1HiddenPick(move);
          playGameSound('click', soundEnabled);
          return;
        }
        const p1 = p1HiddenPick;
        setP1HiddenPick(null);
        const res = evaluateRPS(p1, move);
        setLastRound({ p: p1, o: move, res });
        const nextScores = {
          player: scores.player + (res === 'win' ? 1 : 0),
          opponent: scores.opponent + (res === 'loss' ? 1 : 0),
          draws: scores.draws + (res === 'draw' ? 1 : 0),
        };
        setScores(nextScores);
        playGameSound(res === 'draw' ? 'click' : 'move', soundEnabled);
        if (nextScores.player >= targetWins || nextScores.opponent >= targetWins) {
          setMatchOver(true);
          onFinishGame({
            outcome: 'win',
            score: `P1 ${nextScores.player} - ${nextScores.opponent} P2`,
            replaySeed: seed,
          });
        }
        return;
      }

      const aiMove = chooseRPSAIMove(playerHistory, difficulty);
      const res = evaluateRPS(move, aiMove);
      setPlayerHistory((prev) => [...prev, move]);
      setLastRound({ p: move, o: aiMove, res });

      const nextScores = {
        player: scores.player + (res === 'win' ? 1 : 0),
        opponent: scores.opponent + (res === 'loss' ? 1 : 0),
        draws: scores.draws + (res === 'draw' ? 1 : 0),
      };
      setScores(nextScores);
      playGameSound(res === 'win' ? 'win' : res === 'loss' ? 'error' : 'click', soundEnabled);

      if (nextScores.player >= targetWins || nextScores.opponent >= targetWins) {
        setMatchOver(true);
        const outcome = nextScores.player >= targetWins ? 'win' : 'loss';
        speakLine(
          outcome === 'win'
            ? `You won Rock Paper Scissors ${nextScores.player} to ${nextScores.opponent}!`
            : `${assistantName} wins ${nextScores.opponent} to ${nextScores.player}.`
        );
        onFinishGame({
          outcome,
          score: `You ${nextScores.player} - ${nextScores.opponent} AI`,
          replaySeed: seed,
        });
      }
    },
    [paused, matchOver, mode, p1HiddenPick, scores, targetWins, playerHistory, difficulty, soundEnabled, assistantName, speakLine, onFinishGame, seed]
  );

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'move' && voiceSignal.payload) {
      const p = voiceSignal.payload.toLowerCase();
      if (p.includes('rock') || p.includes('patthar')) playMove('rock');
      else if (p.includes('paper') || p.includes('kagaz')) playMove('paper');
      else if (p.includes('scissor') || p.includes('kainchi')) playMove('scissors');
    }
  }, [voiceSignal, playMove]);

  return (
    <div className="max-w-xl mx-auto nx-card p-6 space-y-6 text-center">
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-3">
          <p className="text-[11px] text-[#8EA6C5]">You</p>
          <p className="font-mono text-2xl font-bold text-[#38D9FF]">{scores.player}</p>
        </div>
        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-3">
          <p className="text-[11px] text-[#8EA6C5]">Draws</p>
          <p className="font-mono text-2xl font-bold text-[#F4F7FF]">{scores.draws}</p>
        </div>
        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-3">
          <p className="text-[11px] text-[#8EA6C5]">{oppLabel}</p>
          <p className="font-mono text-2xl font-bold text-[#A78BFA]">{scores.opponent}</p>
        </div>
      </div>

      <p className="text-xs text-[#8EA6C5]">
        {mode === 'multiplayer'
          ? p1HiddenPick
            ? 'Player 1 locked in! Now Player 2 choose your move.'
            : `First to ${targetWins} wins · Player 1 pick secretly`
          : `First to ${targetWins} wins · Tap a move or say "Rock", "Paper", or "Scissors"`}
      </p>

      <div className="grid grid-cols-3 gap-3">
        {RPS_CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            disabled={matchOver || paused}
            onClick={() => playMove(c.id)}
            className="py-5 rounded-2xl border border-[#263851] bg-[#101A2B] hover:border-[#38D9FF] hover:shadow-[0_0_24px_rgba(56,217,255,0.22)] flex flex-col items-center gap-2 transition-all disabled:opacity-40 cursor-pointer"
          >
            <span className="text-3xl">{c.glyph}</span>
            <span className="text-xs font-semibold text-[#F4F7FF]">{c.label}</span>
          </button>
        ))}
      </div>

      {lastRound && (
        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-4 text-sm space-y-1">
          <p className="text-[#8EA6C5] capitalize">
            You chose <strong className="text-[#38D9FF]">{lastRound.p}</strong> · {oppLabel} chose{' '}
            <strong className="text-[#A78BFA]">{lastRound.o}</strong>
          </p>
          <p
            className={`font-semibold ${
              lastRound.res === 'win'
                ? 'text-[#00D68F]'
                : lastRound.res === 'loss'
                  ? 'text-[#FF5C70]'
                  : 'text-[#FFB547]'
            }`}
          >
            {lastRound.res === 'win'
              ? 'Round Won!'
              : lastRound.res === 'loss'
                ? `${oppLabel} takes this round`
                : 'Round Draw'}
          </p>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 9. NUMBER GUESSING (Binary-Search Hint + Temperature Gauge)
// ============================================================================
export function NumberGuessingGame({
  difficulty,
  mode,
  soundEnabled,
  paused,
  seed,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const maxRange = difficulty === 'easy' ? 50 : difficulty === 'hard' ? 500 : 100;
  const maxAttempts = mode === 'challenge' ? Math.ceil(Math.log2(maxRange)) : 12;

  const [secret, setSecret] = useState(() => ((seed * 9301 + 49297) % maxRange) + 1);
  const [guessInput, setGuessInput] = useState('');
  const [guesses, setGuesses] = useState<Array<{ value: number; clue: string; temp: string }>>([]);
  const [bounds, setBounds] = useState({ low: 1, high: maxRange });
  const [finished, setFinished] = useState<'win' | 'loss' | null>(null);
  const lastSignalRef = useRef<string | null>(null);

  useEffect(() => {
    const nextMax = difficulty === 'easy' ? 50 : difficulty === 'hard' ? 500 : 100;
    setSecret(((seed * 9301 + 49297) % nextMax) + 1);
    setGuessInput('');
    setGuesses([]);
    setBounds({ low: 1, high: nextMax });
    setFinished(null);
  }, [difficulty, seed]);

  const submitValue = useCallback(
    (num: number) => {
      if (paused || finished || !Number.isInteger(num) || num < 1 || num > maxRange) return;
      const diff = Math.abs(secret - num);
      const ratio = diff / maxRange;
      const temp =
        diff === 0
          ? 'Exact Match!'
          : ratio <= 0.05
            ? 'Scorching Hot'
            : ratio <= 0.14
              ? 'Warm'
              : ratio <= 0.3
                ? 'Cool'
                : 'Freezing Cold';

      if (num === secret) {
        const nextList = [{ value: num, clue: 'Correct!', temp }, ...guesses];
        setGuesses(nextList);
        setFinished('win');
        playGameSound('win', soundEnabled);
        speakLine(`Spot on! You guessed ${secret} in ${nextList.length} attempts.`);
        onFinishGame({ outcome: 'win', score: `${nextList.length} guesses`, replaySeed: seed });
        return;
      }

      const clue = num < secret ? 'Go Higher' : 'Go Lower';
      const nextBounds = {
        low: num < secret ? Math.max(bounds.low, num + 1) : bounds.low,
        high: num > secret ? Math.min(bounds.high, num - 1) : bounds.high,
      };
      setBounds(nextBounds);
      const nextList = [{ value: num, clue, temp }, ...guesses];
      setGuesses(nextList);
      playGameSound('move', soundEnabled);

      if (nextList.length >= maxAttempts) {
        setFinished('loss');
        playGameSound('loss', soundEnabled);
        speakLine(`Out of attempts! My secret number was ${secret}.`);
        onFinishGame({ outcome: 'loss', score: `Secret: ${secret}`, replaySeed: seed });
      }
    },
    [paused, finished, maxRange, secret, guesses, bounds, maxAttempts, soundEnabled, speakLine, onFinishGame, seed]
  );

  const giveHint = useCallback(() => {
    if (finished || paused) return;
    const mid = Math.floor((bounds.low + bounds.high) / 2);
    const parity = secret % 2 === 0 ? 'even' : 'odd';
    playGameSound('hint', soundEnabled);
    speakLine(`Hint: The number is ${parity} and lies between ${bounds.low} and ${bounds.high}. Try around ${mid}.`);
    setGuessInput(String(mid));
  }, [finished, paused, bounds, secret, soundEnabled, speakLine]);

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') giveHint();
    else if (voiceSignal.command === 'move' && voiceSignal.payload) {
      const m = voiceSignal.payload.match(/\d+/);
      if (m) submitValue(Number(m[0]));
    }
  }, [voiceSignal, giveHint, submitValue]);

  return (
    <div className="max-w-xl mx-auto nx-card p-6 space-y-5">
      <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
        <span>Range: <strong className="font-mono text-[#38D9FF]">1 – {maxRange}</strong></span>
        <span>Attempts left: <strong className="font-mono text-[#F4F7FF]">{Math.max(0, maxAttempts - guesses.length)}</strong></span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(guessInput);
          setGuessInput('');
          submitValue(n);
        }}
        className="flex gap-2"
      >
        <input
          type="number"
          min={1}
          max={maxRange}
          disabled={Boolean(finished) || paused}
          value={guessInput}
          onChange={(e) => setGuessInput(e.target.value)}
          placeholder={`Enter a number (1–${maxRange})`}
          className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-[#263851] bg-[#090E1C] text-[#F4F7FF] font-mono focus:outline-none focus:border-[#38D9FF]"
        />
        <button
          type="submit"
          disabled={Boolean(finished) || paused || !guessInput}
          className="px-5 py-2.5 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
        >
          Guess
        </button>
        <button
          type="button"
          disabled={Boolean(finished) || paused}
          onClick={giveHint}
          className="px-3.5 py-2.5 rounded-lg nx-btn-violet text-xs disabled:opacity-40 cursor-pointer"
        >
          Hint
        </button>
      </form>

      {finished && (
        <p className={`text-sm font-semibold ${finished === 'win' ? 'text-[#00D68F]' : 'text-[#FF5C70]'}`}>
          {finished === 'win'
            ? `You cracked ${secret} in ${guesses.length} attempts!`
            : `Out of attempts! The secret number was ${secret}.`}
        </p>
      )}

      <div className="space-y-2 max-h-56 overflow-y-auto">
        {guesses.map((g, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between px-3.5 py-2 rounded-lg border border-[#263851] bg-[#090E1C]/75 text-xs"
          >
            <span className="font-mono text-sm font-semibold text-[#F4F7FF]">#{guesses.length - idx} · {g.value}</span>
            <span className="text-[#38D9FF] font-medium">{g.clue}</span>
            <span className="text-[#8EA6C5]">{g.temp}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 10. 20 QUESTIONS (Play as Guesser OR Let NEXORA AI Guess Yours!)
// ============================================================================
export function TwentyQuestionsGame({
  difficulty,
  soundEnabled,
  language,
  paused,
  seed,
  assistantName,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [role, setRole] = useState<'user_guesses' | 'ai_guesses'>('user_guesses');
  const [secret, setSecret] = useState(() => TWENTY_Q_SECRETS[seed % TWENTY_Q_SECRETS.length]);
  const [inputQ, setInputQ] = useState('');
  const [log, setLog] = useState<Array<{ q: string; a: string }>>([]);
  const [currentAIQ, setCurrentAIQ] = useState<{ question: string; isGuess: boolean; guessName: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<'win' | 'loss' | null>(null);

  const resetRound = useCallback(
    (nextRole: 'user_guesses' | 'ai_guesses') => {
      setRole(nextRole);
      setSecret(TWENTY_Q_SECRETS[Math.floor(Math.random() * TWENTY_Q_SECRETS.length)]);
      setInputQ('');
      setLog([]);
      setCurrentAIQ(null);
      setDone(null);
    },
    []
  );

  useEffect(() => {
    setSecret(TWENTY_Q_SECRETS[seed % TWENTY_Q_SECRETS.length]);
    setInputQ('');
    setLog([]);
    setCurrentAIQ(null);
    setDone(null);
  }, [seed]);

  const askNextAIQuestion = useCallback(
    async (historyList: Array<{ q: string; a: string }>) => {
      setLoading(true);
      try {
        const res = await callPlayZoneAI<{ question: string; isGuess: boolean; guessName: string }>({
          action: 'twenty_questions_guesser',
          difficulty,
          language,
          history: historyList,
          questionNumber: historyList.length + 1,
        });
        setCurrentAIQ(res.data);
        speakLine(res.data.question);
      } catch {
        setCurrentAIQ({
          question: historyList.length === 0 ? 'Is it a living thing?' : 'Is it something you can hold in one hand?',
          isGuess: false,
          guessName: '',
        });
      } finally {
        setLoading(false);
      }
    },
    [difficulty, language, speakLine]
  );

  // User asks NEXORA a Yes/No question
  const handleUserQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = inputQ.trim();
    if (!q || loading || done || paused) return;
    setInputQ('');
    setLoading(true);
    try {
      const qCount = log.length + 1;
      const res = await callPlayZoneAI<{ verdict: string; guessedCorrectly: boolean; reply: string }>({
        action: 'twenty_questions_host',
        secret,
        question: q,
        questionCount: qCount,
        language,
      });
      const entry = { q, a: `${res.data.verdict} — ${res.data.reply}` };
      const nextLog = [...log, entry];
      setLog(nextLog);
      speakLine(res.data.reply);

      if (res.data.guessedCorrectly || q.toLowerCase().includes(secret.toLowerCase())) {
        setDone('win');
        playGameSound('win', soundEnabled);
        onFinishGame({ outcome: 'win', score: `Solved in ${qCount} Qs`, replaySeed: seed });
      } else if (qCount >= 20) {
        setDone('loss');
        playGameSound('loss', soundEnabled);
        onFinishGame({ outcome: 'loss', score: `Secret: ${secret}`, replaySeed: seed });
      } else {
        playGameSound('move', soundEnabled);
      }
    } catch {
      const directHit = q.toLowerCase().includes(secret.toLowerCase());
      const nextLog = [
        ...log,
        { q, a: directHit ? `Correct! It was ${secret}!` : 'Ask another specific Yes/No question.' },
      ];
      setLog(nextLog);
      if (directHit) {
        setDone('win');
        playGameSound('win', soundEnabled);
        onFinishGame({ outcome: 'win', score: `Solved in ${nextLog.length} Qs`, replaySeed: seed });
      }
    } finally {
      setLoading(false);
    }
  };

  // User answers AI's question
  const handleAnswerAI = (answer: 'Yes' | 'No' | 'Sometimes' | 'You Got It!') => {
    if (!currentAIQ || loading || done || paused) return;
    if (answer === 'You Got It!') {
      setDone('loss');
      playGameSound('win', soundEnabled);
      speakLine(`Awesome! I guessed it in ${log.length + 1} questions!`);
      onFinishGame({ outcome: 'loss', score: `AI guessed in ${log.length + 1} Qs`, replaySeed: seed });
      return;
    }
    const nextLog = [...log, { q: currentAIQ.question, a: answer }];
    setLog(nextLog);
    playGameSound('move', soundEnabled);
    if (nextLog.length >= 20) {
      setDone('win');
      playGameSound('win', soundEnabled);
      speakLine('You stumped me across all 20 questions! You win!');
      onFinishGame({ outcome: 'win', score: 'Stumped AI (20 Qs)', replaySeed: seed });
      return;
    }
    void askNextAIQuestion(nextLog);
  };

  return (
    <div className="max-w-2xl mx-auto nx-card p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#263851] bg-[#090E1C] text-xs">
          <button
            type="button"
            onClick={() => resetRound('user_guesses')}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              role === 'user_guesses' ? 'bg-[#38D9FF] text-[#090E1C] font-semibold' : 'text-[#8EA6C5]'
            }`}
          >
            Guess {assistantName}&apos;s Secret
          </button>
          <button
            type="button"
            onClick={() => {
              resetRound('ai_guesses');
              void askNextAIQuestion([]);
            }}
            className={`px-3 py-1.5 rounded-md cursor-pointer ${
              role === 'ai_guesses' ? 'bg-[#A78BFA] text-[#090E1C] font-semibold' : 'text-[#8EA6C5]'
            }`}
          >
            {assistantName} Guesses Yours
          </button>
        </div>

        <span className="font-mono text-xs text-[#38D9FF]">Question {log.length} / 20</span>
      </div>

      {role === 'user_guesses' ? (
        <>
          <p className="text-xs text-[#8EA6C5]">
            {assistantName} has chosen a secret object, place, or creature. Ask Yes/No questions or make a direct guess!
          </p>
          <form onSubmit={handleUserQuestion} className="flex gap-2">
            <input
              type="text"
              disabled={Boolean(done) || loading || paused}
              value={inputQ}
              onChange={(e) => setInputQ(e.target.value)}
              placeholder='Ask a question (e.g. "Is it electronic?" or "Is it a telescope?")'
              className="flex-1 px-4 py-2.5 text-sm rounded-lg border border-[#263851] bg-[#090E1C] text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
            />
            <button
              type="submit"
              disabled={Boolean(done) || loading || paused || !inputQ.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Ask
            </button>
          </form>
        </>
      ) : (
        <div className="space-y-3">
          {!currentAIQ && !loading ? (
            <button
              type="button"
              onClick={() => void askNextAIQuestion([])}
              className="px-4 py-2.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
            >
              Think of anything &amp; Start
            </button>
          ) : loading ? (
            <div className="flex items-center gap-2 text-xs text-[#38D9FF]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{assistantName} is narrowing down possibilities...</span>
            </div>
          ) : currentAIQ && !done ? (
            <div className="rounded-xl border border-[#A78BFA]/40 bg-[#090E1C]/85 p-4 space-y-3">
              <p className="text-sm font-medium text-[#F4F7FF]">{currentAIQ.question}</p>
              <div className="flex flex-wrap gap-2">
                {(['Yes', 'No', 'Sometimes', 'You Got It!'] as const).map((ans) => (
                  <button
                    key={ans}
                    type="button"
                    onClick={() => handleAnswerAI(ans)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      ans === 'You Got It!'
                        ? 'bg-[#00D68F] text-[#090E1C] font-semibold'
                        : 'border border-[#263851] bg-[#14243A] text-[#F4F7FF] hover:border-[#38D9FF]'
                    }`}
                  >
                    {ans}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {done && (
        <p className={`text-sm font-semibold ${done === 'win' ? 'text-[#00D68F]' : 'text-[#A78BFA]'}`}>
          {role === 'user_guesses'
            ? done === 'win'
              ? `You guessed "${secret}" in ${log.length} questions!`
              : `20 questions used! The secret was "${secret}".`
            : done === 'win'
              ? `You stumped ${assistantName}!`
              : `${assistantName} guessed your secret!`}
        </p>
      )}

      {log.length > 0 && (
        <div className="space-y-2 max-h-56 overflow-y-auto pt-2 border-t border-[#263851]">
          {log.map((item, idx) => (
            <div key={idx} className="text-xs rounded-lg border border-[#263851]/70 bg-[#090E1C]/65 p-3 space-y-1">
              <p className="text-[#8EA6C5]">Q{idx + 1}: {item.q}</p>
              <p className="text-[#F4F7FF] font-medium">{item.a}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
