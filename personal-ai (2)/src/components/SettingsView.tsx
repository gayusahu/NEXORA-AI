import React, { useState } from 'react';
import { Save, Sliders } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { AccentColor, FontSizeScale, LanguageCode, ThemeMode } from '../types/persona';

export function SettingsView() {
  const { profile, saveProfilePatch, recordAudit, pushToast, setActivePage, snowfall, updateSnowfall } = usePersona();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [assistantName, setAssistantName] = useState(profile?.assistantName || 'Jarvis');
  const [wakeWord, setWakeWord] = useState(profile?.wakeWord || 'Hey Jarvis');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(profile?.preferredLanguage || 'English');
  const [digitalTwinBio, setDigitalTwinBio] = useState(profile?.digitalTwinBio || '');
  const [workStyle, setWorkStyle] = useState(profile?.workStyle || '');
  const [studyStyle, setStudyStyle] = useState(profile?.studyStyle || '');
  const [saving, setSaving] = useState(false);

  if (!profile) return null;

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProfilePatch({
        displayName: displayName.trim().slice(0, 120) || profile.displayName,
        assistantName: assistantName.trim().slice(0, 40) || 'Jarvis',
        wakeWord: wakeWord.trim().slice(0, 60) || 'Hey Jarvis',
        preferredLanguage,
        digitalTwinBio: digitalTwinBio.trim().slice(0, 800),
        workStyle: workStyle.trim().slice(0, 200),
        studyStyle: studyStyle.trim().slice(0, 200),
      });
      await recordAudit({
        eventType: 'profile_settings_updated',
        category: 'system',
        severity: 'info',
        summary: `Updated assistant identity ("${assistantName.trim()}") and Personal Digital Twin preferences.`,
      });
      pushToast('success', 'Profile, assistant identity, and Digital Twin saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Assistant Identity & Personal Digital Twin */}
      <form
        onSubmit={handleSaveIdentity}
        className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-6"
      >
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold">User Profile, Assistant & Personal Digital Twin</h2>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            Your Digital Twin captures your explicit work and study preferences so {assistantName || 'your assistant'} adapts naturally without making unverified assumptions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Your Display Name</label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Preferred Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Hinglish">Hinglish</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Custom Assistant Name</label>
            <input
              type="text"
              required
              maxLength={40}
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Custom Wake Word</label>
            <input
              type="text"
              required
              maxLength={60}
              value={wakeWord}
              onChange={(e) => setWakeWord(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-[#263851]">
          <h3 className="font-display font-semibold text-sm">Personal Digital Twin Preferences</h3>
          <div>
            <label className="block text-xs text-slate-500 mb-1">About Your Role / Goals</label>
            <textarea
              rows={3}
              maxLength={800}
              value={digitalTwinBio}
              onChange={(e) => setDigitalTwinBio(e.target.value)}
              placeholder="e.g. Computer science student preparing for system design interviews and building side projects..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Work Style</label>
              <input
                type="text"
                maxLength={200}
                value={workStyle}
                onChange={(e) => setWorkStyle(e.target.value)}
                placeholder="e.g. Deep morning blocks, concise bullet summaries"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Study Style</label>
              <input
                type="text"
                maxLength={200}
                value={studyStyle}
                onChange={(e) => setStudyStyle(e.target.value)}
                placeholder="e.g. First-principles explanations + MCQ practice"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Identity & Digital Twin'}
        </button>
      </form>

      {/* Personalization & Accessibility Controls */}
      <div className="lg:col-span-5 space-y-5">
        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold">Appearance & Accessibility</h2>

          <div className="space-y-4 text-sm">
            <div>
              <label className="block text-xs text-slate-500 mb-1.5">Theme Mode</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                {(['dark', 'light'] as ThemeMode[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => void saveProfilePatch({ theme: t })}
                    className={`py-2 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      profile.theme === t
                        ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    {t} Mode
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1.5">Font Size Scale</label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                {([
                  { id: 'sm', label: 'Compact' },
                  { id: 'base', label: 'Standard' },
                  { id: 'lg', label: 'Large' },
                ] as Array<{ id: FontSizeScale; label: string }>).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => void saveProfilePatch({ fontSize: sz.id })}
                    className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                      profile.fontSize === sz.id
                        ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1.5">Accent Preference</label>
              <div className="flex flex-wrap gap-2">
                {(['cobalt', 'emerald', 'amber', 'indigo', 'slate'] as AccentColor[]).map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => void saveProfilePatch({ accentColor: color })}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border capitalize cursor-pointer ${
                      profile.accentColor === color
                        ? 'border-[#38D9FF]/60 bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF]'
                        : 'border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#8EA6C5]'
                    }`}
                  >
                    {color}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-[#263851]">
              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span>High Contrast Mode</span>
                <input
                  type="checkbox"
                  checked={Boolean(profile.highContrast)}
                  onChange={(e) => void saveProfilePatch({ highContrast: e.target.checked })}
                  className="accent-[#38D9FF] w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span>Reduced Motion Mode</span>
                <input
                  type="checkbox"
                  checked={Boolean(profile.reducedMotion)}
                  onChange={(e) => void saveProfilePatch({ reducedMotion: e.target.checked })}
                  className="accent-[#38D9FF] w-4 h-4"
                />
              </label>

              <div className="pt-3 border-t border-slate-100 dark:border-[#263851] space-y-3">
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="font-medium text-slate-800 dark:text-[#F4F7FF]">
                    Snowfall Background Animation
                  </span>
                  <input
                    type="checkbox"
                    checked={snowfall.enabled}
                    onChange={(e) => updateSnowfall({ enabled: e.target.checked })}
                    className="accent-[#38D9FF] w-4 h-4"
                  />
                </label>

                {snowfall.enabled && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Fall Speed</label>
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                        {(['slow', 'medium', 'brisk'] as const).map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => updateSnowfall({ speed: sp })}
                            className={`py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                              snowfall.speed === sp
                                ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                                : 'text-slate-500'
                            }`}
                          >
                            {sp}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Intensity</label>
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                        {(['subtle', 'normal', 'dense'] as const).map((dens) => (
                          <button
                            key={dens}
                            type="button"
                            onClick={() => updateSnowfall({ intensity: dens })}
                            className={`py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                              snowfall.intensity === dens
                                ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                                : 'text-slate-500'
                            }`}
                          >
                            {dens}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-[#263851]">
            <button
              type="button"
              onClick={() => setActivePage('voice-settings')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              Configure Voice & Wake Word
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
