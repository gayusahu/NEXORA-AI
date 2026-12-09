import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  logoutUser,
  getUserProfile,
  createDefaultUserProfile,
  updateUserProfile,
  listMemories,
  createMemory,
  updateMemory,
  listReminders,
  createReminder,
  updateReminder,
  listTasks,
  createTask,
  updateTask,
  listActivities,
  createActivity,
  updateActivity,
  listVaultItems,
  createVaultItem,
  listDocuments,
  createDocumentRecord,
  updateDocumentRecord,
  listGoals,
  createGoal,
  updateGoal,
  listExpenses,
  createExpense,
  updateExpense,
  listWorkflows,
  createWorkflow,
  updateWorkflow,
  listReviews,
  saveReview,
  listAuditLogs,
  appendAuditLog,
  listChatMessages,
  appendChatMessage,
  deleteUserItem,
  isFirestoreOfflineError,
} from '../lib/firebase';
import {
  callAssistantChat,
  callOSAutomation,
  setMobileSessionToken,
  logoutMobileSessionApi,
  fetchMobileBundleApi,
  patchMobileProfileApi,
  createMobileItemApi,
  updateMobileItemApi,
  deleteMobileItemApi,
  clearMobileCollectionApi,
  type AutomationPermissionKey,
  type OSAutomationExecResponse,
  type DirectMobileAuthResponse,
} from '../lib/api';
import {
  generateSaltBase64,
  deriveVaultKey,
  createVaultVerifier,
  verifyVaultKey,
} from '../lib/crypto';
import { useVoiceEngine, type VoiceEngineApi } from '../hooks/useVoiceEngine';
import type {
  UserProfile,
  MemoryItem,
  ReminderItem,
  TaskItem,
  ActivityItem,
  VaultItem,
  DocumentItem,
  GoalItem,
  ExpenseItem,
  WorkflowItem,
  ReviewItem,
  AuditLogItem,
  ChatMessageItem,
  NavPageId,
  ProposedAIAction,
  WorkspaceId,
  AccentColor,
  AgentId,
  SnowfallSettings,
  SecurityPolicyState,
  SecurityPermissionsMap,
  AppNotificationItem,
  PlayZoneGameId,
  PlayZoneVoiceSignal,
  VoiceLauncherSignal,
} from '../types/persona';

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export interface EmailDraftPreview {
  to: string;
  subject: string;
  body: string;
}

export interface FocusTimerState {
  active: boolean;
  label: string;
  remainingSeconds: number;
  totalSeconds: number;
}

export interface AnticipationAlert {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  targetPage: NavPageId;
  severity: 'info' | 'warning';
}

export interface PendingActionItem {
  id: string;
  action: ProposedAIAction;
  status: 'pending' | 'executed' | 'dismissed';
  result?: string;
}

export interface VoiceCommandBanner {
  transcript: string;
  reply: string;
  timestamp: number;
}

export type AssistantStatus = 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing' | 'error';

const DEFAULT_SNOWFALL: SnowfallSettings = {
  enabled: true,
  speed: 'slow',
  intensity: 'subtle',
};

const DEFAULT_SECURITY_POLICY: SecurityPolicyState = {
  securityAllowed: true,
  automationAllowed: false,
  permissions: {
    microphone: true,
    voice_recognition: true,
    automation: false,
    manage_files: false,
    open_close_apps: false,
    launch_apps: false,
    system_settings: false,
    volume_brightness: false,
    wifi_bluetooth: false,
    system_operations: false,
  },
  appPasswordSalt: '',
  appPasswordVerifier: '',
  lockOnInactivity: false,
  updatedAt: '',
};

const VALID_NAV_PAGES: Set<NavPageId> = new Set([
  'assistant',
  'play-zone',
  'voice-launcher',
  'history',
  'calendar',
  'agents',
  'memory',
  'vault',
  'documents',
  'activity',
  'nightly-review',
  'reminders',
  'workspaces',
  'goals',
  'expenses',
  'study-tutor',
  'workflows',
  'guardian',
  'security',
  'voice-settings',
  'settings',
  'help',
]);

const NAV_SPOKEN_NAMES: Record<NavPageId, string> = {
  assistant: 'your Personal AI Assistant',
  'play-zone': 'NEXORA Play Zone',
  'voice-launcher': 'Universal Voice Control and App Launcher',
  history: 'Conversation History',
  calendar: 'your Calendar',
  agents: 'AI Agents',
  workspaces: 'Task Manager',
  memory: 'Notes and Memory',
  vault: 'Private Vault',
  documents: 'File Manager',
  reminders: 'your Reminders',
  activity: 'Daily Activity and Notifications',
  'nightly-review': 'Nightly Review',
  goals: 'Goals and Habits',
  expenses: 'Expense Tracker',
  'study-tutor': 'AI Study Tutor',
  workflows: 'OS Automation',
  guardian: 'System Monitoring',
  security: 'Security System',
  'voice-settings': 'Voice Settings',
  settings: 'Settings and Profile',
  help: 'Help and Support',
};

interface FastCommandMatch {
  kind:
    | 'navigate'
    | 'theme'
    | 'voice'
    | 'confirm_vault'
    | 'lock'
    | 'snowfall'
    | 'complete_task'
    | 'playzone'
    | 'voice_launcher'
    | 'stop_speaking'
    | 'intelligent_reply'
    | 'open_settings_smart'
    | 'explain_this';
  page?: NavPageId;
  theme?: 'dark' | 'light';
  voiceAction?: 'mute' | 'unmute' | 'enable_wake_word' | 'disable_wake_word';
  snowfallPatch?: Partial<SnowfallSettings>;
  taskQuery?: string;
  playZone?: {
    command: PlayZoneVoiceSignal['command'];
    gameId?: PlayZoneGameId;
    payload?: string;
  };
  launcherUtterance?: string;
  spokenReply: string;
}

function matchFastCommand(raw: string, onPlayZone = false): FastCommandMatch | null {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, '')
    .replace(/^(?:hey\s+)?(?:nexora|jarvis|persona)[,\s]+/i, '')
    .replace(/\s+/g, ' ');

  if (clean.split(' ').length > 10) return null;

  // --- Intelligent Natural Voice Behaviors ---
  if (
    /^(?:stop|stop\s+speaking|stop\s+talking|be\s+quiet|quiet|silence|ruko|chup|chup\s+ho\s+jao|bas|shant)$/.test(
      clean
    )
  ) {
    return {
      kind: 'stop_speaking',
      spokenReply: 'Stopped speaking.',
    };
  }

  if (
    /^(?:i\s+don'?t\s+know|i\s+dont\s+know|don'?t\s+know|dont\s+know|no\s+idea|not\s+sure|mujhe\s+nahi\s+pata|pata\s+nahi|nahi\s+pata|मुझे\s+नहीं\s+पता|पता\s+नहीं)$/.test(
      clean
    )
  ) {
    return {
      kind: 'intelligent_reply',
      spokenReply: "No problem! Tell me what you need help with. I'll guide you.",
    };
  }

  if (
    /^(?:help|help\s+me|please\s+help\s+me|can\s+you\s+help\s+me|i\s+need\s+help|meri\s+madad\s+karo|madad\s+karo|madad\s+chahiye|मेरी\s+मदद\s+करो|मदद\s+करो)$/.test(
      clean
    )
  ) {
    return {
      kind: 'intelligent_reply',
      spokenReply:
        'Of course! What kind of help do you need today? I can explain topics simply, open apps or settings, manage reminders and tasks, or play interactive games with you.',
    };
  }

  if (
    /^(?:open\s+(?:the\s+|my\s+)?(?:system\s+)?settings|settings\s+kholo|system\s+settings\s+kholo|सेटिंग्स\s+खोलो)$/.test(
      clean
    )
  ) {
    return {
      kind: 'open_settings_smart',
      spokenReply: 'Opening settings.',
    };
  }

  if (
    /^(?:explain\s+this|explain\s+that|explain|can\s+you\s+explain\s+this|please\s+explain\s+this|isko\s+samjhao|yeh\s+samjhao|samjhao|इसे\s+समझाओ|समझाओ)$/.test(
      clean
    )
  ) {
    return {
      kind: 'explain_this',
      spokenReply: '',
    };
  }

  // --- Play Zone Game Launches (English & Hindi/Hinglish) ---
  const gameLaunchMatchers: Array<{ test: RegExp; gameId: PlayZoneGameId; reply: string }> = [
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?chess(?:\s+game)?$|^chess\s+khel(?:o|te\s+hain|na\s+hai)$/,
      gameId: 'chess',
      reply: "Sure! Let's start a chess game.",
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:an?\s+)?(?:ai\s+)?quiz(?:\s+battle|\s+game)?$|^quiz\s+(?:shuru\s+karo|khelo)$/,
      gameId: 'quiz-battle',
      reply: 'Welcome to AI Quiz Battle. Are you ready?',
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?(?:tic[\s-]*tac[\s-]*toe|tik[\s-]*tok[\s-]*toe)(?:\s+game)?$/,
      gameId: 'tic-tac-toe',
      reply: "Sure! Let's play Tic Tac Toe.",
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?word\s+(?:puzzle|game)$/,
      gameId: 'word-puzzle',
      reply: "Starting Word Puzzle. Let's decode some words!",
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?sudoku(?:\s+game|\s+puzzle)?$|^sudoku\s+khelo$/,
      gameId: 'sudoku',
      reply: "Opening Sudoku. Let's test your logic!",
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?memory\s+(?:match|game|cards?)$/,
      gameId: 'memory-match',
      reply: 'Starting Memory Match. Find all matching pairs!',
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?riddle(?:\s+challenge|\s+game)?$|^(?:ask|tell)\s+(?:me\s+)?a\s+riddle$|^paheli\s+(?:pucho|khelo)$/,
      gameId: 'riddle-challenge',
      reply: 'Welcome to Riddle Challenge! Listen closely to the first riddle.',
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?(?:rock[\s,]+paper[\s,]+scissors|rps)$/,
      gameId: 'rock-paper-scissors',
      reply: 'Starting Rock Paper Scissors! Say rock, paper, or scissors.',
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:a\s+)?(?:number\s+guessing|guess\s+the\s+number|number\s+game)$/,
      gameId: 'number-guessing',
      reply: 'Starting Number Guessing! Try to guess my secret number.',
    },
    {
      test: /^(?:let'?s\s+play|play|start|open|launch)?\s*(?:20|twenty)\s+questions(?:\s+game)?$/,
      gameId: 'twenty-questions',
      reply: 'Starting 20 Questions! Ask yes or no questions to guess the secret.',
    },
  ];

  for (const gm of gameLaunchMatchers) {
    if (gm.test.test(clean)) {
      return {
        kind: 'playzone',
        page: 'play-zone',
        playZone: { command: 'launch', gameId: gm.gameId },
        spokenReply: gm.reply,
      };
    }
  }

  if (/^(?:let'?s\s+play\s+(?:a\s+)?game|play\s+games?|open\s+play\s*zone|play\s*zone|games?\s+khelo|game\s+zone)$/.test(clean)) {
    return {
      kind: 'navigate',
      page: 'play-zone',
      spokenReply: 'Opening NEXORA Play Zone. Choose a game or tell me what you want to play!',
    };
  }

  // --- In-Game Play Zone Voice Commands ---
  if (/^(?:next\s+question|agla\s+sawal|next\s+riddle|next\s+word|next\s+round)$/.test(clean)) {
    return {
      kind: 'playzone',
      page: 'play-zone',
      playZone: { command: 'next_question' },
      spokenReply: 'Moving to the next one.',
    };
  }
  if (/^(?:give\s+me\s+a\s+hint|hint|hint\s+please|need\s+a\s+hint|hint\s+do|ek\s+hint\s+do)$/.test(clean)) {
    return {
      kind: 'playzone',
      page: 'play-zone',
      playZone: { command: 'hint' },
      spokenReply: 'Checking the best hint for you.',
    };
  }
  if (/^(?:restart\s+game|restart\s+the\s+game|play\s+again|new\s+game|game\s+restart\s+karo|dobara\s+khelo)$/.test(clean)) {
    return {
      kind: 'playzone',
      page: 'play-zone',
      playZone: { command: 'restart' },
      spokenReply: 'Restarting the game.',
    };
  }
  if (/^(?:pause\s+game|pause\s+the\s+game|resume\s+game|game\s+pause\s+karo)$/.test(clean)) {
    return {
      kind: 'playzone',
      page: 'play-zone',
      playZone: { command: 'pause' },
      spokenReply: 'Updating game pause state.',
    };
  }
  if (/^(?:stop\s+game|stop\s+the\s+game|exit\s+game|quit\s+game|end\s+game|game\s+band\s+karo)$/.test(clean)) {
    return {
      kind: 'playzone',
      page: 'play-zone',
      playZone: { command: 'stop' },
      spokenReply: 'Stopping the game and returning to Play Zone.',
    };
  }

  // Direct spoken moves while inside Play Zone
  if (onPlayZone) {
    if (/^(?:rock|paper|scissors)$/.test(clean)) {
      return {
        kind: 'playzone',
        page: 'play-zone',
        playZone: { command: 'move', payload: clean },
        spokenReply: `You played ${clean}.`,
      };
    }
    const guessNumMatch = clean.match(/^(?:guess\s+)?(\d{1,3})$/);
    if (guessNumMatch) {
      return {
        kind: 'playzone',
        page: 'play-zone',
        playZone: { command: 'move', payload: guessNumMatch[1] },
        spokenReply: `Guessing ${guessNumMatch[1]}.`,
      };
    }
    if (/^(?:top\s+left|top\s+center|top\s+middle|top\s+right|middle\s+left|center|middle|middle\s+right|bottom\s+left|bottom\s+center|bottom\s+middle|bottom\s+right)$/.test(clean)) {
      return {
        kind: 'playzone',
        page: 'play-zone',
        playZone: { command: 'move', payload: clean },
        spokenReply: `Placing your mark at ${clean}.`,
      };
    }
  }

  // Assistant lock
  if (/^(lock|lock assistant|lock screen|lock app)$/.test(clean)) {
    return { kind: 'lock', spokenReply: 'Locking assistant.' };
  }

  // Snowfall quick control
  if (/^(turn off|disable|stop)\s+snow(fall)?$/.test(clean)) {
    return { kind: 'snowfall', snowfallPatch: { enabled: false }, spokenReply: 'Snowfall paused.' };
  }
  if (/^(turn on|enable|start)\s+snow(fall)?$/.test(clean)) {
    return { kind: 'snowfall', snowfallPatch: { enabled: true }, spokenReply: 'Snowfall enabled.' };
  }

  // Theme switches
  if (/^(switch|change|set|turn)?\s*(to\s*)?dark\s*(mode|theme)$/.test(clean) || clean === 'enable dark mode') {
    return { kind: 'theme', theme: 'dark', spokenReply: 'Switched to dark mode.' };
  }
  if (/^(switch|change|set|turn)?\s*(to\s*)?light\s*(mode|theme)$/.test(clean) || clean === 'enable light mode') {
    return { kind: 'theme', theme: 'light', spokenReply: 'Switched to light mode.' };
  }

  // Wake-word & mic controls
  if (/^(enable|turn on|start)\s+(wake\s*word|wake\s*detection|hands[\s-]*free)$/.test(clean)) {
    return {
      kind: 'voice',
      voiceAction: 'enable_wake_word',
      spokenReply: 'Wake-word listening is now enabled.',
    };
  }
  if (/^(disable|turn off|stop)\s+(wake\s*word|wake\s*detection|hands[\s-]*free)$/.test(clean)) {
    return {
      kind: 'voice',
      voiceAction: 'disable_wake_word',
      spokenReply: 'Wake-word listening disabled.',
    };
  }
  if (/^(mute|mute mic|mute microphone)$/.test(clean)) {
    return { kind: 'voice', voiceAction: 'mute', spokenReply: 'Microphone muted.' };
  }
  if (/^(unmute|unmute mic|unmute microphone)$/.test(clean)) {
    return { kind: 'voice', voiceAction: 'unmute', spokenReply: 'Microphone unmuted.' };
  }

  // Voice-based task completion ("complete task <title>")
  const completeMatch = clean.match(/^(?:complete|finish|mark done)\s+(?:my\s+)?(?:task\s+)?(.+)$/);
  if (completeMatch && completeMatch[1] && completeMatch[1].length >= 2) {
    return {
      kind: 'complete_task',
      taskQuery: completeMatch[1].trim(),
      spokenReply: `Marking "${completeMatch[1].trim()}" as complete.`,
    };
  }

  // Private Vault always requires explicit confirmation
  if (/^(open|show|go to|unlock)\s+(my\s+)?(private\s+)?vault$/.test(clean)) {
    return {
      kind: 'confirm_vault',
      spokenReply: 'Opening your Private Vault requires confirmation. Please approve to continue.',
    };
  }

  const homeMatch = /^(go\s+home|back\s+home|home|back\s+to\s+assistant|main\s+screen)$/;
  if (homeMatch.test(clean)) {
    return { kind: 'navigate', page: 'assistant', spokenReply: 'Returning to your assistant.' };
  }

  const navPrefix = /^(open|show|go to|view|launch|take me to|navigate to|display|switch to)\s+(my\s+|the\s+)?(.+)$/;
  const m = clean.match(navPrefix);
  if (!m) return null;
  const target = m[3].trim();

  const routes: Array<{ test: RegExp; page: NavPageId }> = [
    { test: /^(history|conversation history|chat history|past conversations?)$/, page: 'history' },
    { test: /^(calendar|schedule|my schedule|events)$/, page: 'calendar' },
    { test: /^(reminders?|alerts?|notifications?)$/, page: 'activity' },
    { test: /^(activity|daily activity|activity log|daily tasks?)$/, page: 'activity' },
    { test: /^(tasks?|task manager|to[\s-]*do|todos?|workspaces?|my tasks)$/, page: 'workspaces' },
    { test: /^(notes?|memory|personal memory|second brain)$/, page: 'memory' },
    { test: /^(files?|file manager|documents?|docs?)$/, page: 'documents' },
    { test: /^(voice settings?|audio settings?|microphone settings?)$/, page: 'voice-settings' },
    { test: /^(settings?|profile|account|preferences)$/, page: 'settings' },
    { test: /^(ai agents?|agents?|agent center)$/, page: 'agents' },
    { test: /^(security|security system|security center|privacy|permissions?)$/, page: 'security' },
    { test: /^(system monitoring|system monitor|system guardian|system health|monitoring|guardian)$/, page: 'guardian' },
    { test: /^(automation|os automation|workflows?|skills?)$/, page: 'workflows' },
    { test: /^(nightly review|daily review|review)$/, page: 'nightly-review' },
    { test: /^(goals?|habits?|goals and habits)$/, page: 'goals' },
    { test: /^(study tutor|ai study tutor|study|tutor)$/, page: 'study-tutor' },
    { test: /^(expenses?|expense tracker|personal expenses?|spending|income)$/, page: 'expenses' },
    { test: /^(play\s*zone|games?|game\s*zone|gaming|playzone)$/, page: 'play-zone' },
    { test: /^(voice\s*launcher|app\s*launcher|universal\s*voice\s*control|launcher|apps)$/, page: 'voice-launcher' },
    { test: /^(help|support|help and support|guide|commands)$/, page: 'help' },
    { test: /^(assistant|home|main dashboard|dashboard)$/, page: 'assistant' },
  ];

  for (const r of routes) {
    if (r.test.test(target)) {
      return {
        kind: 'navigate',
        page: r.page,
        spokenReply: `Opening ${NAV_SPOKEN_NAMES[r.page]}.`,
      };
    }
  }

  return null;
}

