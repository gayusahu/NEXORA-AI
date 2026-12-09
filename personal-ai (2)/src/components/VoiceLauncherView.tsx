import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Mic,
  MicOff,
  Radio,
  Volume2,
  Volume1,
  VolumeX,
  Sun,
  Moon,
  RefreshCw,
  Search,
  Play,
  ExternalLink,
  X,
  Check,
  ShieldAlert,
  ShieldCheck,
  FolderOpen,
  FolderPlus,
  FileText,
  History,
  Plus,
  Trash2,
  Sliders,
  Monitor,
  Bluetooth,
  Wifi,
  Cpu,
  Palette,
  Settings,
  ArrowUpRight,
  Zap,
  Send,
  AlertTriangle,
  AppWindow,
  Layers,
  Globe,
  Code2,
  MessageSquare,
  Music,
  Wrench,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import {
  fetchVoiceLauncherRegistry,
  rescanVoiceLauncherRegistry,
  parseVoiceLauncherIntent,
  executeVoiceLauncher,
  searchVoiceLauncherFiles,
  type VoiceLauncherRegistryData,
  type VoiceLauncherAppEntry,
  type VoiceLauncherSettingKey,
  type VoiceLauncherIntentResult,
  type VoiceLauncherWorkspaceItem,
  type CustomVoiceShortcut,
  type VoiceShortcutAction,
  type AutomationPermissionKey,
} from '../lib/api';
import type { LanguageCode } from '../types/persona';

interface RecentAppRecord {
  id: string;
  name: string;
  category: VoiceLauncherAppEntry['category'];
  openedAt: string;
  webFallbackUrl?: string;
}

interface CommandHistoryRecord {
  id: string;
  utterance: string;
  intent: string;
  language: LanguageCode;
  status: 'executed' | 'needs_confirmation' | 'blocked' | 'unavailable' | 'not_found';
  response: string;
  timestamp: string;
}

interface PendingConfirmationState {
  label: string;
  reason: string;
  action:
    | 'open_app'
    | 'open_multiple'
    | 'switch_app'
    | 'close_app'
    | 'open_system_setting'
    | 'volume'
    | 'brightness'
    | 'open_folder';
  appIds?: string[];
  settingKey?: VoiceLauncherSettingKey;
  direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
  numericValue?: number;
  folderName?: string;
}

type PipelineStage =
  | 'idle'
  | 'speech'
  | 'intent'
  | 'identify'
  | 'permission'
  | 'execute'
  | 'feedback';

const PIPELINE_STEPS: Array<{ id: PipelineStage; label: string }> = [
  { id: 'speech', label: 'Speech' },
  { id: 'intent', label: 'Intent' },
  { id: 'identify', label: 'App / System' },
  { id: 'permission', label: 'Permission' },
  { id: 'execute', label: 'Execute' },
  { id: 'feedback', label: 'Voice Reply' },
];

