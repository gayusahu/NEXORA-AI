import { auth } from './firebase';
import type { AgentId, LanguageCode, ProposedAIAction, UserProfile } from '../types/persona';

// Kept strictly in JavaScript memory — never persisted to localStorage or sessionStorage
let mobileSessionToken: string | null = null;

export function setMobileSessionToken(token: string | null): void {
  mobileSessionToken = token;
}

export function getMobileSessionToken(): string | null {
  return mobileSessionToken;
}

async function resolveAuthToken(): Promise<string> {
  if (mobileSessionToken) {
    return mobileSessionToken;
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before using AI or system features.');
  }
  return currentUser.getIdToken();
}

async function authedRequest<T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  payload?: Record<string, unknown>
): Promise<T> {
  const token = await resolveAuthToken();
  const hasBody = (method === 'POST' || method === 'PATCH') && payload !== undefined;
  const resp = await fetch(endpoint, {
    method,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
    },
    ...(hasBody ? { body: JSON.stringify(payload) } : {}),
  });

  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `Request failed with status ${resp.status}`);
  }
  return data;
}

export interface ChatResponse {
  reply: string;
  proposedActions: ProposedAIAction[];
  agent: AgentId;
}

export function callAssistantChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  agent: AgentId;
  assistantName: string;
  language: LanguageCode;
  userContext: string;
}): Promise<ChatResponse> {
  return authedRequest<ChatResponse>('/api/ai/chat', 'POST', params);
}

export interface DocumentAIResponse {
  result: string;
  source: string;
  action: string;
}

export function callDocumentAI(params: {
  docName: string;
  action: 'summarize' | 'qa' | 'extract' | 'study_notes';
  question?: string;
  language: LanguageCode;
  contentText?: string;
  inlineBase64?: string;
  mimeType?: string;
}): Promise<DocumentAIResponse> {
  return authedRequest<DocumentAIResponse>('/api/ai/document', 'POST', params);
}

export interface NightlyReviewResponse {
  greeting: string;
  summary: string;
  completedHighlights: string[];
  pendingItems: string[];
  missingDataNotes: string;
  tomorrowPlan: string;
  proactiveSuggestions: Array<{
    title: string;
    reason: string;
    suggestedAction: string;
  }>;
}

export function callNightlyReviewAI(params: {
  assistantName: string;
  language: LanguageCode;
  reviewDate: string;
  snapshot: string;
}): Promise<NightlyReviewResponse> {
  return authedRequest<NightlyReviewResponse>('/api/ai/nightly-review', 'POST', params);
}

export interface MCQQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyGuideData {
  topic: string;
  introduction: string;
  definition: string;
  mainStages: Array<{ title: string; detail: string }>;
  importantPoints: string[];
  examples: string[];
  importantQA: Array<{ question: string; answer: string }>;
  shortSummary: string;
}

export interface StudyTutorResponse {
  mode: 'guide' | 'mcq';
  guide?: StudyGuideData;
  data?: {
    topic: string;
    questions: MCQQuestion[];
  };
}

export function callStudyTutorAI(params: {
  mode: 'guide' | 'mcq';
  topic: string;
  language: LanguageCode;
  level: string;
}): Promise<StudyTutorResponse> {
  return authedRequest<StudyTutorResponse>('/api/ai/study-tutor', 'POST', params);
}

export type AutomationPermissionKey =
  | 'open_close_apps'
  | 'manage_files'
  | 'system_settings'
  | 'volume_brightness'
  | 'wifi_bluetooth'
  | 'launch_apps'
  | 'system_operations';

export interface OSAdapterCapabilitiesResponse {
  platform: 'windows' | 'macos' | 'linux';
  rawPlatform: string;
  adapterName: string;
  hasDesktopGui: boolean;
  workspaceRoot: string;
  capabilities: Array<{
    key: AutomationPermissionKey;
    label: string;
    supportedInCurrentRuntime: boolean;
    note: string;
  }>;
  workspaceEntries: Array<{
    name: string;
    type: 'folder' | 'file';
    updatedAt: string;
  }>;
}