function isUniversalVoiceLauncherUtterance(raw: string): boolean {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/^(?:hey\s+)?(?:nexora|jarvis|persona)[,\s]+/i, '');
  if (clean.length < 3 || clean.length > 160) return false;

  const mentionsDesktopTarget =
    /\b(chrome|google chrome|vs\s*code|vscode|visual studio code|edge|firefox|notepad|calculator|paint|word|excel|powerpoint|spotify|vlc|discord|whatsapp|zoom|teams|postman|windows\s+settings|control\s+panel|task\s+manager|file\s+explorer|bluetooth\s+settings?|wi-?fi\s+settings?|display\s+settings?|sound\s+settings?|personalization\s+settings?|recent\s+project)\b/i.test(
      clean
    ) || /(क्रोम|वीएस कोड|नोटपैड|कैलकुलेटर|स्पॉटिफाई|व्हाट्सएप)/.test(clean);

  const mentionsVolumeBrightness =
    /\b(volume|brightness|awaz|awaaz|आवाज|वॉल्यूम|ब्राइटनेस)\b/i.test(clean) &&
    /\b(up|down|increase|decrease|mute|unmute|raise|lower|badha|badhao|kam|ghata|set|\d{1,3})\b/i.test(clean);

  const mentionsActionVerb =
    /\b(open|start|launch|close|quit|switch to|kholo|khol|chalu|band karo|open karke do|search file|find file|file dhundo)\b/i.test(
      clean
    );

  return (mentionsDesktopTarget && mentionsActionVerb) || mentionsVolumeBrightness;
}

export interface MobileAuthUser {
  uid: string;
  displayName: string;
  phoneMasked: string;
}

