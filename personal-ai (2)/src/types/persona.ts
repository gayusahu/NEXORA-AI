import type { Timestamp } from 'firebase/firestore';

export type LanguageCode = 'English' | 'Hindi' | 'Hinglish';
export type ThemeMode = 'dark' | 'light';
export type AccentColor = 'cobalt' | 'emerald' | 'amber' | 'slate' | 'indigo';
export type FontSizeScale = 'sm' | 'base' | 'lg';
export type DashboardTemplateId =
  | 'personal'
  | 'student'
  | 'business'
  | 'developer'
  | 'productivity'
  | 'accessibility'
  | 'custom';
export type WorkspaceId = 'personal' | 'study' | 'work' | 'coding' | 'business';
export type AgentId = 'personal' | 'study' | 'work' | 'research' | 'security';

export type NavPageId =
  | 'assistant'
  | 'history'
  | 'calendar'
  | 'agents'
  | 'memory'
  | 'vault'
  | 'documents'
  | 'activity'
  | 'nightly-review'
  | 'reminders'
  | 'workspaces'
  | 'goals'
  | 'expenses'
  | 'study-tutor'
  | 'play-zone'
  | 'voice-launcher'
  | 'workflows'
  | 'guardian'
  | 'security'
  | 'voice-settings'
  | 'settings'
  | 'help';

export type WidgetId =
  | 'assistant'
  | 'tasks'
  | 'reminders'
  | 'calendar'
  | 'activity'
  | 'goals'
  | 'vault'
  | 'documents'
  | 'guardian'
  | 'notes'
  | 'expenses'
  | 'study';