const DEFAULT_SHORTCUTS: CustomVoiceShortcut[] = [
  {
    id: 'sc_coding_mode',
    phrase: 'coding mode',
    label: 'Start Coding Workspace',
    actions: [
      { kind: 'open_app', target: 'vscode' },
      { kind: 'open_app', target: 'chrome' },
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'sc_system_check',
    phrase: 'system checkup',
    label: 'Open Task Manager & Settings',
    actions: [
      { kind: 'open_system_setting', target: 'task_manager' },
      { kind: 'open_system_setting', target: 'windows_settings' },
    ],
    createdAt: new Date().toISOString(),
  },
];

const EXAMPLE_COMMANDS = [
  'Open VS Code',
  'Chrome kholo',
  'Mujhe Chrome open karke do',
  'Open Bluetooth settings',
  'Open Task Manager',
  'Volume badhao',
  'Open Chrome and VS Code',
  'Search file project',
];

const SETTING_ICONS: Record<VoiceLauncherSettingKey, React.ComponentType<{ className?: string }>> = {
  windows_settings: Settings,
  control_panel: Sliders,
  task_manager: Cpu,
  file_explorer: FolderOpen,
  bluetooth: Bluetooth,
  wifi: Wifi,
  display: Monitor,
  sound: Volume2,
  personalization: Palette,
};

const CATEGORY_ICONS: Record<VoiceLauncherAppEntry['category'], React.ComponentType<{ className?: string }>> = {
  browser: Globe,
  editor: Code2,
  system: Wrench,
  productivity: Layers,
  media: Music,
  communication: MessageSquare,
  folder: FolderOpen,
};

function loadJsonList<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function VoiceLauncherView() {
  const {
    activeUid,
    profile,
    voice,
    speakerEnabled,
    securityPolicy,
    setMasterAutomationAllowed,
    setSecurityPermission,
    saveProfilePatch,
    toggleWakeWordMode,
    setActivePage,
    pushToast,
    voiceLauncherSignal,
    clearVoiceLauncherSignal,
  } = usePersona();

  const uid = activeUid || 'guest';
  const assistantName = profile?.assistantName || 'NEXORA';
  const wakeWord = profile?.wakeWord || `Hey ${assistantName}`;
  const language: LanguageCode = profile?.preferredLanguage || 'English';

  const [registry, setRegistry] = useState<VoiceLauncherRegistryData | null>(null);
  const [loadingRegistry, setLoadingRegistry] = useState(true);
  const [scanning, setScanning] = useState(false);

  const [activeTab, setActiveTab] = useState<'launcher' | 'recent' | 'shortcuts' | 'history'>('launcher');
  const [commandInput, setCommandInput] = useState('');
  const [appSearch, setAppSearch] = useState('');
  const [appFilter, setAppFilter] = useState<'all' | 'installed' | 'missing'>('all');

  // Pipeline & Live Feedback
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('idle');
  const [processing, setProcessing] = useState(false);
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastIntent, setLastIntent] = useState<VoiceLauncherIntentResult | null>(null);
  const [assistantReply, setAssistantReply] = useState(
    'Tap the microphone or type a command in English, Hindi, or Hinglish.'
  );
  const [statusTone, setStatusTone] = useState<'info' | 'success' | 'warning' | 'error'>('info');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmationState | null>(null);

  // File search & new folder
  const [fileQuery, setFileQuery] = useState('');
  const [fileResults, setFileResults] = useState<VoiceLauncherWorkspaceItem[]>([]);
  const [searchingFiles, setSearchingFiles] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Persisted per-user records
  const [recentApps, setRecentApps] = useState<RecentAppRecord[]>(() =>
    loadJsonList<RecentAppRecord>(`nexora_vl_recent_${uid}`, [])
  );
  const [commandHistory, setCommandHistory] = useState<CommandHistoryRecord[]>(() =>
    loadJsonList<CommandHistoryRecord>(`nexora_vl_history_${uid}`, [])
  );
  const [shortcuts, setShortcuts] = useState<CustomVoiceShortcut[]>(() =>
    loadJsonList<CustomVoiceShortcut>(`nexora_vl_shortcuts_${uid}`, DEFAULT_SHORTCUTS)
  );
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  // Shortcut builder state
  const [scPhrase, setScPhrase] = useState('');
  const [scLabel, setScLabel] = useState('');
  const [scKind, setScKind] = useState<VoiceShortcutAction['kind']>('open_app');
  const [scTarget, setScTarget] = useState('chrome');

  const lastHandledSignalIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRecentApps(loadJsonList<RecentAppRecord>(`nexora_vl_recent_${uid}`, []));
    setCommandHistory(loadJsonList<CommandHistoryRecord>(`nexora_vl_history_${uid}`, []));
    setShortcuts(loadJsonList<CustomVoiceShortcut>(`nexora_vl_shortcuts_${uid}`, DEFAULT_SHORTCUTS));
  }, [uid]);

  const grantedPermissions = useMemo<AutomationPermissionKey[]>(() => {
    if (!securityPolicy.securityAllowed || !securityPolicy.automationAllowed) return [];
    const perms: AutomationPermissionKey[] = [];
    const p = securityPolicy.permissions;
    if (p.open_close_apps) perms.push('open_close_apps');
    if (p.manage_files) perms.push('manage_files');
    if (p.system_settings) perms.push('system_settings');
    if (p.volume_brightness) perms.push('volume_brightness');
    if (p.wifi_bluetooth) perms.push('wifi_bluetooth');
    if (p.launch_apps) perms.push('launch_apps');
    if (p.system_operations) perms.push('system_operations');
    return perms;
  }, [securityPolicy]);

  const automationReady = securityPolicy.securityAllowed && securityPolicy.automationAllowed;

  const speakFeedback = useCallback(
    (text: string) => {
      if (!speakerEnabled || !text.trim()) return;
      voice.speak(text);
    },
    [speakerEnabled, voice]
  );

  const recordRecentApp = useCallback(
    (app: { id: string; name: string; category?: VoiceLauncherAppEntry['category']; webFallbackUrl?: string }) => {
      setRecentApps((prev) => {
        const next: RecentAppRecord[] = [
          {
            id: app.id,
            name: app.name,
            category: app.category || 'productivity',
            openedAt: new Date().toISOString(),
            webFallbackUrl: app.webFallbackUrl,
          },
          ...prev.filter((r) => r.id !== app.id),
        ].slice(0, 12);
        saveJsonList(`nexora_vl_recent_${uid}`, next);
        return next;
      });
    },
    [uid]
  );

  const appendHistory = useCallback(
    (entry: Omit<CommandHistoryRecord, 'id' | 'timestamp'>) => {
      setCommandHistory((prev) => {
        const next: CommandHistoryRecord[] = [
          {
            ...entry,
            id: `vlh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 60);
        saveJsonList(`nexora_vl_history_${uid}`, next);
        return next;
      });
    },
    [uid]
  );

  const loadRegistry = useCallback(async (force = false) => {
    if (force) setScanning(true);
    else setLoadingRegistry(true);
    try {
      const data = force ? await rescanVoiceLauncherRegistry() : await fetchVoiceLauncherRegistry();
      setRegistry(data);
      setFileResults(data.recentProjects);
      if (force) {
        pushToast('success', `Scanned device: ${data.installedCount} installed apps/folders detected.`);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to scan applications.');
    } finally {
      setLoadingRegistry(false);
      setScanning(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadRegistry(false);
  }, [loadRegistry]);

  // Enable full safe launcher permissions in one click
  const enableSafeLauncherPermissions = async () => {
    await setMasterAutomationAllowed(true);
    await setSecurityPermission('launch_apps', true);
    await setSecurityPermission('open_close_apps', true);
    await setSecurityPermission('system_settings', true);
    await setSecurityPermission('volume_brightness', true);
    await setSecurityPermission('wifi_bluetooth', true);
    await setSecurityPermission('manage_files', true);
    pushToast('success', 'Universal Voice Control & App Launcher permissions enabled.');
  };

  // Direct execution helper
  const runVerifiedExecution = useCallback(
    async (
      payload: PendingConfirmationState,
      confirmed: boolean,
      utteranceLabel?: string
    ) => {
      setPipelineStage('permission');
      setProcessing(true);
      try {
        setPipelineStage('execute');
        const res = await executeVoiceLauncher({
          action: payload.action,
          appIds: payload.appIds,
          settingKey: payload.settingKey,
          direction: payload.direction,
          numericValue: payload.numericValue,
          folderName: payload.folderName,
          confirmed,
          grantedPermissions,
        });

        if (res.requiresConfirmation) {
          setPendingConfirm(payload);
          setStatusTone('warning');
          setAssistantReply(res.summary);
          setPipelineStage('permission');
          speakFeedback(res.spokenFeedback);
          if (utteranceLabel) {
            appendHistory({
              utterance: utteranceLabel,
              intent: payload.action,
              language,
              status: 'needs_confirmation',
              response: res.summary,
            });
          }
          return;
        }

        setPendingConfirm(null);
        setPipelineStage('feedback');
        setAssistantReply(res.summary);
        setStatusTone(res.success ? 'success' : res.blocked ? 'warning' : 'info');
        speakFeedback(res.spokenFeedback);

        if (res.launchedApps && res.launchedApps.length > 0) {
          for (const launched of res.launchedApps) {
            const meta = registry?.apps.find((a) => a.id === launched.id);
            recordRecentApp({
              id: launched.id,
              name: launched.name,
              category: meta?.category,
              webFallbackUrl: launched.webFallbackUrl,
            });
          }
        }

        if (payload.action === 'open_folder' && res.details?.recentProjects) {
          void loadRegistry(false);
        }

        if (utteranceLabel) {
          appendHistory({
            utterance: utteranceLabel,
            intent: payload.action,
            language,
            status: res.success ? 'executed' : res.blocked ? 'blocked' : 'unavailable',
            response: res.summary,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Execution failed.';
        setStatusTone('error');
        setAssistantReply(msg);
        speakFeedback('Sorry, I could not complete that command.');
      } finally {
        setProcessing(false);
      }
    },
    [appendHistory, grantedPermissions, language, loadRegistry, recordRecentApp, registry?.apps, speakFeedback]
  );

  // Full Voice / Text Workflow: Speech -> Intent -> Identify -> Permission -> Execute -> Feedback
  const processVoiceCommand = useCallback(
    async (rawUtterance: string) => {
      const utterance = rawUtterance.trim();
      if (!utterance) return;

      setLastTranscript(utterance);
      setPendingConfirm(null);
      setLastIntent(null);
      setProcessing(true);
      setPipelineStage('intent');

      try {
        const intentResult = await parseVoiceLauncherIntent({
          utterance,
          language,
          shortcuts: shortcuts.map((s) => ({
            id: s.id,
            phrase: s.phrase,
            label: s.label,
            actions: s.actions,
          })),
        });

        setLastIntent(intentResult);
        setPipelineStage('identify');

        // 1. Blocked terminal / destructive command
        if (intentResult.intent === 'blocked_destructive') {
          const reason =
            intentResult.blockedReason ||
            'Destructive operations and raw terminal commands cannot be executed directly via voice.';
          setStatusTone('error');
          setAssistantReply(reason);
          setPipelineStage('permission');
          speakFeedback(intentResult.spokenResponse);
          appendHistory({
            utterance,
            intent: 'blocked_destructive',
            language: intentResult.detectedLanguage,
            status: 'blocked',
            response: reason,
          });
          setProcessing(false);
          return;
        }

        // 2. Custom Voice Shortcut
        if (intentResult.intent === 'run_shortcut' && intentResult.shortcutId) {
          const sc = shortcuts.find((s) => s.id === intentResult.shortcutId);
          if (sc) {
            setAssistantReply(`Running shortcut "${sc.label}" (${sc.actions.length} step${sc.actions.length === 1 ? '' : 's'}).`);
            setStatusTone('info');
            speakFeedback(intentResult.spokenResponse);
            for (const act of sc.actions) {
              if (act.kind === 'open_app') {
                await runVerifiedExecution(
                  { label: `Open ${act.target}`, reason: `Custom shortcut "${sc.label}"`, action: 'open_app', appIds: [act.target] },
                  false
                );
              } else if (act.kind === 'open_system_setting') {
                await runVerifiedExecution(
                  {
                    label: `Open ${act.target}`,
                    reason: `Custom shortcut "${sc.label}"`,
                    action: 'open_system_setting',
                    settingKey: act.target as VoiceLauncherSettingKey,
                  },
                  false
                );
              } else if (act.kind === 'open_folder') {
                await runVerifiedExecution(
                  { label: `Open folder ${act.target}`, reason: `Custom shortcut "${sc.label}"`, action: 'open_folder', folderName: act.target },
                  false
                );
              } else if (act.kind === 'volume' || act.kind === 'brightness') {
                await runVerifiedExecution(
                  {
                    label: `Adjust ${act.kind}`,
                    reason: `Custom shortcut "${sc.label}"`,
                    action: act.kind,
                    direction: (act.value as 'up' | 'down' | 'mute' | 'unmute') || 'up',
                  },
                  false
                );
              }
            }
            appendHistory({
              utterance,
              intent: `shortcut:${sc.label}`,
              language: intentResult.detectedLanguage,
              status: 'executed',
              response: `Executed shortcut "${sc.label}".`,
            });
            setProcessing(false);
            return;
          }
        }

        // 3. File Search
        if (intentResult.intent === 'search_files') {
          const q = intentResult.searchQuery || utterance;
          setFileQuery(q);
          setActiveTab('recent');
          setPipelineStage('execute');
          const res = await searchVoiceLauncherFiles(q);
          setFileResults(res.items);
          const msg = `Found ${res.items.length} file/folder match${res.items.length === 1 ? '' : 'es'} for "${q}".`;
          setAssistantReply(msg);
          setStatusTone('success');
          setPipelineStage('feedback');
          speakFeedback(msg);
          appendHistory({
            utterance,
            intent: 'search_files',
            language: intentResult.detectedLanguage,
            status: 'executed',
            response: msg,
          });
          setProcessing(false);
          return;
        }

        // 4. Open recent project / folder
        if (intentResult.intent === 'open_project' || intentResult.intent === 'open_folder') {
          const folderName = intentResult.targets[0] || '';
          await runVerifiedExecution(
            {
              label: folderName ? `Open project "${folderName}"` : 'Open workspace folder',
              reason: 'Authorized workspace folder access',
              action: 'open_folder',
              folderName,
            },
            true,
            utterance
          );
          return;
        }

        // 5. System Setting
        if (intentResult.intent === 'open_system_setting' && intentResult.settingKey) {
          const meta = registry?.systemSettings.find((s) => s.key === intentResult.settingKey);
          const payload: PendingConfirmationState = {
            label: `Open ${meta?.label || intentResult.settingKey}`,
            reason: meta?.sensitive
              ? `${meta.label} modifies connectivity/device radios and requires confirmation.`
              : `Open ${meta?.label || 'system settings'}.`,
            action: 'open_system_setting',
            settingKey: intentResult.settingKey,
          };
          if (intentResult.requiresConfirmation) {
            setPendingConfirm(payload);
            setPipelineStage('permission');
            setStatusTone('warning');
            setAssistantReply(intentResult.spokenResponse);
            speakFeedback(intentResult.spokenResponse);
            appendHistory({
              utterance,
              intent: 'open_system_setting',
              language: intentResult.detectedLanguage,
              status: 'needs_confirmation',
              response: intentResult.spokenResponse,
            });
            setProcessing(false);
            return;
          }
          await runVerifiedExecution(payload, false, utterance);
          return;
        }

        // 6. Volume / Brightness
        if (intentResult.intent === 'volume' || intentResult.intent === 'brightness') {
          await runVerifiedExecution(
            {
              label: `${intentResult.intent === 'volume' ? 'Volume' : 'Brightness'} (${intentResult.direction || 'up'})`,
              reason: 'Safe audio/display control',
              action: intentResult.intent,
              direction: intentResult.direction,
              numericValue: intentResult.numericValue,
            },
            true,
            utterance
          );
          return;
        }

        // 7. Close App (ALWAYS requires explicit confirmation)
        if (intentResult.intent === 'close_app' && intentResult.appMatches.length > 0) {
          const target = intentResult.appMatches[0];
          setPendingConfirm({
            label: `Close ${target.name}`,
            reason: 'Closing an active application can lose unsaved work. Confirm before proceeding.',
            action: 'close_app',
            appIds: [target.id],
          });
          setPipelineStage('permission');
          setStatusTone('warning');
          setAssistantReply(`Confirm closing ${target.name}?`);
          speakFeedback(intentResult.spokenResponse);
          appendHistory({
            utterance,
            intent: 'close_app',
            language: intentResult.detectedLanguage,
            status: 'needs_confirmation',
            response: `Awaiting confirmation to close ${target.name}.`,
          });
          setProcessing(false);
          return;
        }

        // 8. Switch App
        if (intentResult.intent === 'switch_app' && intentResult.appMatches.length > 0) {
          const target = intentResult.appMatches[0];
          await runVerifiedExecution(
            {
              label: `Switch to ${target.name}`,
              reason: 'Focus running desktop window',
              action: 'switch_app',
              appIds: [target.id],
            },
            true,
            utterance
          );
          return;
        }

        // 9. Open Single or Multiple Verified Apps
        if (
          (intentResult.intent === 'open_app' || intentResult.intent === 'open_multiple') &&
          intentResult.appMatches.length > 0
        ) {
          const ids = intentResult.appMatches.map((a) => a.id);
          const names = intentResult.appMatches.map((a) => a.name).join(' & ');
          await runVerifiedExecution(
            {
              label: `Open ${names}`,
              reason: 'Launch verified application(s)',
              action: ids.length > 1 ? 'open_multiple' : 'open_app',
              appIds: ids,
            },
            true,
            utterance
          );
          return;
        }

        // 10. Not Recognized -> Application Search Fallback
        setPipelineStage('feedback');
        setStatusTone('warning');
        setAssistantReply(
          intentResult.spokenResponse ||
            `I didn't recognize an installed app for "${utterance}". Use the App Search below.`
        );
        setAppSearch(utterance.replace(/^(open|start|launch|kholo)\s+/i, '').trim());
        setActiveTab('launcher');
        speakFeedback(intentResult.spokenResponse);
        appendHistory({
          utterance,
          intent: 'not_found',
          language: intentResult.detectedLanguage,
          status: 'not_found',
          response: intentResult.spokenResponse,
        });
        window.setTimeout(() => searchInputRef.current?.focus(), 100);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to understand command.';
        setStatusTone('error');
        setAssistantReply(msg);
      } finally {
        setProcessing(false);
      }
    },
    [appendHistory, language, registry?.systemSettings, runVerifiedExecution, shortcuts, speakFeedback]
  );

  // Consume global voice signals routed into Voice Launcher
  useEffect(() => {
    if (!voiceLauncherSignal || voiceLauncherSignal.id === lastHandledSignalIdRef.current) return;
    lastHandledSignalIdRef.current = voiceLauncherSignal.id;
    const text = voiceLauncherSignal.utterance;
    clearVoiceLauncherSignal();
    void processVoiceCommand(text);
  }, [clearVoiceLauncherSignal, processVoiceCommand, voiceLauncherSignal]);

  // Reflect live listening stage
  useEffect(() => {
    if (voice.isListening) {
      setPipelineStage('speech');
    }
  }, [voice.isListening]);

  const handleCommandFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim() || processing) return;
    const text = commandInput.trim();
    setCommandInput('');
    void processVoiceCommand(text);
  };

  const handleFileSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchingFiles(true);
    try {
      const res = await searchVoiceLauncherFiles(fileQuery);
      setFileResults(res.items);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearchingFiles(false);
    }
  };

  const handleCreateProjectFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const name = newFolderName.trim();
    setNewFolderName('');
    await runVerifiedExecution(
      {
        label: `Create folder "${name}"`,
        reason: 'Create authorized project folder',
        action: 'open_folder',
        folderName: name,
      },
      true,
      `Create folder ${name}`
    );
    await loadRegistry(true);
  };

  const handleAddShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scPhrase.trim() || !scLabel.trim() || !scTarget.trim()) return;
    const nextItem: CustomVoiceShortcut = {
      id: `sc_${Date.now()}`,
      phrase: scPhrase.trim().toLowerCase(),
      label: scLabel.trim(),
      actions: [
        {
          kind: scKind,
          target: scTarget.trim(),
          ...(scKind === 'volume' || scKind === 'brightness' ? { value: scTarget.trim() } : {}),
        },
      ],
      createdAt: new Date().toISOString(),
    };
    const nextList = [nextItem, ...shortcuts];
    setShortcuts(nextList);
    saveJsonList(`nexora_vl_shortcuts_${uid}`, nextList);
    setScPhrase('');
    setScLabel('');
    pushToast('success', `Saved custom voice shortcut "${nextItem.phrase}".`);
  };

  const handleDeleteShortcut = (id: string) => {
    const nextList = shortcuts.filter((s) => s.id !== id);
    setShortcuts(nextList);
    saveJsonList(`nexora_vl_shortcuts_${uid}`, nextList);
  };

  const filteredApps = useMemo(() => {
    const list = registry?.apps || [];
    const q = appSearch.trim().toLowerCase();
    return list.filter((a) => {
      if (appFilter === 'installed' && !a.installed) return false;
      if (appFilter === 'missing' && a.installed) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.aliases.some((al) => al.toLowerCase().includes(q))
      );
    });
  }, [appFilter, appSearch, registry?.apps]);

  const liveBars =
    voice.audioLevels.length >= 8
      ? voice.audioLevels.slice(0, 8)
      : [0.22, 0.54, 0.8, 0.62, 0.92, 0.65, 0.78, 0.35];

  const activeStepIndex = PIPELINE_STEPS.findIndex((s) => s.id === pipelineStage);

  return (
    <div className="space-y-6">
      {/* TOP VISIBLE MICROPHONE, LANGUAGE & SECURITY STATUS BAR */}
      <section className="nx-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#38D9FF]/20 to-[#A78BFA]/20 border border-[#38D9FF]/40 flex items-center justify-center shrink-0">
            <AppWindow className="w-5 h-5 text-[#38D9FF]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
                Universal Voice Control &amp; App Launcher
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  voice.micMuted
                    ? 'text-[#FF5C70]'
                    : voice.isListening
                      ? 'text-[#00D68F]'
                      : 'text-[#38D9FF]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    voice.micMuted
                      ? 'bg-[#FF5C70]'
                      : voice.isListening
                        ? 'bg-[#00D68F] animate-pulse'
                        : 'bg-[#38D9FF]'
                  }`}
                />
                {voice.micMuted
                  ? 'Voice Listening Disabled'
                  : voice.wakeModeActive
                    ? `Wake Word Active ("${wakeWord}")`
                    : voice.isListening
                      ? 'Microphone Listening'
                      : 'Microphone Standby'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-0.5">
              Open apps, Windows 10/11 system settings, folders, and shortcuts in English, Hindi, or Hinglish.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Language Switcher */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5 text-xs">
            {(['English', 'Hindi', 'Hinglish'] as LanguageCode[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => void saveProfilePatch({ preferredLanguage: lang })}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  language === lang
                    ? 'bg-[#38D9FF] text-[#090E1C]'
                    : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          {/* Disable / Enable Voice Listening Anytime */}
          <button
            type="button"
            onClick={voice.toggleMicMute}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              voice.micMuted
                ? 'border-[#FF5C70]/50 bg-[#FF5C70]/12 text-[#FF5C70]'
                : 'border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-[#F4F7FF] hover:border-[#38D9FF]/50'
            }`}
          >
            {voice.micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#00D68F]" />}
            <span>{voice.micMuted ? 'Enable Voice' : 'Disable Listening'}</span>
          </button>

          {/* OS Permission Quick Action */}
          {!automationReady ? (
            <button
              type="button"
              onClick={() => void enableSafeLauncherPermissions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00D68F] text-[#090E1C] text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Authorize Launcher</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActivePage('security')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00D68F]/40 bg-[#00D68F]/10 text-[#059669] dark:text-[#00D68F] text-xs font-medium cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Permissions Active</span>
            </button>
          )}
        </div>
      </section>

      {/* CENTRAL ANIMATED MICROPHONE HUB & LIVE TRANSCRIPTION */}
      <section className="nx-card p-6 sm:p-8 flex flex-col items-center text-center space-y-5">
        {/* Animated Glowing Microphone Core */}
        <div className="relative flex items-center justify-center w-40 h-40">
          <div
            className={`absolute -inset-3 rounded-full blur-2xl transition-all duration-500 ${
              voice.isListening
                ? 'bg-[radial-gradient(circle,rgba(56,217,255,0.5)_0%,rgba(167,139,250,0.22)_55%,transparent_75%)] scale-105'
                : processing
                  ? 'bg-[radial-gradient(circle,rgba(167,139,250,0.46)_0%,rgba(56,217,255,0.18)_55%,transparent_75%)] scale-105'
                  : 'bg-[radial-gradient(circle,rgba(56,217,255,0.24)_0%,transparent_72%)] nx-orb-breathe'
            }`}
          />
          <div
            className={`absolute inset-1 rounded-full border ${
              voice.isListening
                ? 'border-[#38D9FF]/80 animate-ping'
                : 'border-[#38D9FF]/30 nx-orb-spin'
            }`}
          />
          <button
            type="button"
            disabled={processing}
            onClick={() => {
              if (voice.micMuted) voice.setMicMuted(false);
              if (voice.isListening) voice.stopListening();
              else voice.startSingleCommand();
            }}
            aria-label={voice.isListening ? 'Stop voice capture' : 'Start voice launcher command'}
            className={`relative z-10 w-28 h-28 rounded-full border border-[#38D9FF]/55 flex flex-col items-center justify-center text-[#F4F7FF] transition-all hover:scale-105 active:scale-95 cursor-pointer ${
              voice.isListening
                ? 'bg-gradient-to-br from-[#38D9FF] via-[#0EA5E9] to-[#2563EB] shadow-[0_0_56px_rgba(56,217,255,0.58)]'
                : processing
                  ? 'bg-gradient-to-br from-[#A78BFA] via-[#6366F1] to-[#0EA5E9] shadow-[0_0_48px_rgba(167,139,250,0.5)]'
                  : 'bg-gradient-to-br from-[#0D2B45] via-[#134E73] to-[#0B1C34] shadow-[0_0_44px_rgba(56,217,255,0.3)]'
            }`}
          >
            {voice.isListening ? (
              <div className="flex items-center gap-1 h-10" aria-hidden="true">
                {liveBars.map((lvl, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-[#F4F7FF] transition-all duration-100"
                    style={{ height: `${Math.round(8 + Math.max(0.16, Math.min(1, lvl)) * 28)}px` }}
                  />
                ))}
              </div>
            ) : processing ? (
              <RefreshCw className="w-7 h-7 animate-spin text-[#F4F7FF]" />
            ) : voice.micMuted ? (
              <MicOff className="w-7 h-7 text-[#8EA6C5]" />
            ) : (
              <Mic className="w-8 h-8 text-[#38D9FF]" />
            )}
          </button>
        </div>

        {/* Voice Controls Row */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={processing}
            onClick={() => {
              if (voice.micMuted) voice.setMicMuted(false);
              if (voice.isListening) voice.stopListening();
              else voice.startSingleCommand();
            }}
            className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold cursor-pointer ${
              voice.isListening
                ? 'bg-[#FF5C70] text-[#F4F7FF]'
                : 'nx-btn-cyan'
            }`}
          >
            {voice.isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{voice.isListening ? 'Stop Listening' : 'Speak Command'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleWakeWordMode()}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
              voice.wakeModeActive
                ? 'border-[#38D9FF]/60 bg-[#38D9FF]/15 text-[#0284C7] dark:text-[#38D9FF]'
                : 'border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${voice.wakeModeActive ? 'animate-pulse text-[#38D9FF]' : ''}`} />
            <span>
              {voice.wakeModeActive ? `Wake Active ("${wakeWord}")` : `Enable Wake Word ("${wakeWord}")`}
            </span>
          </button>
        </div>

        {/* Live Voice Transcription & Assistant Response Display */}
        <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-[#263851] bg-slate-50/90 dark:bg-[#090E1C]/85 p-4 space-y-2 text-left">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8EA6C5]">
            <span>Live Transcription</span>
            {lastIntent && (
              <span className="font-mono text-[#0284C7] dark:text-[#38D9FF]">
                Intent: {lastIntent.intent} · {lastIntent.detectedLanguage} ({Math.round(lastIntent.confidence * 100)}%)
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF] min-h-[1.25rem]">
            {voice.interimTranscript
              ? `“${voice.interimTranscript}”`
              : lastTranscript
                ? `“${lastTranscript}”`
                : 'Waiting for your command...'}
          </p>
          <div className="pt-2 border-t border-slate-200/80 dark:border-[#263851]/80 flex items-start gap-2">
            <Zap
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                statusTone === 'success'
                  ? 'text-[#00D68F]'
                  : statusTone === 'warning'
                    ? 'text-[#FFB547]'
                    : statusTone === 'error'
                      ? 'text-[#FF5C70]'
                      : 'text-[#38D9FF]'
              }`}
            />
            <p
              className={`text-xs sm:text-sm leading-relaxed ${
                statusTone === 'success'
                  ? 'text-[#059669] dark:text-[#00D68F]'
                  : statusTone === 'warning'
                    ? 'text-[#B45309] dark:text-[#FFB547]'
                    : statusTone === 'error'
                      ? 'text-[#FF5C70]'
                      : 'text-slate-700 dark:text-[#8EA6C5]'
              }`}
            >
              <strong className="text-slate-900 dark:text-[#F4F7FF]">{assistantName}:</strong> {assistantReply}
            </p>
          </div>
        </div>

        {/* Interactive Confirmation Card for Sensitive / Close Actions */}
        {pendingConfirm && (
          <div className="w-full max-w-2xl rounded-xl border border-[#FFB547]/55 bg-[#FFB547]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-[#FFB547] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                  Confirmation Required: {pendingConfirm.label}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#8EA6C5]">{pendingConfirm.reason}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void runVerifiedExecution(pendingConfirm, true, pendingConfirm.label)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConfirm(null);
                  setAssistantReply('Action cancelled.');
                  setStatusTone('info');
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-slate-600 dark:text-[#8EA6C5] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}

        {/* 6-Stage Voice Execution Pipeline Visualizer */}
        <div className="w-full max-w-2xl grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
          {PIPELINE_STEPS.map((step, idx) => {
            const reached = activeStepIndex >= idx && pipelineStage !== 'idle';
            const current = activeStepIndex === idx;
            return (
              <div
                key={step.id}
                className={`px-2 py-1.5 rounded-lg border text-center transition-colors ${
                  current
                    ? 'border-[#38D9FF] bg-[#38D9FF]/15 text-[#0284C7] dark:text-[#38D9FF] font-semibold'
                    : reached
                      ? 'border-[#00D68F]/40 bg-[#00D68F]/10 text-[#059669] dark:text-[#00D68F]'
                      : 'border-slate-200 dark:border-[#263851] text-slate-400 dark:text-[#8EA6C5]/60'
                }`}
              >
                {step.label}
              </div>
            );
          })}
        </div>

        {/* Natural Language Command Input + Multilingual Quick Chips */}
        <form onSubmit={handleCommandFormSubmit} className="w-full max-w-2xl flex items-center gap-2">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            disabled={processing}
            placeholder='Try "Open VS Code", "Chrome kholo", "Mujhe Chrome open karke do", "Open Bluetooth settings"...'
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#090E1C] text-sm text-slate-900 dark:text-[#F4F7FF] placeholder:text-slate-400 dark:placeholder:text-[#8EA6C5]/70 focus:outline-none focus:border-[#38D9FF]"
          />
          <button
            type="submit"
            disabled={!commandInput.trim() || processing}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Run</span>
          </button>
        </form>

        <div className="w-full max-w-2xl flex flex-wrap items-center justify-center gap-1.5">
          {EXAMPLE_COMMANDS.map((example) => (
            <button
              key={example}
              type="button"
              disabled={processing}
              onClick={() => void processVoiceCommand(example)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]/80 text-[11px] text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/60 hover:text-[#0284C7] dark:hover:text-[#38D9FF] transition-colors cursor-pointer"
            >
              “{example}”
            </button>
          ))}
        </div>
      </section>

      {/* SECTION NAVIGATION TABS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#101A2B] p-1 gap-1">
          {(
            [
              { id: 'launcher', label: 'Apps & System Controls', icon: AppWindow },
              { id: 'recent', label: `Recent & Files (${recentApps.length})`, icon: FolderOpen },
              { id: 'shortcuts', label: `Voice Shortcuts (${shortcuts.length})`, icon: Zap },
              { id: 'history', label: `Command History (${commandHistory.length})`, icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#38D9FF] text-[#090E1C]'
                    : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {registry && (
          <div className="text-xs text-slate-500 dark:text-[#8EA6C5] flex items-center gap-2">
            <span>Host: {registry.osLabel}</span>
            <span>·</span>
            <span>{registry.hasDesktopGui ? 'Local Desktop GUI Active' : 'Cloud Runtime (Windows 10/11 Native Ready)'}</span>
          </div>
        )}
      </div>

      {/* TAB 1: SMART APP DISCOVERY & WINDOWS 10/11 SYSTEM CONTROLS */}
      {activeTab === 'launcher' && (
        <div className="space-y-6">
          {/* Windows 10/11 System Settings & Safe Volume/Brightness */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 nx-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
                    System Control Center (Windows 10 / 11 &amp; Desktop)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                    Open native OS settings, Task Manager, Control Panel, and File Explorer safely.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(registry?.systemSettings || []).map((setting) => {
                  const Icon = SETTING_ICONS[setting.key] || Settings;
                  return (
                    <button
                      key={setting.key}
                      type="button"
                      disabled={processing}
                      onClick={() => {
                        const payload: PendingConfirmationState = {
                          label: `Open ${setting.label}`,
                          reason: setting.sensitive
                            ? `${setting.label} affects system connectivity and requires confirmation.`
                            : setting.description,
                          action: 'open_system_setting',
                          settingKey: setting.key,
                        };
                        if (setting.sensitive) {
                          setPendingConfirm(payload);
                          setStatusTone('warning');
                          setAssistantReply(`Confirm opening ${setting.label}?`);
                        } else {
                          void runVerifiedExecution(payload, false, `Open ${setting.label}`);
                        }
                      }}
                      className="group rounded-xl border border-slate-200 dark:border-[#263851] bg-slate-50/80 dark:bg-[#090E1C]/80 hover:border-[#38D9FF]/60 p-3.5 text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Icon
                          className={`w-4 h-4 ${
                            setting.sensitive ? 'text-[#A78BFA]' : 'text-[#38D9FF]'
                          }`}
                        />
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#38D9FF]" />
                      </div>
                      <p className="font-display text-xs font-semibold text-slate-900 dark:text-[#F4F7FF] mt-2">
                        {setting.label}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-[#8EA6C5] truncate mt-0.5">
                        {setting.windowsUri}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Safe Volume & Brightness Panel */}
            <div className="nx-card p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
                  Volume &amp; Brightness
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  Safe non-destructive audio &amp; display controls.
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-700 dark:text-[#F4F7FF]">System Volume</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Volume Up', reason: 'Safe volume control', action: 'volume', direction: 'up' },
                          true,
                          'Increase volume'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#38D9FF]/60 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-[#38D9FF]" />
                      Volume +
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Volume Down', reason: 'Safe volume control', action: 'volume', direction: 'down' },
                          true,
                          'Decrease volume'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#38D9FF]/60 cursor-pointer"
                    >
                      <Volume1 className="w-3.5 h-3.5 text-[#38D9FF]" />
                      Volume -
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Mute Volume', reason: 'Safe volume control', action: 'volume', direction: 'mute' },
                          true,
                          'Mute volume'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#FFB547]/60 cursor-pointer"
                    >
                      <VolumeX className="w-3.5 h-3.5 text-[#FFB547]" />
                      Mute
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Unmute Volume', reason: 'Safe volume control', action: 'volume', direction: 'unmute' },
                          true,
                          'Unmute volume'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#00D68F]/60 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-[#00D68F]" />
                      Unmute
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-[#263851]/80">
                  <p className="text-xs font-medium text-slate-700 dark:text-[#F4F7FF]">Display Brightness</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Brightness Up', reason: 'Safe brightness control', action: 'brightness', direction: 'up' },
                          true,
                          'Increase brightness'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#38D9FF]/60 cursor-pointer"
                    >
                      <Sun className="w-3.5 h-3.5 text-[#FFB547]" />
                      Brighter
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runVerifiedExecution(
                          { label: 'Brightness Down', reason: 'Safe brightness control', action: 'brightness', direction: 'down' },
                          true,
                          'Decrease brightness'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs font-medium hover:border-[#A78BFA]/60 cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5 text-[#A78BFA]" />
                      Dimmer
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Smart App Discovery Registry */}
          <div className="nx-card p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
                  Smart Application Registry
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  {registry
                    ? `${registry.installedCount} installed/detected · ${registry.missingCount} not installed on host · Last scan ${new Date(registry.scannedAt).toLocaleTimeString()}`
                    : 'Scanning installed applications...'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="Search apps or aliases..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs text-slate-900 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF] w-52"
                  />
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] p-0.5 text-xs">
                  {(['all', 'installed', 'missing'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAppFilter(f)}
                      className={`px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer ${
                        appFilter === f
                          ? 'bg-[#A78BFA] text-[#090E1C]'
                          : 'text-slate-600 dark:text-[#8EA6C5]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void loadRegistry(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#38D9FF]/45 bg-[#38D9FF]/10 text-xs font-medium text-[#0284C7] dark:text-[#38D9FF] hover:bg-[#38D9FF]/20 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                  <span>Rescan Apps</span>
                </button>
              </div>
            </div>

            {loadingRegistry ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-8 text-center">
                Scanning installed software and authorized workspace folders...
              </p>
            ) : filteredApps.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-8 text-center">
                No verified applications matched “{appSearch}”. Only scanned, verified applications are executed.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredApps.map((app) => {
                  const Icon = CATEGORY_ICONS[app.category] || AppWindow;
                  return (
                    <div
                      key={app.id}
                      className="rounded-xl border border-slate-200 dark:border-[#263851] bg-slate-50/75 dark:bg-[#090E1C]/75 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-[#14243A] border border-[#263851] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4 text-[#38D9FF]" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] truncate">
                                {app.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] capitalize">
                                {app.category} · {app.platformSupport}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-medium shrink-0 ${
                              app.installed ? 'text-[#059669] dark:text-[#00D68F]' : 'text-[#FFB547]'
                            }`}
                          >
                            {app.installed ? 'Installed' : 'Not Detected'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] truncate">
                          Voice: {app.aliases.slice(0, 3).map((a) => `“${a}”`).join(', ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() =>
                            void runVerifiedExecution(
                              {
                                label: `Open ${app.name}`,
                                reason: 'Launch verified application',
                                action: 'open_app',
                                appIds: [app.id],
                              },
                              true,
                              `Open ${app.name}`
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          <span>Open</span>
                        </button>

                        {app.installed && app.canClose && (
                          <>
                            <button
                              type="button"
                              disabled={processing}
                              onClick={() =>
                                void runVerifiedExecution(
                                  {
                                    label: `Switch to ${app.name}`,
                                    reason: 'Focus running desktop window',
                                    action: 'switch_app',
                                    appIds: [app.id],
                                  },
                                  true,
                                  `Switch to ${app.name}`
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-slate-600 dark:text-[#8EA6C5] hover:border-[#38D9FF]/50 hover:text-[#38D9FF] cursor-pointer"
                            >
                              Switch
                            </button>
                            <button
                              type="button"
                              disabled={processing}
                              onClick={() => {
                                setPendingConfirm({
                                  label: `Close ${app.name}`,
                                  reason: 'Confirm closing this application gracefully.',
                                  action: 'close_app',
                                  appIds: [app.id],
                                });
                                setStatusTone('warning');
                                setAssistantReply(`Confirm closing ${app.name}?`);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[#FF5C70]/35 text-xs text-[#FF5C70] hover:bg-[#FF5C70]/10 cursor-pointer"
                            >
                              Close
                            </button>
                          </>
                        )}

                        {isSafeExternalUrl(app.webFallbackUrl) && (
                          <a
                            href={app.webFallbackUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open ${app.name} Web App`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5] hover:text-[#38D9FF] hover:border-[#38D9FF]/50"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RECENTLY OPENED APPS, PROJECTS & FILE SEARCH */}
      {activeTab === 'recent' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Recently Opened Applications */}
          <div className="nx-card p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
              Recently Opened Applications
            </h2>
            {recentApps.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-6 text-center">
                No applications launched yet. Speak or click an app in the launcher to see it here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/80">
                {recentApps.map((item) => {
                  const Icon = CATEGORY_ICONS[item.category] || AppWindow;
                  return (
                    <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#090E1C] border border-[#263851] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-[#38D9FF]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                            Opened {new Date(item.openedAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void runVerifiedExecution(
                            {
                              label: `Open ${item.name}`,
                              reason: 'Relaunch recent application',
                              action: 'open_app',
                              appIds: [item.id],
                            },
                            true,
                            `Open ${item.name}`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#38D9FF]/45 bg-[#38D9FF]/10 text-xs font-medium text-[#0284C7] dark:text-[#38D9FF] cursor-pointer shrink-0"
                      >
                        Launch
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* File & Folder Search + Recent Workspace Projects */}
          <div className="nx-card p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
              File Search &amp; Recent Projects
            </h2>

            <form onSubmit={handleFileSearchSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Search workspace files or folders..."
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs text-slate-900 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
              />
              <button
                type="submit"
                disabled={searchingFiles}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
              </button>
            </form>

            <form onSubmit={handleCreateProjectFolder} className="flex items-center gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Create new project folder (e.g. WebApp)..."
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-xs text-slate-900 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
              />
              <button
                type="submit"
                disabled={!newFolderName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#A78BFA]/45 bg-[#A78BFA]/12 text-[#7C3AED] dark:text-[#A78BFA] text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Create</span>
              </button>
            </form>

            <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/80 max-h-72 overflow-y-auto">
              {fileResults.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-6 text-center">
                  No matching files or project folders found in authorized workspace.
                </p>
              ) : (
                fileResults.map((item) => (
                  <div key={item.relativePath} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.type === 'folder' ? (
                        <FolderOpen className="w-4 h-4 text-[#38D9FF] shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#A78BFA] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-[#F4F7FF] truncate">
                          {item.relativePath}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                          {item.type === 'folder' ? 'Project Folder' : `${item.sizeBytes} bytes`}
                        </p>
                      </div>
                    </div>
                    {item.type === 'folder' && (
                      <button
                        type="button"
                        onClick={() =>
                          void runVerifiedExecution(
                            {
                              label: `Open folder "${item.name}"`,
                              reason: 'Open authorized project folder',
                              action: 'open_folder',
                              folderName: item.name,
                            },
                            true,
                            `Open folder ${item.name}`
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 text-[11px] cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CUSTOM VOICE SHORTCUTS */}
      {activeTab === 'shortcuts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleAddShortcut} className="nx-card p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
                Create Custom Voice Shortcut
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                Bind any English, Hindi, or Hinglish voice phrase to a verified launcher action.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-[#8EA6C5] mb-1">
                  Voice Trigger Phrase
                </label>
                <input
                  type="text"
                  required
                  value={scPhrase}
                  onChange={(e) => setScPhrase(e.target.value)}
                  placeholder='e.g. "study start karo" or "work mode"'
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-[#8EA6C5] mb-1">Shortcut Name</label>
                <input
                  type="text"
                  required
                  value={scLabel}
                  onChange={(e) => setScLabel(e.target.value)}
                  placeholder='e.g. "Launch Study Setup"'
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF] focus:outline-none focus:border-[#38D9FF]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 dark:text-[#8EA6C5] mb-1">Action Type</label>
                  <select
                    value={scKind}
                    onChange={(e) => {
                      const nextKind = e.target.value as VoiceShortcutAction['kind'];
                      setScKind(nextKind);
                      if (nextKind === 'open_app') setScTarget('chrome');
                      else if (nextKind === 'open_system_setting') setScTarget('windows_settings');
                      else if (nextKind === 'volume' || nextKind === 'brightness') setScTarget('up');
                      else setScTarget('Projects');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF]"
                  >
                    <option value="open_app">Open Verified App</option>
                    <option value="open_system_setting">Open System Setting</option>
                    <option value="open_folder">Open Workspace Folder</option>
                    <option value="volume">Adjust Volume</option>
                    <option value="brightness">Adjust Brightness</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 dark:text-[#8EA6C5] mb-1">Target</label>
                  {scKind === 'open_app' ? (
                    <select
                      value={scTarget}
                      onChange={(e) => setScTarget(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF]"
                    >
                      {(registry?.apps || []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  ) : scKind === 'open_system_setting' ? (
                    <select
                      value={scTarget}
                      onChange={(e) => setScTarget(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF]"
                    >
                      {(registry?.systemSettings || []).map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  ) : scKind === 'volume' || scKind === 'brightness' ? (
                    <select
                      value={scTarget}
                      onChange={(e) => setScTarget(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF]"
                    >
                      <option value="up">Increase</option>
                      <option value="down">Decrease</option>
                      {scKind === 'volume' && <option value="mute">Mute</option>}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={scTarget}
                      onChange={(e) => setScTarget(e.target.value)}
                      placeholder="Folder name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-900 dark:text-[#F4F7FF]"
                    />
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg nx-btn-cyan text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Save Voice Shortcut</span>
            </button>
          </form>

          <div className="nx-card p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
              Active Voice Shortcuts
            </h2>
            {shortcuts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-6 text-center">
                No custom shortcuts saved yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/80">
                {shortcuts.map((sc) => (
                  <div key={sc.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                        {sc.label}
                      </p>
                      <p className="text-xs text-[#0284C7] dark:text-[#38D9FF]">
                        Say: “{sc.phrase}”
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] mt-0.5">
                        Actions: {sc.actions.map((a) => `${a.kind} (${a.target})`).join(' → ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void processVoiceCommand(sc.phrase)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#38D9FF]/45 bg-[#38D9FF]/10 text-xs text-[#0284C7] dark:text-[#38D9FF] cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Run
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteShortcut(sc.id)}
                        aria-label={`Delete shortcut ${sc.label}`}
                        className="p-1.5 rounded-lg border border-[#FF5C70]/35 text-[#FF5C70] hover:bg-[#FF5C70]/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: VOICE COMMAND HISTORY */}
      {activeTab === 'history' && (
        <div className="nx-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
              Voice Command History
            </h2>
            {commandHistory.length > 0 &&
              (confirmClearHistory ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCommandHistory([]);
                      saveJsonList(`nexora_vl_history_${uid}`, []);
                      setConfirmClearHistory(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#FF5C70] text-white text-xs font-medium cursor-pointer"
                  >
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
              ))}
          </div>

          {commandHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-8 text-center">
              No voice launcher commands recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-[#263851]/80">
              {commandHistory.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-[#F4F7FF]">
                        “{item.utterance}”
                      </p>
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          item.status === 'executed'
                            ? 'text-[#059669] dark:text-[#00D68F]'
                            : item.status === 'blocked'
                              ? 'text-[#FF5C70]'
                              : 'text-[#FFB547]'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-[#8EA6C5]">
                        {item.intent} · {item.language}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#8EA6C5]">{item.response}</p>
                    <p className="text-[11px] text-slate-400 dark:text-[#8EA6C5]/70">
                      {new Date(item.timestamp).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void processVoiceCommand(item.utterance)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 text-xs text-slate-700 dark:text-[#F4F7FF] cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3 text-[#38D9FF]" />
                    Re-run
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Security Safeguard Footer Notice */}
      <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-slate-50/70 dark:bg-[#101A2B]/80 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-[#8EA6C5]">
        <AlertTriangle className="w-4 h-4 text-[#A78BFA] shrink-0" />
        <span>
          Zero raw terminal execution: NEXORA only launches verified applications from the scanned registry and always requests confirmation before closing apps or opening sensitive settings.
        </span>
      </div>
    </div>
  );
}