interface PersonaContextValue {
  authReady: boolean;
  user: User | null;
  mobileUser: MobileAuthUser | null;
  activeUid: string | null;
  isAuthenticated: boolean;
  profile: UserProfile | null;
  loadingData: boolean;
  activePage: NavPageId;
  setActivePage: (page: NavPageId) => void;
  // Data stores
  memories: MemoryItem[];
  reminders: ReminderItem[];
  tasks: TaskItem[];
  activities: ActivityItem[];
  vaultItems: VaultItem[];
  documents: DocumentItem[];
  goals: GoalItem[];
  expenses: ExpenseItem[];
  workflows: WorkflowItem[];
  reviews: ReviewItem[];
  auditLogs: AuditLogItem[];
  chatMessages: ChatMessageItem[];
  // Vault session key (in-memory only, auto-locks)
  vaultKey: CryptoKey | null;
  setVaultKey: (key: CryptoKey | null) => void;
  lockVault: () => void;
  // Auth & Profile
  handleSignIn: () => Promise<void>;
  completeMobileAuthSession: (result: DirectMobileAuthResponse) => Promise<void>;
  handleSignOut: () => Promise<void>;
  saveProfilePatch: (patch: Partial<Omit<UserProfile, 'ownerId' | 'email' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  refreshAllData: () => Promise<void>;
  // Snowfall settings
  snowfall: SnowfallSettings;
  updateSnowfall: (patch: Partial<SnowfallSettings>) => void;
  // Security Policy, Permissions & App Password Lock
  securityPolicy: SecurityPolicyState;
  setMasterSecurityAllowed: (allowed: boolean) => Promise<void>;
  setMasterAutomationAllowed: (allowed: boolean) => Promise<void>;
  setSecurityPermission: (key: keyof SecurityPermissionsMap, allowed: boolean) => Promise<void>;
  revokeAllPermissions: () => Promise<void>;
  stopAutomationImmediately: () => Promise<void>;
  setAppLockPassword: (newPassword: string, currentPassword?: string) => Promise<boolean>;
  verifyAppLockPassword: (password: string) => Promise<boolean>;
  clearAppLockPassword: (currentPassword: string) => Promise<boolean>;
  isAssistantLocked: boolean;
  lockAssistant: () => void;
  unlockAssistant: (password: string) => Promise<boolean>;
  // Real-time Notification Center
  notifications: AppNotificationItem[];
  unreadNotificationsCount: number;
  pushNotification: (item: Omit<AppNotificationItem, 'id' | 'createdAt' | 'read'>) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  browserNotificationPermission: NotificationPermission | 'unsupported';
  requestBrowserNotifications: () => Promise<void>;
  // OS Automation Execution
  runOSAutomation: (
    operation:
      | 'create_folder'
      | 'list_workspace'
      | 'open_folder'
      | 'launch_app'
      | 'close_app'
      | 'adjust_volume'
      | 'adjust_brightness'
      | 'toggle_wifi'
      | 'toggle_bluetooth',
    params: Record<string, unknown>
  ) => Promise<OSAutomationExecResponse>;
  // CRUD wrappers
  addMemory: (data: Omit<MemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editMemory: (id: string, patch: Partial<Pick<MemoryItem, 'title' | 'content' | 'category' | 'source' | 'pinned'>>) => Promise<void>;
  removeMemory: (id: string) => Promise<void>;
  addReminder: (data: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editReminder: (id: string, patch: Partial<Pick<ReminderItem, 'title' | 'notes' | 'dueAt' | 'recurrence' | 'priority' | 'status' | 'category'>>) => Promise<void>;
  removeReminder: (id: string) => Promise<void>;
  addTask: (data: Omit<TaskItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editTask: (id: string, patch: Partial<Pick<TaskItem, 'title' | 'workspace' | 'priority' | 'status' | 'dueDate'>>) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  addActivity: (data: Omit<ActivityItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editActivity: (id: string, patch: Partial<Pick<ActivityItem, 'title' | 'category' | 'durationMinutes' | 'notes' | 'activityDate' | 'source'>>) => Promise<void>;
  removeActivity: (id: string) => Promise<void>;
  addVaultItem: (data: Omit<VaultItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeVaultItem: (id: string) => Promise<void>;
  addDocument: (data: Omit<DocumentItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  editDocument: (id: string, patch: Partial<Pick<DocumentItem, 'name' | 'folder' | 'summary' | 'tags'>>) => Promise<void>;
  removeDocument: (id: string) => Promise<void>;
  addGoal: (data: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editGoal: (id: string, patch: Partial<Pick<GoalItem, 'title' | 'horizon' | 'targetValue' | 'currentValue' | 'unit' | 'streak' | 'lastCheckedDate' | 'status'>>) => Promise<void>;
  removeGoal: (id: string) => Promise<void>;
  addExpense: (data: Omit<ExpenseItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editExpense: (id: string, patch: Partial<Pick<ExpenseItem, 'title' | 'amount' | 'category' | 'expenseDate' | 'notes'>>) => Promise<void>;
  removeExpense: (id: string) => Promise<void>;
  addWorkflow: (data: Omit<WorkflowItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  editWorkflow: (id: string, patch: Partial<Pick<WorkflowItem, 'name' | 'kind' | 'triggerType' | 'triggerValue' | 'actions' | 'enabled' | 'requireConfirmation' | 'lastRunAt' | 'runCount'>>) => Promise<void>;
  removeWorkflow: (id: string) => Promise<void>;
  runWorkflow: (wf: WorkflowItem) => Promise<string>;
  upsertReview: (data: Omit<ReviewItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  addChatMessage: (data: Omit<ChatMessageItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  removeChatMessage: (id: string) => Promise<void>;
  removeChatMessagesBatch: (ids: string[]) => Promise<void>;
  clearChatHistory: () => Promise<void>;
  continuedContextLabel: string | null;
  continueConversationFromMessages: (messages: ChatMessageItem[], label: string) => void;
  clearContinuedContext: () => void;
  recordAudit: (data: Omit<AuditLogItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  // Global Voice & Assistant Command System
  voice: VoiceEngineApi;
  speakerEnabled: boolean;
  toggleSpeaker: () => void;
  assistantStatus: AssistantStatus;
  assistantError: string | null;
  clearAssistantError: () => void;
  isThinking: boolean;
  isExecuting: boolean;
  selectedAgent: AgentId;
  setSelectedAgent: (agent: AgentId) => void;
  pendingActions: PendingActionItem[];
  lastVoiceBanner: VoiceCommandBanner | null;
  dismissVoiceBanner: () => void;
  toggleWakeWordMode: () => Promise<void>;
  sendCommand: (text: string, fromVoice?: boolean) => Promise<void>;
  approvePendingAction: (id: string) => Promise<void>;
  dismissPendingAction: (id: string) => void;
  // AI Orchestration & Focus Timer
  executeAIAction: (action: ProposedAIAction) => Promise<string>;
  buildUserAIContext: () => string;
  anticipationAlerts: AnticipationAlert[];
  focusTimer: FocusTimerState;
  startFocusTimer: (minutes: number, label?: string) => void;
  stopFocusTimer: () => void;
  emailDraft: EmailDraftPreview | null;
  setEmailDraft: (draft: EmailDraftPreview | null) => void;
  toasts: ToastMessage[];
  pushToast: (tone: ToastMessage['tone'], text: string) => void;
  dismissToast: (id: string) => void;
  // NEXORA Play Zone Voice Signal Bridge
  playZoneSignal: PlayZoneVoiceSignal | null;
  dispatchPlayZoneSignal: (signal: Omit<PlayZoneVoiceSignal, 'id' | 'timestamp'>) => void;
  clearPlayZoneSignal: () => void;
  // Universal Voice Control & App Launcher Signal Bridge
  voiceLauncherSignal: VoiceLauncherSignal | null;
  dispatchVoiceLauncherSignal: (utterance: string) => void;
  clearVoiceLauncherSignal: () => void;
}

const PersonaContext = createContext<PersonaContextValue | null>(null);

const ACCENT_HEX: Record<AccentColor, string> = {
  cobalt: '#2563eb',
  emerald: '#059669',
  amber: '#d97706',
  slate: '#475569',
  indigo: '#4f46e5',
};

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function toCompatTimestamp(iso?: unknown) {
  if (typeof iso !== 'string' || !iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return {
    toDate: () => date,
    toMillis: () => date.getTime(),
    seconds: Math.floor(date.getTime() / 1000),
    nanoseconds: 0,
  };
}

function hydrateMobileList<T>(rawList: unknown): T[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    return {
      ...rec,
      ...(rec.createdAtIso ? { createdAt: toCompatTimestamp(rec.createdAtIso) } : {}),
      ...(rec.updatedAtIso ? { updatedAt: toCompatTimestamp(rec.updatedAtIso) } : {}),
    } as T;
  });
}

export function PersonaProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mobileUser, setMobileUser] = useState<MobileAuthUser | null>(null);
  const mobileUserRef = useRef<MobileAuthUser | null>(null);
  mobileUserRef.current = mobileUser;
  const [firestoreFallbackActive, setFirestoreFallbackActive] = useState(false);
  const useServerWorkspace = Boolean(mobileUser) || firestoreFallbackActive;
  const activeUid = mobileUser?.uid || user?.uid || null;
  const isAuthenticated = Boolean(mobileUser || user);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [activePage, setActivePage] = useState<NavPageId>('assistant');

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);

  const [vaultKey, setVaultKeyState] = useState<CryptoKey | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraftPreview | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<AgentId>('personal');
  const [isThinking, setIsThinking] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [pendingActions, setPendingActions] = useState<PendingActionItem[]>([]);
  const [lastVoiceBanner, setLastVoiceBanner] = useState<VoiceCommandBanner | null>(null);
  const [continuedHistory, setContinuedHistory] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [continuedContextLabel, setContinuedContextLabel] = useState<string | null>(null);

  const [snowfall, setSnowfall] = useState<SnowfallSettings>(DEFAULT_SNOWFALL);
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicyState>(DEFAULT_SECURITY_POLICY);
  const [isAssistantLocked, setIsAssistantLocked] = useState(false);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const [focusTimer, setFocusTimer] = useState<FocusTimerState>({
    active: false,
    label: 'Focus Session',
    remainingSeconds: 0,
    totalSeconds: 0,
  });
  const [playZoneSignal, setPlayZoneSignal] = useState<PlayZoneVoiceSignal | null>(null);

  const dispatchPlayZoneSignal = useCallback(
    (signal: Omit<PlayZoneVoiceSignal, 'id' | 'timestamp'>) => {
      setPlayZoneSignal({
        ...signal,
        id: `pzs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      });
    },
    []
  );

  const clearPlayZoneSignal = useCallback(() => {
    setPlayZoneSignal(null);
  }, []);

  const [voiceLauncherSignal, setVoiceLauncherSignal] = useState<VoiceLauncherSignal | null>(null);

  const dispatchVoiceLauncherSignal = useCallback((utterance: string) => {
    setVoiceLauncherSignal({
      id: `vls_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      utterance,
      timestamp: Date.now(),
    });
  }, []);

  const clearVoiceLauncherSignal = useCallback(() => {
    setVoiceLauncherSignal(null);
  }, []);

  const autoLockRef = useRef<number | null>(null);
  const voiceBannerTimerRef = useRef<number | null>(null);
  const notifiedReminderIdsRef = useRef<Set<string>>(new Set());
  const sendCommandRef = useRef<(text: string, fromVoice?: boolean) => Promise<void>>(async () => {});

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushNotification = useCallback(
    (item: Omit<AppNotificationItem, 'id' | 'createdAt' | 'read'>) => {
      const next: AppNotificationItem = {
        ...item,
        id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        read: false,
      };
      setNotifications((prev) => [next, ...prev].slice(0, 30));

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(item.title, { body: item.detail });
        } catch {
          // ignore browser notification restrictions
        }
      }
    },
    []
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const requestBrowserNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      pushToast('warning', 'Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotificationPermission(perm);
    if (perm === 'granted') {
      pushToast('success', 'Browser deadline & reminder notifications enabled.');
    } else {
      pushToast('warning', 'Browser notifications were not granted. In-app alerts remain active.');
    }
  }, [pushToast]);

  const showVoiceBanner = useCallback((transcript: string, reply: string) => {
    setLastVoiceBanner({ transcript, reply, timestamp: Date.now() });
    if (voiceBannerTimerRef.current !== null) {
      window.clearTimeout(voiceBannerTimerRef.current);
    }
    voiceBannerTimerRef.current = window.setTimeout(() => {
      setLastVoiceBanner(null);
    }, 7500);
  }, []);

  const dismissVoiceBanner = useCallback(() => {
    setLastVoiceBanner(null);
    if (voiceBannerTimerRef.current !== null) {
      window.clearTimeout(voiceBannerTimerRef.current);
      voiceBannerTimerRef.current = null;
    }
  }, []);

  const lockVault = useCallback(() => {
    setVaultKeyState(null);
    if (autoLockRef.current !== null) {
      window.clearTimeout(autoLockRef.current);
      autoLockRef.current = null;
    }
  }, []);

  const setVaultKey = useCallback(
    (key: CryptoKey | null) => {
      setVaultKeyState(key);
      if (autoLockRef.current !== null) {
        window.clearTimeout(autoLockRef.current);
        autoLockRef.current = null;
      }
      if (key) {
        const mins = Math.max(1, profile?.vaultAutoLockMinutes || 15);
        autoLockRef.current = window.setTimeout(() => {
          setVaultKeyState(null);
          pushToast('info', 'Private Vault automatically locked after inactivity.');
        }, mins * 60_000);
      }
    },
    [profile?.vaultAutoLockMinutes, pushToast]
  );

  // Persist user-scoped snowfall & security policy in localStorage
  const persistSnowfall = useCallback(
    (next: SnowfallSettings) => {
      setSnowfall(next);
      if (activeUid) {
        localStorage.setItem(`persona_snowfall_${activeUid}`, JSON.stringify(next));
      }
    },
    [activeUid]
  );

  const updateSnowfall = useCallback(
    (patch: Partial<SnowfallSettings>) => {
      setSnowfall((prev) => {
        const next = { ...prev, ...patch };
        if (activeUid) {
          localStorage.setItem(`persona_snowfall_${activeUid}`, JSON.stringify(next));
        }
        return next;
      });
    },
    [activeUid]
  );

  const persistSecurityPolicy = useCallback(
    (next: SecurityPolicyState) => {
      setSecurityPolicy(next);
      if (activeUid) {
        localStorage.setItem(`persona_security_${activeUid}`, JSON.stringify(next));
      }
    },
    [activeUid]
  );

  // Apply appearance & accessibility preferences to <html>
  useEffect(() => {
    const root = document.documentElement;
    const isDark = (profile?.theme ?? 'dark') === 'dark';
    root.classList.toggle('dark', isDark);
    root.classList.toggle('high-contrast', Boolean(profile?.highContrast));
    root.classList.toggle('reduced-motion', Boolean(profile?.reducedMotion));
    const scale = profile?.fontSize ?? 'base';
    root.style.fontSize = scale === 'lg' ? '17.5px' : scale === 'sm' ? '14.5px' : '16px';
    root.style.setProperty('--persona-accent', ACCENT_HEX[profile?.accentColor ?? 'cobalt']);
  }, [profile?.theme, profile?.highContrast, profile?.reducedMotion, profile?.fontSize, profile?.accentColor]);

  // Real-time reminder & deadline notification monitor (checks every 30s)
  useEffect(() => {
    if (!activeUid) return;
    const checkDueReminders = () => {
      const now = Date.now();
      for (const rem of reminders) {
        if (rem.status !== 'pending') continue;
        if (notifiedReminderIdsRef.current.has(rem.id)) continue;
        const dueMs = Date.parse(rem.dueAt);
        if (Number.isNaN(dueMs)) continue;
        const diffMs = dueMs - now;
        if (diffMs <= 15 * 60_000 && diffMs >= -24 * 3600_000) {
          notifiedReminderIdsRef.current.add(rem.id);
          pushNotification({
            title: diffMs <= 0 ? `Reminder Due: ${rem.title}` : `Upcoming Reminder: ${rem.title}`,
            detail: `Scheduled for ${rem.dueAt.replace('T', ' ')}${rem.notes ? ` · ${rem.notes}` : ''}`,
            kind: 'reminder',
            targetPage: 'activity',
          });
        }
      }
    };
    checkDueReminders();
    const timer = window.setInterval(checkDueReminders, 30_000);
    return () => window.clearInterval(timer);
  }, [activeUid, pushNotification, reminders]);

  // Focus timer countdown
  useEffect(() => {
    if (!focusTimer.active) return;
    const interval = window.setInterval(() => {
      setFocusTimer((prev) => {
        if (!prev.active) return prev;
        if (prev.remainingSeconds <= 1) {
          pushToast('success', `${prev.label} completed!`);
          pushNotification({
            title: `${prev.label} completed`,
            detail: 'Your focus session finished.',
            kind: 'system',
            targetPage: 'activity',
          });
          return { active: false, label: prev.label, remainingSeconds: 0, totalSeconds: prev.totalSeconds };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [focusTimer.active, pushNotification, pushToast]);

  const startFocusTimer = useCallback(
    (minutes: number, label = 'Focus Session') => {
      const secs = Math.max(60, Math.min(180 * 60, Math.round(minutes * 60)));
      setFocusTimer({ active: true, label, remainingSeconds: secs, totalSeconds: secs });
      pushToast('info', `Started ${minutes}-minute ${label}.`);
    },
    [pushToast]
  );

  const stopFocusTimer = useCallback(() => {
    setFocusTimer((prev) => ({ ...prev, active: false, remainingSeconds: 0 }));
  }, []);

  const hydrateUserData = useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [mems, rems, tsks, acts, vlt, docs, gls, exps, wfs, revs, auds, msgs] = await Promise.all([
        listMemories(uid),
        listReminders(uid),
        listTasks(uid),
        listActivities(uid),
        listVaultItems(uid),
        listDocuments(uid),
        listGoals(uid),
        listExpenses(uid),
        listWorkflows(uid),
        listReviews(uid),
        listAuditLogs(uid),
        listChatMessages(uid),
      ]);
      setMemories(mems);
      setReminders(rems);
      setTasks(tsks);
      setActivities(acts);
      setVaultItems(vlt);
      setDocuments(docs);
      setGoals(gls);
      setExpenses(exps);
      setWorkflows(wfs);
      setReviews(revs);
      setAuditLogs(auds);
      setChatMessages(msgs);
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        throw err;
      }
      console.error('Failed loading user workspace data:', err);
      pushToast('error', 'Could not load part of your workspace. Please retry.');
    } finally {
      setLoadingData(false);
    }
  }, [pushToast]);

  const hydrateMobileWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const bundle = await fetchMobileBundleApi();
      setProfile(bundle.profile as UserProfile);
      setMemories(hydrateMobileList<MemoryItem>(bundle.collections.memories));
      setReminders(hydrateMobileList<ReminderItem>(bundle.collections.reminders));
      setTasks(hydrateMobileList<TaskItem>(bundle.collections.tasks));
      setActivities(hydrateMobileList<ActivityItem>(bundle.collections.activities));
      setVaultItems(hydrateMobileList<VaultItem>(bundle.collections.vault));
      setDocuments(hydrateMobileList<DocumentItem>(bundle.collections.documents));
      setGoals(hydrateMobileList<GoalItem>(bundle.collections.goals));
      setExpenses(hydrateMobileList<ExpenseItem>(bundle.collections.expenses));
      setWorkflows(hydrateMobileList<WorkflowItem>(bundle.collections.workflows));
      setReviews(hydrateMobileList<ReviewItem>(bundle.collections.reviews));
      setAuditLogs(hydrateMobileList<AuditLogItem>(bundle.collections.auditLogs));
      setChatMessages(hydrateMobileList<ChatMessageItem>(bundle.collections.chatMessages));
    } catch (err) {
      console.error('Failed loading mobile workspace data:', err);
      pushToast('error', 'Could not load part of your workspace. Please retry.');
    } finally {
      setLoadingData(false);
    }
  }, [pushToast]);

  const recordAudit = useCallback(
    async (data: Omit<AuditLogItem, 'id' | 'ownerId' | 'createdAt'>) => {
      if (useServerWorkspace) {
        const res = await createMobileItemApi<AuditLogItem>('auditLogs', data as Record<string, unknown>);
        setAuditLogs(hydrateMobileList<AuditLogItem>(res.items));
        return;
      }
      if (!user) return;
      await appendAuditLog(user.uid, data);
      const updated = await listAuditLogs(user.uid);
      setAuditLogs(updated);
    },
    [useServerWorkspace, user]
  );

  // Global Voice Engine mounted at app root
  const voice = useVoiceEngine({
    assistantName: profile?.assistantName || 'NEXORA',
    wakeWord: profile?.wakeWord || 'Hey Nexora',
    language: profile?.preferredLanguage || 'English',
    voiceSpeed: profile?.voiceSpeed || 1,
    voiceVolume: profile?.voiceVolume ?? 0.9,
    onCommandCaptured: (cmd) => {
      if (isAssistantLocked) return;
      if (!securityPolicy.securityAllowed || !securityPolicy.permissions.voice_recognition) {
        setAssistantError('Voice recognition is blocked in Security System. Select ALLOW to re-enable.');
        pushNotification({
          title: 'Voice Recognition Blocked',
          detail: 'Voice input was ignored because voice recognition permission is set to DON’T ALLOW.',
          kind: 'security',
          targetPage: 'security',
        });
        return;
      }
      void sendCommandRef.current(cmd, true);
    },
    onAuditEvent: (eventType, summary) => {
      if (activeUid) {
        void recordAudit({
          eventType,
          category: 'permission',
          severity: 'info',
          summary,
        });
      }
    },
  });

  const speakIfAllowed = useCallback(
    (text: string) => {
      if (!speakerEnabled) return;
      voice.speak(text);
    },
    [speakerEnabled, voice]
  );

  const toggleSpeaker = useCallback(() => {
    setSpeakerEnabled((prev) => {
      const next = !prev;
      if (!next) voice.stopSpeaking();
      return next;
    });
  }, [voice]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setFirestoreFallbackActive(false);
        // Keep active Mobile OTP session intact if user signed in with Smart Signup / Quick Login
        if (mobileUserRef.current) {
          setAuthReady(true);
          return;
        }
        setProfile(null);
        setMemories([]);
        setReminders([]);
        setTasks([]);
        setActivities([]);
        setVaultItems([]);
        setDocuments([]);
        setGoals([]);
        setExpenses([]);
        setWorkflows([]);
        setReviews([]);
        setAuditLogs([]);
        setChatMessages([]);
        setPendingActions([]);
        setLastVoiceBanner(null);
        setNotifications([]);
        setIsAssistantLocked(false);
        setSnowfall(DEFAULT_SNOWFALL);
        setSecurityPolicy(DEFAULT_SECURITY_POLICY);
        lockVault();
        setAuthReady(true);
        return;
      }

      // Firebase sign-in supersedes any mobile session
      setMobileSessionToken(null);
      setMobileUser(null);
      setFirestoreFallbackActive(false);

      try {
        // Restore per-user snowfall and security policy
        setSnowfall(loadStoredJson<SnowfallSettings>(`persona_snowfall_${firebaseUser.uid}`, DEFAULT_SNOWFALL));
        const loadedSec = loadStoredJson<SecurityPolicyState>(
          `persona_security_${firebaseUser.uid}`,
          DEFAULT_SECURITY_POLICY
        );
        setSecurityPolicy({
          ...DEFAULT_SECURITY_POLICY,
          ...loadedSec,
          permissions: {
            ...DEFAULT_SECURITY_POLICY.permissions,
            ...(loadedSec.permissions || {}),
          },
        });

        let userProfile = await getUserProfile(firebaseUser.uid);
        if (!userProfile) {
          userProfile = await createDefaultUserProfile(firebaseUser);
          await appendAuditLog(firebaseUser.uid, {
            eventType: 'account_initialized',
            category: 'auth',
            severity: 'info',
            summary: 'New NEXORA AI user profile created with isolated UID storage.',
          });
        } else {
          await appendAuditLog(firebaseUser.uid, {
            eventType: 'session_started',
            category: 'auth',
            severity: 'info',
            summary: `Authenticated session started for ${firebaseUser.email || firebaseUser.uid}.`,
          });
        }
        setProfile(userProfile);
        setActivePage('assistant');
        await hydrateUserData(firebaseUser.uid);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          try {
            setFirestoreFallbackActive(true);
            setActivePage('assistant');
            await hydrateMobileWorkspace();
            pushToast('info', 'Connected via NEXORA server sync while Firestore is unreachable on this network.');
            return;
          } catch (fallbackErr) {
            console.error('Server workspace fallback failed:', fallbackErr);
          }
        }
        console.error('Auth bootstrap error:', err);
        pushToast('error', 'Unable to initialize your profile. Please sign in again.');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [hydrateMobileWorkspace, hydrateUserData, lockVault, pushToast]);

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        pushToast('error', `Sign-in failed: ${msg}`);
      }
    }
  }, [pushToast]);

  const completeMobileAuthSession = useCallback(
    async (result: DirectMobileAuthResponse) => {
      setMobileSessionToken(result.token);
      const mobUser: MobileAuthUser = {
        uid: result.profile.ownerId,
        displayName: result.profile.displayName,
        phoneMasked: result.profile.phoneMasked || result.profile.email,
      };
      setMobileUser(mobUser);
      setProfile(result.profile);
      setSnowfall(loadStoredJson<SnowfallSettings>(`persona_snowfall_${mobUser.uid}`, DEFAULT_SNOWFALL));
      const loadedSec = loadStoredJson<SecurityPolicyState>(
        `persona_security_${mobUser.uid}`,
        DEFAULT_SECURITY_POLICY
      );
      setSecurityPolicy({
        ...DEFAULT_SECURITY_POLICY,
        ...loadedSec,
        permissions: {
          ...DEFAULT_SECURITY_POLICY.permissions,
          ...(loadedSec.permissions || {}),
        },
      });
      setActivePage('assistant');
      setAuthReady(true);
      await hydrateMobileWorkspace();
      pushToast(
        'success',
        result.isNewUser
          ? `Welcome to NEXORA AI, ${result.profile.displayName}! Your profile is ready.`
          : `Welcome back, ${result.profile.displayName}!`
      );
    },
    [hydrateMobileWorkspace, pushToast]
  );

  const handleSignOut = useCallback(async () => {
    voice.stopListening();
    voice.stopSpeaking();
    if (mobileUser) {
      try {
        await logoutMobileSessionApi();
      } catch {
        // ignore network errors during logout
      }
      setMobileSessionToken(null);
      setMobileUser(null);
      setProfile(null);
      setMemories([]);
      setReminders([]);
      setTasks([]);
      setActivities([]);
      setVaultItems([]);
      setDocuments([]);
      setGoals([]);
      setExpenses([]);
      setWorkflows([]);
      setReviews([]);
      setAuditLogs([]);
      setChatMessages([]);
      setPendingActions([]);
      setLastVoiceBanner(null);
      setNotifications([]);
      setIsAssistantLocked(false);
      setSnowfall(DEFAULT_SNOWFALL);
      setSecurityPolicy(DEFAULT_SECURITY_POLICY);
      lockVault();
      setActivePage('assistant');
      pushToast('info', 'Signed out securely.');
      return;
    }
    if (user && !firestoreFallbackActive) {
      try {
        await appendAuditLog(user.uid, {
          eventType: 'session_ended',
          category: 'auth',
          severity: 'info',
          summary: 'User signed out and cleared local session keys.',
        });
      } catch {
        // ignore if already revoking
      }
    }
    setFirestoreFallbackActive(false);
    lockVault();
    setIsAssistantLocked(false);
    await logoutUser();
    setActivePage('assistant');
    pushToast('info', 'Signed out securely.');
  }, [firestoreFallbackActive, lockVault, mobileUser, pushToast, user, voice]);

  const refreshAllData = useCallback(async () => {
    if (useServerWorkspace) {
      await hydrateMobileWorkspace();
      return;
    }
    if (!user) return;
    await hydrateUserData(user.uid);
  }, [hydrateMobileWorkspace, hydrateUserData, useServerWorkspace, user]);

  const saveProfilePatch = useCallback(
    async (patch: Partial<Omit<UserProfile, 'ownerId' | 'email' | 'createdAt' | 'updatedAt'>>) => {
      if (useServerWorkspace) {
        const res = await patchMobileProfileApi(patch as Record<string, unknown>);
        setProfile(res.profile);
        return;
      }
      if (!user) return;
      await updateUserProfile(user.uid, patch);
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    [useServerWorkspace, user]
  );

  // --- Security Policy, Permission Controls & App Lock ---
  const setMasterSecurityAllowed = useCallback(
    async (allowed: boolean) => {
      const next: SecurityPolicyState = {
        ...securityPolicy,
        securityAllowed: allowed,
        automationAllowed: allowed ? securityPolicy.automationAllowed : false,
        permissions: allowed
          ? securityPolicy.permissions
          : {
              microphone: false,
              voice_recognition: false,
              automation: false,
              manage_files: false,
              open_close_apps: false,
              launch_apps: false,
              system_settings: false,
              volume_brightness: false,
              wifi_bluetooth: false,
              system_operations: false,
            },
        updatedAt: new Date().toISOString(),
      };
      persistSecurityPolicy(next);
      if (!allowed) {
        voice.stopListening();
        voice.setMicMuted(true);
      }
      await recordAudit({
        eventType: allowed ? 'security_master_allowed' : 'security_master_denied',
        category: 'permission',
        severity: allowed ? 'info' : 'warning',
        summary: allowed
          ? 'User set Security System control to ALLOW.'
          : 'User set Security System control to DON’T ALLOW — revoked active microphone and automation permissions.',
      });
      pushToast(allowed ? 'success' : 'warning', allowed ? 'Security permissions set to ALLOW.' : 'All assistant permissions set to DON’T ALLOW.');
    },
    [persistSecurityPolicy, pushToast, recordAudit, securityPolicy, voice]
  );

  const setMasterAutomationAllowed = useCallback(
    async (allowed: boolean) => {
      const next: SecurityPolicyState = {
        ...securityPolicy,
        securityAllowed: allowed ? true : securityPolicy.securityAllowed,
        automationAllowed: allowed,
        permissions: {
          ...securityPolicy.permissions,
          automation: allowed,
          ...(allowed
            ? { manage_files: true, system_operations: true }
            : {
                manage_files: false,
                open_close_apps: false,
                launch_apps: false,
                system_settings: false,
                volume_brightness: false,
                wifi_bluetooth: false,
                system_operations: false,
              }),
        },
        updatedAt: new Date().toISOString(),
      };
      persistSecurityPolicy(next);
      await recordAudit({
        eventType: allowed ? 'automation_allowed' : 'automation_denied',
        category: 'permission',
        severity: allowed ? 'info' : 'warning',
        summary: allowed
          ? 'User authorized OS Automation (ALLOW) with least-privilege defaults.'
          : 'User blocked OS Automation (DON’T ALLOW) and revoked OS task permissions.',
      });
      pushToast(
        allowed ? 'success' : 'info',
        allowed ? 'OS Automation set to ALLOW. Review granular permissions below.' : 'OS Automation set to DON’T ALLOW.'
      );
    },
    [persistSecurityPolicy, pushToast, recordAudit, securityPolicy]
  );

  const setSecurityPermission = useCallback(
    async (key: keyof SecurityPermissionsMap, allowed: boolean) => {
      const next: SecurityPolicyState = {
        ...securityPolicy,
        securityAllowed: allowed ? true : securityPolicy.securityAllowed,
        automationAllowed:
          key === 'automation' ? allowed : securityPolicy.automationAllowed,
        permissions: {
          ...securityPolicy.permissions,
          [key]: allowed,
        },
        updatedAt: new Date().toISOString(),
      };
      persistSecurityPolicy(next);
      if (key === 'microphone' && !allowed) {
        voice.stopListening();
        voice.setMicMuted(true);
      }
      await recordAudit({
        eventType: allowed ? 'permission_granted' : 'permission_revoked',
        category: 'permission',
        severity: 'info',
        summary: `${allowed ? 'Allowed' : 'Revoked'} permission "${key}".`,
      });
    },
    [persistSecurityPolicy, recordAudit, securityPolicy, voice]
  );

  const revokeAllPermissions = useCallback(async () => {
    await setMasterSecurityAllowed(false);
  }, [setMasterSecurityAllowed]);

  const stopAutomationImmediately = useCallback(async () => {
    setIsExecuting(false);
    setPendingActions((prev) =>
      prev.map((item) => (item.status === 'pending' ? { ...item, status: 'dismissed' } : item))
    );
    await setMasterAutomationAllowed(false);
    pushNotification({
      title: 'Emergency Stop Automation Triggered',
      detail: 'All pending automation tasks were cancelled and OS automation permissions were immediately revoked.',
      kind: 'automation',
      targetPage: 'workflows',
    });
  }, [pushNotification, setMasterAutomationAllowed]);

  const setAppLockPassword = useCallback(
    async (newPassword: string, currentPassword?: string): Promise<boolean> => {
      if (newPassword.trim().length < 6) {
        pushToast('warning', 'Application password must be at least 6 characters.');
        return false;
      }
      if (securityPolicy.appPasswordVerifier) {
        if (!currentPassword) {
          pushToast('warning', 'Enter your current password to change it.');
          return false;
        }
        const curKey = await deriveVaultKey(currentPassword, securityPolicy.appPasswordSalt);
        const valid = await verifyVaultKey(curKey, securityPolicy.appPasswordVerifier);
        if (!valid) {
          pushToast('error', 'Current application password is incorrect.');
          await recordAudit({
            eventType: 'app_password_change_failed',
            category: 'auth',
            severity: 'warning',
            summary: 'Failed attempt to change application password (incorrect current password).',
          });
          return false;
        }
      }
      const salt = generateSaltBase64();
      const key = await deriveVaultKey(newPassword, salt);
      const verifier = await createVaultVerifier(key);
      persistSecurityPolicy({
        ...securityPolicy,
        appPasswordSalt: salt,
        appPasswordVerifier: verifier,
        updatedAt: new Date().toISOString(),
      });
      await recordAudit({
        eventType: 'app_password_updated',
        category: 'auth',
        severity: 'info',
        summary: 'Application lock password configured/updated using PBKDF2-SHA256.',
      });
      pushToast('success', 'Application password saved securely.');
      return true;
    },
    [persistSecurityPolicy, pushToast, recordAudit, securityPolicy]
  );

  const verifyAppLockPassword = useCallback(
    async (password: string): Promise<boolean> => {
      if (!securityPolicy.appPasswordVerifier || !securityPolicy.appPasswordSalt) return true;
      try {
        const key = await deriveVaultKey(password, securityPolicy.appPasswordSalt);
        return await verifyVaultKey(key, securityPolicy.appPasswordVerifier);
      } catch {
        return false;
      }
    },
    [securityPolicy.appPasswordSalt, securityPolicy.appPasswordVerifier]
  );

  const clearAppLockPassword = useCallback(
    async (currentPassword: string): Promise<boolean> => {
      const ok = await verifyAppLockPassword(currentPassword);
      if (!ok) {
        pushToast('error', 'Current password is incorrect.');
        return false;
      }
      persistSecurityPolicy({
        ...securityPolicy,
        appPasswordSalt: '',
        appPasswordVerifier: '',
        updatedAt: new Date().toISOString(),
      });
      await recordAudit({
        eventType: 'app_password_removed',
        category: 'auth',
        severity: 'warning',
        summary: 'Application lock password was removed by user.',
      });
      pushToast('info', 'Application lock password removed.');
      return true;
    },
    [persistSecurityPolicy, pushToast, recordAudit, securityPolicy, verifyAppLockPassword]
  );

  const lockAssistant = useCallback(() => {
    voice.stopListening();
    voice.stopSpeaking();
    lockVault();
    setIsAssistantLocked(true);
    void recordAudit({
      eventType: 'assistant_locked',
      category: 'auth',
      severity: 'info',
      summary: 'User locked the Personal AI Assistant.',
    });
  }, [lockVault, recordAudit, voice]);

  const unlockAssistant = useCallback(
    async (password: string): Promise<boolean> => {
      if (!securityPolicy.appPasswordVerifier) {
        setIsAssistantLocked(false);
        return true;
      }
      const ok = await verifyAppLockPassword(password);
      if (ok) {
        setIsAssistantLocked(false);
        await recordAudit({
          eventType: 'assistant_unlocked',
          category: 'auth',
          severity: 'info',
          summary: 'Assistant unlocked after password verification.',
        });
        return true;
      }
      await recordAudit({
        eventType: 'assistant_unlock_failed',
        category: 'auth',
        severity: 'alert',
        summary: 'Unauthorized unlock attempt blocked (invalid application password).',
      });
      pushNotification({
        title: 'Unauthorized Unlock Attempt',
        detail: 'An invalid application password was entered while the assistant was locked.',
        kind: 'security',
        targetPage: 'security',
      });
      return false;
    },
    [pushNotification, recordAudit, securityPolicy.appPasswordVerifier, verifyAppLockPassword]
  );

  // --- OS Automation Executor (Strictly Enforces ALLOW + Granular Permission) ---
  const runOSAutomation = useCallback(
    async (
      operation:
        | 'create_folder'
        | 'list_workspace'
        | 'open_folder'
        | 'launch_app'
        | 'close_app'
        | 'adjust_volume'
        | 'adjust_brightness'
        | 'toggle_wifi'
        | 'toggle_bluetooth',
      params: Record<string, unknown>
    ): Promise<OSAutomationExecResponse> => {
      if (!securityPolicy.securityAllowed || !securityPolicy.automationAllowed) {
        const blockedMsg =
          'OS Automation is currently set to DON’T ALLOW. Authorize automation in the Automation or Security System page first.';
        await recordAudit({
          eventType: 'automation_blocked_unauthorized',
          category: 'permission',
          severity: 'alert',
          summary: `Blocked OS operation "${operation}" because Automation is set to DON’T ALLOW.`,
        });
        pushNotification({
          title: 'Unauthorized Automation Attempt Blocked',
          detail: `Operation "${operation}" was blocked because OS Automation is disabled.`,
          kind: 'security',
          targetPage: 'workflows',
        });
        return {
          success: false,
          supported: true,
          platform: 'linux',
          adapter: 'SecurityGate',
          requiredPermission: 'system_operations',
          summary: blockedMsg,
        };
      }

      const grantedKeys: AutomationPermissionKey[] = [];
      const permKeys: AutomationPermissionKey[] = [
        'open_close_apps',
        'manage_files',
        'system_settings',
        'volume_brightness',
        'wifi_bluetooth',
        'launch_apps',
        'system_operations',
      ];
      for (const k of permKeys) {
        if (securityPolicy.permissions[k]) grantedKeys.push(k);
      }

      setIsExecuting(true);
      try {
        const res = await callOSAutomation({
          operation,
          params,
          grantedPermissions: grantedKeys,
        });
        await recordAudit({
          eventType: res.success ? 'os_automation_executed' : 'os_automation_failed',
          category: 'workflow',
          severity: res.success ? 'info' : 'warning',
          summary: `[${res.adapter}] ${operation}: ${res.summary}`,
        });
        if (!res.success && res.summary.startsWith('Blocked:')) {
          pushNotification({
            title: 'Permission Required for OS Action',
            detail: res.summary,
            kind: 'security',
            targetPage: 'workflows',
          });
        }
        return res;
      } finally {
        setIsExecuting(false);
      }
    },
    [pushNotification, recordAudit, securityPolicy]
  );

  const toggleWakeWordMode = useCallback(async () => {
    if (!securityPolicy.securityAllowed || !securityPolicy.permissions.microphone) {
      setAssistantError('Microphone access is set to DON’T ALLOW in Security System.');
      pushToast('warning', 'Allow Microphone permission in Security System first.');
      return;
    }
    setAssistantError(null);
    if (voice.wakeModeActive) {
      voice.stopListening();
      await saveProfilePatch({ wakeWordEnabled: false });
      pushToast('info', 'Wake-word listening paused.');
    } else {
      if (voice.micMuted) {
        voice.setMicMuted(false);
      }
      voice.startWakeWordMode();
      await saveProfilePatch({ wakeWordEnabled: true });
      pushToast('success', `Listening for "${profile?.wakeWord || 'Hey Jarvis'}" across the app.`);
    }
  }, [profile?.wakeWord, pushToast, saveProfilePatch, securityPolicy.permissions.microphone, securityPolicy.securityAllowed, voice]);

  // --- CRUD wrappers (works seamlessly for Mobile OTP, Firebase Firestore, and Server Sync fallback) ---
  const addMemory = useCallback(async (data: Omit<MemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<MemoryItem>('memories', data as Record<string, unknown>);
      setMemories(hydrateMobileList<MemoryItem>(res.items));
      return;
    }
    if (!user) return;
    await createMemory(user.uid, data);
    setMemories(await listMemories(user.uid));
  }, [useServerWorkspace, user]);

  const editMemory = useCallback(async (id: string, patch: Partial<Pick<MemoryItem, 'title' | 'content' | 'category' | 'source' | 'pinned'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<MemoryItem>('memories', id, patch as Record<string, unknown>);
      setMemories(hydrateMobileList<MemoryItem>(res.items));
      return;
    }
    if (!user) return;
    await updateMemory(user.uid, id, patch);
    setMemories(await listMemories(user.uid));
  }, [useServerWorkspace, user]);