export function fetchAutomationCapabilities(): Promise<OSAdapterCapabilitiesResponse> {
  return authedRequest<OSAdapterCapabilitiesResponse>('/api/automation/capabilities', 'GET');
}

export interface OSAutomationExecResponse {
  success: boolean;
  supported: boolean;
  platform: 'windows' | 'macos' | 'linux';
  adapter: string;
  requiredPermission: AutomationPermissionKey;
  summary: string;
  details?: Record<string, unknown>;
}

export function callOSAutomation(params: {
  operation:
    | 'create_folder'
    | 'list_workspace'
    | 'open_folder'
    | 'launch_app'
    | 'close_app'
    | 'adjust_volume'
    | 'adjust_brightness'
    | 'toggle_wifi'
    | 'toggle_bluetooth';
  params: Record<string, unknown>;
  grantedPermissions: AutomationPermissionKey[];
}): Promise<OSAutomationExecResponse> {
  return authedRequest<OSAutomationExecResponse>('/api/automation/execute', 'POST', params);
}

export interface HostSystemMetricsResponse {
  timestamp: string;
  hostname: string;
  platform: string;
  release: string;
  arch: string;
  uptimeSeconds: number;
  cpu: {
    model: string;
    cores: number;
    usagePct: number;
    loadAvg1m: number;
    loadAvg5m: number;
  };
  memory: {
    totalBytes: number;
    usedBytes: number;
    freeBytes: number;
    usagePct: number;
  };
  storage: {
    supported: boolean;
    mount: string;
    totalBytes: number | null;
    usedBytes: number | null;
    freeBytes: number | null;
    usagePct: number | null;
  };
  temperature: {
    supported: boolean;
    celsius: number | null;
    source: string;
  };
  network: {
    activeInterfaces: Array<{ name: string; family: string; address: string }>;
  };
  processes: {
    supported: boolean;
    items: Array<{ pid: number; name: string; cpuPct: number; memPct: number }>;
  };
  healthStatus: 'Healthy' | 'Elevated Load' | 'High Resource Usage';
}

export function fetchHostSystemMetrics(): Promise<HostSystemMetricsResponse> {
  return authedRequest<HostSystemMetricsResponse>('/api/system/metrics', 'GET');
}

export interface PlayZoneRiddleData {
  riddle: string;
  answer: string;
  aliases: string[];
  hints: string[];
  explanation: string;
}

export interface PlayZoneWordData {
  word: string;
  category: string;
  clue: string;
  hints: string[];
}

export interface PlayZoneQuizPackData {
  topic: string;
  questions: MCQQuestion[];
}

export function callPlayZoneAI<T = Record<string, unknown>>(params: {
  action:
    | 'quiz_pack'
    | 'riddle'
    | 'word_puzzle'
    | 'twenty_questions_host'
    | 'twenty_questions_guesser'
    | 'coach_hint';
  difficulty?: 'easy' | 'medium' | 'hard';
  language?: LanguageCode;
  topic?: string;
  previous?: string[];
  secret?: string;
  question?: string;
  questionCount?: number;
  history?: Array<{ q: string; a: string }>;
  questionNumber?: number;
  game?: string;
  stateSummary?: string;
}): Promise<{ action: string; data: T }> {
  return authedRequest<{ action: string; data: T }>('/api/ai/playzone', 'POST', params);
}

// ============================================================================
// Universal Voice Control & App Launcher API Client
// ============================================================================
export type VoiceLauncherAppCategory =
  | 'browser'
  | 'editor'
  | 'system'
  | 'productivity'
  | 'media'
  | 'communication'
  | 'folder';

export type VoiceLauncherSettingKey =
  | 'windows_settings'
  | 'control_panel'
  | 'task_manager'
  | 'file_explorer'
  | 'bluetooth'
  | 'wifi'
  | 'display'
  | 'sound'
  | 'personalization';