export interface UserProfile {
  ownerId: string;
  email: string;
  displayName: string;
  photoURL: string;
  assistantName: string;
  wakeWord: string;
  preferredLanguage: LanguageCode;
  voiceSpeed: number;
  voiceVolume: number;
  voiceAutoSpeak: boolean;
  wakeWordEnabled: boolean;
  theme: ThemeMode;
  accentColor: AccentColor;
  fontSize: FontSizeScale;
  highContrast: boolean;
  reducedMotion: boolean;
  dashboardTemplate: DashboardTemplateId;
  activeWorkspace: WorkspaceId;
  widgets: WidgetId[];
  shortcuts: string[];
  onboardingCompleted: boolean;
  nightlyReviewTime: string;
  monthlyBudget: number;
  monitoringEnabled: boolean;
  trackingPaused: boolean;
  vaultSalt: string;
  vaultVerifier: string;
  vaultAutoLockMinutes: number;
  digitalTwinBio: string;
  workStyle: string;
  studyStyle: string;
  emergencyName: string;
  emergencyContact: string;
  emergencyNotes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  category: 'fact' | 'preference' | 'idea' | 'document_ref' | 'context';
  source: string;
  pinned: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReminderItem {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  dueAt: string;
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly';
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'completed' | 'snoozed';
  category: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  title: string;
  workspace: WorkspaceId;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  dueDate: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ActivityItem {
  id: string;
  ownerId: string;
  title: string;
  category: 'study' | 'work' | 'project' | 'meeting' | 'task' | 'note' | 'other';
  durationMinutes: number;
  notes: string;
  activityDate: string;
  source: 'manual' | 'assistant' | 'workspace';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VaultItem {
  id: string;
  ownerId: string;
  title: string;
  category: 'document' | 'note' | 'credential' | 'record' | 'memory' | 'media';
  fileType: string;
  sizeBytes: number;
  ciphertext: string;
  iv: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DocumentItem {
  id: string;
  ownerId: string;
  name: string;
  folder: string;
  fileType: string;
  sizeBytes: number;
  contentText: string;
  summary: string;
  contentHash: string;
  tags: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GoalItem {
  id: string;
  ownerId: string;
  title: string;
  horizon: 'daily' | 'weekly' | 'monthly' | 'habit';
  targetValue: number;
  currentValue: number;
  unit: string;
  streak: number;
  lastCheckedDate: string;
  status: 'active' | 'completed' | 'paused';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ExpenseItem {
  id: string;
  ownerId: string;
  title: string;
  amount: number;
  category: 'food' | 'transport' | 'education' | 'utilities' | 'software' | 'health' | 'other';
  expenseDate: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkflowItem {
  id: string;
  ownerId: string;
  name: string;
  kind: 'workflow' | 'skill';
  triggerType: 'schedule' | 'voice' | 'event' | 'manual';
  triggerValue: string;
  actions: string[];
  enabled: boolean;
  requireConfirmation: boolean;
  lastRunAt: string;
  runCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReviewItem {
  id: string;
  ownerId: string;
  reviewDate: string;
  summary: string;
  journalNotes: string;
  completedCount: number;
  pendingCount: number;
  gapsNoted: string;
  tomorrowPlan: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLogItem {
  id: string;
  ownerId: string;
  eventType: string;
  category: 'auth' | 'vault' | 'permission' | 'guardian' | 'ai_access' | 'workflow' | 'system';
  severity: 'info' | 'warning' | 'alert';
  summary: string;
  createdAt?: Timestamp;
}

export interface ChatMessageItem {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  agent: AgentId;
  language: LanguageCode;
  createdAt?: Timestamp;
}

export interface ProposedAIAction {
  type: string;
  label: string;
  requiresConfirmation: boolean;
  params: Record<string, unknown>;
}


export const WORKSPACE_PRESETS: Array<{
  id: WorkspaceId;
  name: string;
  summary: string;
  apps: string[];
  focusMinutes: number;
}> = [
  {
    id: 'personal',
    name: 'Personal Workspace',
    summary: 'Daily planning, private memory, reminders, and personal records.',
    apps: ['AI Assistant', 'Reminders', 'Private Vault', 'Goals & Habits'],
    focusMinutes: 25,
  },
  {
    id: 'study',
    name: 'Study Workspace',
    summary: 'Distraction-free revision with AI Study Tutor, PDF summaries, and Pomodoro timer.',
    apps: ['AI Study Tutor', 'Document Understanding', 'Study Tasks', 'Focus Timer'],
    focusMinutes: 45,
  },
  {
    id: 'work',
    name: 'Office Workspace',
    summary: 'Meetings, email drafting, reports, deadlines, and work activity logs.',
    apps: ['Work Agent', 'Task Queue', 'Reminders', 'Nightly Review'],
    focusMinutes: 50,
  },
  {
    id: 'coding',
    name: 'Coding Workspace',
    summary: 'Technical architecture notes, System Guardian checks, and sprint task tracking.',
    apps: ['Developer Notes', 'System Guardian', 'Sprint Tasks', 'Workflows'],
    focusMinutes: 60,
  },
  {
    id: 'business',
    name: 'Business Workspace',
    summary: 'Executive overview, personal expense tracking, research briefs, and schedules.',
    apps: ['Research Agent', 'Expense Tracker', 'Documents', 'Calendar'],
    focusMinutes: 45,
  },
];

export const AGENT_CATALOG: Array<{
  id: AgentId;
  name: string;
  specialty: string;
  capabilities: string[];
  starterPrompt: string;
}> = [
  {
    id: 'personal',
    name: 'Personal Agent',
    specialty: 'Voice navigation, reminders, tasks, memory & daily orchestration',
    capabilities: ['Navigate any tool by voice', 'Create reminders & tasks naturally', 'Save notes & facts to Personal Memory', 'Control theme, voice & custom workflows'],
    starterPrompt: 'Remind me tomorrow at 8:00 AM to review my weekly goals and open my calendar.',
  },
  {
    id: 'study',
    name: 'Study Agent',
    specialty: 'Concept explanations, revision notes & exam practice',
    capabilities: ['Break down complex topics step-by-step', 'Support English, Hindi & Hinglish', 'Build short revision sheets', 'Generate practice questions'],
    starterPrompt: 'Explain how public-key cryptography works in simple Hinglish with 3 quick recall questions.',
  },
  {
    id: 'work',
    name: 'Work Agent',
    specialty: 'Tasks, project reports & professional email drafts',
    capabilities: ['Draft structured emails with confirmation', 'Organize sprint tasks & priorities', 'Prepare crisp status reports', 'Structure meeting notes'],
    starterPrompt: 'Prepare an email draft to my project lead summarizing my weekly deliverables.',
  },
  {
    id: 'research',
    name: 'Research Agent',
    specialty: 'Comparative analysis, structured briefs & synthesis',
    capabilities: ['Compare frameworks and trade-offs', 'Outline structured research briefs', 'Identify assumptions vs verified facts', 'Extract key questions'],
    starterPrompt: 'Compare local-first encryption vs server-side encryption for personal knowledge apps.',
  },
  {
    id: 'security',
    name: 'Security Agent',
    specialty: 'System Guardian checks, permissions & risk review',
    capabilities: ['Audit browser permissions (mic, camera, storage)', 'Review System Guardian security checks', 'Distinguish potential risks from threats', 'Recommend hardening steps'],
    starterPrompt: 'Run a system security check and explain which browser permissions I should review.',
  },
];

export interface SnowfallSettings {
  enabled: boolean;
  speed: 'slow' | 'medium' | 'brisk';
  intensity: 'subtle' | 'normal' | 'dense';
}

export interface SecurityPermissionsMap {
  microphone: boolean;
  voice_recognition: boolean;
  automation: boolean;
  manage_files: boolean;
  open_close_apps: boolean;
  launch_apps: boolean;
  system_settings: boolean;
  volume_brightness: boolean;
  wifi_bluetooth: boolean;
  system_operations: boolean;
}

export interface SecurityPolicyState {
  securityAllowed: boolean;
  automationAllowed: boolean;
  permissions: SecurityPermissionsMap;
  appPasswordSalt: string;
  appPasswordVerifier: string;
  lockOnInactivity: boolean;
  updatedAt: string;
}

export interface AppNotificationItem {
  id: string;
  title: string;
  detail: string;
  kind: 'reminder' | 'deadline' | 'security' | 'automation' | 'system';
  createdAt: string;
  read: boolean;
  targetPage?: NavPageId;
}

export type PlayZoneGameId =
  | 'tic-tac-toe'
  | 'chess'
  | 'word-puzzle'
  | 'quiz-battle'
  | 'sudoku'
  | 'memory-match'
  | 'riddle-challenge'
  | 'rock-paper-scissors'
  | 'number-guessing'
  | 'twenty-questions';

export type GameDifficulty = 'easy' | 'medium' | 'hard';
export type GameMode = 'ai' | 'practice' | 'challenge' | 'multiplayer';
export type GameOutcome = 'win' | 'loss' | 'draw';

export interface GameHistoryEntry {
  id: string;
  gameId: PlayZoneGameId;
  gameName: string;
  playedAt: string;
  durationSeconds: number;
  score: string;
  outcome: GameOutcome;
  difficulty: GameDifficulty;
  mode: GameMode;
  replaySeed?: number;
}

export interface PlayZoneVoiceSignal {
  id: string;
  command:
    | 'launch'
    | 'next_question'
    | 'hint'
    | 'restart'
    | 'pause'
    | 'stop'
    | 'move';
  gameId?: PlayZoneGameId;
  payload?: string;
  timestamp: number;
}

export interface VoiceLauncherSignal {
  id: string;
  utterance: string;
  timestamp: number;
}

export const ASSET_URLS = {
  heroWorkspace: '/src/assets/images/hero_persona_workspace_1796794740959.jpg',
  vaultCube: '/src/assets/images/vault_obsidian_architecture_1796794741346.jpg',
  assistantOrb: '/src/assets/images/avatar_assistant_orb_1796794745535.jpg',
} as const;
