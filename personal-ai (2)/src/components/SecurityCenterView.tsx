import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldOff,
  Lock,
  KeyRound,
  LogOut,
  RotateCcw,
  AlertTriangle,
  Download,
  CheckCircle2,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { SecurityPermissionsMap } from '../types/persona';

const SECURITY_CONTROLS: Array<{
  key: keyof SecurityPermissionsMap;
  label: string;
  description: string;
}> = [
  {
    key: 'microphone',
    label: 'Microphone Access',
    description: 'Permit voice input capture through the browser microphone.',
  },
  {
    key: 'voice_recognition',
    label: 'Voice Recognition & Wake Word',
    description: 'Allow continuous wake-word detection and speech transcription.',
  },
  {
    key: 'automation',
    label: 'Automation Control',
    description: 'Master permission for executing voice-controlled automation actions.',
  },
  {
    key: 'manage_files',
    label: 'File & Folder Access',
    description: 'Create and list directories inside your sandboxed persona-workspace.',
  },
  {
    key: 'open_close_apps',
    label: 'Application Access',
    description: 'Open or close allowlisted desktop applications.',
  },
  {
    key: 'launch_apps',
    label: 'Launch Installed Applications',
    description: 'Start permitted local applications via the OS adapter.',
  },
  {
    key: 'system_settings',
    label: 'System Settings',
    description: 'Modify permitted OS preferences when supported.',
  },
  {
    key: 'volume_brightness',
    label: 'Volume & Brightness Control',
    description: 'Adjust host volume or display brightness.',
  },
  {
    key: 'wifi_bluetooth',
    label: 'Wi-Fi & Bluetooth',
    description: 'Toggle wireless radios on supported local systems.',
  },
  {
    key: 'system_operations',
    label: 'Approved System Operations',
    description: 'Run allowlisted diagnostics and workspace inspection.',
  },
];

