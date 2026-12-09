import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type SupportedPlatform = 'windows' | 'macos' | 'linux';

export type AutomationPermissionKey =
  | 'open_close_apps'
  | 'manage_files'
  | 'system_settings'
  | 'volume_brightness'
  | 'wifi_bluetooth'
  | 'launch_apps'
  | 'system_operations';

export interface AutomationRequest {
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
}

export interface AutomationResult {
  success: boolean;
  supported: boolean;
  platform: SupportedPlatform;
  adapter: string;
  requiredPermission: AutomationPermissionKey;
  summary: string;
  details?: Record<string, unknown>;
}

export interface OSAdapterCapabilities {
  platform: SupportedPlatform;
  rawPlatform: NodeJS.Platform;
  adapterName: string;
  hasDesktopGui: boolean;
  workspaceRoot: string;
  capabilities: Array<{
    key: AutomationPermissionKey;
    label: string;
    supportedInCurrentRuntime: boolean;
    note: string;
  }>;
}

// Strict sandboxed workspace directory for authorized file/folder automation (prevents path traversal)
const WORKSPACE_ROOT = path.resolve(process.cwd(), 'persona-workspace');

function sanitizeName(raw: unknown): string {
  const str = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .slice(0, 64);
  return str || 'NewFolder';
}

function resolveInsideWorkspace(subPath: string): string {
  const resolved = path.resolve(WORKSPACE_ROOT, subPath);
  if (!resolved.startsWith(WORKSPACE_ROOT)) {
    throw new Error('Path traversal outside authorized workspace is not permitted.');
  }
  return resolved;
}

