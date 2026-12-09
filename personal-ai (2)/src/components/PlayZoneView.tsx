import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Gamepad2,
  Trophy,
  History,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Play,
  Pause,
  RotateCcw,
  LogOut,
  BookOpen,
  Sparkles,
  Grid3X3,
  Crown,
  Type,
  Brain,
  Hash,
  Layers,
  HelpCircle,
  Hand,
  Target,
  MessageSquare,
  Clock,
  Trash2,
  Check,
  X,
  Users,
  Cpu,
  Flame,
  GraduationCap,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { PLAYZONE_CATALOG, playGameSound, type PlayZoneGameMeta } from '../lib/playzoneEngines';
import {
  TicTacToeGame,
  ChessGame,
  SudokuGame,
  MemoryMatchGame,
  type GameSessionProps,
} from './playzone/BoardGames';
import {
  WordPuzzleGame,
  QuizBattleGame,
  RiddleChallengeGame,
  RockPaperScissorsGame,
  NumberGuessingGame,
  TwentyQuestionsGame,
} from './playzone/ArcadeAndAIGames';
import type {
  PlayZoneGameId,
  GameDifficulty,
  GameMode,
  GameOutcome,
  GameHistoryEntry,
} from '../types/persona';

const GAME_ICONS: Record<PlayZoneGameId, React.ComponentType<{ className?: string }>> = {
  'tic-tac-toe': Grid3X3,
  chess: Crown,
  'word-puzzle': Type,
  'quiz-battle': Brain,
  sudoku: Hash,
  'memory-match': Layers,
  'riddle-challenge': HelpCircle,
  'rock-paper-scissors': Hand,
  'number-guessing': Target,
  'twenty-questions': MessageSquare,
};

const MODE_META: Record<
  GameMode,
  { label: string; short: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ai: { label: 'Play with AI', short: 'vs AI', icon: Cpu },
  practice: { label: 'Practice', short: 'Practice', icon: GraduationCap },
  challenge: { label: 'Challenge', short: 'Challenge', icon: Flame },
  multiplayer: { label: 'Multiplayer', short: '2P Local', icon: Users },
};

