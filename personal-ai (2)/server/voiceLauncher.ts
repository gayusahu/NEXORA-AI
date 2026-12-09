import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';
import type { AutomationPermissionKey, SupportedPlatform } from './osAdapters';

const execFileAsync = promisify(execFile);

export type AppCategory =
  | 'browser'
  | 'editor'
  | 'system'
  | 'productivity'
  | 'media'
  | 'communication'
  | 'folder';

export type SystemSettingKey =
  | 'windows_settings'
  | 'control_panel'
  | 'task_manager'
  | 'file_explorer'
  | 'bluetooth'
  | 'wifi'
  | 'display'
  | 'sound'
  | 'personalization';

export interface PublicAppEntry {
  id: string;
  name: string;
  category: AppCategory;
  aliases: string[];
  installed: boolean;
  source: 'system_scan' | 'start_menu' | 'desktop_file' | 'workspace_folder' | 'catalog';
  platformSupport: string;
  canClose: boolean;
  webFallbackUrl?: string;
}

interface InternalAppRecord extends PublicAppEntry {
  winLaunch?: { bin: string; args: string[]; proc: string };
  macLaunch?: { appName: string; proc: string };
  linuxLaunch?: { bin: string; args: string[]; proc: string };
  folderPath?: string;
}

export interface SystemSettingInfo {
  key: SystemSettingKey;
  label: string;
  description: string;
  windowsUri: string;
  requiredPermission: AutomationPermissionKey;
  sensitive: boolean;
  aliases: string[];
}

export interface WorkspaceSearchItem {
  name: string;
  relativePath: string;
  type: 'file' | 'folder';
  sizeBytes: number;
  updatedAt: string;
}

export interface VoiceLauncherRegistryResponse {
  platform: SupportedPlatform;
  rawPlatform: NodeJS.Platform;
  osLabel: string;
  hasDesktopGui: boolean;
  scannedAt: string;
  workspaceRoot: string;
  installedCount: number;
  missingCount: number;
  apps: PublicAppEntry[];
  systemSettings: SystemSettingInfo[];
  recentProjects: WorkspaceSearchItem[];
}

export interface VoiceLauncherShortcutInput {
  id: string;
  phrase: string;
  label: string;
  actions: Array<{
    kind: 'open_app' | 'open_system_setting' | 'open_folder' | 'volume' | 'brightness';
    target: string;
    value?: string;
  }>;
}

export interface ParsedVoiceIntent {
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
  detectedLanguage: 'English' | 'Hindi' | 'Hinglish';
  targets: string[];
  appMatches: PublicAppEntry[];
  settingKey?: SystemSettingKey;
  direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
  numericValue?: number;
  searchQuery?: string;
  shortcutId?: string;
  requiresConfirmation: boolean;
  blockedReason?: string;
  spokenResponse: string;
  suggestions: PublicAppEntry[];
}

export interface ExecuteVoiceLauncherRequest {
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
  settingKey?: SystemSettingKey;
  direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
  numericValue?: number;
  folderName?: string;
  confirmed?: boolean;
  grantedPermissions: AutomationPermissionKey[];
}

export interface ExecuteVoiceLauncherResponse {
  success: boolean;
  supported: boolean;
  requiresConfirmation?: boolean;
  blocked?: boolean;
  platform: SupportedPlatform;
  requiredPermission: AutomationPermissionKey;
  summary: string;
  spokenFeedback: string;
  launchedApps?: Array<{ id: string; name: string; webFallbackUrl?: string }>;
  details?: Record<string, unknown>;
}

const WORKSPACE_ROOT = path.resolve(process.cwd(), 'persona-workspace');

function getPlatform(): SupportedPlatform {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'macos';
  return 'linux';
}

function hasDesktopGui(): boolean {
  if (process.platform === 'win32') {
    return Boolean(process.env.SESSIONNAME || process.env.USERPROFILE);
  }
  if (process.platform === 'darwin') {
    return true;
  }
  return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

function sanitizeFolderSegment(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .slice(0, 64);
  return cleaned || 'NewProject';
}

function resolveInsideWorkspace(relativeSubPath: string): string {
  const cleanRel = String(relativeSubPath || '').replace(/^[/\\]+/, '');
  const resolved = path.resolve(WORKSPACE_ROOT, cleanRel);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Access outside authorized workspace directory is strictly blocked.');
  }
  return resolved;
}