async function commandExists(cmd: string): Promise<boolean> {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    await execFileAsync(checker, [cmd], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

export interface IOSAutomationAdapter {
  readonly platform: SupportedPlatform;
  readonly adapterName: string;
  hasDesktopGui(): boolean;
  getCapabilities(): Promise<OSAdapterCapabilities>;
  launchApp(appName: string): Promise<{ success: boolean; supported: boolean; summary: string }>;
  closeApp(appName: string): Promise<{ success: boolean; supported: boolean; summary: string }>;
  adjustVolume(direction: 'up' | 'down' | 'mute' | 'unmute'): Promise<{ success: boolean; supported: boolean; summary: string }>;
  adjustBrightness(direction: 'up' | 'down'): Promise<{ success: boolean; supported: boolean; summary: string }>;
  toggleWireless(kind: 'wifi' | 'bluetooth', enable: boolean): Promise<{ success: boolean; supported: boolean; summary: string }>;
  openFolder(folderPath: string): Promise<{ success: boolean; supported: boolean; summary: string }>;
}

// Strict application allowlists per OS (NEVER pass arbitrary executables or shell strings)
const WINDOWS_APP_ALLOWLIST: Record<string, { bin: string; args: string[]; proc: string }> = {
  chrome: { bin: 'cmd.exe', args: ['/c', 'start', '', 'chrome'], proc: 'chrome.exe' },
  browser: { bin: 'cmd.exe', args: ['/c', 'start', '', 'https://'], proc: 'chrome.exe' },
  notepad: { bin: 'notepad.exe', args: [], proc: 'notepad.exe' },
  calculator: { bin: 'calc.exe', args: [], proc: 'CalculatorApp.exe' },
  explorer: { bin: 'explorer.exe', args: [], proc: 'explorer.exe' },
};

const MACOS_APP_ALLOWLIST: Record<string, { app: string }> = {
  chrome: { app: 'Google Chrome' },
  safari: { app: 'Safari' },
  browser: { app: 'Safari' },
  notes: { app: 'Notes' },
  calculator: { app: 'Calculator' },
  finder: { app: 'Finder' },
};

const LINUX_APP_ALLOWLIST: Record<string, { bin: string; args: string[] }> = {
  chrome: { bin: 'google-chrome', args: [] },
  chromium: { bin: 'chromium', args: [] },
  firefox: { bin: 'firefox', args: [] },
  browser: { bin: 'xdg-open', args: ['https://'] },
  files: { bin: 'xdg-open', args: [WORKSPACE_ROOT] },
};

class WindowsOSAdapter implements IOSAutomationAdapter {
  readonly platform: SupportedPlatform = 'windows';
  readonly adapterName = 'WindowsOSAdapter (Win32)';

  hasDesktopGui(): boolean {
    return process.platform === 'win32' && Boolean(process.env.SESSIONNAME || process.env.USERPROFILE);
  }

  async getCapabilities(): Promise<OSAdapterCapabilities> {
    const gui = this.hasDesktopGui();
    return {
      platform: this.platform,
      rawPlatform: process.platform,
      adapterName: this.adapterName,
      hasDesktopGui: gui,
      workspaceRoot: WORKSPACE_ROOT,
      capabilities: [
        { key: 'manage_files', label: 'Manage files and folders', supportedInCurrentRuntime: true, note: 'Scoped to authorized workspace directory' },
        { key: 'open_close_apps', label: 'Open and close applications', supportedInCurrentRuntime: gui, note: gui ? 'Allowlisted Windows apps' : 'Requires active desktop session' },
        { key: 'launch_apps', label: 'Launch installed applications', supportedInCurrentRuntime: gui, note: gui ? 'Allowlisted Windows apps' : 'Requires active desktop session' },
        { key: 'volume_brightness', label: 'Control volume and brightness', supportedInCurrentRuntime: gui, note: gui ? 'Windows audio/WMI interface' : 'Requires Windows desktop session' },
        { key: 'system_settings', label: 'Change permitted system settings', supportedInCurrentRuntime: gui, note: 'Least-privilege settings only' },
        { key: 'wifi_bluetooth', label: 'Manage Wi-Fi and Bluetooth', supportedInCurrentRuntime: false, note: 'Requires elevated Windows netsh/radio privileges' },
        { key: 'system_operations', label: 'Perform approved system operations', supportedInCurrentRuntime: true, note: 'Confirmation required for sensitive operations' },
      ],
    };
  }

  async launchApp(appName: string) {
    const key = appName.trim().toLowerCase();
    const target = WINDOWS_APP_ALLOWLIST[key];
    if (!target) {
      return { success: false, supported: true, summary: `Application "${appName}" is not in the authorized Windows allowlist.` };
    }
    if (!this.hasDesktopGui()) {
      return { success: false, supported: false, summary: 'No active Windows desktop GUI session available.' };
    }
    await execFileAsync(target.bin, target.args, { timeout: 4000 });
    return { success: true, supported: true, summary: `Launched ${appName} via Windows adapter.` };
  }

  async closeApp(appName: string) {
    const key = appName.trim().toLowerCase();
    const target = WINDOWS_APP_ALLOWLIST[key];
    if (!target) {
      return { success: false, supported: true, summary: `Application "${appName}" is not in the authorized Windows allowlist.` };
    }
    if (!this.hasDesktopGui()) {
      return { success: false, supported: false, summary: 'No active Windows desktop GUI session available.' };
    }
    await execFileAsync('taskkill.exe', ['/IM', target.proc], { timeout: 4000 });
    return { success: true, supported: true, summary: `Requested graceful close for ${appName}.` };
  }

  async adjustVolume(_direction: 'up' | 'down' | 'mute' | 'unmute') {
    return {
      success: false,
      supported: false,
      summary: 'Direct Windows mixer control requires a native Win32 audio bridge on the host device.',
    };
  }

  async adjustBrightness(_direction: 'up' | 'down') {
    return {
      success: false,
      supported: false,
      summary: 'Display brightness control requires hardware WMI monitor permissions on Windows.',
    };
  }

  async toggleWireless(kind: 'wifi' | 'bluetooth', _enable: boolean) {
    return {
      success: false,
      supported: false,
      summary: `${kind.toUpperCase()} radio switching requires elevated Windows network permissions not granted to this web service.`,
    };
  }

  async openFolder(folderPath: string) {
    if (!this.hasDesktopGui()) {
      return { success: false, supported: false, summary: 'Cannot open Windows Explorer in a headless session.' };
    }
    await execFileAsync('explorer.exe', [folderPath], { timeout: 4000 });
    return { success: true, supported: true, summary: `Opened folder ${path.basename(folderPath)} in Explorer.` };
  }
}

class MacOSAdapter implements IOSAutomationAdapter {
  readonly platform: SupportedPlatform = 'macos';
  readonly adapterName = 'MacOSAdapter (Darwin)';

  hasDesktopGui(): boolean {
    return process.platform === 'darwin';
  }

  async getCapabilities(): Promise<OSAdapterCapabilities> {
    const hasOsascript = await commandExists('osascript');
    return {
      platform: this.platform,
      rawPlatform: process.platform,
      adapterName: this.adapterName,
      hasDesktopGui: hasOsascript,
      workspaceRoot: WORKSPACE_ROOT,
      capabilities: [
        { key: 'manage_files', label: 'Manage files and folders', supportedInCurrentRuntime: true, note: 'Scoped to authorized workspace directory' },
        { key: 'open_close_apps', label: 'Open and close applications', supportedInCurrentRuntime: hasOsascript, note: 'Allowlisted macOS apps via open/osascript' },
        { key: 'launch_apps', label: 'Launch installed applications', supportedInCurrentRuntime: hasOsascript, note: 'Allowlisted macOS apps' },
        { key: 'volume_brightness', label: 'Control volume and brightness', supportedInCurrentRuntime: hasOsascript, note: 'macOS system volume via osascript' },
        { key: 'system_settings', label: 'Change permitted system settings', supportedInCurrentRuntime: hasOsascript, note: 'Least-privilege macOS settings' },
        { key: 'wifi_bluetooth', label: 'Manage Wi-Fi and Bluetooth', supportedInCurrentRuntime: false, note: 'Requires macOS networksetup privilege' },
        { key: 'system_operations', label: 'Perform approved system operations', supportedInCurrentRuntime: true, note: 'Confirmation required for sensitive operations' },
      ],
    };
  }

  async launchApp(appName: string) {
    const target = MACOS_APP_ALLOWLIST[appName.trim().toLowerCase()];
    if (!target) {
      return { success: false, supported: true, summary: `Application "${appName}" is not in the authorized macOS allowlist.` };
    }
    await execFileAsync('open', ['-a', target.app], { timeout: 4000 });
    return { success: true, supported: true, summary: `Opened ${target.app} via macOS adapter.` };
  }

  async closeApp(appName: string) {
    const target = MACOS_APP_ALLOWLIST[appName.trim().toLowerCase()];
    if (!target) {
      return { success: false, supported: true, summary: `Application "${appName}" is not in the authorized macOS allowlist.` };
    }
    await execFileAsync('osascript', ['-e', `tell application "${target.app}" to quit`], { timeout: 4000 });
    return { success: true, supported: true, summary: `Closed ${target.app} gracefully.` };
  }

  async adjustVolume(direction: 'up' | 'down' | 'mute' | 'unmute') {
    const script =
      direction === 'mute'
        ? 'set volume with output muted'
        : direction === 'unmute'
          ? 'set volume without output muted'
          : direction === 'up'
            ? 'set volume output volume ((output volume of (get volume settings)) + 10)'
            : 'set volume output volume ((output volume of (get volume settings)) - 10)';
    await execFileAsync('osascript', ['-e', script], { timeout: 4000 });
    return { success: true, supported: true, summary: `Adjusted macOS output volume (${direction}).` };
  }

  async adjustBrightness(_direction: 'up' | 'down') {
    return { success: false, supported: false, summary: 'macOS display brightness requires Accessibility permissions.' };
  }

  async toggleWireless(kind: 'wifi' | 'bluetooth', _enable: boolean) {
    return { success: false, supported: false, summary: `${kind.toUpperCase()} switching is restricted on this runtime.` };
  }

  async openFolder(folderPath: string) {
    await execFileAsync('open', [folderPath], { timeout: 4000 });
    return { success: true, supported: true, summary: `Opened ${path.basename(folderPath)} in Finder.` };
  }
}

class LinuxOSAdapter implements IOSAutomationAdapter {
  readonly platform: SupportedPlatform = 'linux';
  readonly adapterName = 'LinuxOSAdapter (POSIX)';

  hasDesktopGui(): boolean {
    return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  }

  async getCapabilities(): Promise<OSAdapterCapabilities> {
    const gui = this.hasDesktopGui();
    const hasPactl = await commandExists('pactl');
    const hasNmcli = await commandExists('nmcli');

    return {
      platform: this.platform,
      rawPlatform: process.platform,
      adapterName: this.adapterName,
      hasDesktopGui: gui,
      workspaceRoot: WORKSPACE_ROOT,
      capabilities: [
        {
          key: 'manage_files',
          label: 'Manage files and folders',
          supportedInCurrentRuntime: true,
          note: 'Live on this Linux host inside authorized persona-workspace directory',
        },
        {
          key: 'open_close_apps',
          label: 'Open and close applications',
          supportedInCurrentRuntime: gui,
          note: gui ? 'Allowlisted Linux GUI apps' : 'Unavailable: headless Linux cloud container (no DISPLAY)',
        },
        {
          key: 'launch_apps',
          label: 'Launch installed applications',
          supportedInCurrentRuntime: gui,
          note: gui ? 'Allowlisted Linux binaries' : 'Unavailable: headless Linux cloud container (no DISPLAY)',
        },
        {
          key: 'volume_brightness',
          label: 'Control volume and brightness',
          supportedInCurrentRuntime: hasPactl && gui,
          note: hasPactl && gui ? 'PulseAudio / PipeWire via pactl' : 'Unavailable: no audio server or display hardware in cloud host',
        },
        {
          key: 'system_settings',
          label: 'Change permitted system settings',
          supportedInCurrentRuntime: true,
          note: 'Permitted app & workspace settings supported',
        },
        {
          key: 'wifi_bluetooth',
          label: 'Manage Wi-Fi and Bluetooth',
          supportedInCurrentRuntime: hasNmcli,
          note: hasNmcli ? 'NetworkManager radio controls' : 'Unavailable: container runtime has no Wi-Fi/Bluetooth hardware',
        },
        {
          key: 'system_operations',
          label: 'Perform approved system operations',
          supportedInCurrentRuntime: true,
          note: 'Workspace operations & read-only host diagnostics supported',
        },
      ],
    };
  }

  async launchApp(appName: string) {
    const key = appName.trim().toLowerCase();
    const target = LINUX_APP_ALLOWLIST[key];
    if (!target) {
      return {
        success: false,
        supported: false,
        summary: `Application "${appName}" is not in the authorized Linux allowlist.`,
      };
    }
    if (!this.hasDesktopGui()) {
      return {
        success: false,
        supported: false,
        summary: `Cannot launch "${appName}" on this host: the server is running in a headless Linux cloud container without a local desktop GUI.`,
      };
    }
    const available = await commandExists(target.bin);
    if (!available) {
      return {
        success: false,
        supported: false,
        summary: `"${target.bin}" is not installed on this Linux host.`,
      };
    }
    await execFileAsync(target.bin, target.args, { timeout: 4000 });
    return { success: true, supported: true, summary: `Launched ${appName} via Linux adapter.` };
  }

  async closeApp(appName: string) {
    if (!this.hasDesktopGui()) {
      return {
        success: false,
        supported: false,
        summary: `Cannot close desktop app "${appName}" in a headless Linux cloud container.`,
      };
    }
    const key = appName.trim().toLowerCase();
    const target = LINUX_APP_ALLOWLIST[key];
    if (!target) {
      return { success: false, supported: false, summary: `Application "${appName}" is not allowlisted.` };
    }
    await execFileAsync('pkill', ['-TERM', '-x', target.bin], { timeout: 3000 });
    return { success: true, supported: true, summary: `Sent graceful close signal to ${appName}.` };
  }

  async adjustVolume(direction: 'up' | 'down' | 'mute' | 'unmute') {
    const hasPactl = await commandExists('pactl');
    if (!hasPactl) {
      return {
        success: false,
        supported: false,
        summary: `Audio volume control (${direction}) is not supported in this headless Linux cloud host (no PulseAudio/PipeWire device).`,
      };
    }
    const args =
      direction === 'mute'
        ? ['set-sink-mute', '@DEFAULT_SINK@', '1']
        : direction === 'unmute'
          ? ['set-sink-mute', '@DEFAULT_SINK@', '0']
          : ['set-sink-volume', '@DEFAULT_SINK@', direction === 'up' ? '+10%' : '-10%'];
    await execFileAsync('pactl', args, { timeout: 3000 });
    return { success: true, supported: true, summary: `Adjusted system volume (${direction}).` };
  }

  async adjustBrightness(direction: 'up' | 'down') {
    const hasBrightnessctl = await commandExists('brightnessctl');
    if (!hasBrightnessctl) {
      return {
        success: false,
        supported: false,
        summary: `Screen brightness control (${direction}) is not supported in this headless Linux host (no display backlight hardware).`,
      };
    }
    await execFileAsync('brightnessctl', ['set', direction === 'up' ? '+10%' : '10%-'], { timeout: 3000 });
    return { success: true, supported: true, summary: `Adjusted display brightness (${direction}).` };
  }

  async toggleWireless(kind: 'wifi' | 'bluetooth', enable: boolean) {
    if (kind === 'wifi') {
      const hasNmcli = await commandExists('nmcli');
      if (!hasNmcli) {
        return {
          success: false,
          supported: false,
          summary: 'Wi-Fi radio control is not supported on this headless Linux container (no NetworkManager hardware).',
        };
      }
      await execFileAsync('nmcli', ['radio', 'wifi', enable ? 'on' : 'off'], { timeout: 3000 });
      return { success: true, supported: true, summary: `Turned Wi-Fi ${enable ? 'on' : 'off'}.` };
    }
    const hasRfkill = await commandExists('rfkill');
    if (!hasRfkill) {
      return {
        success: false,
        supported: false,
        summary: 'Bluetooth radio control is not supported on this host.',
      };
    }
    await execFileAsync('rfkill', [enable ? 'unblock' : 'block', 'bluetooth'], { timeout: 3000 });
    return { success: true, supported: true, summary: `Turned Bluetooth ${enable ? 'on' : 'off'}.` };
  }

  async openFolder(folderPath: string) {
    if (!this.hasDesktopGui()) {
      return {
        success: true,
        supported: true,
        summary: `Listed workspace folder "${path.basename(folderPath)}" (headless host has no desktop file explorer window).`,
      };
    }
    await execFileAsync('xdg-open', [folderPath], { timeout: 3000 });
    return { success: true, supported: true, summary: `Opened folder ${path.basename(folderPath)}.` };
  }
}

export function getActiveOSAdapter(): IOSAutomationAdapter {
  if (process.platform === 'win32') return new WindowsOSAdapter();
  if (process.platform === 'darwin') return new MacOSAdapter();
  return new LinuxOSAdapter();
}

export async function listAuthorizedWorkspace(): Promise<Array<{ name: string; type: 'folder' | 'file'; updatedAt: string }>> {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  const entries = await fs.readdir(WORKSPACE_ROOT, { withFileTypes: true });
  const results: Array<{ name: string; type: 'folder' | 'file'; updatedAt: string }> = [];
  for (const entry of entries.slice(0, 50)) {
    const stat = await fs.stat(path.join(WORKSPACE_ROOT, entry.name)).catch(() => null);
    results.push({
      name: entry.name,
      type: entry.isDirectory() ? 'folder' : 'file',
      updatedAt: stat ? stat.mtime.toISOString() : '',
    });
  }
  return results;
}

export async function executeAuthorizedOSAutomation(req: AutomationRequest): Promise<AutomationResult> {
  const adapter = getActiveOSAdapter();
  const granted = new Set(req.grantedPermissions || []);

  const permMap: Record<AutomationRequest['operation'], AutomationPermissionKey> = {
    create_folder: 'manage_files',
    list_workspace: 'manage_files',
    open_folder: 'manage_files',
    launch_app: 'launch_apps',
    close_app: 'open_close_apps',
    adjust_volume: 'volume_brightness',
    adjust_brightness: 'volume_brightness',
    toggle_wifi: 'wifi_bluetooth',
    toggle_bluetooth: 'wifi_bluetooth',
  };

  const requiredPermission = permMap[req.operation];
  if (!requiredPermission) {
    return {
      success: false,
      supported: false,
      platform: adapter.platform,
      adapter: adapter.adapterName,
      requiredPermission: 'system_operations',
      summary: 'Unsupported automation operation requested.',
    };
  }

  if (!granted.has(requiredPermission)) {
    return {
      success: false,
      supported: true,
      platform: adapter.platform,
      adapter: adapter.adapterName,
      requiredPermission,
      summary: `Blocked: "${requiredPermission}" permission is not authorized. Select ALLOW in Automation or Security System first.`,
    };
  }

  try {
    switch (req.operation) {
      case 'create_folder': {
        const folderName = sanitizeName(req.params.folderName || req.params.name);
        await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
        const targetDir = resolveInsideWorkspace(folderName);
        await fs.mkdir(targetDir, { recursive: true });
        const entries = await listAuthorizedWorkspace();
        return {
          success: true,
          supported: true,
          platform: adapter.platform,
          adapter: adapter.adapterName,
          requiredPermission,
          summary: `Created authorized folder "${folderName}" in persona-workspace.`,
          details: { folderName, path: targetDir, entries },
        };
      }
      case 'list_workspace': {
        const entries = await listAuthorizedWorkspace();
        return {
          success: true,
          supported: true,
          platform: adapter.platform,
          adapter: adapter.adapterName,
          requiredPermission,
          summary: `Found ${entries.length} item${entries.length === 1 ? '' : 's'} in authorized workspace.`,
          details: { workspaceRoot: WORKSPACE_ROOT, entries },
        };
      }
      case 'open_folder': {
        const sub = req.params.folderName ? sanitizeName(req.params.folderName) : '';
        await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
        const targetDir = sub ? resolveInsideWorkspace(sub) : WORKSPACE_ROOT;
        await fs.mkdir(targetDir, { recursive: true });
        const entries = await listAuthorizedWorkspace();
        const res = await adapter.openFolder(targetDir);
        return {
          ...res,
          platform: adapter.platform,
          adapter: adapter.adapterName,
          requiredPermission,
          details: { path: targetDir, entries },
        };
      }
      case 'launch_app': {
        const appName = String(req.params.appName || 'browser').slice(0, 40);
        const res = await adapter.launchApp(appName);
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
      case 'close_app': {
        const appName = String(req.params.appName || '').slice(0, 40);
        const res = await adapter.closeApp(appName);
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
      case 'adjust_volume': {
        const dir = (['up', 'down', 'mute', 'unmute'].includes(String(req.params.direction))
          ? String(req.params.direction)
          : 'up') as 'up' | 'down' | 'mute' | 'unmute';
        const res = await adapter.adjustVolume(dir);
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
      case 'adjust_brightness': {
        const dir = req.params.direction === 'down' ? 'down' : 'up';
        const res = await adapter.adjustBrightness(dir);
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
      case 'toggle_wifi': {
        const res = await adapter.toggleWireless('wifi', Boolean(req.params.enable));
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
      case 'toggle_bluetooth': {
        const res = await adapter.toggleWireless('bluetooth', Boolean(req.params.enable));
        return { ...res, platform: adapter.platform, adapter: adapter.adapterName, requiredPermission };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OS automation command failed.';
    return {
      success: false,
      supported: false,
      platform: adapter.platform,
      adapter: adapter.adapterName,
      requiredPermission,
      summary: `Automation could not execute on ${os.platform()}: ${msg}`,
    };
  }
}