const DIFFICULTIES: Array<{ id: GameDifficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

const CATEGORIES: Array<'All' | PlayZoneGameMeta['category']> = [
  'All',
  'Strategy',
  'Brain & Logic',
  'AI Knowledge',
  'Quick Arcade',
];

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function loadGameHistory(uid: string): GameHistoryEntry[] {
  try {
    const raw = localStorage.getItem(`nexora_playzone_history_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveGameHistory(uid: string, entries: GameHistoryEntry[]): void {
  try {
    localStorage.setItem(`nexora_playzone_history_${uid}`, JSON.stringify(entries.slice(0, 100)));
  } catch {
    // ignore storage quota errors
  }
}

interface PlayZonePrefs {
  soundEnabled: boolean;
  voiceEnabled: boolean;
  difficulty: GameDifficulty;
  mode: GameMode;
}

const DEFAULT_PREFS: PlayZonePrefs = {
  soundEnabled: true,
  voiceEnabled: true,
  difficulty: 'medium',
  mode: 'ai',
};

function loadPlayZonePrefs(uid: string): PlayZonePrefs {
  try {
    const raw = localStorage.getItem(`nexora_playzone_prefs_${uid}`);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<PlayZonePrefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function PlayZoneView() {
  const {
    activeUid,
    profile,
    voice,
    speakerEnabled,
    pushToast,
    playZoneSignal,
    clearPlayZoneSignal,
  } = usePersona();

  const uid = activeUid || 'guest';
  const assistantName = profile?.assistantName || 'NEXORA';
  const language = profile?.preferredLanguage || 'English';

  const [prefs, setPrefs] = useState<PlayZonePrefs>(() => loadPlayZonePrefs(uid));
  const [history, setHistory] = useState<GameHistoryEntry[]>(() => loadGameHistory(uid));
  const [activeTab, setActiveTab] = useState<'hub' | 'history'>('hub');
  const [categoryFilter, setCategoryFilter] = useState<'All' | PlayZoneGameMeta['category']>('All');
  const [historyGameFilter, setHistoryGameFilter] = useState<'all' | PlayZoneGameId>('all');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // Active game session state
  const [activeGameId, setActiveGameId] = useState<PlayZoneGameId | null>(null);
  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const [paused, setPaused] = useState(false);
  const [roundFinished, setRoundFinished] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const lastHandledSignalIdRef = useRef<string | null>(null);
  const elapsedRef = useRef<number>(0);
  elapsedRef.current = elapsedSeconds;

  // Reload per-user history & prefs if UID changes
  useEffect(() => {
    setHistory(loadGameHistory(uid));
    setPrefs(loadPlayZonePrefs(uid));
  }, [uid]);

  const updatePrefs = useCallback(
    (patch: Partial<PlayZonePrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(`nexora_playzone_prefs_${uid}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [uid]
  );

  const activeGameMeta = useMemo(
    () => (activeGameId ? PLAYZONE_CATALOG.find((g) => g.id === activeGameId) || null : null),
    [activeGameId]
  );

  const effectiveMode: GameMode = useMemo(() => {
    if (!activeGameMeta) return prefs.mode;
    if (activeGameMeta.supportedModes.includes(prefs.mode)) return prefs.mode;
    return activeGameMeta.supportedModes[0] || 'ai';
  }, [activeGameMeta, prefs.mode]);

  const speakLine = useCallback(
    (text: string) => {
      if (!prefs.voiceEnabled || !speakerEnabled) return;
      voice.speak(text);
    },
    [prefs.voiceEnabled, speakerEnabled, voice]
  );

  // Elapsed timer for active game session
  useEffect(() => {
    if (!activeGameId || paused || roundFinished) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeGameId, paused, roundFinished]);

  const launchGame = useCallback(
    (
      gameId: PlayZoneGameId,
      options?: {
        difficulty?: GameDifficulty;
        mode?: GameMode;
        seed?: number;
        announce?: boolean;
      }
    ) => {
      const meta = PLAYZONE_CATALOG.find((g) => g.id === gameId);
      if (!meta) return;

      const nextDifficulty = options?.difficulty ?? prefs.difficulty;
      let nextMode = options?.mode ?? prefs.mode;
      if (!meta.supportedModes.includes(nextMode)) {
        nextMode = meta.supportedModes[0];
      }

      if (nextDifficulty !== prefs.difficulty || nextMode !== prefs.mode) {
        updatePrefs({ difficulty: nextDifficulty, mode: nextMode });
      }

      setActiveTab('hub');
      setActiveGameId(gameId);
      setSessionSeed(options?.seed ?? Date.now());
      setPaused(false);
      setRoundFinished(false);
      setElapsedSeconds(0);
      setShowInstructions(false);
      playGameSound('click', prefs.soundEnabled);

      if (options?.announce) {
        speakLine(`Starting ${meta.name}. Good luck!`);
      }
    },
    [prefs.difficulty, prefs.mode, prefs.soundEnabled, speakLine, updatePrefs]
  );

  const restartActiveGame = useCallback(() => {
    if (!activeGameId) return;
    setSessionSeed(Date.now());
    setPaused(false);
    setRoundFinished(false);
    setElapsedSeconds(0);
    playGameSound('click', prefs.soundEnabled);
  }, [activeGameId, prefs.soundEnabled]);

  const exitActiveGame = useCallback(() => {
    voice.stopSpeaking();
    setActiveGameId(null);
    setPaused(false);
    setRoundFinished(false);
    setElapsedSeconds(0);
    setShowInstructions(false);
    playGameSound('click', prefs.soundEnabled);
  }, [prefs.soundEnabled, voice]);

  // Consume global voice commands targeting Play Zone
  useEffect(() => {
    if (!playZoneSignal || playZoneSignal.id === lastHandledSignalIdRef.current) return;
    lastHandledSignalIdRef.current = playZoneSignal.id;

    if (playZoneSignal.command === 'launch' && playZoneSignal.gameId) {
      launchGame(playZoneSignal.gameId, { announce: false });
      clearPlayZoneSignal();
    } else if (playZoneSignal.command === 'stop') {
      exitActiveGame();
      clearPlayZoneSignal();
    } else if (playZoneSignal.command === 'pause') {
      setPaused((prev) => !prev);
      clearPlayZoneSignal();
    } else if (playZoneSignal.command === 'restart') {
      restartActiveGame();
      clearPlayZoneSignal();
    }
    // 'next_question', 'hint', and 'move' are consumed inside the active game component
  }, [clearPlayZoneSignal, exitActiveGame, launchGame, playZoneSignal, restartActiveGame]);

  const handleFinishGame = useCallback(
    (result: { outcome: GameOutcome; score: string; replaySeed?: number }) => {
      if (!activeGameMeta) return;
      setRoundFinished(true);
      const entry: GameHistoryEntry = {
        id: `pz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        gameId: activeGameMeta.id,
        gameName: activeGameMeta.name,
        playedAt: new Date().toISOString(),
        durationSeconds: Math.max(1, elapsedRef.current),
        score: result.score,
        outcome: result.outcome,
        difficulty: prefs.difficulty,
        mode: effectiveMode,
        replaySeed: result.replaySeed ?? sessionSeed,
      };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 100);
        saveGameHistory(uid, next);
        return next;
      });
      pushToast(
        result.outcome === 'win' ? 'success' : result.outcome === 'draw' ? 'info' : 'warning',
        `${activeGameMeta.name} (${result.outcome.toUpperCase()}): ${result.score}`
      );
    },
    [activeGameMeta, effectiveMode, prefs.difficulty, pushToast, sessionSeed, uid]
  );

  const handleClearHistory = () => {
    setHistory([]);
    saveGameHistory(uid, []);
    setConfirmClearHistory(false);
    pushToast('info', 'Play Zone game history cleared.');
  };

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === 'All') return PLAYZONE_CATALOG;
    return PLAYZONE_CATALOG.filter((g) => g.category === categoryFilter);
  }, [categoryFilter]);

  const historyStats = useMemo(() => {
    const total = history.length;
    const wins = history.filter((h) => h.outcome === 'win').length;
    const draws = history.filter((h) => h.outcome === 'draw').length;
    const totalSecs = history.reduce((sum, h) => sum + (h.durationSeconds || 0), 0);
    const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
    return { total, wins, draws, totalSecs, winRate };
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (historyGameFilter === 'all') return history;
    return history.filter((h) => h.gameId === historyGameFilter);
  }, [history, historyGameFilter]);

  const renderActiveGame = () => {
    if (!activeGameId) return null;
    const sessionKey = `${activeGameId}-${sessionSeed}-${prefs.difficulty}-${effectiveMode}`;
    const props: GameSessionProps = {
      difficulty: prefs.difficulty,
      mode: effectiveMode,
      soundEnabled: prefs.soundEnabled,
      voiceEnabled: prefs.voiceEnabled && speakerEnabled,
      language,
      paused,
      seed: sessionSeed,
      assistantName,
      voiceSignal: playZoneSignal,
      speakLine,
      onFinishGame: handleFinishGame,
    };

    switch (activeGameId) {
      case 'tic-tac-toe':
        return <TicTacToeGame key={sessionKey} {...props} />;
      case 'chess':
        return <ChessGame key={sessionKey} {...props} />;
      case 'sudoku':
        return <SudokuGame key={sessionKey} {...props} />;
      case 'memory-match':
        return <MemoryMatchGame key={sessionKey} {...props} />;
      case 'word-puzzle':
        return <WordPuzzleGame key={sessionKey} {...props} />;
      case 'quiz-battle':
        return <QuizBattleGame key={sessionKey} {...props} />;
      case 'riddle-challenge':
        return <RiddleChallengeGame key={sessionKey} {...props} />;
      case 'rock-paper-scissors':
        return <RockPaperScissorsGame key={sessionKey} {...props} />;
      case 'number-guessing':
        return <NumberGuessingGame key={sessionKey} {...props} />;
      case 'twenty-questions':
        return <TwentyQuestionsGame key={sessionKey} {...props} />;
      default:
        return null;
    }
  };

  // ============================================================================
  // ACTIVE GAME ARENA VIEW
  // ============================================================================
  if (activeGameId && activeGameMeta) {
    const ActiveIcon = GAME_ICONS[activeGameId];
    return (
      <div className="space-y-5">
        {/* Futuristic Arena Control Header */}
        <div className="nx-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={exitActiveGame}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#38D9FF] hover:border-[#38D9FF]/50 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 rotate-180" />
                <span>Exit Game</span>
              </button>

              <div className="w-10 h-10 rounded-xl bg-[#38D9FF]/12 border border-[#38D9FF]/35 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(56,217,255,0.18)]">
                <ActiveIcon className="w-5 h-5 text-[#38D9FF]" />
              </div>

              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-[#F4F7FF] truncate">
                  {activeGameMeta.name}
                </h1>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5] truncate">
                  {activeGameMeta.tagline}
                </p>
              </div>
            </div>

            {/* Live Timer & Quick Arena Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-mono tabular-nums text-slate-700 dark:text-[#38D9FF]">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatDuration(elapsedSeconds)}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (voice.isListening) voice.stopListening();
                  else voice.startSingleCommand();
                }}
                title="Speak a game command (e.g. Give me a hint, Next question, Restart game)"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  voice.isListening
                    ? 'border-[#38D9FF] bg-[#38D9FF]/15 text-[#0284C7] dark:text-[#38D9FF]'
                    : 'border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/50'
                }`}
              >
                <Mic className="w-3.5 h-3.5 text-[#38D9FF]" />
                <span className="hidden sm:inline">{voice.isListening ? 'Listening...' : 'Voice Move'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowInstructions((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  showInstructions
                    ? 'border-[#A78BFA]/60 bg-[#A78BFA]/15 text-[#7C3AED] dark:text-[#A78BFA]'
                    : 'border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Instructions</span>
              </button>

              <button
                type="button"
                onClick={() => setPaused((prev) => !prev)}
                disabled={roundFinished}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/50 disabled:opacity-40 cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5 text-[#00D68F]" /> : <Pause className="w-3.5 h-3.5 text-[#FFB547]" />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={restartActiveGame}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#38D9FF]/40 bg-[#38D9FF]/10 text-xs font-medium text-[#0284C7] dark:text-[#38D9FF] hover:bg-[#38D9FF]/20 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restart</span>
              </button>
            </div>
          </div>

          {/* Game Settings Strip (Mode, Difficulty, Sound, Voice) */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-[#263851]/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Mode selector (filtered to supportedModes) */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-[#8EA6C5]">Mode:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5">
                  {activeGameMeta.supportedModes.map((m) => {
                    const active = effectiveMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          updatePrefs({ mode: m });
                          setSessionSeed(Date.now());
                          setPaused(false);
                          setRoundFinished(false);
                          setElapsedSeconds(0);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#38D9FF] text-[#090E1C]'
                            : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                        }`}
                      >
                        {MODE_META[m].short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-[#8EA6C5]">Difficulty:</span>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5">
                  {DIFFICULTIES.map((d) => {
                    const active = prefs.difficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          updatePrefs({ difficulty: d.id });
                          setSessionSeed(Date.now());
                          setPaused(false);
                          setRoundFinished(false);
                          setElapsedSeconds(0);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#A78BFA] text-[#090E1C]'
                            : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updatePrefs({ soundEnabled: !prefs.soundEnabled })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                  prefs.soundEnabled
                    ? 'border-[#00D68F]/40 bg-[#00D68F]/10 text-[#059669] dark:text-[#00D68F]'
                    : 'border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5]'
                }`}
              >
                {prefs.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Sound {prefs.soundEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !prefs.voiceEnabled;
                  updatePrefs({ voiceEnabled: next });
                  if (!next) voice.stopSpeaking();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                  prefs.voiceEnabled
                    ? 'border-[#38D9FF]/40 bg-[#38D9FF]/10 text-[#0284C7] dark:text-[#38D9FF]'
                    : 'border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5]'
                }`}
              >
                {prefs.voiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>Voice {prefs.voiceEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </div>

          {/* Expandable Game Instructions */}
          {showInstructions && (
            <div className="rounded-xl border border-[#A78BFA]/35 bg-slate-50 dark:bg-[#090E1C]/90 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-display font-semibold text-sm text-[#7C3AED] dark:text-[#A78BFA]">
                  How to Play {activeGameMeta.name}
                </p>
                <button
                  type="button"
                  onClick={() => setShowInstructions(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-[#F4F7FF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ul className="space-y-1.5 text-slate-600 dark:text-[#8EA6C5] list-disc pl-4">
                {activeGameMeta.instructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <p className="text-[11px] text-[#0284C7] dark:text-[#38D9FF] pt-1">
                Voice Commands: &ldquo;Give me a hint&rdquo; · &ldquo;Pause game&rdquo; · &ldquo;Restart game&rdquo; · &ldquo;Stop game&rdquo;
                {activeGameId === 'quiz-battle' ? ' · "Next question"' : ''}
                {activeGameId === 'rock-paper-scissors' ? ' · "Rock" / "Paper" / "Scissors"' : ''}
              </p>
            </div>
          )}
        </div>

        {/* Playable Game Arena Container */}
        <div className="relative nx-card p-5 sm:p-6">
          {renderActiveGame()}

          {/* Pause Overlay */}
          {paused && !roundFinished && (
            <div className="absolute inset-0 z-20 rounded-xl bg-[#090E1C]/88 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#38D9FF]/15 border border-[#38D9FF]/45 flex items-center justify-center shadow-[0_0_28px_rgba(56,217,255,0.28)]">
                <Pause className="w-6 h-6 text-[#38D9FF]" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-[#F4F7FF]">Game Paused</h2>
                <p className="text-xs text-[#8EA6C5]">
                  {activeGameMeta.name} · Elapsed {formatDuration(elapsedSeconds)}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg nx-btn-cyan text-sm cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  Resume Game
                </button>
                <button
                  type="button"
                  onClick={restartActiveGame}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#263851] bg-[#14243A] text-sm text-[#F4F7FF] hover:border-[#38D9FF]/50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Restart
                </button>
                <button
                  type="button"
                  onClick={exitActiveGame}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#FF5C70]/40 text-sm text-[#FF5C70] hover:bg-[#FF5C70]/10 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Exit
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // PLAY ZONE DASHBOARD HUB & GAME HISTORY
  // ============================================================================
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="nx-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#38D9FF]/20 to-[#A78BFA]/20 border border-[#38D9FF]/40 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(56,217,255,0.2)]">
              <Gamepad2 className="w-6 h-6 text-[#38D9FF]" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F4F7FF]">
                NEXORA PLAY ZONE
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-[#8EA6C5] mt-0.5">
                Interactive AI gaming arena — play 10 full games against {assistantName} by voice, text, or touch.
              </p>
            </div>
          </div>

          {/* Hub / History Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#263851] bg-slate-100 dark:bg-[#090E1C] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('hub')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'hub'
                    ? 'bg-[#38D9FF] text-[#090E1C] shadow-[0_0_14px_rgba(56,217,255,0.35)]'
                    : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Games Hub (10)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-[#A78BFA] text-[#090E1C] shadow-[0_0_14px_rgba(167,139,250,0.35)]'
                    : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Game History ({history.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Global Play Zone Settings Bar */}
        <div className="pt-4 border-t border-slate-200/80 dark:border-[#263851]/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Mode Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-[#8EA6C5]">Mode:</span>
              <div className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5">
                {(['ai', 'practice', 'challenge', 'multiplayer'] as GameMode[]).map((m) => {
                  const Icon = MODE_META[m].icon;
                  const active = prefs.mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updatePrefs({ mode: m })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#38D9FF] text-[#090E1C]'
                          : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{MODE_META[m].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-[#8EA6C5]">Difficulty:</span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5">
                {DIFFICULTIES.map((d) => {
                  const active = prefs.difficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => updatePrefs({ difficulty: d.id })}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#A78BFA] text-[#090E1C]'
                          : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sound & Voice Toggles */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updatePrefs({ soundEnabled: !prefs.soundEnabled })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                prefs.soundEnabled
                  ? 'border-[#00D68F]/45 bg-[#00D68F]/10 text-[#059669] dark:text-[#00D68F]'
                  : 'border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5]'
              }`}
            >
              {prefs.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Sound {prefs.soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => updatePrefs({ voiceEnabled: !prefs.voiceEnabled })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                prefs.voiceEnabled
                  ? 'border-[#38D9FF]/45 bg-[#38D9FF]/10 text-[#0284C7] dark:text-[#38D9FF]'
                  : 'border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5]'
              }`}
            >
              {prefs.voiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>Voice {prefs.voiceEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'hub' ? (
        <div className="space-y-5">
          {/* Voice Command Launch Strip & Category Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#38D9FF]/60 bg-[#38D9FF]/15 text-[#0284C7] dark:text-[#38D9FF]'
                        : 'border-slate-200 dark:border-[#263851] bg-white/70 dark:bg-[#14243A]/70 text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/40'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8EA6C5]">
              <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
              <span className="truncate">
                Voice: &ldquo;{assistantName}, let&apos;s play chess&rdquo; · &ldquo;Start a quiz&rdquo;
              </span>
              <button
                type="button"
                onClick={() => {
                  if (voice.isListening) voice.stopListening();
                  else voice.startSingleCommand();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#38D9FF]/45 bg-[#38D9FF]/10 text-[#0284C7] dark:text-[#38D9FF] hover:bg-[#38D9FF]/20 transition-colors cursor-pointer shrink-0"
              >
                <Mic className="w-3 h-3" />
                <span>{voice.isListening ? 'Listening...' : 'Speak'}</span>
              </button>
            </div>
          </div>

          {/* 10 Interactive Midnight Aurora Game Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCatalog.map((game) => {
              const Icon = GAME_ICONS[game.id];
              const gameStats = history.filter((h) => h.gameId === game.id);
              const wins = gameStats.filter((h) => h.outcome === 'win').length;
              const isStrategyOrAI = game.category === 'Strategy' || game.category === 'AI Knowledge';
              const supportsCurrentMode = game.supportedModes.includes(prefs.mode);

              return (
                <div
                  key={game.id}
                  className="group nx-card nx-card-interactive p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
                          isStrategyOrAI
                            ? 'bg-[#38D9FF]/12 border-[#38D9FF]/35 text-[#38D9FF]'
                            : 'bg-[#A78BFA]/12 border-[#A78BFA]/35 text-[#A78BFA]'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-[#8EA6C5]">
                          {game.category}
                        </span>
                        {gameStats.length > 0 && (
                          <p className="text-[11px] font-mono text-[#00D68F]">
                            {wins}W / {gameStats.length} played
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF] group-hover:text-[#0284C7] dark:group-hover:text-[#38D9FF] transition-colors">
                        {game.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-1 leading-relaxed">
                        {game.tagline}
                      </p>
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                      <p>
                        Modes:{' '}
                        <span className="text-slate-700 dark:text-[#F4F7FF]">
                          {game.supportedModes.map((m) => MODE_META[m].short).join(' · ')}
                        </span>
                      </p>
                      <p className="text-[#0284C7] dark:text-[#38D9FF]/90">
                        Say {game.voiceLaunchPhrase}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      launchGame(game.id, {
                        difficulty: prefs.difficulty,
                        mode: supportsCurrentMode ? prefs.mode : game.supportedModes[0],
                        announce: true,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      Play {game.name}
                      {!supportsCurrentMode && prefs.mode === 'multiplayer' ? ' (vs AI)' : ''}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* GAME HISTORY TAB */
        <div className="space-y-5">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="nx-card p-4">
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Matches Played</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-[#38D9FF] mt-1 tabular-nums">
                {historyStats.total}
              </p>
            </div>
            <div className="nx-card p-4">
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Total Wins</p>
              <p className="font-mono text-2xl font-semibold text-[#059669] dark:text-[#00D68F] mt-1 tabular-nums">
                {historyStats.wins}
              </p>
            </div>
            <div className="nx-card p-4">
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Win Rate</p>
              <p className="font-mono text-2xl font-semibold text-[#7C3AED] dark:text-[#A78BFA] mt-1 tabular-nums">
                {historyStats.winRate}%
              </p>
            </div>
            <div className="nx-card p-4">
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Total Play Time</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-[#F4F7FF] mt-1 tabular-nums">
                {formatDuration(historyStats.totalSecs)}
              </p>
            </div>
          </div>

          {/* Filter & Clear Controls */}
          <div className="nx-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#38D9FF]" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
                  Saved Match Records
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={historyGameFilter}
                  onChange={(e) => setHistoryGameFilter(e.target.value as 'all' | PlayZoneGameId)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs text-slate-800 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
                >
                  <option value="all">All Games</option>
                  {PLAYZONE_CATALOG.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>

                {history.length > 0 && (
                  confirmClearHistory ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleClearHistory}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF5C70] text-white text-xs font-medium cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Confirm Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(false)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-slate-500 dark:text-[#8EA6C5] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FF5C70]/35 text-xs text-[#FF5C70] hover:bg-[#FF5C70]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear History
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
                  No completed games recorded yet.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('hub')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg nx-btn-cyan text-xs cursor-pointer"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  Start Playing
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/80">
                {filteredHistory.map((entry) => {
                  const Icon = GAME_ICONS[entry.gameId] || Gamepad2;
                  const outcomeColor =
                    entry.outcome === 'win'
                      ? 'text-[#059669] dark:text-[#00D68F]'
                      : entry.outcome === 'loss'
                        ? 'text-[#FF5C70]'
                        : 'text-[#FFB547]';

                  return (
                    <div
                      key={entry.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-[#38D9FF]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                              {entry.gameName}
                            </p>
                            <span className={`text-xs font-semibold uppercase ${outcomeColor}`}>
                              {entry.outcome}
                            </span>
                            <span className="text-xs font-mono text-slate-600 dark:text-[#8EA6C5]">
                              · {entry.score}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-0.5">
                            {new Date(entry.playedAt).toLocaleString()} · {formatDuration(entry.durationSeconds)} ·{' '}
                            <span className="capitalize">{entry.difficulty}</span> · {MODE_META[entry.mode]?.label || entry.mode}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          launchGame(entry.gameId, {
                            difficulty: entry.difficulty,
                            mode: entry.mode,
                            seed: entry.replaySeed,
                            announce: true,
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#38D9FF]/45 bg-[#38D9FF]/10 text-xs font-medium text-[#0284C7] dark:text-[#38D9FF] hover:bg-[#38D9FF]/20 transition-colors cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Replay</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
