import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Mic,
  MicOff,
  Radio,
  Volume2,
  VolumeX,
  Keyboard,
  Send,
  ShieldAlert,
  Check,
  X,
  AlertTriangle,
  Cpu,
  History,
  Workflow,
  GraduationCap,
  Activity,
  Wallet,
  Shield,
  KeyRound,
  Lock,
  CheckCircle2,
  Circle,
  Clock,
  ArrowUpRight,
  Bell,
  Gamepad2,
  AppWindow,
  Square,
  Globe,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import { usePersona, type AssistantStatus } from '../context/PersonaContext';
import type { LanguageCode, NavPageId } from '../types/persona';

const STATE_VISUALS: Record<
  AssistantStatus,
  {
    halo: string;
    outerRing: string;
    innerRing: string;
    orbGradient: string;
    orbShadow: string;
    dotColor: string;
    textColor: string;
    label: string;
    sublabel: (wakeWord: string, micMuted: boolean, wakeActive: boolean) => string;
  }
> = {
  idle: {
    halo: 'bg-[radial-gradient(circle,rgba(56,217,255,0.28)_0%,rgba(167,139,250,0.12)_52%,transparent_75%)]',
    outerRing: 'border-[#38D9FF]/30',
    innerRing: 'border-[#A78BFA]/25',
    orbGradient: 'from-[#0D2B45] via-[#134E73] to-[#0B1C34]',
    orbShadow: 'shadow-[0_0_65px_rgba(56,217,255,0.34),inset_0_0_28px_rgba(56,217,255,0.25)]',
    dotColor: 'bg-[#38D9FF]',
    textColor: 'text-[#0284C7] dark:text-[#38D9FF]',
    label: 'Ready',
    sublabel: (wakeWord, micMuted, wakeActive) =>
      micMuted
        ? 'Microphone muted'
        : wakeActive
          ? `Listening for "${wakeWord}"`
          : `Tap orb or say "${wakeWord}"`,
  },
  listening: {
    halo: 'bg-[radial-gradient(circle,rgba(56,217,255,0.52)_0%,rgba(56,217,255,0.18)_50%,transparent_75%)]',
    outerRing: 'border-[#38D9FF]/80',
    innerRing: 'border-[#38D9FF]/60',
    orbGradient: 'from-[#38D9FF] via-[#0EA5E9] to-[#1D4ED8]',
    orbShadow: 'shadow-[0_0_90px_rgba(56,217,255,0.62),inset_0_0_32px_rgba(244,247,255,0.45)]',
    dotColor: 'bg-[#38D9FF] animate-pulse',
    textColor: 'text-[#0284C7] dark:text-[#38D9FF]',
    label: 'Listening',
    sublabel: () => 'Capturing your voice command...',
  },
  thinking: {
    halo: 'bg-[radial-gradient(circle,rgba(167,139,250,0.46)_0%,rgba(56,217,255,0.18)_55%,transparent_75%)]',
    outerRing: 'border-[#A78BFA]/75',
    innerRing: 'border-[#38D9FF]/60',
    orbGradient: 'from-[#A78BFA] via-[#6366F1] to-[#0EA5E9]',
    orbShadow: 'shadow-[0_0_82px_rgba(167,139,250,0.52),inset_0_0_28px_rgba(244,247,255,0.35)]',
    dotColor: 'bg-[#A78BFA] animate-pulse',
    textColor: 'text-[#7C3AED] dark:text-[#A78BFA]',
    label: 'Processing',
    sublabel: () => 'Thinking through your command...',
  },
  speaking: {
    halo: 'bg-[radial-gradient(circle,rgba(0,214,143,0.44)_0%,rgba(56,217,255,0.22)_55%,transparent_75%)]',
    outerRing: 'border-[#00D68F]/75',
    innerRing: 'border-[#38D9FF]/55',
    orbGradient: 'from-[#00D68F] via-[#06B6D4] to-[#0284C7]',
    orbShadow: 'shadow-[0_0_84px_rgba(0,214,143,0.5),inset_0_0_30px_rgba(244,247,255,0.35)]',
    dotColor: 'bg-[#00D68F] animate-pulse',
    textColor: 'text-[#059669] dark:text-[#00D68F]',
    label: 'Speaking',
    sublabel: () => 'Responding via voice...',
  },
  executing: {
    halo: 'bg-[radial-gradient(circle,rgba(56,217,255,0.5)_0%,rgba(167,139,250,0.26)_55%,transparent_75%)]',
    outerRing: 'border-[#38D9FF]/85',
    innerRing: 'border-[#A78BFA]/75',
    orbGradient: 'from-[#38D9FF] via-[#2563EB] to-[#A78BFA]',
    orbShadow: 'shadow-[0_0_86px_rgba(56,217,255,0.58),inset_0_0_30px_rgba(244,247,255,0.4)]',
    dotColor: 'bg-[#38D9FF] animate-pulse',
    textColor: 'text-[#0284C7] dark:text-[#38D9FF]',
    label: 'Executing',
    sublabel: () => 'Running authorized task...',
  },
  error: {
    halo: 'bg-[radial-gradient(circle,rgba(255,92,112,0.44)_0%,rgba(255,92,112,0.12)_55%,transparent_75%)]',
    outerRing: 'border-[#FF5C70]/80',
    innerRing: 'border-[#FF5C70]/45',
    orbGradient: 'from-[#FF5C70] via-[#E11D48] to-[#881337]',
    orbShadow: 'shadow-[0_0_72px_rgba(255,92,112,0.48)]',
    dotColor: 'bg-[#FF5C70]',
    textColor: 'text-[#FF5C70]',
    label: 'Attention',
    sublabel: () => 'Unable to complete the last command',
  },
};