async function binaryExists(bin: string): Promise<boolean> {
  if (!/^[a-zA-Z0-9._-]+$/.test(bin)) return false;
  try {
    const checker = process.platform === 'win32' ? 'where.exe' : 'which';
    await execFileAsync(checker, [bin], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// Verified Windows 10/11 + Cross-Platform System Settings Catalog
// ============================================================================
export const SYSTEM_SETTINGS_CATALOG: SystemSettingInfo[] = [
  {
    key: 'windows_settings',
    label: 'Windows Settings',
    description: 'Open system settings home (Windows 10/11 ms-settings:)',
    windowsUri: 'ms-settings:',
    requiredPermission: 'system_settings',
    sensitive: false,
    aliases: ['windows settings', 'settings', 'system settings', 'pc settings', 'setting kholo', 'settings open'],
  },
  {
    key: 'control_panel',
    label: 'Control Panel',
    description: 'Open classic Windows Control Panel (control.exe)',
    windowsUri: 'control.exe',
    requiredPermission: 'system_settings',
    sensitive: false,
    aliases: ['control panel', 'control', 'control panel kholo'],
  },
  {
    key: 'task_manager',
    label: 'Task Manager',
    description: 'Inspect running processes and performance (taskmgr.exe)',
    windowsUri: 'taskmgr.exe',
    requiredPermission: 'system_operations',
    sensitive: false,
    aliases: ['task manager', 'taskmgr', 'process manager', 'activity monitor', 'task manager kholo'],
  },
  {
    key: 'file_explorer',
    label: 'File Explorer',
    description: 'Browse files and folders (explorer.exe / Finder / Files)',
    windowsUri: 'explorer.exe',
    requiredPermission: 'manage_files',
    sensitive: false,
    aliases: ['file explorer', 'explorer', 'my computer', 'this pc', 'files', 'finder', 'folder kholo', 'file manager'],
  },
  {
    key: 'bluetooth',
    label: 'Bluetooth Settings',
    description: 'Manage paired Bluetooth audio & devices (ms-settings:bluetooth)',
    windowsUri: 'ms-settings:bluetooth',
    requiredPermission: 'wifi_bluetooth',
    sensitive: true,
    aliases: ['bluetooth', 'bluetooth settings', 'bluetooth kholo', 'bluetooth setting'],
  },
  {
    key: 'wifi',
    label: 'Wi-Fi & Network',
    description: 'Manage Wi-Fi networks and connections (ms-settings:network-wifi)',
    windowsUri: 'ms-settings:network-wifi',
    requiredPermission: 'wifi_bluetooth',
    sensitive: true,
    aliases: ['wifi', 'wi-fi', 'wifi settings', 'network settings', 'internet settings', 'wifi kholo'],
  },
  {
    key: 'display',
    label: 'Display Settings',
    description: 'Resolution, night light, scale, and multi-monitor settings',
    windowsUri: 'ms-settings:display',
    requiredPermission: 'system_settings',
    sensitive: false,
    aliases: ['display', 'display settings', 'screen settings', 'monitor settings', 'display kholo'],
  },
  {
    key: 'sound',
    label: 'Sound & Audio',
    description: 'Speakers, microphone input, and app volume mixer',
    windowsUri: 'ms-settings:sound',
    requiredPermission: 'system_settings',
    sensitive: false,
    aliases: ['sound', 'sound settings', 'audio settings', 'speaker settings', 'awaz settings', 'sound kholo'],
  },
  {
    key: 'personalization',
    label: 'Personalization',
    description: 'Wallpaper, themes, dark mode, colors, and taskbar',
    windowsUri: 'ms-settings:personalization',
    requiredPermission: 'system_settings',
    sensitive: false,
    aliases: ['personalization', 'personalization settings', 'wallpaper', 'theme settings', 'themes'],
  },
];

// ============================================================================
// Known Desktop Application Definitions (Windows 10/11, macOS, Linux)
// ============================================================================
interface KnownAppSeed {
  id: string;
  name: string;
  category: AppCategory;
  aliases: string[];
  winPaths: string[];
  winCmd?: string;
  winProc: string;
  macApp: string;
  linuxBins: string[];
  webFallbackUrl?: string;
}

const KNOWN_APP_SEEDS: KnownAppSeed[] = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    category: 'browser',
    aliases: ['chrome', 'google chrome', 'google browser', 'क्रोम'],
    winPaths: [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ],
    winCmd: 'chrome',
    winProc: 'chrome.exe',
    macApp: 'Google Chrome',
    linuxBins: ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'],
    webFallbackUrl: 'https://www.google.com',
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    category: 'browser',
    aliases: ['edge', 'microsoft edge', 'ms edge', 'browser'],
    winPaths: [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ],
    winCmd: 'msedge',
    winProc: 'msedge.exe',
    macApp: 'Microsoft Edge',
    linuxBins: ['microsoft-edge', 'microsoft-edge-stable'],
  },
  {
    id: 'firefox',
    name: 'Mozilla Firefox',
    category: 'browser',
    aliases: ['firefox', 'mozilla firefox', 'mozilla'],
    winPaths: [
      'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
      'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe',
    ],
    winCmd: 'firefox',
    winProc: 'firefox.exe',
    macApp: 'Firefox',
    linuxBins: ['firefox'],
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code',
    category: 'editor',
    aliases: ['vs code', 'vscode', 'visual studio code', 'code editor', 'code', 'वीएस कोड'],
    winPaths: [
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe'),
      'C:\\Program Files\\Microsoft VS Code\\Code.exe',
    ],
    winCmd: 'code',
    winProc: 'Code.exe',
    macApp: 'Visual Studio Code',
    linuxBins: ['code', 'code-insiders'],
    webFallbackUrl: 'https://vscode.dev',
  },
  {
    id: 'notepad',
    name: 'Notepad',
    category: 'editor',
    aliases: ['notepad', 'note pad', 'text editor', 'नोटपैड'],
    winPaths: ['C:\\Windows\\System32\\notepad.exe'],
    winCmd: 'notepad.exe',
    winProc: 'notepad.exe',
    macApp: 'TextEdit',
    linuxBins: ['gedit', 'kate', 'mousepad', 'xed', 'nano'],
  },
  {
    id: 'calculator',
    name: 'Calculator',
    category: 'system',
    aliases: ['calculator', 'calc', 'कैलकुलेटर'],
    winPaths: ['C:\\Windows\\System32\\calc.exe'],
    winCmd: 'calc.exe',
    winProc: 'CalculatorApp.exe',
    macApp: 'Calculator',
    linuxBins: ['gnome-calculator', 'kcalc', 'galculator', 'bc'],
  },
  {
    id: 'paint',
    name: 'Microsoft Paint',
    category: 'media',
    aliases: ['paint', 'ms paint', 'mspaint'],
    winPaths: ['C:\\Windows\\System32\\mspaint.exe'],
    winCmd: 'mspaint.exe',
    winProc: 'mspaint.exe',
    macApp: 'Preview',
    linuxBins: ['gimp', 'kolourpaint'],
  },
  {
    id: 'word',
    name: 'Microsoft Word',
    category: 'productivity',
    aliases: ['word', 'ms word', 'microsoft word', 'winword'],
    winPaths: [
      'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
      'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
    ],
    winCmd: 'winword',
    winProc: 'WINWORD.EXE',
    macApp: 'Microsoft Word',
    linuxBins: ['libreoffice'],
  },
  {
    id: 'excel',
    name: 'Microsoft Excel',
    category: 'productivity',
    aliases: ['excel', 'ms excel', 'microsoft excel', 'spreadsheet'],
    winPaths: [
      'C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE',
      'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\EXCEL.EXE',
    ],
    winCmd: 'excel',
    winProc: 'EXCEL.EXE',
    macApp: 'Microsoft Excel',
    linuxBins: ['localc'],
  },
  {
    id: 'powerpoint',
    name: 'Microsoft PowerPoint',
    category: 'productivity',
    aliases: ['powerpoint', 'ppt', 'ms powerpoint', 'microsoft powerpoint'],
    winPaths: [
      'C:\\Program Files\\Microsoft Office\\root\\Office16\\POWERPNT.EXE',
      'C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\POWERPNT.EXE',
    ],
    winCmd: 'powerpnt',
    winProc: 'POWERPNT.EXE',
    macApp: 'Microsoft PowerPoint',
    linuxBins: ['loimpress'],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'media',
    aliases: ['spotify', 'music', 'गाने', 'स्पॉटिफाई'],
    winPaths: [path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe')],
    winCmd: 'spotify',
    winProc: 'Spotify.exe',
    macApp: 'Spotify',
    linuxBins: ['spotify'],
    webFallbackUrl: 'https://open.spotify.com',
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    category: 'media',
    aliases: ['vlc', 'vlc player', 'vlc media player', 'video player'],
    winPaths: [
      'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe',
      'C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe',
    ],
    winCmd: 'vlc',
    winProc: 'vlc.exe',
    macApp: 'VLC',
    linuxBins: ['vlc'],
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'communication',
    aliases: ['discord'],
    winPaths: [path.join(process.env.LOCALAPPDATA || '', 'Discord', 'Update.exe')],
    winCmd: 'discord',
    winProc: 'Discord.exe',
    macApp: 'Discord',
    linuxBins: ['discord'],
    webFallbackUrl: 'https://discord.com/app',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'communication',
    aliases: ['whatsapp', 'whats app', 'व्हाट्सएप'],
    winPaths: [path.join(process.env.LOCALAPPDATA || '', 'WhatsApp', 'WhatsApp.exe')],
    winCmd: 'whatsapp:',
    winProc: 'WhatsApp.exe',
    macApp: 'WhatsApp',
    linuxBins: ['whatsapp-for-linux'],
    webFallbackUrl: 'https://web.whatsapp.com',
  },
  {
    id: 'zoom',
    name: 'Zoom Workplace',
    category: 'communication',
    aliases: ['zoom', 'zoom meeting', 'zoom app'],
    winPaths: [path.join(process.env.APPDATA || '', 'Zoom', 'bin', 'Zoom.exe')],
    winCmd: 'zoom',
    winProc: 'Zoom.exe',
    macApp: 'zoom.us',
    linuxBins: ['zoom'],
    webFallbackUrl: 'https://app.zoom.us',
  },
  {
    id: 'teams',
    name: 'Microsoft Teams',
    category: 'communication',
    aliases: ['teams', 'ms teams', 'microsoft teams'],
    winPaths: [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Teams', 'current', 'Teams.exe')],
    winCmd: 'msteams:',
    winProc: 'ms-teams.exe',
    macApp: 'Microsoft Teams',
    linuxBins: ['teams', 'teams-for-linux'],
    webFallbackUrl: 'https://teams.microsoft.com',
  },
  {
    id: 'postman',
    name: 'Postman',
    category: 'editor',
    aliases: ['postman', 'api client'],
    winPaths: [path.join(process.env.LOCALAPPDATA || '', 'Postman', 'Postman.exe')],
    winCmd: 'postman',
    winProc: 'Postman.exe',
    macApp: 'Postman',
    linuxBins: ['postman'],
  },
  {
    id: 'git',
    name: 'Git CLI',
    category: 'editor',
    aliases: ['git', 'git bash'],
    winPaths: ['C:\\Program Files\\Git\\git-bash.exe'],
    winCmd: 'git-bash',
    winProc: 'mintty.exe',
    macApp: 'Terminal',
    linuxBins: ['git'],
  },
  {
    id: 'python',
    name: 'Python Runtime',
    category: 'editor',
    aliases: ['python', 'python3'],
    winPaths: ['C:\\Windows\\py.exe'],
    winCmd: 'py',
    winProc: 'python.exe',
    macApp: 'IDLE',
    linuxBins: ['python3', 'python'],
  },
  {
    id: 'nodejs',
    name: 'Node.js Runtime',
    category: 'editor',
    aliases: ['node', 'nodejs', 'node.js'],
    winPaths: ['C:\\Program Files\\nodejs\\node.exe'],
    winCmd: 'node',
    winProc: 'node.exe',
    macApp: 'Terminal',
    linuxBins: ['node'],
  },
];

// Verified server-side registry cache (never accepts arbitrary client paths)
let cachedRegistry = new Map<string, InternalAppRecord>();
let lastScannedAt = '';

async function scanLinuxDesktopFiles(): Promise<InternalAppRecord[]> {
  const dirs = [
    '/usr/share/applications',
    path.join(os.homedir(), '.local', 'share', 'applications'),
  ];
  const discovered: InternalAppRecord[] = [];
  const seen = new Set<string>();

  for (const dir of dirs) {
    let files: string[] = [];
    try {
      files = await fs.readdir(dir);
    } catch {
      continue;
    }

    for (const file of files.slice(0, 80)) {
      if (!file.endsWith('.desktop')) continue;
      try {
        const content = await fs.readFile(path.join(dir, file), 'utf8');
        if (/^NoDisplay=true/im.test(content)) continue;
        const nameMatch = content.match(/^Name=(.+)$/m);
        const execMatch = content.match(/^Exec=([^\s%]+)/m);
        if (!nameMatch || !execMatch) continue;
        const name = nameMatch[1].trim().slice(0, 60);
        const rawExec = execMatch[1].replace(/^["']|["']$/g, '');
        const binBase = path.basename(rawExec);
        if (!/^[a-zA-Z0-9._-]+$/.test(binBase)) continue;
        const id = `desktop_${binBase.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        if (seen.has(id)) continue;
        seen.add(id);

        discovered.push({
          id,
          name,
          category: /browser|web/i.test(content)
            ? 'browser'
            : /development|ide|editor/i.test(content)
              ? 'editor'
              : /audio|video|graphics/i.test(content)
                ? 'media'
                : 'system',
          aliases: [name.toLowerCase(), binBase.toLowerCase()],
          installed: true,
          source: 'desktop_file',
          platformSupport: 'Linux Desktop',
          canClose: true,
          linuxLaunch: { bin: binBase, args: [], proc: binBase },
        });
      } catch {
        // skip unreadable desktop files
      }
    }
  }
  return discovered;
}

async function scanWindowsStartMenu(): Promise<InternalAppRecord[]> {
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
  const discovered: InternalAppRecord[] = [];
  const seen = new Set<string>();

  for (const rootDir of dirs) {
    let entries: Array<{ name: string; isDirectory: () => boolean }> = [];
    try {
      entries = await fs.readdir(rootDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries.slice(0, 60)) {
      if (!entry.isDirectory() && entry.name.toLowerCase().endsWith('.lnk')) {
        const cleanName = entry.name.replace(/\.lnk$/i, '').trim();
        if (!cleanName || /uninstall|readme|help/i.test(cleanName)) continue;
        const id = `win_lnk_${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const fullLnk = path.join(rootDir, entry.name);
        discovered.push({
          id,
          name: cleanName,
          category: 'productivity',
          aliases: [cleanName.toLowerCase()],
          installed: true,
          source: 'start_menu',
          platformSupport: 'Windows 10/11',
          canClose: false,
          winLaunch: { bin: 'explorer.exe', args: [fullLnk], proc: '' },
        });
      }
    }
  }
  return discovered;
}

async function scanMacApplications(): Promise<InternalAppRecord[]> {
  const dirs = ['/Applications', path.join(os.homedir(), 'Applications')];
  const discovered: InternalAppRecord[] = [];
  const seen = new Set<string>();

  for (const dir of dirs) {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const entry of entries.slice(0, 80)) {
      if (!entry.endsWith('.app')) continue;
      const appName = entry.replace(/\.app$/, '');
      if (!/^[a-zA-Z0-9 ._+&-]{1,80}$/.test(appName)) continue;
      const id = `mac_${appName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      discovered.push({
        id,
        name: appName,
        category: 'productivity',
        aliases: [appName.toLowerCase()],
        installed: true,
        source: 'system_scan',
        platformSupport: 'macOS',
        canClose: true,
        macLaunch: { appName, proc: appName },
      });
    }
  }
  return discovered;
}

export async function listRecentWorkspaceProjects(): Promise<WorkspaceSearchItem[]> {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  const entries = await fs.readdir(WORKSPACE_ROOT, { withFileTypes: true });
  const items: WorkspaceSearchItem[] = [];

  for (const entry of entries.slice(0, 40)) {
    const fullPath = path.join(WORKSPACE_ROOT, entry.name);
    const stat = await fs.stat(fullPath).catch(() => null);
    items.push({
      name: entry.name,
      relativePath: entry.name,
      type: entry.isDirectory() ? 'folder' : 'file',
      sizeBytes: stat?.size ?? 0,
      updatedAt: stat ? stat.mtime.toISOString() : new Date().toISOString(),
    });
  }

  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function searchAuthorizedWorkspaceFiles(query: string): Promise<WorkspaceSearchItem[]> {
  const needle = String(query || '').trim().toLowerCase().slice(0, 80);
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  const results: WorkspaceSearchItem[] = [];

  async function walk(currentDir: string, depth: number) {
    if (depth > 3 || results.length >= 40) return;
    let entries: Array<{ name: string; isDirectory: () => boolean }> = [];
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= 40) break;
      const fullPath = path.join(currentDir, entry.name);
      const rel = path.relative(WORKSPACE_ROOT, fullPath);
      const isDir = entry.isDirectory();
      if (!needle || entry.name.toLowerCase().includes(needle) || rel.toLowerCase().includes(needle)) {
        const stat = await fs.stat(fullPath).catch(() => null);
        results.push({
          name: entry.name,
          relativePath: rel,
          type: isDir ? 'folder' : 'file',
          sizeBytes: stat?.size ?? 0,
          updatedAt: stat ? stat.mtime.toISOString() : '',
        });
      }
      if (isDir) {
        await walk(fullPath, depth + 1);
      }
    }
  }

  await walk(WORKSPACE_ROOT, 0);
  return results;
}

export async function scanInstalledApplications(force = false): Promise<VoiceLauncherRegistryResponse> {
  const platform = getPlatform();
  const gui = hasDesktopGui();

  if (!force && cachedRegistry.size > 0 && lastScannedAt) {
    const recentProjects = await listRecentWorkspaceProjects();
    const apps = Array.from(cachedRegistry.values()).map(toPublicApp);
    return {
      platform,
      rawPlatform: process.platform,
      osLabel: `${os.type()} ${os.release()} (${os.arch()})`,
      hasDesktopGui: gui,
      scannedAt: lastScannedAt,
      workspaceRoot: WORKSPACE_ROOT,
      installedCount: apps.filter((a) => a.installed).length,
      missingCount: apps.filter((a) => !a.installed).length,
      apps,
      systemSettings: SYSTEM_SETTINGS_CATALOG,
      recentProjects,
    };
  }

  const nextMap = new Map<string, InternalAppRecord>();

  // 1. Probe all well-known applications against the real host OS
  for (const seed of KNOWN_APP_SEEDS) {
    let installed = false;
    let winLaunch: InternalAppRecord['winLaunch'];
    let macLaunch: InternalAppRecord['macLaunch'];
    let linuxLaunch: InternalAppRecord['linuxLaunch'];

    if (platform === 'windows') {
      let resolvedPath = '';
      for (const candidate of seed.winPaths) {
        if (candidate && (await fileExists(candidate))) {
          resolvedPath = candidate;
          break;
        }
      }
      if (resolvedPath) {
        installed = true;
        winLaunch = { bin: resolvedPath, args: [], proc: seed.winProc };
      } else if (seed.winCmd && !seed.winCmd.endsWith(':') && (await binaryExists(seed.winCmd))) {
        installed = true;
        winLaunch = { bin: 'cmd.exe', args: ['/c', 'start', '', seed.winCmd], proc: seed.winProc };
      }
    } else if (platform === 'macos') {
      const appDir = `/Applications/${seed.macApp}.app`;
      if (await fileExists(appDir)) {
        installed = true;
        macLaunch = { appName: seed.macApp, proc: seed.macApp };
      }
    } else {
      for (const bin of seed.linuxBins) {
        if (await binaryExists(bin)) {
          installed = true;
          linuxLaunch = { bin, args: [], proc: bin };
          break;
        }
      }
    }

    nextMap.set(seed.id, {
      id: seed.id,
      name: seed.name,
      category: seed.category,
      aliases: seed.aliases,
      installed,
      source: installed ? 'system_scan' : 'catalog',
      platformSupport: platform === 'windows' ? 'Windows 10/11' : platform === 'macos' ? 'macOS' : 'Linux / Windows 10-11',
      canClose: true,
      webFallbackUrl: seed.webFallbackUrl,
      winLaunch,
      macLaunch,
      linuxLaunch,
    });
  }

  // 2. Discover extra installed apps natively per OS
  if (platform === 'windows') {
    const startMenuApps = await scanWindowsStartMenu();
    for (const item of startMenuApps) {
      const duplicate = Array.from(nextMap.values()).some(
        (existing) => existing.name.toLowerCase() === item.name.toLowerCase()
      );
      if (!duplicate) nextMap.set(item.id, item);
    }
  } else if (platform === 'macos') {
    const macApps = await scanMacApplications();
    for (const item of macApps) {
      const duplicate = Array.from(nextMap.values()).some(
        (existing) => existing.name.toLowerCase() === item.name.toLowerCase()
      );
      if (!duplicate) nextMap.set(item.id, item);
    }
  } else {
    const desktopApps = await scanLinuxDesktopFiles();
    for (const item of desktopApps) {
      const duplicate = Array.from(nextMap.values()).some(
        (existing) => existing.name.toLowerCase() === item.name.toLowerCase()
      );
      if (!duplicate) nextMap.set(item.id, item);
    }
  }

  // 3. Index authorized workspace folders as launchable folders/projects
  const recentProjects = await listRecentWorkspaceProjects();
  for (const proj of recentProjects.filter((p) => p.type === 'folder').slice(0, 15)) {
    const folderId = `folder_${proj.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    nextMap.set(folderId, {
      id: folderId,
      name: `${proj.name} (Folder)`,
      category: 'folder',
      aliases: [proj.name.toLowerCase(), `${proj.name.toLowerCase()} folder`, `project ${proj.name.toLowerCase()}`],
      installed: true,
      source: 'workspace_folder',
      platformSupport: 'Workspace Folder',
      canClose: false,
      folderPath: resolveInsideWorkspace(proj.name),
    });
  }

  cachedRegistry = nextMap;
  lastScannedAt = new Date().toISOString();

  const apps = Array.from(cachedRegistry.values())
    .sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name))
    .map(toPublicApp);

  return {
    platform,
    rawPlatform: process.platform,
    osLabel: `${os.type()} ${os.release()} (${os.arch()})`,
    hasDesktopGui: gui,
    scannedAt: lastScannedAt,
    workspaceRoot: WORKSPACE_ROOT,
    installedCount: apps.filter((a) => a.installed).length,
    missingCount: apps.filter((a) => !a.installed).length,
    apps,
    systemSettings: SYSTEM_SETTINGS_CATALOG,
    recentProjects,
  };
}

function toPublicApp(rec: InternalAppRecord): PublicAppEntry {
  return {
    id: rec.id,
    name: rec.name,
    category: rec.category,
    aliases: rec.aliases,
    installed: rec.installed,
    source: rec.source,
    platformSupport: rec.platformSupport,
    canClose: rec.canClose,
    webFallbackUrl: rec.webFallbackUrl,
  };
}

// ============================================================================
// Multilingual Deterministic Intent Pre-Parser (English / Hindi / Hinglish)
// ============================================================================
function detectRoughLanguage(text: string): 'English' | 'Hindi' | 'Hinglish' {
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi';
  if (
    /\b(kholo|khol|karo|karke|mujhe|band|chalu|badhao|kam|dhundo|mera|meri|aur|set kar|dikhao|chala)\b/i.test(
      text
    )
  ) {
    return 'Hinglish';
  }
  return 'English';
}

function matchAppsFromText(text: string, apps: PublicAppEntry[]): PublicAppEntry[] {
  const lower = text.toLowerCase();
  const matched: PublicAppEntry[] = [];
  const seen = new Set<string>();

  for (const app of apps) {
    const candidates = [app.name.toLowerCase(), ...app.aliases.map((a) => a.toLowerCase())];
    for (const alias of candidates) {
      if (alias.length < 2) continue;
      // Word boundary match for ASCII aliases, substring for Devanagari
      const isAscii = /^[a-z0-9 ._-]+$/.test(alias);
      const hit = isAscii
        ? new RegExp(`(?:^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i').test(lower)
        : lower.includes(alias);
      if (hit && !seen.has(app.id)) {
        seen.add(app.id);
        matched.push(app);
        break;
      }
    }
  }

  return matched;
}

function matchSystemSettingFromText(text: string): SystemSettingInfo | null {
  const lower = text.toLowerCase();
  for (const setting of SYSTEM_SETTINGS_CATALOG) {
    for (const alias of setting.aliases) {
      if (lower.includes(alias.toLowerCase())) {
        return setting;
      }
    }
  }
  return null;
}

export async function parseVoiceLauncherDeterministic(
  utterance: string,
  shortcuts: VoiceLauncherShortcutInput[] = []
): Promise<ParsedVoiceIntent | null> {
  const raw = String(utterance || '').trim();
  const clean = raw
    .toLowerCase()
    .replace(/[.!?]+$/g, '')
    .replace(/^(?:hey\s+)?(?:nexora|jarvis|persona)[,\s]+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const detectedLanguage = detectRoughLanguage(raw);
  const registry = await scanInstalledApplications(false);

  // 1. Security Guard: NEVER execute terminal commands or unverified destructive actions
  if (
    /\b(rm\s+-rf|del\s+\/|format\s+c:|shutdown|reboot|powershell|cmd\.exe|bash\s+-c|sudo|regedit|chmod|curl\s+.+\|\s*sh|delete\s+all|uninstall|install\s+software|run\s+terminal|execute\s+command|command\s+prompt)\b/i.test(
      clean
    )
  ) {
    return {
      intent: 'blocked_destructive',
      confidence: 0.99,
      detectedLanguage,
      targets: [],
      appMatches: [],
      requiresConfirmation: true,
      blockedReason:
        'Security policy blocks executing terminal commands, installing software, or destructive file deletions directly from voice input.',
      spokenResponse:
        'For your safety, I cannot run raw terminal commands or destructive operations directly from voice input.',
      suggestions: [],
    };
  }

  // 2. Check User-Defined Custom Voice Shortcuts First
  for (const sc of shortcuts) {
    const phraseNorm = sc.phrase.trim().toLowerCase();
    if (phraseNorm && (clean === phraseNorm || clean.includes(phraseNorm))) {
      return {
        intent: 'run_shortcut',
        confidence: 0.98,
        detectedLanguage,
        targets: sc.actions.map((a) => a.target),
        appMatches: [],
        shortcutId: sc.id,
        requiresConfirmation: false,
        spokenResponse: `Running custom voice shortcut "${sc.label}".`,
        suggestions: [],
      };
    }
  }

  // 3. Safe Volume Controls (English, Hindi, Hinglish)
  if (/\b(volume|sound|awaz|awaaz|आवाज|वॉल्यूम)\b/i.test(clean) && !/\bsettings?\b/i.test(clean)) {
    const numMatch = clean.match(/\b(\d{1,3})\s*%?/);
    if (/\b(mute|band|chup|silent|म्यूट)\b/i.test(clean)) {
      return {
        intent: 'volume',
        confidence: 0.95,
        detectedLanguage,
        targets: ['volume'],
        appMatches: [],
        direction: 'mute',
        requiresConfirmation: false,
        spokenResponse: 'Muting system volume.',
        suggestions: [],
      };
    }
    if (/\b(unmute|on|chalu)\b/i.test(clean)) {
      return {
        intent: 'volume',
        confidence: 0.95,
        detectedLanguage,
        targets: ['volume'],
        appMatches: [],
        direction: 'unmute',
        requiresConfirmation: false,
        spokenResponse: 'Unmuting system volume.',
        suggestions: [],
      };
    }
    if (numMatch) {
      const level = Math.max(0, Math.min(100, Number(numMatch[1])));
      return {
        intent: 'volume',
        confidence: 0.94,
        detectedLanguage,
        targets: ['volume'],
        appMatches: [],
        direction: 'set',
        numericValue: level,
        requiresConfirmation: false,
        spokenResponse: `Setting volume to ${level} percent.`,
        suggestions: [],
      };
    }
    if (/\b(up|increase|raise|higher|louder|badha|badhao|jyada|tez|बढ़ाओ)\b/i.test(clean)) {
      return {
        intent: 'volume',
        confidence: 0.94,
        detectedLanguage,
        targets: ['volume'],
        appMatches: [],
        direction: 'up',
        requiresConfirmation: false,
        spokenResponse: 'Increasing system volume.',
        suggestions: [],
      };
    }
    if (/\b(down|decrease|lower|quieter|reduce|kam|ghata|घटाओ|कम)\b/i.test(clean)) {
      return {
        intent: 'volume',
        confidence: 0.94,
        detectedLanguage,
        targets: ['volume'],
        appMatches: [],
        direction: 'down',
        requiresConfirmation: false,
        spokenResponse: 'Lowering system volume.',
        suggestions: [],
      };
    }
  }

  // 4. Safe Brightness Controls
  if (/\b(brightness|roshni|screen light|ब्राइटनेस)\b/i.test(clean)) {
    const numMatch = clean.match(/\b(\d{1,3})\s*%?/);
    if (numMatch) {
      const level = Math.max(10, Math.min(100, Number(numMatch[1])));
      return {
        intent: 'brightness',
        confidence: 0.94,
        detectedLanguage,
        targets: ['brightness'],
        appMatches: [],
        direction: 'set',
        numericValue: level,
        requiresConfirmation: false,
        spokenResponse: `Setting screen brightness to ${level} percent.`,
        suggestions: [],
      };
    }
    const isDown = /\b(down|decrease|lower|dim|reduce|kam|ghata|कम)\b/i.test(clean);
    return {
      intent: 'brightness',
      confidence: 0.93,
      detectedLanguage,
      targets: ['brightness'],
      appMatches: [],
      direction: isDown ? 'down' : 'up',
      requiresConfirmation: false,
      spokenResponse: isDown ? 'Lowering display brightness.' : 'Increasing display brightness.',
      suggestions: [],
    };
  }

  // 5. File & Folder Search
  const fileSearchMatch = clean.match(
    /^(?:search|find|locate|look for)\s+(?:for\s+)?(?:files?|folders?|documents?)\s*(?:named\s+|called\s+)?(.+)$/i
  ) || clean.match(/^(?:file|folder)\s+(?:dhundo|search karo|find karo)\s+(.+)$/i);
  if (fileSearchMatch && fileSearchMatch[1]) {
    const query = fileSearchMatch[1].trim();
    return {
      intent: 'search_files',
      confidence: 0.92,
      detectedLanguage,
      targets: [query],
      appMatches: [],
      searchQuery: query,
      requiresConfirmation: false,
      spokenResponse: `Searching workspace files and folders for "${query}".`,
      suggestions: [],
    };
  }

  // 6. Open Recently Used Project
  if (/\b(recent\s+project|latest\s+project|last\s+project|pichla\s+project)\b/i.test(clean)) {
    const recentFolder = registry.recentProjects.find((p) => p.type === 'folder');
    return {
      intent: 'open_project',
      confidence: 0.93,
      detectedLanguage,
      targets: recentFolder ? [recentFolder.name] : [],
      appMatches: [],
      requiresConfirmation: false,
      spokenResponse: recentFolder
        ? `Opening your most recent project "${recentFolder.name}".`
        : 'Opening your authorized workspace folder.',
      suggestions: [],
    };
  }

  // 7. System Settings Detection
  const matchedSetting = matchSystemSettingFromText(clean);
  if (matchedSetting) {
    return {
      intent: 'open_system_setting',
      confidence: 0.94,
      detectedLanguage,
      targets: [matchedSetting.key],
      appMatches: [],
      settingKey: matchedSetting.key,
      requiresConfirmation: matchedSetting.sensitive,
      spokenResponse: matchedSetting.sensitive
        ? `Opening ${matchedSetting.label} requires your quick confirmation.`
        : `Opening ${matchedSetting.label}.`,
      suggestions: [],
    };
  }

  // 8. Close Application (always requires confirmation!)
  const isCloseIntent = /\b(close|quit|exit|stop|kill|band karo|band kar do|बंद करो)\b/i.test(clean);
  const isSwitchIntent = /\b(switch to|focus|bring up|go to window|pe jao|par jao)\b/i.test(clean);
  const matchedApps = matchAppsFromText(clean, registry.apps);

  if (matchedApps.length > 0) {
    if (isCloseIntent) {
      const target = matchedApps[0];
      return {
        intent: 'close_app',
        confidence: 0.95,
        detectedLanguage,
        targets: [target.id],
        appMatches: [target],
        requiresConfirmation: true,
        spokenResponse: `Please confirm if you want me to close ${target.name}.`,
        suggestions: [],
      };
    }

    if (isSwitchIntent) {
      const target = matchedApps[0];
      return {
        intent: 'switch_app',
        confidence: 0.93,
        detectedLanguage,
        targets: [target.id],
        appMatches: [target],
        requiresConfirmation: false,
        spokenResponse: `Switching to ${target.name}.`,
        suggestions: [],
      };
    }

    if (matchedApps.length > 1) {
      return {
        intent: 'open_multiple',
        confidence: 0.95,
        detectedLanguage,
        targets: matchedApps.map((a) => a.id),
        appMatches: matchedApps,
        requiresConfirmation: false,
        spokenResponse: `Opening ${matchedApps.map((a) => a.name).join(' and ')}.`,
        suggestions: [],
      };
    }

    const single = matchedApps[0];
    return {
      intent: 'open_app',
      confidence: 0.96,
      detectedLanguage,
      targets: [single.id],
      appMatches: [single],
      requiresConfirmation: false,
      spokenResponse: `Opening ${single.name}.`,
      suggestions: [],
    };
  }

  return null;
}

// ============================================================================
// Verified Safe Execution Engine (Zero Shell Injection, Strict Registry)
// ============================================================================
async function executeSingleAppLaunch(rec: InternalAppRecord, platform: SupportedPlatform, gui: boolean): Promise<{
  success: boolean;
  supported: boolean;
  summary: string;
}> {
  if (rec.folderPath) {
    const safeFolder = resolveInsideWorkspace(path.relative(WORKSPACE_ROOT, rec.folderPath));
    await fs.mkdir(safeFolder, { recursive: true });
    if (!gui) {
      return {
        success: true,
        supported: true,
        summary: `Opened workspace folder "${path.basename(safeFolder)}" in NEXORA File Index (headless host has no desktop window).`,
      };
    }
    if (platform === 'windows') {
      await execFileAsync('explorer.exe', [safeFolder], { timeout: 4000 });
    } else if (platform === 'macos') {
      await execFileAsync('open', [safeFolder], { timeout: 4000 });
    } else {
      await execFileAsync('xdg-open', [safeFolder], { timeout: 4000 });
    }
    return { success: true, supported: true, summary: `Opened folder "${path.basename(safeFolder)}".` };
  }

  if (!rec.installed) {
    return {
      success: false,
      supported: false,
      summary: `${rec.name} was not detected on this device.${rec.webFallbackUrl ? ' You can open its web app directly below.' : ''}`,
    };
  }

  if (!gui) {
    return {
      success: false,
      supported: false,
      summary: `${rec.name} is registered, but this server is running in a headless cloud container without a local Windows/Desktop GUI.${rec.webFallbackUrl ? ' Use the Web Launch button or run NEXORA locally on Windows 10/11 for native launch.' : ' Run NEXORA locally on Windows 10/11 to launch desktop software natively.'}`,
    };
  }

  if (platform === 'windows' && rec.winLaunch) {
    await execFileAsync(rec.winLaunch.bin, rec.winLaunch.args, { timeout: 5000 });
    return { success: true, supported: true, summary: `Launched ${rec.name} on Windows.` };
  }

  if (platform === 'macos' && rec.macLaunch) {
    await execFileAsync('open', ['-a', rec.macLaunch.appName], { timeout: 5000 });
    return { success: true, supported: true, summary: `Launched ${rec.name} on macOS.` };
  }

  if (platform === 'linux' && rec.linuxLaunch) {
    await execFileAsync(rec.linuxLaunch.bin, rec.linuxLaunch.args, { timeout: 5000 });
    return { success: true, supported: true, summary: `Launched ${rec.name} on Linux.` };
  }

  return {
    success: false,
    supported: false,
    summary: `No verified launch handler available for ${rec.name} on ${platform}.`,
  };
}

export async function executeVoiceLauncherAction(
  req: ExecuteVoiceLauncherRequest
): Promise<ExecuteVoiceLauncherResponse> {
  const platform = getPlatform();
  const gui = hasDesktopGui();
  const granted = new Set(req.grantedPermissions || []);

  // Ensure registry is hydrated
  if (cachedRegistry.size === 0) {
    await scanInstalledApplications(false);
  }

  try {
    switch (req.action) {
      case 'open_app':
      case 'open_multiple': {
        const requiredPermission: AutomationPermissionKey = 'launch_apps';
        if (!granted.has(requiredPermission) && !granted.has('open_close_apps')) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Launch installed applications" in Automation or Security System.',
            spokenFeedback: 'App launch permission is disabled. Please enable it in Security System.',
          };
        }

        const ids = Array.isArray(req.appIds) ? req.appIds.slice(0, 5) : [];
        if (ids.length === 0) {
          return {
            success: false,
            supported: true,
            platform,
            requiredPermission,
            summary: 'No verified application selected.',
            spokenFeedback: 'Please choose an application to open.',
          };
        }

        const summaries: string[] = [];
        const launchedApps: Array<{ id: string; name: string; webFallbackUrl?: string }> = [];
        let anySuccess = false;
        let anySupported = false;

        for (const id of ids) {
          const rec = cachedRegistry.get(id);
          if (!rec) {
            summaries.push(`Unverified app ID "${id}" skipped.`);
            continue;
          }
          const res = await executeSingleAppLaunch(rec, platform, gui);
          summaries.push(res.summary);
          if (res.supported) anySupported = true;
          if (res.success) anySuccess = true;
          launchedApps.push({ id: rec.id, name: rec.name, webFallbackUrl: rec.webFallbackUrl });
        }

        return {
          success: anySuccess,
          supported: anySupported,
          platform,
          requiredPermission,
          summary: summaries.join(' '),
          spokenFeedback: anySuccess
            ? `Opened ${launchedApps.map((a) => a.name).join(' and ')}.`
            : summaries[0] || 'Unable to launch the requested application in this runtime.',
          launchedApps,
        };
      }

      case 'switch_app': {
        const requiredPermission: AutomationPermissionKey = 'open_close_apps';
        if (!granted.has(requiredPermission)) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Open & close applications".',
            spokenFeedback: 'Application switching requires Open and Close Apps permission.',
          };
        }
        const id = req.appIds?.[0] || '';
        const rec = cachedRegistry.get(id);
        if (!rec) {
          return {
            success: false,
            supported: true,
            platform,
            requiredPermission,
            summary: 'Application not found in verified registry.',
            spokenFeedback: 'I could not find that application in the verified registry.',
          };
        }
        if (!gui) {
          return {
            success: false,
            supported: false,
            platform,
            requiredPermission,
            summary: `Cannot switch window to ${rec.name} in a headless cloud container. Available natively on Windows 10/11 desktop.`,
            spokenFeedback: `Window switching to ${rec.name} requires a local desktop session.`,
          };
        }

        if (platform === 'windows' && rec.winLaunch?.proc) {
          const procBase = rec.winLaunch.proc.replace(/\.exe$/i, '').replace(/[^a-zA-Z0-9_-]/g, '');
          await execFileAsync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `$ws = New-Object -ComObject WScript.Shell; $p = Get-Process -Name '${procBase}' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { $ws.AppActivate($p.Id) | Out-Null }`,
            ],
            { timeout: 4000 }
          );
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Switched focus to ${rec.name}.`,
            spokenFeedback: `Switched to ${rec.name}.`,
            launchedApps: [{ id: rec.id, name: rec.name }],
          };
        }
        if (platform === 'macos' && rec.macLaunch) {
          await execFileAsync('open', ['-a', rec.macLaunch.appName], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Brought ${rec.name} to front.`,
            spokenFeedback: `Switched to ${rec.name}.`,
          };
        }
        return {
          success: false,
          supported: false,
          platform,
          requiredPermission,
          summary: `Window focus switching for ${rec.name} is not available on this host.`,
          spokenFeedback: `Window switching is not supported in this runtime.`,
        };
      }

      case 'close_app': {
        const requiredPermission: AutomationPermissionKey = 'open_close_apps';
        if (!granted.has(requiredPermission)) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Open & close applications".',
            spokenFeedback: 'Closing applications is disabled in Security System.',
          };
        }
        const id = req.appIds?.[0] || '';
        const rec = cachedRegistry.get(id);
        if (!rec || !rec.canClose) {
          return {
            success: false,
            supported: true,
            platform,
            requiredPermission,
            summary: 'Only verified desktop applications can be closed.',
            spokenFeedback: 'That application cannot be closed automatically.',
          };
        }
        if (!req.confirmed) {
          return {
            success: false,
            supported: true,
            requiresConfirmation: true,
            platform,
            requiredPermission,
            summary: `Confirmation required before closing ${rec.name}.`,
            spokenFeedback: `Please confirm to close ${rec.name}.`,
          };
        }
        if (!gui) {
          return {
            success: false,
            supported: false,
            platform,
            requiredPermission,
            summary: `Cannot close desktop app ${rec.name} in a headless cloud container.`,
            spokenFeedback: `Closing ${rec.name} requires a local desktop session.`,
          };
        }

        if (platform === 'windows' && rec.winLaunch?.proc) {
          await execFileAsync('taskkill.exe', ['/IM', rec.winLaunch.proc], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Sent graceful close request to ${rec.name}.`,
            spokenFeedback: `Closed ${rec.name}.`,
          };
        }
        if (platform === 'macos' && rec.macLaunch) {
          await execFileAsync('osascript', ['-e', `tell application "${rec.macLaunch.appName}" to quit`], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Closed ${rec.name} gracefully.`,
            spokenFeedback: `Closed ${rec.name}.`,
          };
        }
        if (platform === 'linux' && rec.linuxLaunch?.proc) {
          await execFileAsync('pkill', ['-TERM', '-x', rec.linuxLaunch.proc], { timeout: 3000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Sent graceful close signal to ${rec.name}.`,
            spokenFeedback: `Closed ${rec.name}.`,
          };
        }
        return {
          success: false,
          supported: false,
          platform,
          requiredPermission,
          summary: `No close handler for ${rec.name} on ${platform}.`,
          spokenFeedback: `Could not close ${rec.name}.`,
        };
      }

      case 'open_system_setting': {
        const setting = SYSTEM_SETTINGS_CATALOG.find((s) => s.key === req.settingKey);
        if (!setting) {
          return {
            success: false,
            supported: false,
            platform,
            requiredPermission: 'system_settings',
            summary: 'Unknown or unverified system settings target.',
            spokenFeedback: 'That system setting is not recognized.',
          };
        }
        if (!granted.has(setting.requiredPermission) && !granted.has('system_settings')) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `Permission required: authorize "${setting.requiredPermission}" first.`,
            spokenFeedback: `Please enable ${setting.label} permission in Security System.`,
          };
        }
        if (setting.sensitive && !req.confirmed) {
          return {
            success: false,
            supported: true,
            requiresConfirmation: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `Confirmation required before opening sensitive setting: ${setting.label}.`,
            spokenFeedback: `Please confirm to open ${setting.label}.`,
          };
        }

        if (!gui) {
          return {
            success: false,
            supported: false,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `${setting.label} (${setting.windowsUri}) is configured for Windows 10/11 & desktop hosts, but this server is running in a headless Linux cloud container.`,
            spokenFeedback: `${setting.label} requires a local Windows or desktop session.`,
            details: { windowsCommand: setting.windowsUri },
          };
        }

        if (platform === 'windows') {
          if (setting.windowsUri.startsWith('ms-settings:')) {
            await execFileAsync('cmd.exe', ['/c', 'start', '', setting.windowsUri], { timeout: 4000 });
          } else {
            await execFileAsync(setting.windowsUri, [], { timeout: 4000 });
          }
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `Opened ${setting.label} (${setting.windowsUri}).`,
            spokenFeedback: `Opening ${setting.label}.`,
          };
        }

        if (platform === 'macos') {
          const macUrlMap: Record<SystemSettingKey, string> = {
            windows_settings: 'x-apple.systempreferences:',
            control_panel: 'x-apple.systempreferences:',
            task_manager: '/System/Applications/Utilities/Activity Monitor.app',
            file_explorer: os.homedir(),
            bluetooth: 'x-apple.systempreferences:com.apple.BluetoothSettings',
            wifi: 'x-apple.systempreferences:com.apple.wifi-settings-extension',
            display: 'x-apple.systempreferences:com.apple.Displays-Settings.extension',
            sound: 'x-apple.systempreferences:com.apple.Sound-Settings.extension',
            personalization: 'x-apple.systempreferences:com.apple.Appearance-Settings.extension',
          };
          await execFileAsync('open', [macUrlMap[setting.key]], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `Opened ${setting.label} on macOS.`,
            spokenFeedback: `Opening ${setting.label}.`,
          };
        }

        // Linux GUI fallback
        if (setting.key === 'file_explorer') {
          await execFileAsync('xdg-open', [WORKSPACE_ROOT], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: 'Opened File Explorer in workspace directory.',
            spokenFeedback: 'Opening File Explorer.',
          };
        }
        const hasGcc = await binaryExists('gnome-control-center');
        if (hasGcc) {
          const panelMap: Partial<Record<SystemSettingKey, string>> = {
            bluetooth: 'bluetooth',
            wifi: 'wifi',
            display: 'display',
            sound: 'sound',
            personalization: 'appearance',
          };
          const panel = panelMap[setting.key];
          await execFileAsync('gnome-control-center', panel ? [panel] : [], { timeout: 4000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission: setting.requiredPermission,
            summary: `Opened ${setting.label} via GNOME Settings.`,
            spokenFeedback: `Opening ${setting.label}.`,
          };
        }

        return {
          success: false,
          supported: false,
          platform,
          requiredPermission: setting.requiredPermission,
          summary: `${setting.label} is not installed on this Linux desktop.`,
          spokenFeedback: `${setting.label} is unavailable on this Linux host.`,
        };
      }

      case 'volume': {
        const requiredPermission: AutomationPermissionKey = 'volume_brightness';
        if (!granted.has(requiredPermission)) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Control volume & brightness".',
            spokenFeedback: 'Volume control permission is disabled.',
          };
        }
        const dir = req.direction || 'up';
        if (platform === 'windows' && gui) {
          const keyChar = dir === 'mute' || dir === 'unmute' ? 173 : dir === 'down' ? 174 : 175;
          const taps = dir === 'up' || dir === 'down' ? 5 : 1;
          await execFileAsync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `$ws = New-Object -ComObject WScript.Shell; 1..${taps} | ForEach-Object { $ws.SendKeys([char]${keyChar}) }`,
            ],
            { timeout: 4000 }
          );
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Adjusted Windows system volume (${dir}).`,
            spokenFeedback: `Volume ${dir}.`,
          };
        }
        if (platform === 'linux' && (await binaryExists('pactl'))) {
          const level = typeof req.numericValue === 'number' ? Math.max(0, Math.min(100, Math.round(req.numericValue))) : 50;
          const args =
            dir === 'mute'
              ? ['set-sink-mute', '@DEFAULT_SINK@', '1']
              : dir === 'unmute'
                ? ['set-sink-mute', '@DEFAULT_SINK@', '0']
                : dir === 'set'
                  ? ['set-sink-volume', '@DEFAULT_SINK@', `${level}%`]
                  : ['set-sink-volume', '@DEFAULT_SINK@', dir === 'up' ? '+10%' : '-10%'];
          await execFileAsync('pactl', args, { timeout: 3000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Adjusted system volume (${dir === 'set' ? `${level}%` : dir}).`,
            spokenFeedback: `Volume updated.`,
          };
        }
        return {
          success: false,
          supported: false,
          platform,
          requiredPermission,
          summary: `Hardware volume control (${dir}) is ready for Windows 10/11 & desktop hosts, but unavailable in this headless cloud container.`,
          spokenFeedback: 'Hardware volume control is not available in this cloud runtime.',
        };
      }

      case 'brightness': {
        const requiredPermission: AutomationPermissionKey = 'volume_brightness';
        if (!granted.has(requiredPermission)) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Control volume & brightness".',
            spokenFeedback: 'Brightness control permission is disabled.',
          };
        }
        const dir = req.direction || 'up';
        const targetVal =
          typeof req.numericValue === 'number'
            ? Math.max(10, Math.min(100, Math.round(req.numericValue)))
            : dir === 'down'
              ? 45
              : 80;

        if (platform === 'windows' && gui) {
          await execFileAsync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, ${targetVal})`,
            ],
            { timeout: 4000 }
          );
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Adjusted Windows display brightness to ${targetVal}%.`,
            spokenFeedback: `Brightness set to ${targetVal} percent.`,
          };
        }
        if (platform === 'linux' && (await binaryExists('brightnessctl'))) {
          const arg = dir === 'set' ? `${targetVal}%` : dir === 'down' ? '10%-' : '+10%';
          await execFileAsync('brightnessctl', ['set', arg], { timeout: 3000 });
          return {
            success: true,
            supported: true,
            platform,
            requiredPermission,
            summary: `Adjusted display brightness (${arg}).`,
            spokenFeedback: 'Display brightness updated.',
          };
        }
        return {
          success: false,
          supported: false,
          platform,
          requiredPermission,
          summary: `Display brightness control (${dir === 'set' ? `${targetVal}%` : dir}) is ready for Windows 10/11 laptops & desktop hosts, but unavailable in this headless cloud container.`,
          spokenFeedback: 'Display brightness control requires a local device screen.',
        };
      }

      case 'create_folder':
      case 'open_folder': {
        const requiredPermission: AutomationPermissionKey = 'manage_files';
        if (!granted.has(requiredPermission)) {
          return {
            success: false,
            supported: true,
            blocked: true,
            platform,
            requiredPermission,
            summary: 'Permission required: enable "Manage files & folders".',
            spokenFeedback: 'File management permission is disabled.',
          };
        }
        const safeName = req.folderName ? sanitizeFolderSegment(req.folderName) : '';
        await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
        const targetDir = safeName ? resolveInsideWorkspace(safeName) : WORKSPACE_ROOT;
        await fs.mkdir(targetDir, { recursive: true });

        if (req.action === 'open_folder' && gui) {
          if (platform === 'windows') {
            await execFileAsync('explorer.exe', [targetDir], { timeout: 4000 });
          } else if (platform === 'macos') {
            await execFileAsync('open', [targetDir], { timeout: 4000 });
          } else {
            await execFileAsync('xdg-open', [targetDir], { timeout: 4000 });
          }
        }

        const recentProjects = await listRecentWorkspaceProjects();
        await scanInstalledApplications(true);

        return {
          success: true,
          supported: true,
          platform,
          requiredPermission,
          summary:
            req.action === 'create_folder'
              ? `Created authorized workspace folder "${safeName || 'persona-workspace'}".`
              : `Opened authorized folder "${safeName || 'persona-workspace'}".`,
          spokenFeedback:
            req.action === 'create_folder'
              ? `Created folder ${safeName}.`
              : `Opened folder ${safeName || 'workspace'}.`,
          details: { recentProjects },
        };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Execution failed.';
    return {
      success: false,
      supported: false,
      platform,
      requiredPermission: 'system_operations',
      summary: `Could not execute action: ${msg}`,
      spokenFeedback: 'Sorry, that action could not be completed on this device.',
    };
  }
}