  const removeMemory = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('memories', id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'memories', id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
  }, [useServerWorkspace, user]);

  const addReminder = useCallback(async (data: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<ReminderItem>('reminders', data as Record<string, unknown>);
      setReminders(hydrateMobileList<ReminderItem>(res.items));
      return;
    }
    if (!user) return;
    await createReminder(user.uid, data);
    setReminders(await listReminders(user.uid));
  }, [useServerWorkspace, user]);

  const editReminder = useCallback(async (id: string, patch: Partial<Pick<ReminderItem, 'title' | 'notes' | 'dueAt' | 'recurrence' | 'priority' | 'status' | 'category'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<ReminderItem>('reminders', id, patch as Record<string, unknown>);
      setReminders(hydrateMobileList<ReminderItem>(res.items));
      return;
    }
    if (!user) return;
    await updateReminder(user.uid, id, patch);
    setReminders(await listReminders(user.uid));
  }, [useServerWorkspace, user]);

  const removeReminder = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('reminders', id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'reminders', id);
    setReminders((prev) => prev.filter((r) => r.id !== id));
  }, [useServerWorkspace, user]);

  const addTask = useCallback(async (data: Omit<TaskItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<TaskItem>('tasks', data as Record<string, unknown>);
      setTasks(hydrateMobileList<TaskItem>(res.items));
      return;
    }
    if (!user) return;
    await createTask(user.uid, data);
    setTasks(await listTasks(user.uid));
  }, [useServerWorkspace, user]);

  const editTask = useCallback(async (id: string, patch: Partial<Pick<TaskItem, 'title' | 'workspace' | 'priority' | 'status' | 'dueDate'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<TaskItem>('tasks', id, patch as Record<string, unknown>);
      setTasks(hydrateMobileList<TaskItem>(res.items));
      return;
    }
    if (!user) return;
    await updateTask(user.uid, id, patch);
    setTasks(await listTasks(user.uid));
  }, [useServerWorkspace, user]);

  const removeTask = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('tasks', id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'tasks', id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, [useServerWorkspace, user]);

  const addActivity = useCallback(async (data: Omit<ActivityItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<ActivityItem>('activities', data as Record<string, unknown>);
      setActivities(hydrateMobileList<ActivityItem>(res.items));
      return;
    }
    if (!user) return;
    await createActivity(user.uid, data);
    setActivities(await listActivities(user.uid));
  }, [useServerWorkspace, user]);

  const editActivity = useCallback(async (id: string, patch: Partial<Pick<ActivityItem, 'title' | 'category' | 'durationMinutes' | 'notes' | 'activityDate' | 'source'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<ActivityItem>('activities', id, patch as Record<string, unknown>);
      setActivities(hydrateMobileList<ActivityItem>(res.items));
      return;
    }
    if (!user) return;
    await updateActivity(user.uid, id, patch);
    setActivities(await listActivities(user.uid));
  }, [useServerWorkspace, user]);

  const removeActivity = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('activities', id);
      setActivities((prev) => prev.filter((a) => a.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'activities', id);
    setActivities((prev) => prev.filter((a) => a.id !== id));
  }, [useServerWorkspace, user]);

  const addVaultItem = useCallback(async (data: Omit<VaultItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<VaultItem>('vault', data as Record<string, unknown>);
      setVaultItems(hydrateMobileList<VaultItem>(res.items));
      return;
    }
    if (!user) return;
    await createVaultItem(user.uid, data);
    setVaultItems(await listVaultItems(user.uid));
  }, [useServerWorkspace, user]);

  const removeVaultItem = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('vault', id);
      setVaultItems((prev) => prev.filter((v) => v.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'vault', id);
    setVaultItems((prev) => prev.filter((v) => v.id !== id));
  }, [useServerWorkspace, user]);

  const addDocument = useCallback(async (data: Omit<DocumentItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<DocumentItem>('documents', data as Record<string, unknown>);
      setDocuments(hydrateMobileList<DocumentItem>(res.items));
      return res.item?.id || '';
    }
    if (!user) return '';
    const id = await createDocumentRecord(user.uid, data);
    setDocuments(await listDocuments(user.uid));
    return id;
  }, [useServerWorkspace, user]);

  const editDocument = useCallback(async (id: string, patch: Partial<Pick<DocumentItem, 'name' | 'folder' | 'summary' | 'tags'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<DocumentItem>('documents', id, patch as Record<string, unknown>);
      setDocuments(hydrateMobileList<DocumentItem>(res.items));
      return;
    }
    if (!user) return;
    await updateDocumentRecord(user.uid, id, patch);
    setDocuments(await listDocuments(user.uid));
  }, [useServerWorkspace, user]);

  const removeDocument = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('documents', id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'documents', id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, [useServerWorkspace, user]);

  const addGoal = useCallback(async (data: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<GoalItem>('goals', data as Record<string, unknown>);
      setGoals(hydrateMobileList<GoalItem>(res.items));
      return;
    }
    if (!user) return;
    await createGoal(user.uid, data);
    setGoals(await listGoals(user.uid));
  }, [useServerWorkspace, user]);

  const editGoal = useCallback(async (id: string, patch: Partial<Pick<GoalItem, 'title' | 'horizon' | 'targetValue' | 'currentValue' | 'unit' | 'streak' | 'lastCheckedDate' | 'status'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<GoalItem>('goals', id, patch as Record<string, unknown>);
      setGoals(hydrateMobileList<GoalItem>(res.items));
      return;
    }
    if (!user) return;
    await updateGoal(user.uid, id, patch);
    setGoals(await listGoals(user.uid));
  }, [useServerWorkspace, user]);

  const removeGoal = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('goals', id);
      setGoals((prev) => prev.filter((g) => g.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'goals', id);
    setGoals((prev) => prev.filter((g) => g.id !== id));
  }, [useServerWorkspace, user]);

  const addExpense = useCallback(async (data: Omit<ExpenseItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<ExpenseItem>('expenses', data as Record<string, unknown>);
      setExpenses(hydrateMobileList<ExpenseItem>(res.items));
      return;
    }
    if (!user) return;
    await createExpense(user.uid, data);
    setExpenses(await listExpenses(user.uid));
  }, [useServerWorkspace, user]);

  const editExpense = useCallback(
    async (id: string, patch: Partial<Pick<ExpenseItem, 'title' | 'amount' | 'category' | 'expenseDate' | 'notes'>>) => {
      if (useServerWorkspace) {
        const res = await updateMobileItemApi<ExpenseItem>('expenses', id, patch as Record<string, unknown>);
        setExpenses(hydrateMobileList<ExpenseItem>(res.items));
        return;
      }
      if (!user) return;
      await updateExpense(user.uid, id, patch);
      setExpenses(await listExpenses(user.uid));
    },
    [useServerWorkspace, user]
  );

  const removeExpense = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('expenses', id);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'expenses', id);
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  }, [useServerWorkspace, user]);

  const addWorkflow = useCallback(async (data: Omit<WorkflowItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<WorkflowItem>('workflows', data as Record<string, unknown>);
      setWorkflows(hydrateMobileList<WorkflowItem>(res.items));
      return;
    }
    if (!user) return;
    await createWorkflow(user.uid, data);
    setWorkflows(await listWorkflows(user.uid));
  }, [useServerWorkspace, user]);

  const editWorkflow = useCallback(async (id: string, patch: Partial<Pick<WorkflowItem, 'name' | 'kind' | 'triggerType' | 'triggerValue' | 'actions' | 'enabled' | 'requireConfirmation' | 'lastRunAt' | 'runCount'>>) => {
    if (useServerWorkspace) {
      const res = await updateMobileItemApi<WorkflowItem>('workflows', id, patch as Record<string, unknown>);
      setWorkflows(hydrateMobileList<WorkflowItem>(res.items));
      return;
    }
    if (!user) return;
    await updateWorkflow(user.uid, id, patch);
    setWorkflows(await listWorkflows(user.uid));
  }, [useServerWorkspace, user]);

  const removeWorkflow = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('workflows', id);
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'workflows', id);
    setWorkflows((prev) => prev.filter((w) => w.id !== id));
  }, [useServerWorkspace, user]);

  const runWorkflow = useCallback(
    async (wf: WorkflowItem): Promise<string> => {
      if (!activeUid) return 'Not authenticated.';
      setIsExecuting(true);
      try {
        const executedSteps: string[] = [];
        for (const step of wf.actions) {
          const lower = step.toLowerCase();
          if (lower.includes('study workspace')) {
            await saveProfilePatch({ activeWorkspace: 'study' });
            setActivePage('workspaces');
            executedSteps.push('Opened Study Workspace');
          } else if (lower.includes('office workspace') || lower.includes('work workspace')) {
            await saveProfilePatch({ activeWorkspace: 'work' });
            setActivePage('workspaces');
            executedSteps.push('Opened Office Workspace');
          } else if (lower.includes('coding workspace')) {
            await saveProfilePatch({ activeWorkspace: 'coding' });
            setActivePage('workspaces');
            executedSteps.push('Opened Coding Workspace');
          } else if (lower.includes('focus timer') || lower.includes('pomodoro')) {
            startFocusTimer(25, wf.name);
            executedSteps.push('Started 25-minute Focus Timer');
          } else if (lower.includes('nightly review') || lower.includes('daily review')) {
            setActivePage('nightly-review');
            executedSteps.push('Opened Nightly AI Review');
          } else if (lower.includes('calendar')) {
            setActivePage('calendar');
            executedSteps.push('Opened Calendar');
          } else if (lower.includes('reminder')) {
            setActivePage('activity');
            executedSteps.push('Opened Daily Activity & Reminders');
          } else if (lower.includes('document') || lower.includes('pdf') || lower.includes('file')) {
            setActivePage('documents');
            executedSteps.push('Opened File Manager');
          } else if (lower.includes('security') || lower.includes('guardian')) {
            setActivePage('guardian');
            executedSteps.push('Opened System Monitoring');
          } else {
            executedSteps.push(`Completed: ${step}`);
          }
        }
        const nowIso = new Date().toISOString();
        await editWorkflow(wf.id, {
          lastRunAt: nowIso,
          runCount: (wf.runCount || 0) + 1,
        });
        await recordAudit({
          eventType: wf.kind === 'skill' ? 'skill_executed' : 'workflow_executed',
          category: 'workflow',
          severity: 'info',
          summary: `Executed "${wf.name}" (${executedSteps.length} steps).`,
        });
        const resultText = `Executed "${wf.name}": ${executedSteps.join(' → ')}`;
        pushToast('success', resultText);
        return resultText;
      } finally {
        setIsExecuting(false);
      }
    },
    [activeUid, editWorkflow, pushToast, recordAudit, saveProfilePatch, startFocusTimer]
  );

  const upsertReview = useCallback(async (data: Omit<ReviewItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<ReviewItem>('reviews', {
        ...data,
        id: data.reviewDate,
      } as Record<string, unknown>);
      setReviews(hydrateMobileList<ReviewItem>(res.items));
      return;
    }
    if (!user) return;
    await saveReview(user.uid, data);
    setReviews(await listReviews(user.uid));
  }, [useServerWorkspace, user]);

  const addChatMessage = useCallback(async (data: Omit<ChatMessageItem, 'id' | 'ownerId' | 'createdAt'>) => {
    if (useServerWorkspace) {
      const res = await createMobileItemApi<ChatMessageItem>('chatMessages', data as Record<string, unknown>);
      setChatMessages(hydrateMobileList<ChatMessageItem>(res.items));
      return;
    }
    if (!user) return;
    await appendChatMessage(user.uid, data);
    setChatMessages(await listChatMessages(user.uid));
  }, [useServerWorkspace, user]);

  const removeChatMessage = useCallback(async (id: string) => {
    if (useServerWorkspace) {
      await deleteMobileItemApi('chatMessages', id);
      setChatMessages((prev) => prev.filter((m) => m.id !== id));
      return;
    }
    if (!user) return;
    await deleteUserItem(user.uid, 'chatMessages', id);
    setChatMessages((prev) => prev.filter((m) => m.id !== id));
  }, [useServerWorkspace, user]);

  const removeChatMessagesBatch = useCallback(async (ids: string[]) => {
    if (!activeUid || ids.length === 0) return;
    if (useServerWorkspace) {
      await Promise.all(ids.map((id) => deleteMobileItemApi('chatMessages', id)));
    } else if (user) {
      await Promise.all(ids.map((id) => deleteUserItem(user.uid, 'chatMessages', id)));
    }
    const idSet = new Set(ids);
    setChatMessages((prev) => prev.filter((m) => !idSet.has(m.id)));
    pushToast('info', 'Conversation deleted from history.');
  }, [activeUid, pushToast, useServerWorkspace, user]);

  const clearChatHistory = useCallback(async () => {
    if (!activeUid) return;
    if (useServerWorkspace) {
      await clearMobileCollectionApi('chatMessages');
    } else if (user) {
      await Promise.all(chatMessages.map((msg) => deleteUserItem(user.uid, 'chatMessages', msg.id)));
    }
    setChatMessages([]);
    setContinuedHistory([]);
    setContinuedContextLabel(null);
    pushToast('info', 'Conversation history cleared.');
  }, [activeUid, chatMessages, pushToast, useServerWorkspace, user]);

  const continueConversationFromMessages = useCallback(
    (messages: ChatMessageItem[], label: string) => {
      setContinuedHistory(
        messages.slice(-10).map((m) => ({ role: m.role, content: m.content }))
      );
      setContinuedContextLabel(label);
      setActivePage('assistant');
      pushToast('info', `Continuing conversation: ${label}`);
    },
    [pushToast]
  );

  const clearContinuedContext = useCallback(() => {
    setContinuedHistory([]);
    setContinuedContextLabel(null);
  }, []);

  // Build authorized AI context (NEVER includes encrypted Private Vault contents)
  const buildUserAIContext = useCallback(() => {
    if (!profile) return '';
    const today = new Date().toISOString().slice(0, 10);
    const pendingRem = reminders.filter((r) => r.status === 'pending').slice(0, 8);
    const pendingTasks = tasks.filter((t) => t.status !== 'done').slice(0, 10);
    const pinnedMem = memories.slice(0, 12);
    const todayActs = activities.filter((a) => a.activityDate === today).slice(0, 8);
    const activeSkills = workflows.filter((w) => w.enabled).slice(0, 8);

    return [
      `User: ${profile.displayName} | Assistant: ${profile.assistantName} | Wake Word: ${profile.wakeWord} | Language: ${profile.preferredLanguage}`,
      `Active View: ${activePage} | Theme: ${profile.theme} | OS Automation Authorized: ${securityPolicy.automationAllowed ? 'ALLOW' : 'DON’T ALLOW'}`,
      `Digital Twin Preferences: Work style: ${profile.workStyle || 'Not set'}; Study style: ${profile.studyStyle || 'Not set'}; Bio: ${profile.digitalTwinBio || 'Not set'}`,
      `Current Date/Time: ${new Date().toISOString()}`,
      `Saved Notes & Memories (${pinnedMem.length}): ${pinnedMem.map((m) => `[${m.category}] ${m.title}: ${m.content.slice(0, 120)}`).join(' | ') || 'None'}`,
      `Pending Reminders (${pendingRem.length}): ${pendingRem.map((r) => `${r.title} (${r.dueAt}, ${r.priority})`).join(' | ') || 'None'}`,
      `Open Tasks (${pendingTasks.length}): ${pendingTasks.map((t) => `${t.title} [${t.workspace}/${t.priority}]`).join(' | ') || 'None'}`,
      `Today Logged Activities (${todayActs.length}): ${todayActs.map((a) => `${a.title} (${a.durationMinutes}m, ${a.category})`).join(' | ') || 'None logged yet'}`,
      `Custom Skills/Workflows: ${activeSkills.map((w) => `${w.name} (trigger: ${w.triggerValue})`).join(' | ') || 'None'}`,
      `Note: Private Vault contains ${vaultItems.length} encrypted items (contents are client-side encrypted and unavailable to AI).`,
    ].join('\n');
  }, [activePage, activities, memories, profile, reminders, securityPolicy.automationAllowed, tasks, vaultItems.length, workflows]);

  // Central AI Command Orchestrator
  const executeAIAction = useCallback(
    async (action: ProposedAIAction): Promise<string> => {
      if (!activeUid || !profile) return 'Please sign in first.';
      const p = action.params || {};
      setIsExecuting(true);
      try {
        switch (action.type) {
          case 'navigate_to': {
            const requested = String(p.page || 'assistant') as NavPageId;
            const targetPage = VALID_NAV_PAGES.has(requested) ? requested : 'assistant';
            setActivePage(targetPage);
            return `Opened ${NAV_SPOKEN_NAMES[targetPage]}.`;
          }
          case 'voice_control': {
            const act = String(p.action || '');
            if (act === 'mute') {
              voice.setMicMuted(true);
              return 'Microphone muted.';
            }
            if (act === 'unmute') {
              voice.setMicMuted(false);
              return 'Microphone unmuted.';
            }
            if (act === 'stop_listening') {
              voice.stopListening();
              return 'Stopped microphone listening.';
            }
            if (act === 'enable_wake_word') {
              voice.setMicMuted(false);
              voice.startWakeWordMode();
              await saveProfilePatch({ wakeWordEnabled: true });
              return `Enabled wake-word listening for "${profile.wakeWord}".`;
            }
            if (act === 'disable_wake_word') {
              voice.stopListening();
              await saveProfilePatch({ wakeWordEnabled: false });
              return 'Disabled wake-word listening.';
            }
            return 'Voice settings updated.';
          }
          case 'snowfall_control': {
            const patch: Partial<SnowfallSettings> = {};
            if (typeof p.enabled === 'boolean') patch.enabled = p.enabled;
            if (p.speed === 'slow' || p.speed === 'medium' || p.speed === 'brisk') patch.speed = p.speed;
            if (p.intensity === 'subtle' || p.intensity === 'normal' || p.intensity === 'dense') patch.intensity = p.intensity;
            updateSnowfall(patch);
            return 'Updated snowfall backdrop settings.';
          }
          case 'lock_assistant': {
            lockAssistant();
            return 'Assistant locked.';
          }
          case 'os_automation': {
            const operation = String(p.operation || 'list_workspace') as Parameters<typeof runOSAutomation>[0];
            const res = await runOSAutomation(operation, p);
            pushToast(res.success ? 'success' : 'warning', res.summary);
            return res.summary;
          }
          case 'create_reminder': {
            const title = String(p.title || 'Reminder').slice(0, 200);
            const dueAt = String(p.dueAt || new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
            const priority = (['low', 'medium', 'high'].includes(String(p.priority)) ? String(p.priority) : 'medium') as ReminderItem['priority'];
            const recurrence = (['once', 'daily', 'weekly', 'monthly'].includes(String(p.recurrence)) ? String(p.recurrence) : 'once') as ReminderItem['recurrence'];
            await addReminder({
              title,
              notes: String(p.notes || ''),
              dueAt,
              priority,
              recurrence,
              status: 'pending',
              category: 'assistant',
            });
            await recordAudit({
              eventType: 'ai_reminder_created',
              category: 'ai_access',
              severity: 'info',
              summary: `Assistant created reminder: "${title}" for ${dueAt}.`,
            });
            pushToast('success', `Reminder saved: ${title}`);
            return `Created reminder "${title}" for ${dueAt}.`;
          }
          case 'create_task': {
            const title = String(p.title || 'New Task').slice(0, 200);
            const workspace = (['personal', 'study', 'work', 'coding', 'business'].includes(String(p.workspace))
              ? String(p.workspace)
              : profile.activeWorkspace) as WorkspaceId;
            const priority = (['low', 'medium', 'high'].includes(String(p.priority)) ? String(p.priority) : 'medium') as TaskItem['priority'];
            await addTask({
              title,
              workspace,
              priority,
              status: 'todo',
              dueDate: String(p.dueDate || ''),
            });
            pushToast('success', `Task added: ${title}`);
            return `Added task "${title}" to ${workspace} workspace.`;
          }
          case 'complete_task': {
            const queryText = String(p.titleQuery || '').toLowerCase().trim();
            const match = tasks.find(
              (t) => t.status !== 'done' && t.title.toLowerCase().includes(queryText)
            );
            if (!match) {
              return `No open task matched "${queryText}".`;
            }
            await editTask(match.id, { status: 'done' });
            pushToast('success', `Completed task: ${match.title}`);
            return `Marked "${match.title}" as completed.`;
          }
          case 'save_memory': {
            const title = String(p.title || 'Saved Note').slice(0, 140);
            const content = String(p.content || title).slice(0, 4000);
            const category = (['fact', 'preference', 'idea', 'document_ref', 'context'].includes(String(p.category))
              ? String(p.category)
              : 'idea') as MemoryItem['category'];
            await addMemory({
              title,
              content,
              category,
              source: profile.assistantName,
              pinned: false,
            });
            await recordAudit({
              eventType: 'ai_memory_saved',
              category: 'ai_access',
              severity: 'info',
              summary: `Saved "${title}" to Notes & Memory (${category}).`,
            });
            pushToast('success', `Saved to Notes & Memory: ${title}`);
            return `Saved "${title}" to your notes.`;
          }
          case 'log_activity': {
            const title = String(p.title || 'Logged Activity').slice(0, 180);
            const category = (['study', 'work', 'project', 'meeting', 'task', 'note', 'other'].includes(String(p.category))
              ? String(p.category)
              : 'other') as ActivityItem['category'];
            const durationMinutes = Math.max(5, Math.min(720, Number(p.durationMinutes) || 30));
            await addActivity({
              title,
              category,
              durationMinutes,
              notes: String(p.notes || ''),
              activityDate: new Date().toISOString().slice(0, 10),
              source: 'assistant',
            });
            pushToast('success', `Logged activity: ${title} (${durationMinutes}m)`);
            return `Logged "${title}" (${durationMinutes} minutes) under ${category}.`;
          }
          case 'set_theme': {
            const theme = p.theme === 'light' ? 'light' : 'dark';
            await saveProfilePatch({ theme });
            pushToast('success', `Switched interface to ${theme} mode.`);
            return `Switched to ${theme} mode.`;
          }
          case 'switch_workspace': {
            const ws = (['personal', 'study', 'work', 'coding', 'business'].includes(String(p.workspace))
              ? String(p.workspace)
              : 'personal') as WorkspaceId;
            await saveProfilePatch({ activeWorkspace: ws });
            setActivePage('workspaces');
            pushToast('success', `Opened ${ws} tasks & workspace.`);
            return `Opened ${ws} workspace.`;
          }
          case 'run_skill': {
            const targetName = String(p.skillName || '').toLowerCase();
            const match = workflows.find(
              (w) => w.name.toLowerCase().includes(targetName) || w.triggerValue.toLowerCase().includes(targetName)
            );
            if (!match) {
              setActivePage('workflows');
              return `No saved automation matched "${p.skillName}". Opened Automation.`;
            }
            return runWorkflow(match);
          }
          case 'start_focus_timer': {
            const mins = Math.max(5, Math.min(180, Number(p.minutes) || 25));
            startFocusTimer(mins, String(p.label || 'Focus Session'));
            return `Started a ${mins}-minute focus timer.`;
          }
          case 'open_vault': {
            setActivePage('vault');
            await recordAudit({
              eventType: 'vault_navigation_approved',
              category: 'vault',
              severity: 'info',
              summary: 'User approved assistant request to open Private Vault.',
            });
            return 'Opened Private Vault. Enter your Vault Passphrase to decrypt records.';
          }
          case 'prepare_email_draft': {
            const draft: EmailDraftPreview = {
              to: String(p.to || ''),
              subject: String(p.subject || 'Draft from NEXORA AI'),
              body: String(p.body || ''),
            };
            setEmailDraft(draft);
            await recordAudit({
              eventType: 'email_draft_prepared',
              category: 'ai_access',
              severity: 'info',
              summary: `Prepared email draft "${draft.subject}" for user review (not sent automatically).`,
            });
            pushToast('info', 'Email draft ready for your review.');
            return `Prepared email draft "${draft.subject}". Review and copy or open in your mail client.`;
          }
          case 'organize_documents': {
            setActivePage('documents');
            return 'Opened File Manager to review proposed folder organization before moving files.';
          }
          case 'system_security_check': {
            setActivePage('guardian');
            await recordAudit({
              eventType: 'guardian_check_triggered',
              category: 'guardian',
              severity: 'info',
              summary: 'Triggered authorized System Monitoring check via assistant.',
            });
            return 'Opened System Monitoring for a live telemetry check.';
          }
          default:
            return `Action "${action.label}" acknowledged.`;
        }
      } finally {
        setIsExecuting(false);
      }
    },
    [
      activeUid,
      addActivity,
      addMemory,
      addReminder,
      addTask,
      editTask,
      lockAssistant,
      profile,
      pushToast,
      recordAudit,
      runOSAutomation,
      runWorkflow,
      saveProfilePatch,
      startFocusTimer,
      tasks,
      updateSnowfall,
      voice,
      workflows,
    ]
  );

  // Global Assistant Command Dispatcher
  const sendCommand = useCallback(
    async (rawText: string, fromVoice = false) => {
      const clean = rawText.trim();
      if (!clean || !profile || !activeUid) return;
      setAssistantError(null);

      const shouldSpeak = speakerEnabled && (fromVoice || profile.voiceAutoSpeak);

      // 0. Universal Voice Control & App Launcher direct pipeline (when on launcher OR matching desktop app/system commands)
      const fast = matchFastCommand(clean, activePage === 'play-zone');

      // Immediate silent speech interrupt for "Stop"
      if (fast && fast.kind === 'stop_speaking') {
        voice.stopSpeaking();
        showVoiceBanner(clean, 'Stopped speaking.');
        return;
      }

      if (
        (!fast && activePage === 'voice-launcher') ||
        (!fast && isUniversalVoiceLauncherUtterance(clean))
      ) {
        setActivePage('voice-launcher');
        dispatchVoiceLauncherSignal(clean);
        return;
      }

      // 1. Deterministic fast-path for intelligent voice behaviors, navigation, Play Zone & quick controls
      if (fast && fast.kind !== 'explain_this') {
        await addChatMessage({
          role: 'user',
          content: clean,
          agent: selectedAgent,
          language: profile.preferredLanguage,
        });

        let finalReply = fast.spokenReply;
        let taskRecord = '';

        if (fast.kind === 'intelligent_reply') {
          finalReply = fast.spokenReply;
        } else if (fast.kind === 'open_settings_smart') {
          const canOpenSystemSettings =
            securityPolicy.securityAllowed &&
            securityPolicy.automationAllowed &&
            securityPolicy.permissions.system_settings;
          if (canOpenSystemSettings) {
            setActivePage('voice-launcher');
            dispatchVoiceLauncherSignal('open windows settings');
            finalReply = 'Opening system settings as authorized.';
            taskRecord = '[Task Completed: Opened Authorized System Settings]';
          } else {
            setActivePage('settings');
            finalReply =
              'Opened NEXORA Settings. To open OS System Settings directly, enable System Settings permission in Security System.';
            taskRecord = '[Task Completed: Opened NEXORA Settings]';
          }
        } else if (fast.kind === 'playzone' && fast.playZone) {
          setActivePage('play-zone');
          dispatchPlayZoneSignal(fast.playZone);
          taskRecord = `[Task Completed: Play Zone ${fast.playZone.command}${fast.playZone.gameId ? ` (${fast.playZone.gameId})` : ''}]`;
        } else if (fast.kind === 'navigate' && fast.page) {
          setActivePage(fast.page);
          taskRecord = `[Task Completed: Opened ${NAV_SPOKEN_NAMES[fast.page]}]`;
        } else if (fast.kind === 'theme' && fast.theme) {
          await saveProfilePatch({ theme: fast.theme });
          taskRecord = `[Task Completed: Switched theme to ${fast.theme}]`;
        } else if (fast.kind === 'lock') {
          lockAssistant();
          taskRecord = `[Task Completed: Locked assistant]`;
        } else if (fast.kind === 'snowfall' && fast.snowfallPatch) {
          updateSnowfall(fast.snowfallPatch);
          taskRecord = `[Task Completed: Updated snowfall animation]`;
        } else if (fast.kind === 'complete_task' && fast.taskQuery) {
          const match = tasks.find(
            (t) => t.status !== 'done' && t.title.toLowerCase().includes(fast.taskQuery!)
          );
          if (match) {
            await editTask(match.id, { status: 'done' });
            finalReply = `Marked "${match.title}" as completed.`;
            taskRecord = `[Task Completed: Finished task "${match.title}"]`;
            pushToast('success', finalReply);
          } else {
            finalReply = `I could not find an open task matching "${fast.taskQuery}".`;
            taskRecord = `[Task Failed: No matching open task "${fast.taskQuery}"]`;
          }
        } else if (fast.kind === 'voice' && fast.voiceAction) {
          if (fast.voiceAction === 'mute') voice.setMicMuted(true);
          if (fast.voiceAction === 'unmute') voice.setMicMuted(false);
          if (fast.voiceAction === 'enable_wake_word') {
            voice.setMicMuted(false);
            voice.startWakeWordMode();
            await saveProfilePatch({ wakeWordEnabled: true });
          }
          if (fast.voiceAction === 'disable_wake_word') {
            voice.stopListening();
            await saveProfilePatch({ wakeWordEnabled: false });
          }
          taskRecord = `[Task Completed: Voice control "${fast.voiceAction}"]`;
        } else if (fast.kind === 'confirm_vault') {
          setPendingActions((prev) => [
            {
              id: `act_${Date.now()}_vault`,
              action: {
                type: 'open_vault',
                label: 'Open Private Vault',
                requiresConfirmation: true,
                params: {},
              },
              status: 'pending',
            },
            ...prev.slice(0, 6),
          ]);
        }

        await addChatMessage({
          role: 'assistant',
          content: taskRecord ? `${finalReply}\n${taskRecord}` : finalReply,
          agent: selectedAgent,
          language: profile.preferredLanguage,
        });

        showVoiceBanner(clean, finalReply);
        if (shouldSpeak) {
          speakIfAllowed(finalReply);
        }
        return;
      }

      // 1b. "Explain this" intelligent contextual handler
      let messageToSendToAI = clean;
      if (fast && fast.kind === 'explain_this') {
        const latestSubstantive = [...chatMessages]
          .reverse()
          .find((m) => m.role === 'assistant' && m.content.trim().length > 12);
        if (!latestSubstantive && !lastVoiceBanner?.reply) {
          const askBack =
            'What would you like me to explain? Tell me the topic, word, or question and I will break it down simply.';
          await addChatMessage({
            role: 'user',
            content: clean,
            agent: selectedAgent,
            language: profile.preferredLanguage,
          });
          await addChatMessage({
            role: 'assistant',
            content: askBack,
            agent: selectedAgent,
            language: profile.preferredLanguage,
          });
          showVoiceBanner(clean, askBack);
          if (shouldSpeak) speakIfAllowed(askBack);
          return;
        }
        const topicSource = (latestSubstantive?.content || lastVoiceBanner?.reply || '').slice(0, 900);
        messageToSendToAI = `Explain the following in very simple, beginner-friendly language using 2 to 4 clear sentences:\n"${topicSource}"`;
      }

      // 2. Full Gemini AI reasoning & authorized action orchestration
      setIsThinking(true);
      try {
        await addChatMessage({
          role: 'user',
          content: clean,
          agent: selectedAgent,
          language: profile.preferredLanguage,
        });

        const baseHistory =
          continuedHistory.length > 0
            ? continuedHistory
            : chatMessages.slice(-8).map((m) => ({
                role: m.role,
                content: m.content,
              }));

        const res = await callAssistantChat({
          message: messageToSendToAI,
          agent: selectedAgent,
          language: profile.preferredLanguage,
          assistantName: profile.assistantName,
          userContext: buildUserAIContext(),
          history: baseHistory,
        });

        const outcomeTags: string[] = [];

        if (res.proposedActions && res.proposedActions.length > 0) {
          const newPending: PendingActionItem[] = [];
          for (const action of res.proposedActions) {
            const sensitive =
              action.requiresConfirmation ||
              ['open_vault', 'prepare_email_draft', 'organize_documents', 'os_automation'].includes(action.type);

            if (sensitive) {
              newPending.push({
                id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                action: { ...action, requiresConfirmation: true },
                status: 'pending',
              });
            } else {
              const result = await executeAIAction(action);
              outcomeTags.push(`[Task Completed: ${result}]`);
              newPending.push({
                id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                action,
                status: 'executed',
                result,
              });
            }
          }
          setPendingActions((prev) => [...newPending, ...prev].slice(0, 8));
        }

        const storedAssistantContent =
          outcomeTags.length > 0 ? `${res.reply}\n${outcomeTags.join('\n')}` : res.reply;

        await addChatMessage({
          role: 'assistant',
          content: storedAssistantContent,
          agent: selectedAgent,
          language: profile.preferredLanguage,
        });

        if (continuedHistory.length > 0) {
          setContinuedHistory((prev) => [
            ...prev.slice(-8),
            { role: 'user', content: clean },
            { role: 'assistant', content: res.reply },
          ]);
        }

        showVoiceBanner(clean, res.reply);
        if (shouldSpeak) {
          speakIfAllowed(res.reply);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Assistant request failed.';
        setAssistantError(msg);
        pushToast('error', msg);
        await addChatMessage({
          role: 'assistant',
          content: `Could not complete that request.\n[Task Failed: ${msg}]`,
          agent: selectedAgent,
          language: profile.preferredLanguage,
        });
        if (fromVoice) {
          speakIfAllowed('Sorry, I encountered an error completing that request.');
        }
      } finally {
        setIsThinking(false);
      }
    },
    [
      activePage,
      activeUid,
      addChatMessage,
      buildUserAIContext,
      chatMessages,
      continuedHistory,
      dispatchPlayZoneSignal,
      dispatchVoiceLauncherSignal,
      editTask,
      executeAIAction,
      lastVoiceBanner?.reply,
      lockAssistant,
      profile,
      pushToast,
      saveProfilePatch,
      securityPolicy.automationAllowed,
      securityPolicy.permissions.system_settings,
      securityPolicy.securityAllowed,
      selectedAgent,
      showVoiceBanner,
      speakerEnabled,
      speakIfAllowed,
      tasks,
      updateSnowfall,
      voice,
    ]
  );

  sendCommandRef.current = sendCommand;

  const approvePendingAction = useCallback(
    async (id: string) => {
      const target = pendingActions.find((item) => item.id === id);
      if (!target || !profile) return;
      const result = await executeAIAction(target.action);
      setPendingActions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: 'executed', result } : item))
      );
      const succeeded = !result.startsWith('Blocked:') && !result.startsWith('Cannot ') && !result.includes('not supported');
      await addChatMessage({
        role: 'assistant',
        content: `${result}\n[${succeeded ? 'Task Completed' : 'Task Failed'}: ${target.action.label}]`,
        agent: selectedAgent,
        language: profile.preferredLanguage,
      });
      showVoiceBanner(target.action.label, result);
      if (speakerEnabled) {
        speakIfAllowed(result);
      }
    },
    [addChatMessage, executeAIAction, pendingActions, profile, selectedAgent, showVoiceBanner, speakerEnabled, speakIfAllowed]
  );

  const dismissPendingAction = useCallback((id: string) => {
    setPendingActions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: 'dismissed' } : item))
    );
  }, []);

  const assistantStatus: AssistantStatus = useMemo(() => {
    if (assistantError || voice.voiceError) return 'error';
    if (isExecuting) return 'executing';
    if (isThinking) return 'thinking';
    if (voice.isSpeaking) return 'speaking';
    if (voice.isListening) return 'listening';
    return 'idle';
  }, [assistantError, isExecuting, isThinking, voice.isListening, voice.isSpeaking, voice.voiceError]);

  const clearAssistantError = useCallback(() => {
    setAssistantError(null);
    voice.clearVoiceError();
  }, [voice]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Real AI Anticipation Engine computed from actual user data
  const anticipationAlerts = useMemo<AnticipationAlert[]>(() => {
    const alerts: AnticipationAlert[] = [];
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);

    const upcoming = reminders.filter((r) => {
      if (r.status !== 'pending') return false;
      const dueMs = Date.parse(r.dueAt);
      return !Number.isNaN(dueMs) && dueMs - now <= 24 * 3600_000;
    });
    if (upcoming.length > 0) {
      alerts.push({
        id: 'ant_rem',
        title: `${upcoming.length} reminder${upcoming.length > 1 ? 's' : ''} due within 24 hours`,
        detail: `Next up: "${upcoming[0].title}" (${upcoming[0].dueAt.replace('T', ' ')}).`,
        actionLabel: 'Review alerts',
        targetPage: 'activity',
        severity: 'warning',
      });
    }

    const highTasks = tasks.filter((t) => t.status !== 'done' && t.priority === 'high');
    if (highTasks.length > 0) {
      alerts.push({
        id: 'ant_tasks',
        title: `${highTasks.length} high-priority task${highTasks.length > 1 ? 's' : ''} open`,
        detail: `Focus recommendation: "${highTasks[0].title}" in ${highTasks[0].workspace} workspace.`,
        actionLabel: 'Open tasks',
        targetPage: 'workspaces',
        severity: 'info',
      });
    }

    const todayLogged = activities.filter((a) => a.activityDate === today);
    if (todayLogged.length === 0 && !profile?.trackingPaused) {
      alerts.push({
        id: 'ant_activity',
        title: 'No activities logged today yet',
        detail: 'Log your daily activities so tonight’s review reflects your real day.',
        actionLabel: 'Open activity',
        targetPage: 'activity',
        severity: 'info',
      });
    }

    return alerts.slice(0, 3);
  }, [activities, profile?.trackingPaused, reminders, tasks]);

  const value: PersonaContextValue = {
    authReady,
    user,
    mobileUser,
    activeUid,
    isAuthenticated,
    profile,
    loadingData,
    activePage,
    setActivePage,
    memories,
    reminders,
    tasks,
    activities,
    vaultItems,
    documents,
    goals,
    expenses,
    workflows,
    reviews,
    auditLogs,
    chatMessages,
    vaultKey,
    setVaultKey,
    lockVault,
    handleSignIn,
    completeMobileAuthSession,
    handleSignOut,
    saveProfilePatch,
    refreshAllData,
    snowfall,
    updateSnowfall,
    securityPolicy,
    setMasterSecurityAllowed,
    setMasterAutomationAllowed,
    setSecurityPermission,
    revokeAllPermissions,
    stopAutomationImmediately,
    setAppLockPassword,
    verifyAppLockPassword,
    clearAppLockPassword,
    isAssistantLocked,
    lockAssistant,
    unlockAssistant,
    notifications,
    unreadNotificationsCount,
    pushNotification,
    markAllNotificationsRead,
    dismissNotification,
    browserNotificationPermission,
    requestBrowserNotifications,
    runOSAutomation,
    addMemory,
    editMemory,
    removeMemory,
    addReminder,
    editReminder,
    removeReminder,
    addTask,
    editTask,
    removeTask,
    addActivity,
    editActivity,
    removeActivity,
    addVaultItem,
    removeVaultItem,
    addDocument,
    editDocument,
    removeDocument,
    addGoal,
    editGoal,
    removeGoal,
    addExpense,
    editExpense,
    removeExpense,
    addWorkflow,
    editWorkflow,
    removeWorkflow,
    runWorkflow,
    upsertReview,
    addChatMessage,
    removeChatMessage,
    removeChatMessagesBatch,
    clearChatHistory,
    continuedContextLabel,
    continueConversationFromMessages,
    clearContinuedContext,
    recordAudit,
    voice,
    speakerEnabled,
    toggleSpeaker,
    assistantStatus,
    assistantError,
    clearAssistantError,
    isThinking,
    isExecuting,
    selectedAgent,
    setSelectedAgent,
    pendingActions,
    lastVoiceBanner,
    dismissVoiceBanner,
    toggleWakeWordMode,
    sendCommand,
    approvePendingAction,
    dismissPendingAction,
    executeAIAction,
    buildUserAIContext,
    anticipationAlerts,
    focusTimer,
    startFocusTimer,
    stopFocusTimer,
    emailDraft,
    setEmailDraft,
    toasts,
    pushToast,
    dismissToast,
    playZoneSignal,
    dispatchPlayZoneSignal,
    clearPlayZoneSignal,
    voiceLauncherSignal,
    dispatchVoiceLauncherSignal,
    clearVoiceLauncherSignal,
  };

  return <PersonaContext.Provider value={value}>{children}</PersonaContext.Provider>;
}

export function usePersona() {
  const ctx = useContext(PersonaContext);
  if (!ctx) throw new Error('usePersona must be used inside PersonaProvider');
  return ctx;
}