const QUICK_MODULES: Array<{
  id: NavPageId;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'cyan' | 'violet' | 'success';
}> = [
  {
    id: 'voice-launcher',
    title: 'Voice App Launcher',
    subtitle: 'Open apps, Windows settings & voice shortcuts',
    icon: AppWindow,
    tone: 'cyan',
  },
  {
    id: 'play-zone',
    title: 'NEXORA Play Zone',
    subtitle: '10 AI games: Chess, Quiz, Sudoku & more',
    icon: Gamepad2,
    tone: 'violet',
  },
  {
    id: 'history',
    title: 'Conversation History',
    subtitle: 'Search, review & continue voice threads',
    icon: History,
    tone: 'cyan',
  },
  {
    id: 'workflows',
    title: 'OS Automation',
    subtitle: 'ALLOW / DON\'T ALLOW voice actions',
    icon: Workflow,
    tone: 'cyan',
  },
  {
    id: 'study-tutor',
    title: 'AI Study Tutor',
    subtitle: '7-section structured guides & quizzes',
    icon: GraduationCap,
    tone: 'cyan',
  },
  {
    id: 'activity',
    title: 'Daily Activity & Alerts',
    subtitle: 'Tasks, reminders & live notifications',
    icon: Activity,
    tone: 'success',
  },
  {
    id: 'expenses',
    title: 'Expense Tracker',
    subtitle: 'Income, expenses & net balance',
    icon: Wallet,
    tone: 'success',
  },
  {
    id: 'guardian',
    title: 'System Monitoring',
    subtitle: 'Live CPU, RAM, storage & processes',
    icon: Shield,
    tone: 'cyan',
  },
  {
    id: 'security',
    title: 'Security System',
    subtitle: 'Permissions & password lock',
    icon: KeyRound,
    tone: 'violet',
  },
  {
    id: 'vault',
    title: 'Private Vault',
    subtitle: 'AES-256-GCM encrypted records',
    icon: Lock,
    tone: 'violet',
  },
];