export interface VoiceLauncherAppEntry {
  id: string;
  name: string;
  category: VoiceLauncherAppCategory;
  aliases: string[];
  installed: boolean;
  source: 'system_scan' | 'start_menu' | 'desktop_file' | 'workspace_folder' | 'catalog';
  platformSupport: string;
  canClose: boolean;
  webFallbackUrl?: string;
}

export interface VoiceLauncherSystemSetting {
  key: VoiceLauncherSettingKey;
  label: string;
  description: string;
  windowsUri: string;
  requiredPermission: AutomationPermissionKey;
  sensitive: boolean;
  aliases: string[];
}

export interface VoiceLauncherWorkspaceItem {
  name: string;
  relativePath: string;
  type: 'file' | 'folder';
  sizeBytes: number;
  updatedAt: string;
}

export interface VoiceLauncherRegistryData {
  platform: 'windows' | 'macos' | 'linux';
  rawPlatform: string;
  osLabel: string;
  hasDesktopGui: boolean;
  scannedAt: string;
  workspaceRoot: string;
  installedCount: number;
  missingCount: number;
  apps: VoiceLauncherAppEntry[];
  systemSettings: VoiceLauncherSystemSetting[];
  recentProjects: VoiceLauncherWorkspaceItem[];
}

export interface VoiceShortcutAction {
  kind: 'open_app' | 'open_system_setting' | 'open_folder' | 'volume' | 'brightness';
  target: string;
  value?: string;
}

export interface CustomVoiceShortcut {
  id: string;
  phrase: string;
  label: string;
  actions: VoiceShortcutAction[];
  createdAt: string;
}

export interface VoiceLauncherIntentResult {
  intent:
    | 'open_app'
    | 'open_multiple'
    | 'switch_app'
    | 'close_app'
    | 'open_system_setting'
    | 'volume'
    | 'brightness'
    | 'search_files'
    | 'open_folder'
    | 'open_project'
    | 'run_shortcut'
    | 'blocked_destructive'
    | 'not_found';
  confidence: number;
  detectedLanguage: LanguageCode;
  targets: string[];
  appMatches: VoiceLauncherAppEntry[];
  settingKey?: VoiceLauncherSettingKey;
  direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
  numericValue?: number;
  searchQuery?: string;
  shortcutId?: string;
  requiresConfirmation: boolean;
  blockedReason?: string;
  spokenResponse: string;
  suggestions: VoiceLauncherAppEntry[];
}

export interface VoiceLauncherExecResult {
  success: boolean;
  supported: boolean;
  requiresConfirmation?: boolean;
  blocked?: boolean;
  platform: 'windows' | 'macos' | 'linux';
  requiredPermission: AutomationPermissionKey;
  summary: string;
  spokenFeedback: string;
  launchedApps?: Array<{ id: string; name: string; webFallbackUrl?: string }>;
  details?: Record<string, unknown>;
}

export function fetchVoiceLauncherRegistry(): Promise<VoiceLauncherRegistryData> {
  return authedRequest<VoiceLauncherRegistryData>('/api/voice-launcher/registry', 'GET');
}

export function rescanVoiceLauncherRegistry(): Promise<VoiceLauncherRegistryData> {
  return authedRequest<VoiceLauncherRegistryData>('/api/voice-launcher/scan', 'POST', {});
}

export function parseVoiceLauncherIntent(params: {
  utterance: string;
  language: LanguageCode;
  shortcuts: Array<Pick<CustomVoiceShortcut, 'id' | 'phrase' | 'label' | 'actions'>>;
}): Promise<VoiceLauncherIntentResult> {
  return authedRequest<VoiceLauncherIntentResult>('/api/voice-launcher/intent', 'POST', params);
}

