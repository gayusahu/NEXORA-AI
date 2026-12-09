import React, { useState, useEffect } from 'react';
import {
  MoreVertical,
  ArrowLeft,
  Calendar,
  Brain,
  Lock,
  FileText,
  Activity,
  Bell,
  Wallet,
  GraduationCap,
  Workflow,
  Shield,
  KeyRound,
  Settings,
  Sliders,
  HelpCircle,
  LogOut,
  X,
  Sun,
  Moon,
  Timer,
  Copy,
  Mail,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Check,
  ShieldAlert,
  History,
  Unlock,
  Gamepad2,
  AppWindow,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { SnowfallBackground } from './SnowfallBackground';
import type { NavPageId } from '../types/persona';

interface MenuGroup {
  label: string;
  items: Array<{
    id: NavPageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    tone?: 'cyan' | 'violet';
  }>;
}

const MENU_GROUPS: MenuGroup[] = [
  {
    label: 'Core Intelligence',
    items: [
      { id: 'voice-launcher', label: 'Voice App Launcher', icon: AppWindow, tone: 'cyan' },
      { id: 'play-zone', label: 'NEXORA Play Zone', icon: Gamepad2, tone: 'violet' },
      { id: 'history', label: 'Conversation History', icon: History },
      { id: 'workflows', label: 'Automation', icon: Workflow },
      { id: 'study-tutor', label: 'AI Study Tutor', icon: GraduationCap },
      { id: 'activity', label: 'Daily Activity & Alerts', icon: Activity },
      { id: 'expenses', label: 'Expense Tracker', icon: Wallet },
      { id: 'guardian', label: 'System Monitoring', icon: Shield },
      { id: 'security', label: 'Security System', icon: KeyRound, tone: 'violet' },
    ],
  },
  {
    label: 'Digital Workspace',
    items: [
      { id: 'calendar', label: 'Calendar', icon: Calendar },
      { id: 'memory', label: 'Notes & Memory', icon: Brain },
      { id: 'documents', label: 'File Manager', icon: FileText },
      { id: 'vault', label: 'Private Vault', icon: Lock, tone: 'violet' },
    ],
  },
  {
    label: 'Preferences & Support',
    items: [
      { id: 'voice-settings', label: 'Voice Settings', icon: Sliders },
      { id: 'settings', label: 'Settings & Theme', icon: Settings },
      { id: 'help', label: 'Help & Support', icon: HelpCircle },
    ],
  },
];

const PAGE_LABELS: Record<NavPageId, string> = {
  assistant: 'NEXORA AI Assistant',
  'voice-launcher': 'Universal Voice Control & App Launcher',
  'play-zone': 'NEXORA Play Zone',
  history: 'Conversation History',
  calendar: 'Calendar',
  agents: 'AI Agents',
  workspaces: 'Task Manager',
  memory: 'Notes & Memory',
  vault: 'Private Vault',
  documents: 'File Manager',
  reminders: 'Reminders',
  activity: 'Daily Activity & Alerts',
  'nightly-review': 'Nightly Review',
  goals: 'Goals & Habits',
  'study-tutor': 'AI Study Tutor',
  expenses: 'Expense Tracker',
  workflows: 'Automation',
  guardian: 'System Monitoring',
  security: 'Security System',
  'voice-settings': 'Voice Settings',
  settings: 'Settings & Profile',
  help: 'Help & Support',
};

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    profile,
    activePage,
    setActivePage,
    saveProfilePatch,
    handleSignOut,
    focusTimer,
    stopFocusTimer,
    vaultKey,
    emailDraft,
    setEmailDraft,
    toasts,
    dismissToast,
    pushToast,
    voice,
    assistantStatus,
    lastVoiceBanner,
    dismissVoiceBanner,
    pendingActions,
    approvePendingAction,
    dismissPendingAction,
    snowfall,
    unreadNotificationsCount,
    securityPolicy,
    isAssistantLocked,
    lockAssistant,
    unlockAssistant,
  } = usePersona();

  const [menuOpen, setMenuOpen] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const toggleTheme = () => {
    if (!profile) return;
    const next = profile.theme === 'dark' ? 'light' : 'dark';
    void saveProfilePatch({ theme: next });
  };

  const navigateTo = (page: NavPageId) => {
    setActivePage(page);
    setMenuOpen(false);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlocking(true);
    try {
      const ok = await unlockAssistant(unlockInput);
      if (!ok) {
        setUnlockError('Incorrect password. Please try again.');
        return;
      }
      setUnlockInput('');
    } finally {
      setUnlocking(false);
    }
  };

  const isHome = activePage === 'assistant';
  const unconfirmedActions = pendingActions.filter((item) => item.status === 'pending');
  const isDark = (profile?.theme ?? 'dark') === 'dark';
  const hasAppPassword = Boolean(
    securityPolicy.appPasswordSalt && securityPolicy.appPasswordVerifier
  );

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-50 dark:bg-[#090E1C] nx-aurora-bg text-slate-900 dark:text-[#F4F7FF] overflow-x-hidden">
      {/* Subtle Midnight Aurora Snowfall Layer (pointer-events-none, z-0) */}
      <SnowfallBackground
        settings={snowfall}
        reducedMotion={Boolean(profile?.reducedMotion)}
        isDark={isDark}
      />

      {/* Minimal Dark Futuristic Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200/80 dark:border-[#263851]/80 bg-white/80 dark:bg-[#090E1C]/80 backdrop-blur-xl flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {!isHome ? (
            <>
              <button
                type="button"
                onClick={() => setActivePage('assistant')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#38D9FF] hover:bg-slate-200/60 dark:hover:bg-[#14243A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{profile?.assistantName || 'NEXORA'}</span>
              </button>
              <span className="text-slate-300 dark:text-[#263851]" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-sm sm:text-base text-slate-900 dark:text-[#F4F7FF] truncate">
                {PAGE_LABELS[activePage]}
              </h1>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setActivePage('assistant')}
              className="inline-flex items-center gap-2.5 group whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#38D9FF] shadow-[0_0_12px_rgba(56,217,255,0.85)]" />
              <span className="font-display font-bold text-base tracking-[0.06em] text-slate-900 dark:text-[#F4F7FF] group-hover:text-[#38D9FF] transition-colors">
                NEXORA AI
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {focusTimer.active && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#38D9FF]/40 bg-[#38D9FF]/10 text-[#0284C7] dark:text-[#38D9FF] text-xs font-mono tabular-nums">
              <Timer className="w-3.5 h-3.5" />
              <span>{formatTimer(focusTimer.remainingSeconds)}</span>
              <button
                type="button"
                onClick={stopFocusTimer}
                className="ml-0.5 text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] cursor-pointer"
                title="Stop focus timer"
                aria-label="Stop focus timer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Global Voice Quick Control when away from Home */}
          {!isHome && (
            <button
              type="button"
              onClick={() => {
                if (voice.isListening) {
                  voice.stopListening();
                } else {
                  voice.startSingleCommand();
                }
              }}
              aria-label={voice.isListening ? 'Stop voice listening' : 'Speak a voice command'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                voice.isListening
                  ? 'border-[#38D9FF] bg-[#38D9FF]/15 text-[#0284C7] dark:text-[#38D9FF] shadow-[0_0_16px_rgba(56,217,255,0.22)]'
                  : voice.micMuted
                    ? 'border-slate-200 dark:border-[#263851] text-slate-400 dark:text-[#8EA6C5]/60'
                    : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/90 text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/60'
              }`}
            >
              {voice.micMuted ? (
                <MicOff className="w-3.5 h-3.5" />
              ) : voice.wakeModeActive ? (
                <Radio className="w-3.5 h-3.5 text-[#38D9FF]" />
              ) : (
                <Mic className="w-3.5 h-3.5 text-[#38D9FF]" />
              )}
              <span className="hidden sm:inline">
                {assistantStatus === 'thinking'
                  ? 'Thinking...'
                  : assistantStatus === 'executing'
                    ? 'Executing...'
                    : assistantStatus === 'speaking'
                      ? 'Speaking...'
                      : voice.wakeModeActive
                        ? 'Wake On'
                        : voice.isListening
                          ? 'Listening...'
                          : 'Voice'}
              </span>
            </button>
          )}

          {/* Notifications Bell */}
          <button
            type="button"
            onClick={() => setActivePage('activity')}
            aria-label="Open notifications"
            title={
              unreadNotificationsCount > 0
                ? `${unreadNotificationsCount} unread alerts`
                : 'Daily Activity & Notifications'
            }
            className="relative p-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#38D9FF] hover:border-[#38D9FF]/50 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#38D9FF] shadow-[0_0_8px_rgba(56,217,255,0.9)]" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            title="Switch Midnight Aurora Dark or Light mode"
            className="p-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#38D9FF] hover:border-[#38D9FF]/50 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Three-Dot Menu (⋮) Button */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            title="NEXORA Menu"
            className={`p-2 rounded-lg border transition-all cursor-pointer ${
              menuOpen
                ? 'border-[#38D9FF] bg-[#38D9FF] text-[#090E1C] shadow-[0_0_18px_rgba(56,217,255,0.4)]'
                : 'border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/85 text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/60 hover:text-[#38D9FF]'
            }`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Surface with Smooth Page Transition */}
      <main
        key={activePage}
        className={
          isHome
            ? 'relative z-10 flex-1 w-full flex flex-col px-4 sm:px-6 lg:px-8 pb-12 nx-page-enter'
            : 'relative z-10 flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 nx-page-enter'
        }
      >
        {children}
      </main>

      {/* Three-Dot Menu (⋮) Midnight Aurora Slide-Over Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="NEXORA navigation">
          <div
            className="fixed inset-0 bg-[#050812]/65 backdrop-blur-[3px]"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative z-10 w-80 max-w-[88vw] h-full bg-white dark:bg-[#101A2B] border-l border-slate-200 dark:border-[#263851] flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#263851] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 cursor-pointer"
              >
                {profile?.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#38D9FF]/40"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#38D9FF] text-[#090E1C] text-sm font-bold flex items-center justify-center shrink-0">
                    {(profile?.displayName || 'N').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] truncate">
                    {profile?.displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#8EA6C5] truncate">
                    NEXORA Agent: {profile?.assistantName || 'Jarvis'}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-lg text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] hover:bg-slate-100 dark:hover:bg-[#14243A] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Organized Feature Navigation */}
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="All Features">
              <div>
                <button
                  type="button"
                  onClick={() => navigateTo('assistant')}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-lg transition-all cursor-pointer ${
                    activePage === 'assistant'
                      ? 'nx-btn-cyan'
                      : 'text-slate-700 dark:text-[#F4F7FF] hover:bg-slate-100 dark:hover:bg-[#14243A]'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{profile?.assistantName || 'NEXORA'} Assistant</span>
                </button>
              </div>

              {MENU_GROUPS.map((group) => (
                <div key={group.label} className="space-y-1">
                  <p className="px-3 pb-0.5 text-[11px] font-medium text-slate-500 dark:text-[#8EA6C5]/80">
                    {group.label}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    const isViolet = item.tone === 'violet';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                          active
                            ? isViolet
                              ? 'bg-[#A78BFA]/15 text-[#7C3AED] dark:text-[#A78BFA] border border-[#A78BFA]/35 font-medium'
                              : 'bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF] border border-[#38D9FF]/30 font-medium'
                            : 'text-slate-600 dark:text-[#8EA6C5] hover:bg-slate-100 dark:hover:bg-[#14243A] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isViolet ? 'text-[#A78BFA]' : active ? 'text-[#38D9FF]' : ''
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                        {item.id === 'vault' && vaultKey && (
                          <span className="ml-auto text-[11px] text-[#00D68F]">
                            Unlocked
                          </span>
                        )}
                        {item.id === 'activity' && unreadNotificationsCount > 0 && (
                          <span className="ml-auto text-[11px] font-medium text-[#38D9FF]">
                            {unreadNotificationsCount} new
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            {/* Drawer Footer: Lock Assistant (Violet) + Logout (Soft Red) */}
            <div className="p-3 border-t border-slate-200 dark:border-[#263851] grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  lockAssistant();
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-[#A78BFA]/40 bg-[#A78BFA]/10 text-[#7C3AED] dark:text-[#A78BFA] hover:bg-[#A78BFA]/20 transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleSignOut();
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium rounded-lg border border-[#FF5C70]/35 text-[#FF5C70] hover:bg-[#FF5C70]/12 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Screen Midnight Aurora Password Lock Overlay */}
      {isAssistantLocked && (
        <div className="fixed inset-0 z-[60] bg-[#090E1C]/94 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl border border-[#263851] bg-[#14243A] p-7 space-y-5 text-center shadow-[0_0_60px_rgba(167,139,250,0.16)]">
            <div className="w-12 h-12 rounded-full bg-[#A78BFA]/15 border border-[#A78BFA]/45 text-[#A78BFA] flex items-center justify-center mx-auto shadow-[0_0_24px_rgba(167,139,250,0.3)]">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#F4F7FF]">
                {profile?.assistantName || 'NEXORA AI'} Locked
              </h2>
              <p className="text-xs text-[#8EA6C5]">
                {hasAppPassword
                  ? 'Enter your application lock password to unlock voice commands and workspace data.'
                  : 'Screen locked. Set a password in Security System for PBKDF2-SHA256 protection.'}
              </p>
            </div>

            <form onSubmit={handleUnlockSubmit} className="space-y-3 text-left">
              {hasAppPassword && (
                <input
                  type="password"
                  required
                  autoFocus
                  value={unlockInput}
                  onChange={(e) => setUnlockInput(e.target.value)}
                  placeholder="Enter application password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#263851] bg-[#090E1C] text-[#F4F7FF] placeholder:text-[#8EA6C5]/60 focus:outline-none focus:border-[#38D9FF]"
                />
              )}
              {unlockError && <p className="text-xs text-[#FF5C70]">{unlockError}</p>}
              <button
                type="submit"
                disabled={unlocking}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg nx-btn-cyan text-sm disabled:opacity-50 cursor-pointer"
              >
                <Unlock className="w-4 h-4" />
                {unlocking ? 'Verifying...' : 'Unlock NEXORA AI'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="text-xs text-[#8EA6C5] hover:text-[#FF5C70] transition-colors cursor-pointer"
            >
              Sign out of {profile?.email}
            </button>
          </div>
        </div>
      )}

      {/* Global Voice Activity & Confirmation Bar on Secondary Pages */}
      {!isHome && (voice.interimTranscript || lastVoiceBanner || unconfirmedActions.length > 0) && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-xl w-[calc(100%-2rem)] space-y-2">
          {unconfirmedActions.slice(0, 1).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#FFB547]/45 bg-white dark:bg-[#14243A] shadow-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-[#FFB547] shrink-0" />
                <span className="text-slate-800 dark:text-[#F4F7FF] truncate">
                  Confirm: {item.action.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void approvePendingAction(item.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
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

          {(voice.interimTranscript || lastVoiceBanner) && (
            <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/95 dark:bg-[#14243A]/95 backdrop-blur-md shadow-2xl px-4 py-3 flex items-start justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                {voice.interimTranscript ? (
                  <p className="text-[#0284C7] dark:text-[#38D9FF] font-medium truncate">
                    Hearing: “{voice.interimTranscript}”
                  </p>
                ) : lastVoiceBanner ? (
                  <>
                    <p className="text-slate-500 dark:text-[#8EA6C5] truncate">
                      You: “{lastVoiceBanner.transcript}”
                    </p>
                    <p className="text-slate-900 dark:text-[#F4F7FF] font-medium">
                      {profile?.assistantName || 'NEXORA'}: {lastVoiceBanner.reply}
                    </p>
                  </>
                ) : null}
              </div>
              <button
                type="button"
                onClick={dismissVoiceBanner}
                aria-label="Dismiss voice banner"
                className="text-slate-400 dark:text-[#8EA6C5] hover:text-slate-700 dark:hover:text-[#F4F7FF] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Email Draft Review Modal */}
      {emailDraft && (
        <div className="fixed inset-0 z-50 bg-[#050812]/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full nx-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#38D9FF]" />
                <h2 className="font-display font-semibold text-base">Review Email Draft</h2>
              </div>
              <button
                type="button"
                onClick={() => setEmailDraft(null)}
                className="p-1 text-slate-500 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              NEXORA AI never sends emails without your direct confirmation. Review or edit below, then copy or open in your mail client.
            </p>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#8EA6C5] mb-1">To</label>
                <input
                  type="text"
                  value={emailDraft.to}
                  onChange={(e) => setEmailDraft({ ...emailDraft, to: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#8EA6C5] mb-1">Subject</label>
                <input
                  type="text"
                  value={emailDraft.subject}
                  onChange={(e) => setEmailDraft({ ...emailDraft, subject: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#8EA6C5] mb-1">Body</label>
                <textarea
                  rows={6}
                  value={emailDraft.body}
                  onChange={(e) => setEmailDraft({ ...emailDraft, body: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    `To: ${emailDraft.to}\nSubject: ${emailDraft.subject}\n\n${emailDraft.body}`
                  );
                  pushToast('success', 'Email draft copied to clipboard.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Draft
              </button>
              <a
                href={`mailto:${encodeURIComponent(emailDraft.to)}?subject=${encodeURIComponent(emailDraft.subject)}&body=${encodeURIComponent(emailDraft.body)}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-lg nx-btn-cyan"
              >
                Open in Mail App
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Midnight Aurora Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-[calc(100%-2rem)]">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] shadow-2xl text-sm"
            >
              <span
                className={
                  t.tone === 'error'
                    ? 'text-[#FF5C70]'
                    : t.tone === 'warning'
                      ? 'text-[#FFB547]'
                      : t.tone === 'success'
                        ? 'text-[#00D68F]'
                        : 'text-slate-800 dark:text-[#F4F7FF]'
                }
              >
                {t.text}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 dark:text-[#8EA6C5] hover:text-slate-700 dark:hover:text-[#F4F7FF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
