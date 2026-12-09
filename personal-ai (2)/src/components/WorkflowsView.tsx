import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldOff,
  OctagonX,
  FolderPlus,
  FolderOpen,
  Play,
  RefreshCw,
  Terminal,
  Plus,
  Trash2,
  Check,
  AlertTriangle,
  Monitor,
  Sliders,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import {
  fetchAutomationCapabilities,
  type OSAdapterCapabilitiesResponse,
  type AutomationPermissionKey,
} from '../lib/api';

const PERMISSION_LABELS: Record<AutomationPermissionKey, { title: string; voiceExample: string }> = {
  open_close_apps: {
    title: 'Open & close applications',
    voiceExample: '"Open calculator" or "Close browser"',
  },
  manage_files: {
    title: 'Manage files & folders',
    voiceExample: '"Create a new folder named Projects"',
  },
  system_settings: {
    title: 'Change permitted system settings',
    voiceExample: '"Open system settings"',
  },
  volume_brightness: {
    title: 'Control volume & brightness',
    voiceExample: '"Increase volume" or "Set brightness to 70%"',
  },
  wifi_bluetooth: {
    title: 'Manage Wi-Fi & Bluetooth',
    voiceExample: '"Turn off Bluetooth" or "Check Wi-Fi"',
  },
  launch_apps: {
    title: 'Launch installed applications',
    voiceExample: '"Open my browser" or "Launch notes"',
  },
  system_operations: {
    title: 'Perform approved system operations',
    voiceExample: '"List workspace files"',
  },
};