export function executeVoiceLauncher(params: {
  action:
    | 'open_app'
    | 'open_multiple'
    | 'switch_app'
    | 'close_app'
    | 'open_system_setting'
    | 'volume'
    | 'brightness'
    | 'open_folder'
    | 'create_folder';
  appIds?: string[];
  settingKey?: VoiceLauncherSettingKey;
  direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
  numericValue?: number;
  folderName?: string;
  confirmed?: boolean;
  grantedPermissions: AutomationPermissionKey[];
}): Promise<VoiceLauncherExecResult> {
  return authedRequest<VoiceLauncherExecResult>('/api/voice-launcher/execute', 'POST', params);
}

export function searchVoiceLauncherFiles(query: string): Promise<{
  query: string;
  items: VoiceLauncherWorkspaceItem[];
}> {
  return authedRequest<{ query: string; items: VoiceLauncherWorkspaceItem[] }>(
    '/api/voice-launcher/search-files',
    'POST',
    { query }
  );
}

// ============================================================================
// Smart Signup & Quick Login — Mobile OTP Authentication API Client
// ============================================================================
export interface DirectMobileAuthResponse {
  token: string;
  profile: UserProfile & { phoneMasked?: string; authProvider?: 'mobile_otp' };
  isNewUser: boolean;
}

export async function directSignupApi(params: {
  username?: string;
  mobile?: string;
}): Promise<DirectMobileAuthResponse> {
  const resp = await fetch('/api/mobile-auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    error?: string;
    accountExists?: boolean;
  } & DirectMobileAuthResponse;
  if (!resp.ok) {
    const err = new Error(data.error || 'Could not create account.') as Error & {
      accountExists?: boolean;
    };
    err.accountExists = data.accountExists;
    throw err;
  }
  return data;
}

export async function directLoginApi(params: {
  identifier: string;
}): Promise<DirectMobileAuthResponse> {
  const resp = await fetch('/api/mobile-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    error?: string;
    accountExists?: boolean;
  } & DirectMobileAuthResponse;
  if (!resp.ok) {
    const err = new Error(data.error || 'Sign-in failed.') as Error & {
      accountExists?: boolean;
    };
    err.accountExists = data.accountExists;
    throw err;
  }
  return data;
}

export function logoutMobileSessionApi(): Promise<{ ok: boolean }> {
  return authedRequest<{ ok: boolean }>('/api/mobile-auth/logout', 'POST', {});
}

export interface MobileWorkspaceBundle {
  profile: UserProfile & { phoneMasked?: string; authProvider?: 'mobile_otp' };
  collections: Record<string, Array<Record<string, unknown>>>;
}

export function fetchMobileBundleApi(): Promise<MobileWorkspaceBundle> {
  return authedRequest<MobileWorkspaceBundle>('/api/mobile-auth/me', 'GET');
}

export function patchMobileProfileApi(
  patch: Record<string, unknown>
): Promise<{ profile: UserProfile }> {
  return authedRequest<{ profile: UserProfile }>('/api/mobile-auth/profile', 'PATCH', patch);
}

export function createMobileItemApi<T>(
  collection: string,
  payload: Record<string, unknown>
): Promise<{ item: T; items: T[] }> {
  return authedRequest<{ item: T; items: T[] }>(
    `/api/mobile-auth/data/${encodeURIComponent(collection)}`,
    'POST',
    payload
  );
}

export function updateMobileItemApi<T>(
  collection: string,
  id: string,
  patch: Record<string, unknown>
): Promise<{ item: T; items: T[] }> {
  return authedRequest<{ item: T; items: T[] }>(
    `/api/mobile-auth/data/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
    'PATCH',
    patch
  );
}

export function deleteMobileItemApi(collection: string, id: string): Promise<{ ok: boolean }> {
  return authedRequest<{ ok: boolean }>(
    `/api/mobile-auth/data/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
    'DELETE'
  );
}

export function clearMobileCollectionApi(collection: string): Promise<{ ok: boolean }> {
  return authedRequest<{ ok: boolean }>(
    `/api/mobile-auth/data/${encodeURIComponent(collection)}`,
    'DELETE'
  );
}