export function AssistantView() {
  const {
    profile,
    saveProfilePatch,
    setActivePage,
    voice,
    speakerEnabled,
    toggleSpeaker,
    assistantStatus,
    assistantError,
    clearAssistantError,
    isThinking,
    isExecuting,
    lastVoiceBanner,
    pendingActions,
    toggleWakeWordMode,
    sendCommand,
    approvePendingAction,
    dismissPendingAction,
    continuedContextLabel,
    clearContinuedContext,
    tasks,
    editTask,
    reminders,
    expenses,
    chatMessages,
    notifications,
    unreadNotificationsCount,
    securityPolicy,
  } = usePersona();

  const [showKeyboardInput, setShowKeyboardInput] = useState(true);
  const [commandText, setCommandText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const historyEndRef = useRef<HTMLDivElement>(null);
  const currentLanguage: LanguageCode = profile?.preferredLanguage || 'English';

  const recentConversation = useMemo(() => chatMessages.slice(-8), [chatMessages]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [recentConversation.length, voice.interimTranscript]);

  useEffect(() => {
    if (showKeyboardInput) {
      inputRef.current?.focus();
    }
  }, [showKeyboardInput]);

  const assistantName = profile?.assistantName || 'NEXORA';
  const wakeWord = profile?.wakeWord || `Hey ${assistantName}`;
  const stateConfig = STATE_VISUALS[assistantStatus];
  const unconfirmedActions = pendingActions.filter((item) => item.status === 'pending');

  const pendingTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks]);
  const upcomingReminders = useMemo(
    () =>
      [...reminders]
        .filter((r) => r.status === 'pending')
        .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()),
    [reminders]
  );

  const netBalance = useMemo(() => {
    let income = 0;
    let spent = 0;
    for (const item of expenses) {
      if (item.notes.startsWith('[INCOME] ')) income += item.amount;
      else spent += item.amount;
    }
    return income - spent;
  }, [expenses]);

  const handlePrimaryOrbClick = () => {
    if (assistantStatus === 'error') {
      clearAssistantError();
    }
    if (voice.isSpeaking) {
      voice.stopSpeaking();
      return;
    }
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    voice.startSingleCommand();
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandText.trim();
    if (!trimmed || isThinking || isExecuting) return;
    setCommandText('');
    await sendCommand(trimmed, false);
  };

  const liveBars =
    voice.audioLevels.length >= 9
      ? voice.audioLevels.slice(0, 9)
      : [0.24, 0.55, 0.82, 0.62, 0.96, 0.64, 0.84, 0.48, 0.26];

  const greetingText = useMemo(() => {
    const hr = new Date().getHours();
    const first = (profile?.displayName || '').split(' ')[0];
    const prefix = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    return first ? `${prefix}, ${first}` : prefix;
  }, [profile?.displayName]);

  return (
    <div className="w-full max-w-[1240px] mx-auto py-6 sm:py-8 space-y-10">
      {/* HERO CENTERPIECE: NEXORA AI Voice Assistant */}
      <section className="flex flex-col items-center text-center space-y-6 py-2 sm:py-4 select-none">
        {continuedContextLabel && (
          <div className="inline-flex items-center gap-2 text-xs text-[#0284C7] dark:text-[#38D9FF]">
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>Continuing conversation: {continuedContextLabel}</span>
            <button
              type="button"
              onClick={clearContinuedContext}
              aria-label="Clear continued conversation context"
              className="text-slate-400 dark:text-[#8EA6C5] hover:text-slate-700 dark:hover:text-[#F4F7FF] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Glowing Cyan Midnight Aurora AI Orb */}
        <div className="relative flex items-center justify-center w-56 h-56 sm:w-64 sm:h-64">
          <div
            className={`absolute -inset-4 rounded-full blur-2xl transition-all duration-700 ${stateConfig.halo} ${
              assistantStatus === 'idle' ? 'nx-orb-breathe' : 'scale-105 opacity-100'
            }`}
          />

          <div
            className={`absolute inset-2 rounded-full border transition-all duration-500 ${stateConfig.outerRing} ${
              assistantStatus === 'thinking' || assistantStatus === 'executing'
                ? 'border-dashed nx-orb-spin-fast'
                : 'nx-orb-spin'
            }`}
          >
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#38D9FF] shadow-[0_0_12px_rgba(56,217,255,0.95)]" />
          </div>

          <div
            className={`absolute inset-6 rounded-full border transition-all duration-500 ${stateConfig.innerRing} ${
              assistantStatus === 'listening'
                ? 'animate-ping'
                : assistantStatus === 'speaking'
                  ? 'animate-pulse'
                  : 'nx-orb-spin-reverse'
            }`}
          >
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#A78BFA] shadow-[0_0_10px_rgba(167,139,250,0.9)]" />
          </div>

          <button
            type="button"
            onClick={handlePrimaryOrbClick}
            disabled={isThinking || isExecuting}
            aria-label={
              voice.isListening
                ? 'Stop listening'
                : voice.isSpeaking
                  ? 'Stop speaking'
                  : `Activate ${assistantName}`
            }
            className={`relative z-10 w-36 h-36 sm:w-40 sm:h-40 rounded-full bg-gradient-to-br ${stateConfig.orbGradient} ${stateConfig.orbShadow} border border-[#38D9FF]/50 flex flex-col items-center justify-center text-[#F4F7FF] transition-all duration-300 hover:scale-[1.035] active:scale-[0.98] disabled:cursor-wait cursor-pointer overflow-hidden`}
          >
            <div
              className="pointer-events-none absolute inset-x-4 top-2 h-12 rounded-full bg-gradient-to-b from-white/22 to-transparent blur-[2px]"
              aria-hidden="true"
            />

            {assistantStatus === 'listening' ? (
              <div className="relative z-10 flex items-center gap-1.5 h-12" aria-hidden="true">
                {liveBars.map((level, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-[#F4F7FF] shadow-[0_0_8px_rgba(244,247,255,0.9)] transition-all duration-100"
                    style={{
                      height: `${Math.round(10 + Math.max(0.16, Math.min(1, level)) * 32)}px`,
                    }}
                  />
                ))}
              </div>
            ) : assistantStatus === 'speaking' ? (
              <div className="relative z-10 flex items-center gap-1.5 h-12" aria-hidden="true">
                {[0.45, 0.85, 0.62, 1.0, 0.72, 0.92, 0.52, 0.78, 0.4].map((weight, idx) => (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-[#F4F7FF] animate-pulse"
                    style={{
                      height: `${Math.round(10 + weight * 28)}px`,
                      animationDelay: `${idx * 75}ms`,
                    }}
                  />
                ))}
              </div>
            ) : assistantStatus === 'thinking' ? (
              <div className="relative z-10 flex items-center gap-2.5" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F4F7FF] shadow-[0_0_10px_#38D9FF] animate-bounce [animation-delay:-0.24s]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#38D9FF] shadow-[0_0_10px_#38D9FF] animate-bounce [animation-delay:-0.12s]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#F4F7FF] shadow-[0_0_10px_#A78BFA] animate-bounce" />
              </div>
            ) : assistantStatus === 'executing' ? (
              <Cpu className="relative z-10 w-9 h-9 text-[#F4F7FF] animate-pulse" />
            ) : assistantStatus === 'error' ? (
              <AlertTriangle className="relative z-10 w-9 h-9 text-[#F4F7FF]" />
            ) : voice.micMuted ? (
              <MicOff className="relative z-10 w-8 h-8 text-[#8EA6C5]" />
            ) : (
              <div className="relative z-10 flex flex-col items-center gap-2">
                <Mic className="w-8 h-8 text-[#38D9FF] drop-shadow-[0_0_12px_rgba(56,217,255,0.85)]" />
                <div className="flex items-center gap-1 opacity-75" aria-hidden="true">
                  {[6, 12, 18, 12, 6].map((h, i) => (
                    <span
                      key={i}
                      className="w-0.5 rounded-full bg-[#38D9FF]"
                      style={{ height: `${h}px` }}
                    />
                  ))}
                </div>
              </div>
            )}
          </button>
        </div>

        {/* Assistant Name & Live Status */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-[#8EA6C5]">{greetingText}</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-[#F4F7FF]">
            {assistantName}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-medium">
            <span className={`w-2 h-2 rounded-full ${stateConfig.dotColor}`} />
            <span className={stateConfig.textColor}>{stateConfig.label}</span>
            <span className="text-slate-400 dark:text-[#263851]" aria-hidden="true">·</span>
            <span className="text-slate-500 dark:text-[#8EA6C5] font-normal">
              {assistantStatus === 'error' && assistantError
                ? assistantError
                : stateConfig.sublabel(wakeWord, voice.micMuted, voice.wakeModeActive)}
            </span>
          </div>
        </div>

        {/* Voice, Interrupt, Wake Word, Speaker & Keyboard Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handlePrimaryOrbClick}
            disabled={isThinking || isExecuting}
            className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm transition-all cursor-pointer disabled:opacity-50 ${
              voice.isListening
                ? 'bg-[#FF5C70] text-[#F4F7FF] font-semibold shadow-[0_0_24px_rgba(255,92,112,0.4)] hover:bg-[#FF7385]'
                : 'nx-btn-cyan'
            }`}
          >
            {voice.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{voice.isListening ? 'Stop Mic' : 'Start Mic'}</span>
          </button>

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={() => voice.stopSpeaking()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#FF5C70]/60 bg-[#FF5C70]/15 text-[#FF5C70] text-sm font-semibold hover:bg-[#FF5C70]/25 transition-all cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Interrupt Speech</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleWakeWordMode()}
            title={`Toggle hands-free wake word ("${wakeWord}")`}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-sm font-medium transition-all cursor-pointer ${
              voice.wakeModeActive
                ? 'border-[#38D9FF]/60 bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF] shadow-[0_0_18px_rgba(56,217,255,0.18)]'
                : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-700 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50 hover:text-slate-900 dark:hover:text-[#F4F7FF]'
            }`}
          >
            <Radio className={`w-4 h-4 ${voice.wakeModeActive ? 'animate-pulse text-[#38D9FF]' : ''}`} />
            <span>{voice.wakeModeActive ? 'Wake On' : 'Wake Off'}</span>
          </button>

          <button
            type="button"
            onClick={voice.toggleMicMute}
            aria-label={voice.micMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={voice.micMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`p-2.5 rounded-full border transition-colors cursor-pointer ${
              voice.micMuted
                ? 'border-[#FF5C70]/55 bg-[#FF5C70]/12 text-[#FF5C70]'
                : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50 hover:text-slate-900 dark:hover:text-[#38D9FF]'
            }`}
          >
            {voice.micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleSpeaker}
            aria-label={speakerEnabled ? 'Mute voice responses' : 'Unmute voice responses'}
            title={speakerEnabled ? 'Voice Replies On — click to mute' : 'Voice Replies Muted — click to unmute'}
            className={`p-2.5 rounded-full border transition-colors cursor-pointer ${
              !speakerEnabled
                ? 'border-[#FFB547]/55 bg-[#FFB547]/12 text-[#FFB547]'
                : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50 hover:text-slate-900 dark:hover:text-[#38D9FF]'
            }`}
          >
            {speakerEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowKeyboardInput((prev) => !prev)}
            aria-label="Toggle text command input"
            title="Show or hide text input"
            className={`p-2.5 rounded-full border transition-colors cursor-pointer ${
              showKeyboardInput
                ? 'border-[#38D9FF]/60 bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF]'
                : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50 hover:text-slate-900 dark:hover:text-[#38D9FF]'
            }`}
          >
            <Keyboard className="w-4 h-4" />
          </button>
        </div>

        {/* Inline Hindi / English / Hinglish Voice Language Switcher */}
        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-[#263851] bg-white/75 dark:bg-[#101A2B]/85 px-2 py-1 text-xs">
          <Globe className="w-3.5 h-3.5 text-[#38D9FF] ml-1.5" />
          {(['English', 'Hindi', 'Hinglish'] as LanguageCode[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => void saveProfilePatch({ preferredLanguage: lang })}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                currentLanguage === lang
                  ? 'bg-[#38D9FF]/20 text-[#0284C7] dark:text-[#38D9FF]'
                  : 'text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
              }`}
            >
              {lang === 'Hindi' ? 'हिन्दी (Hindi)' : lang}
            </button>
          ))}
        </div>

        {/* Graceful Microphone Permission & Assistant Error Recovery */}
        <div className="w-full max-w-2xl flex flex-col items-center space-y-3 select-text">
          {(assistantError || voice.voiceError) && (
            <div className="w-full rounded-xl border border-[#FFB547]/50 bg-[#FFB547]/10 px-4 py-3 text-xs text-left space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FFB547] shrink-0 mt-0.5" />
                  <span className="text-slate-800 dark:text-[#F4F7FF] leading-relaxed">
                    {assistantError || voice.voiceError}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={clearAssistantError}
                  className="text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={() => {
                    clearAssistantError();
                    voice.setMicMuted(false);
                    voice.startSingleCommand();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#38D9FF]/45 text-[#0284C7] dark:text-[#38D9FF] hover:bg-[#38D9FF]/10 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry Microphone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAssistantError();
                    setShowKeyboardInput(true);
                    window.setTimeout(() => inputRef.current?.focus(), 60);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] cursor-pointer"
                >
                  Type Command Instead
                </button>
              </div>
            </div>
          )}

          {unconfirmedActions.slice(0, 1).map((item) => (
            <div
              key={item.id}
              className="w-full rounded-xl border border-[#FFB547]/45 bg-white/95 dark:bg-[#14243A]/95 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3 text-xs text-left shadow-xl"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-[#FFB547] shrink-0" />
                <span className="text-slate-800 dark:text-[#F4F7FF] truncate">
                  Authorize: {item.action.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void approvePendingAction(item.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Allow
                </button>
                <button
                  type="button"
                  onClick={() => dismissPendingAction(item.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ))}

          {/* Live Recognized Speech, AI Response & Conversation History Card */}
          <div className="w-full nx-card p-4 sm:p-5 text-left space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-[#263851]/80">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#F4F7FF]">
                <MessageSquare className="w-4 h-4 text-[#38D9FF]" />
                <span>Live Voice &amp; Conversation</span>
                <span className="font-normal text-slate-500 dark:text-[#8EA6C5]">
                  ({currentLanguage})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className="text-xs text-[#0284C7] dark:text-[#38D9FF] hover:underline cursor-pointer"
              >
                Full History ({chatMessages.length})
              </button>
            </div>

            {/* Live Speech Recognition Transcript */}
            {voice.interimTranscript && (
              <div className="rounded-xl border border-[#38D9FF]/45 bg-[#38D9FF]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[#0284C7] dark:text-[#38D9FF] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#38D9FF] animate-pulse shrink-0" />
                <span className="font-medium">Listening: &ldquo;{voice.interimTranscript}&rdquo;</span>
              </div>
            )}

            {/* Recent Recognized Text & AI Responses */}
            {recentConversation.length === 0 && !lastVoiceBanner ? (
              <div className="py-2 space-y-3">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-[#8EA6C5]">
                  Hello! Tap the microphone or type below to talk in English or Hindi. Try saying:
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Help me',
                    "I don't know",
                    'Open settings',
                    'Explain quantum computing simply',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendCommand(prompt, false)}
                      disabled={isThinking || isExecuting}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]/80 text-slate-700 dark:text-[#8EA6C5] hover:border-[#38D9FF]/55 hover:text-slate-900 dark:hover:text-[#F4F7FF] transition-colors cursor-pointer"
                    >
                      &ldquo;{prompt}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto pr-1 space-y-2.5">
                {recentConversation.map((msg) => {
                  const isUser = msg.role === 'user';
                  const cleanText = msg.content.replace(/\n\[Task (?:Completed|Failed):.*?\]/g, '').trim();
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[10px] font-medium text-slate-500 dark:text-[#8EA6C5] mb-0.5 px-1">
                        {isUser ? 'You (Recognized)' : assistantName}
                      </span>
                      <div
                        className={`max-w-[88%] rounded-xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                          isUser
                            ? 'bg-[#38D9FF]/15 border border-[#38D9FF]/35 text-slate-900 dark:text-[#F4F7FF]'
                            : 'bg-slate-100/90 dark:bg-[#090E1C]/85 border border-slate-200 dark:border-[#263851] text-slate-800 dark:text-[#F4F7FF]'
                        }`}
                      >
                        {cleanText}
                      </div>
                    </div>
                  );
                })}
                {isThinking && (
                  <div className="flex items-center gap-2 text-xs text-[#A78BFA] px-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A78BFA] animate-pulse" />
                    <span>{assistantName} is processing your request...</span>
                  </div>
                )}
                <div ref={historyEndRef} />
              </div>
            )}

            {/* Text Command Input Bar */}
            {showKeyboardInput && (
              <form
                onSubmit={handleTextSubmit}
                className="pt-2 border-t border-slate-200/80 dark:border-[#263851]/80 flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={commandText}
                  onChange={(e) => setCommandText(e.target.value)}
                  placeholder={
                    currentLanguage === 'Hindi'
                      ? `${assistantName} से हिंदी या English में पूछें...`
                      : `Ask ${assistantName} or try "Help me", "Explain this", "Open settings", "Stop"...`
                  }
                  disabled={isThinking || isExecuting}
                  className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#090E1C]/90 text-slate-900 dark:text-[#F4F7FF] placeholder:text-slate-400 dark:placeholder:text-[#8EA6C5]/65 focus:outline-none focus:border-[#38D9FF]"
                />
                <button
                  type="submit"
                  disabled={!commandText.trim() || isThinking || isExecuting}
                  aria-label="Send command"
                  className="p-2.5 rounded-xl nx-btn-cyan disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* INTEGRATED MIDNIGHT AURORA PERSONAL DASHBOARD */}
      <section aria-label="Personal Dashboard" className="space-y-6 pt-4 border-t border-slate-200/80 dark:border-[#263851]/80">
        {/* Live Account Overview Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActivePage('activity')}
            className="nx-card nx-card-interactive p-4 text-left cursor-pointer"
          >
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Pending Tasks</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#38D9FF] mt-1">
              {pendingTasks.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-1">
              {upcomingReminders.length} upcoming reminder{upcomingReminders.length === 1 ? '' : 's'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('history')}
            className="nx-card nx-card-interactive p-4 text-left cursor-pointer"
          >
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Saved Conversations</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF] mt-1">
              {chatMessages.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-1">
              Auto-synced voice &amp; text log
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('expenses')}
            className="nx-card nx-card-interactive p-4 text-left cursor-pointer"
          >
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Net Balance</p>
            <p
              className={`font-mono text-2xl font-semibold tabular-nums mt-1 ${
                netBalance >= 0 ? 'text-[#059669] dark:text-[#00D68F]' : 'text-[#FF5C70]'
              }`}
            >
              {netBalance >= 0 ? '+' : ''}
              {netBalance.toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-1">
              {expenses.length} recorded transaction{expenses.length === 1 ? '' : 's'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('security')}
            className="nx-card nx-card-interactive p-4 text-left cursor-pointer"
          >
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Security &amp; Automation</p>
            <p className="font-display text-lg font-semibold text-[#7C3AED] dark:text-[#A78BFA] mt-1.5">
              {securityPolicy.securityAllowed ? 'Protected' : 'Restricted'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-1">
              OS Automation: {securityPolicy.automationAllowed ? 'ALLOW' : "DON'T ALLOW"}
            </p>
          </button>
        </div>

        {/* Quick Launch Dashboard Modules */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold tracking-wide text-slate-800 dark:text-[#F4F7FF]">
              NEXORA Dashboard
            </h2>
            <span className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Tap any module or speak &ldquo;Open [module]&rdquo;
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {QUICK_MODULES.map((mod) => {
              const Icon = mod.icon;
              const iconColor =
                mod.tone === 'violet'
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : mod.tone === 'success'
                    ? 'text-[#059669] dark:text-[#00D68F]'
                    : 'text-[#0284C7] dark:text-[#38D9FF]';
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActivePage(mod.id)}
                  className="group nx-card nx-card-interactive p-4 text-left flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] flex items-center justify-center">
                      <Icon className={`w-4 h-4 ${iconColor}`} />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 dark:text-[#8EA6C5] group-hover:text-[#38D9FF] transition-colors" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                      {mod.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-0.5 line-clamp-1">
                      {mod.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Tasks/Reminders & Notifications Snapshot */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Today's Pending Tasks & Reminders */}
          <div className="nx-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#38D9FF]" />
                Today&apos;s Tasks &amp; Reminders
              </h3>
              <button
                type="button"
                onClick={() => setActivePage('activity')}
                className="text-xs text-[#0284C7] dark:text-[#38D9FF] hover:underline cursor-pointer"
              >
                Open All
              </button>
            </div>

            {pendingTasks.length === 0 && upcomingReminders.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-3">
                No pending tasks or reminders. Say &ldquo;Remind me to complete my assignment at 6 PM&rdquo; to schedule one.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/70">
                {pendingTasks.slice(0, 3).map((task) => (
                  <div key={task.id} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void editTask(task.id, { status: 'done' })}
                      className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                    >
                      <Circle className="w-4 h-4 text-[#38D9FF] shrink-0" />
                      <span className="text-xs sm:text-sm text-slate-900 dark:text-[#F4F7FF] truncate">
                        {task.title}
                      </span>
                    </button>
                    <span className="text-[11px] text-slate-500 dark:text-[#8EA6C5] capitalize shrink-0">
                      {task.priority}
                    </span>
                  </div>
                ))}
                {upcomingReminders.slice(0, 2).map((rem) => (
                  <div key={rem.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Bell className="w-4 h-4 text-[#FFB547] shrink-0" />
                      <span className="text-xs sm:text-sm text-slate-900 dark:text-[#F4F7FF] truncate">
                        {rem.title}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-[#8EA6C5] shrink-0">
                      {new Date(rem.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Notifications & Recent Voice Activity */}
          <div className="nx-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#00D68F]" />
                Recent Alerts &amp; Activity
                {unreadNotificationsCount > 0 && (
                  <span className="text-xs font-normal text-[#38D9FF]">
                    · {unreadNotificationsCount} new
                  </span>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className="text-xs text-[#0284C7] dark:text-[#38D9FF] hover:underline cursor-pointer"
              >
                View History
              </button>
            </div>

            {notifications.length === 0 && chatMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-3">
                No recent alerts or conversations yet. Speak to {assistantName} above to get started.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/70">
                {notifications.slice(0, 2).map((n) => (
                  <div key={n.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="font-medium text-slate-900 dark:text-[#F4F7FF] truncate">
                      {n.title}
                    </p>
                    <p className="text-slate-500 dark:text-[#8EA6C5] truncate">{n.detail}</p>
                  </div>
                ))}
                {chatMessages.slice(-2).reverse().map((m) => (
                  <div key={m.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="font-medium text-[#0284C7] dark:text-[#38D9FF]">
                      {m.role === 'user' ? 'You' : assistantName}
                    </p>
                    <p className="text-slate-600 dark:text-[#8EA6C5] line-clamp-1">{m.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