export function WorkflowsView() {
  const {
    securityPolicy,
    setMasterAutomationAllowed,
    setSecurityPermission,
    stopAutomationImmediately,
    runOSAutomation,
    workflows,
    addWorkflow,
    removeWorkflow,
    runWorkflow,
    auditLogs,
    pushToast,
  } = usePersona();

  const [caps, setCaps] = useState<OSAdapterCapabilitiesResponse | null>(null);
  const [loadingCaps, setLoadingCaps] = useState(true);
  const [capsError, setCapsError] = useState<string | null>(null);

  // Interactive folder creation & action confirmation
  const [folderName, setFolderName] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<{
    label: string;
    operation:
      | 'create_folder'
      | 'list_workspace'
      | 'launch_app'
      | 'adjust_volume'
      | 'adjust_brightness'
      | 'toggle_wifi'
      | 'toggle_bluetooth';
    params: Record<string, unknown>;
  } | null>(null);
  const [runningOp, setRunningOp] = useState(false);
  const [lastResult, setLastResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Custom skill builder
  const [skillName, setSkillName] = useState('');
  const [skillTrigger, setSkillTrigger] = useState('');
  const [skillActionType, setSkillActionType] = useState('add_task');
  const [skillActionLabel, setSkillActionLabel] = useState('');

  const loadCapabilities = useCallback(async () => {
    setLoadingCaps(true);
    setCapsError(null);
    try {
      const data = await fetchAutomationCapabilities();
      setCaps(data);
    } catch (err) {
      setCapsError(err instanceof Error ? err.message : 'Unable to query OS automation adapter.');
    } finally {
      setLoadingCaps(false);
    }
  }, []);

  useEffect(() => {
    void loadCapabilities();
  }, [loadCapabilities]);

  const executeConfirmedOp = async () => {
    if (!pendingConfirm) return;
    setRunningOp(true);
    try {
      const res = await runOSAutomation(pendingConfirm.operation, pendingConfirm.params);
      setLastResult({ ok: res.success, text: res.summary });
      setPendingConfirm(null);
      if (pendingConfirm.operation === 'create_folder') {
        setFolderName('');
      }
      await loadCapabilities();
    } catch (err) {
      setLastResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Automation execution failed.',
      });
    } finally {
      setRunningOp(false);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillTrigger.trim() || !skillActionLabel.trim()) return;
    await addWorkflow({
      name: skillName.trim().slice(0, 120),
      kind: 'skill',
      triggerType: 'voice',
      triggerValue: skillTrigger.trim().slice(0, 100),
      actions: [`${skillActionType}: ${skillActionLabel.trim().slice(0, 160)}`],
      enabled: true,
      requireConfirmation: true,
      lastRunAt: '',
      runCount: 0,
    });
    setSkillName('');
    setSkillTrigger('');
    setSkillActionLabel('');
    pushToast('success', 'Saved personal voice skill.');
  };

  const automationLogs = auditLogs
    .filter((l) => l.category === 'workflow' || l.category === 'permission' || l.eventType.includes('automation'))
    .slice(0, 12);

  const automationActive = securityPolicy.securityAllowed && securityPolicy.automationAllowed;

  return (
    <div className="space-y-6">
      {/* Top Authorization Banner: ALLOW / DON'T ALLOW + Emergency Stop */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8EA6C5]">
              <Monitor className="w-4 h-4 text-[#38D9FF]" />
              <span>
                Active OS Adapter: <strong className="text-slate-800 dark:text-[#F4F7FF]">{caps?.adapterName || 'Detecting...'}</strong>
              </span>
              <span>·</span>
              <span>
                Platform: <strong className="text-slate-800 dark:text-[#F4F7FF]">{caps?.platform || '—'}</strong>
              </span>
              {caps && (
                <>
                  <span>·</span>
                  <span>{caps.hasDesktopGui ? 'Desktop GUI detected' : 'Headless server runtime'}</span>
                </>
              )}
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
              Voice-Controlled OS Automation
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] max-w-2xl">
              Strict least-privilege execution with zero arbitrary shell access. Every OS operation requires both master authorization and its specific capability permission.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void setMasterAutomationAllowed(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                automationActive
                  ? 'bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)]'
                  : 'border border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              ALLOW
            </button>
            <button
              type="button"
              onClick={() => void setMasterAutomationAllowed(false)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !automationActive
                  ? 'bg-slate-800 dark:bg-slate-700 text-white'
                  : 'border border-slate-300 dark:border-[#263851] text-slate-600 dark:text-[#B9CCE3] hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldOff className="w-4 h-4" />
              DON&apos;T ALLOW
            </button>
            <button
              type="button"
              onClick={() => void stopAutomationImmediately()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#FF5C70] text-[#F4F7FF] hover:bg-[#FF7385] shadow-[0_0_18px_rgba(255,92,112,0.3)] cursor-pointer"
            >
              <OctagonX className="w-4 h-4" />
              Stop Automation
            </button>
          </div>
        </div>

        {!securityPolicy.securityAllowed && (
          <div className="rounded-lg border border-[#FFB547]/45 bg-[#FFB547]/10 px-4 py-2.5 text-xs text-[#B45309] dark:text-[#FFB547] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Security System is currently set to DON&apos;T ALLOW. Master security authorization must be enabled in Security System before OS automation can run.
            </span>
          </div>
        )}
      </section>

      {/* Permission Matrix (Shown when ALLOW is active, or locked notice when DON'T ALLOW) */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF]">
              Authorized OS Capabilities
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              {automationActive
                ? 'Choose which specific operations your Personal AI Agent is permitted to run.'
                : 'Automation is disabled. Select ALLOW above to grant granular permissions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadCapabilities()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-slate-600 dark:text-[#B9CCE3] hover:border-slate-400 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCaps ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {capsError && <p className="text-xs text-[#FF5C70]">{capsError}</p>}

        <div className="divide-y divide-slate-200/80 dark:divide-[#263851]">
          {(caps?.capabilities || (Object.keys(PERMISSION_LABELS) as AutomationPermissionKey[]).map((key) => ({
            key,
            label: PERMISSION_LABELS[key].title,
            supportedInCurrentRuntime: key === 'manage_files' || key === 'system_operations',
            note: 'Querying runtime adapter...',
          }))).map((cap) => {
            const granted = Boolean(securityPolicy.permissions[cap.key]) && automationActive;
            const meta = PERMISSION_LABELS[cap.key];
            return (
              <div
                key={cap.key}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-[#F4F7FF]">
                    <span>{meta?.title || cap.label}</span>
                    <span className="text-slate-400 dark:text-slate-600">·</span>
                    <span
                      className={`text-xs font-normal ${
                        cap.supportedInCurrentRuntime
                          ? 'text-[#059669] dark:text-[#00D68F]'
                          : 'text-[#D97706] dark:text-[#FFB547]'
                      }`}
                    >
                      {cap.supportedInCurrentRuntime ? 'Live in current host' : 'Requires local desktop OS'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                    {cap.note} {meta ? `· Voice example: ${meta.voiceExample}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!automationActive}
                    onClick={() => void setSecurityPermission(cap.key, true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      granted
                        ? 'bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)]'
                        : 'border border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#B9CCE3] hover:border-emerald-500'
                    }`}
                  >
                    ALLOW
                  </button>
                  <button
                    type="button"
                    disabled={!automationActive}
                    onClick={() => void setSecurityPermission(cap.key, false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      !granted
                        ? 'bg-slate-200 dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF]'
                        : 'border border-slate-200 dark:border-[#263851] text-slate-500 hover:border-slate-400'
                    }`}
                  >
                    DON&apos;T ALLOW
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Interactive Authorized Actions & Workspace Files */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF]">
              Authorized Actions & Sandboxed Workspace
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Workspace directory: <code className="font-mono text-[11px]">{caps?.workspaceRoot || 'persona-workspace'}</code> · Every action asks for explicit confirmation before execution.
            </p>
          </div>

          {/* Create Folder Action */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = folderName.trim();
              if (!clean) return;
              setPendingConfirm({
                label: `Create folder "${clean}" inside persona-workspace`,
                operation: 'create_folder',
                params: { folderName: clean },
              });
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder='Folder name (e.g. "Projects")'
              maxLength={64}
              className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
            <button
              type="submit"
              disabled={!folderName.trim() || !automationActive}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg nx-btn-cyan disabled:opacity-40 cursor-pointer shrink-0"
            >
              <FolderPlus className="w-4 h-4" />
              Create Folder
            </button>
          </form>

          {/* Quick Allowlisted System Tests */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!automationActive}
              onClick={() =>
                setPendingConfirm({
                  label: 'List workspace folders and files',
                  operation: 'list_workspace',
                  params: {},
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 disabled:opacity-40 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Scan Workspace
            </button>
            <button
              type="button"
              disabled={!automationActive}
              onClick={() =>
                setPendingConfirm({
                  label: 'Launch allowlisted application: browser',
                  operation: 'launch_app',
                  params: { app: 'browser' },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 disabled:opacity-40 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              Test Open Browser
            </button>
            <button
              type="button"
              disabled={!automationActive}
              onClick={() =>
                setPendingConfirm({
                  label: 'Increase system volume by 10%',
                  operation: 'adjust_volume',
                  params: { direction: 'up', level: 10 },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 disabled:opacity-40 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              Test Volume Up
            </button>
          </div>

          {/* Explicit Confirmation Prompt */}
          {pendingConfirm && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-500/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-[#F4F7FF]">
                  Confirm Authorized Operation
                </p>
                <p className="text-slate-600 dark:text-[#B9CCE3]">{pendingConfirm.label}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={runningOp}
                  onClick={() => void executeConfirmedOp()}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {runningOp ? 'Running...' : 'Confirm & Execute'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] text-slate-600 dark:text-[#B9CCE3] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {lastResult && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                lastResult.ok
                  ? 'border-emerald-500/40 bg-[#00D68F]/8 text-emerald-700 dark:text-emerald-300'
                  : 'border-[#FFB547]/45 bg-[#FFB547]/10 text-[#B45309] dark:text-[#FFB547]'
              }`}
            >
              {lastResult.text}
            </div>
          )}

          {/* Live Workspace Entries */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#263851] space-y-2">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-[#B9CCE3]">
              Live Workspace Contents ({caps?.workspaceEntries.length ?? 0})
            </h4>
            {!caps || caps.workspaceEntries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                Workspace is empty. Say &ldquo;Create a new folder named Projects&rdquo; or use the form above.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {caps.workspaceEntries.map((entry) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50/70 dark:bg-[#090E1C]/70 text-xs"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-[#F4F7FF] truncate">
                      <FolderOpen className="w-3.5 h-3.5 text-[#38D9FF] shrink-0" />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0 capitalize">
                      {entry.type}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Personal Voice Skills + Automation Activity Log */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-4">
            <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-[#F4F7FF]">
              Custom Voice Skills ({workflows.length})
            </h3>

            <form onSubmit={handleCreateSkill} className="space-y-2.5 text-xs">
              <input
                type="text"
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="Skill name (e.g. Study Sprint)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
              <input
                type="text"
                value={skillTrigger}
                onChange={(e) => setSkillTrigger(e.target.value)}
                placeholder='Voice phrase (e.g. "Start study mode")'
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={skillActionType}
                  onChange={(e) => setSkillActionType(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                >
                  <option value="add_task">Create Task</option>
                  <option value="start_focus_timer">25m Focus Timer</option>
                  <option value="log_activity">Log Activity</option>
                </select>
                <input
                  type="text"
                  value={skillActionLabel}
                  onChange={(e) => setSkillActionLabel(e.target.value)}
                  placeholder="Action label"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] font-medium hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Save Skill
              </button>
            </form>

            {workflows.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-[#263851] pt-2">
                {workflows.map((wf) => (
                  <div key={wf.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-[#F4F7FF] truncate">{wf.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] truncate">
                        Say “{wf.triggerValue}” · {wf.runCount} runs
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void runWorkflow(wf)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-[#263851] hover:border-[#38D9FF]/60 text-[#0284C7] dark:text-[#38D9FF] cursor-pointer"
                        title="Run skill"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeWorkflow(wf.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#FF5C70] cursor-pointer"
                        title="Delete skill"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-[#F4F7FF]">
              Automation Activity Log
            </h3>
            {automationLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                No automation events recorded yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {automationLogs.map((log) => (
                  <div
                    key={log.id}
                    className="text-xs pb-2.5 border-b border-slate-100 dark:border-[#263851]/80 last:border-0 last:pb-0"
                  >
                    <p
                      className={
                        log.severity === 'alert'
                          ? 'text-[#E11D48] dark:text-[#FF5C70] font-medium'
                          : log.severity === 'warning'
                            ? 'text-[#D97706] dark:text-[#FFB547]'
                            : 'text-slate-700 dark:text-[#F4F7FF]'
                      }
                    >
                      {log.summary}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {log.createdAt?.toDate ? log.createdAt.toDate().toLocaleString() : 'Just now'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