export function SecurityCenterView() {
  const {
    user,
    activeUid,
    profile,
    securityPolicy,
    setMasterSecurityAllowed,
    setSecurityPermission,
    revokeAllPermissions,
    setAppLockPassword,
    clearAppLockPassword,
    lockAssistant,
    handleSignOut,
    auditLogs,
    notifications,
    memories,
    tasks,
    reminders,
    expenses,
    chatMessages,
    pushToast,
  } = usePersona();

  const hasPassword = Boolean(securityPolicy.appPasswordSalt && securityPolicy.appPasswordVerifier);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword.trim().length < 6) {
      setPasswordStatus({ tone: 'err', text: 'Password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ tone: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPwd(true);
    try {
      const ok = await setAppLockPassword(newPassword, hasPassword ? currentPassword : undefined);
      if (!ok) {
        setPasswordStatus({ tone: 'err', text: 'Current password is incorrect.' });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({
        tone: 'ok',
        text: hasPassword ? 'Application password updated.' : 'Application password lock enabled.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRemovePassword = async () => {
    setPasswordStatus(null);
    if (!currentPassword.trim()) {
      setPasswordStatus({ tone: 'err', text: 'Enter your current password to remove the lock.' });
      return;
    }
    const ok = await clearAppLockPassword(currentPassword);
    if (!ok) {
      setPasswordStatus({ tone: 'err', text: 'Current password is incorrect.' });
      return;
    }
    setCurrentPassword('');
    setPasswordStatus({ tone: 'ok', text: 'Application password lock removed.' });
  };

  const handleExportAccountData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { uid: activeUid, email: profile?.email, assistantName: profile?.assistantName },
      counts: {
        conversations: chatMessages.length,
        tasks: tasks.length,
        reminders: reminders.length,
        memories: memories.length,
        expenses: expenses.length,
      },
      chatMessages,
      tasks,
      reminders,
      memories,
      expenses,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora-ai-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Exported your encrypted account data snapshot.');
  };

  const securityAlerts = notifications.filter((n) => n.kind === 'security');

  return (
    <div className="space-y-6">
      {/* Master Security System Header: ALLOW / DON'T ALLOW + Quick Actions */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
              Security System & Permission Protection
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Account: {profile?.email || user?.email} · Strict per-user isolation · Status:{' '}
              <strong
                className={
                  securityPolicy.securityAllowed
                    ? 'text-[#059669] dark:text-[#00D68F]'
                    : 'text-[#D97706] dark:text-[#FFB547]'
                }
              >
                {securityPolicy.securityAllowed ? 'ALLOW (Protected)' : "DON'T ALLOW (Restricted)"}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void setMasterSecurityAllowed(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                securityPolicy.securityAllowed
                  ? 'bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)]'
                  : 'border border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              ALLOW
            </button>
            <button
              type="button"
              onClick={() => void setMasterSecurityAllowed(false)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !securityPolicy.securityAllowed
                  ? 'bg-slate-800 dark:bg-slate-700 text-white'
                  : 'border border-slate-300 dark:border-[#263851] text-slate-600 dark:text-[#B9CCE3] hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldOff className="w-4 h-4" />
              DON&apos;T ALLOW
            </button>
          </div>
        </div>

        {/* Immediate Security Action Strip */}
        <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-200 dark:border-[#263851]">
          <button
            type="button"
            onClick={lockAssistant}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-violet text-xs font-medium cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Assistant
          </button>
          <button
            type="button"
            onClick={() => void revokeAllPermissions()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FFB547]/45 bg-[#FFB547]/10 text-[#B45309] dark:text-[#FFB547] text-xs font-medium hover:bg-amber-500/15 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revoke All Permissions
          </button>
          <button
            type="button"
            onClick={handleExportAccountData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] text-slate-700 dark:text-[#F4F7FF] text-xs font-medium hover:border-slate-400 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export My Data
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FF5C70]/45 text-[#E11D48] dark:text-[#FF5C70] text-xs font-medium hover:bg-[#FF5C70]/12 cursor-pointer ml-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            Secure Logout
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Granular Security Controls */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
          <div>
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF]">
              Granular Permission Controls
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              {securityPolicy.securityAllowed
                ? 'Control individual capabilities. Changes take effect immediately.'
                : 'Security System is set to DON\'T ALLOW. All permissions are currently suspended.'}
            </p>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-[#263851]">
            {SECURITY_CONTROLS.map((ctrl) => {
              const allowed = securityPolicy.securityAllowed && Boolean(securityPolicy.permissions[ctrl.key]);
              return (
                <div
                  key={ctrl.key}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF]">{ctrl.label}</p>
                    <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">{ctrl.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!securityPolicy.securityAllowed}
                      onClick={() => void setSecurityPermission(ctrl.key, true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                        allowed
                          ? 'bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)]'
                          : 'border border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#B9CCE3] hover:border-emerald-500'
                      }`}
                    >
                      ALLOW
                    </button>
                    <button
                      type="button"
                      disabled={!securityPolicy.securityAllowed}
                      onClick={() => void setSecurityPermission(ctrl.key, false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                        !allowed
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

        {/* Right Column: Password Lock + Alerts */}
        <div className="lg:col-span-5 space-y-6">
          {/* Password Security */}
          <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#A78BFA]" />
                <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF]">
                  Application Password Lock
                </h3>
              </div>
              <span
                className={`text-xs font-medium ${
                  hasPassword ? 'text-[#059669] dark:text-[#00D68F]' : 'text-slate-500'
                }`}
              >
                {hasPassword ? 'Configured' : 'Not set'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Protected with client-side PBKDF2-SHA256 verification. Used to lock and unlock your Personal AI Assistant screen without storing plaintext passwords.
            </p>

            <form onSubmit={handleSavePassword} className="space-y-3 text-xs">
              {hasPassword && (
                <div>
                  <label className="block text-slate-500 mb-1">Current Password</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                  />
                </div>
              )}
              <div>
                <label className="block text-slate-500 mb-1">
                  {hasPassword ? 'New Password' : 'Create Lock Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>

              {passwordStatus && (
                <p
                  className={`flex items-center gap-1.5 text-xs ${
                    passwordStatus.tone === 'ok'
                      ? 'text-[#059669] dark:text-[#00D68F]'
                      : 'text-[#E11D48] dark:text-[#FF5C70]'
                  }`}
                >
                  {passwordStatus.tone === 'ok' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{passwordStatus.text}</span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="px-4 py-2 rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
                >
                  {savingPwd ? 'Saving...' : hasPassword ? 'Change Password' : 'Set Password'}
                </button>
                {hasPassword && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePassword()}
                    className="px-3.5 py-2 rounded-lg border border-[#FF5C70]/45 text-[#E11D48] dark:text-[#FF5C70] hover:bg-[#FF5C70]/12 cursor-pointer"
                  >
                    Remove Lock
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Unauthorized Attempt Alerts */}
          {securityAlerts.length > 0 && (
            <section className="rounded-xl border border-[#FFB547]/45 bg-[#FFB547]/10 p-5 space-y-2.5">
              <h3 className="font-display font-semibold text-sm text-[#B45309] dark:text-[#FFB547] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Recent Security Alerts ({securityAlerts.length})
              </h3>
              <div className="space-y-2 text-xs">
                {securityAlerts.slice(0, 5).map((alert) => (
                  <div key={alert.id} className="text-slate-800 dark:text-[#F4F7FF]">
                    <p className="font-medium">{alert.title}</p>
                    <p className="text-slate-600 dark:text-[#8EA6C5]">{alert.detail}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
