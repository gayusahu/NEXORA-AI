import React, { useState } from 'react';
import { ArrowRight, Mic, Sun, Moon } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { SnowfallBackground } from './SnowfallBackground';
import type { LanguageCode, ThemeMode } from '../types/persona';

const PRESET_NAMES = ['Nexora', 'Jarvis', 'Nova', 'Aria'];

export function OnboardingFlow() {
  const { profile, saveProfilePatch, recordAudit, pushToast } = usePersona();
  const [assistantName, setAssistantName] = useState(profile?.assistantName || 'Nexora');
  const [wakeWord, setWakeWord] = useState(profile?.wakeWord || 'Hey Nexora');
  const [language, setLanguage] = useState<LanguageCode>(profile?.preferredLanguage || 'English');
  const [theme, setTheme] = useState<ThemeMode>(profile?.theme || 'dark');
  const [saving, setSaving] = useState(false);

  const selectPresetName = (name: string) => {
    setAssistantName(name);
    setWakeWord(`Hey ${name}`);
  };

  const finishSetup = async () => {
    const cleanName = assistantName.trim() || 'Nexora';
    const cleanWake = wakeWord.trim() || `Hey ${cleanName}`;

    setSaving(true);
    try {
      await saveProfilePatch({
        assistantName: cleanName.slice(0, 40),
        wakeWord: cleanWake.slice(0, 60),
        preferredLanguage: language,
        theme,
        dashboardTemplate: 'personal',
        activeWorkspace: 'personal',
        onboardingCompleted: true,
      });
      await recordAudit({
        eventType: 'onboarding_completed',
        category: 'system',
        severity: 'info',
        summary: `Configured NEXORA AI assistant "${cleanName}" (wake word: "${cleanWake}").`,
      });
      pushToast('success', `Welcome to NEXORA AI. ${cleanName} is ready.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed saving setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-[#090E1C] nx-aurora-bg text-slate-900 dark:text-[#F4F7FF] flex flex-col overflow-x-hidden">
      <SnowfallBackground
        settings={{ enabled: true, speed: 'slow', intensity: 'subtle' }}
        reducedMotion={false}
        isDark={theme === 'dark'}
      />

      <header className="relative z-10 border-b border-slate-200 dark:border-[#263851]/80 px-6 h-16 flex items-center justify-between">
        <span className="inline-flex items-center gap-2.5 font-display font-bold text-base tracking-[0.06em]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#38D9FF] shadow-[0_0_12px_rgba(56,217,255,0.9)]" />
          NEXORA AI
        </span>
        <span className="text-xs text-slate-500 dark:text-[#8EA6C5]">Assistant Setup</span>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-6 py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold tracking-tight text-balance">
                Personalize your NEXORA AI agent.
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
                Choose a preset or enter your own assistant name and wake phrase. You can adjust these anytime in Voice Settings.
              </p>
            </div>

            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#8EA6C5] mb-2">
                  Quick presets
                </label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_NAMES.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => selectPresetName(preset)}
                      className={`px-3.5 py-2 text-sm font-medium rounded-lg border transition-all cursor-pointer ${
                        assistantName === preset
                          ? 'border-[#38D9FF] bg-[#38D9FF] text-[#090E1C] shadow-[0_0_18px_rgba(56,217,255,0.3)]'
                          : 'border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] text-slate-700 dark:text-[#8EA6C5] hover:border-[#38D9FF]/60 hover:text-slate-900 dark:hover:text-[#F4F7FF]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onboard-name" className="block text-xs font-medium text-slate-600 dark:text-[#8EA6C5] mb-1.5">
                    Custom Assistant Name
                  </label>
                  <input
                    id="onboard-name"
                    type="text"
                    maxLength={40}
                    value={assistantName}
                    onChange={(e) => {
                      setAssistantName(e.target.value);
                      if (!wakeWord || wakeWord.startsWith('Hey ')) {
                        setWakeWord(`Hey ${e.target.value}`);
                      }
                    }}
                    placeholder="e.g. Nexora, Jarvis, Nova"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] focus:outline-none focus:border-[#38D9FF]"
                  />
                </div>

                <div>
                  <label htmlFor="onboard-wake" className="block text-xs font-medium text-slate-600 dark:text-[#8EA6C5] mb-1.5">
                    Custom Wake Word
                  </label>
                  <input
                    id="onboard-wake"
                    type="text"
                    maxLength={60}
                    value={wakeWord}
                    onChange={(e) => setWakeWord(e.target.value)}
                    placeholder="e.g. Hey Nexora"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] focus:outline-none focus:border-[#38D9FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#8EA6C5] mb-1.5">
                    Primary Language
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                    {(['English', 'Hindi', 'Hinglish'] as LanguageCode[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setLanguage(lang)}
                        className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          language === lang
                            ? 'bg-white dark:bg-[#14243A] text-slate-900 dark:text-[#38D9FF] shadow-sm'
                            : 'text-slate-600 dark:text-[#8EA6C5]'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#8EA6C5] mb-1.5">
                    Interface Theme
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851]">
                    <button
                      type="button"
                      onClick={() => {
                        setTheme('dark');
                        document.documentElement.classList.add('dark');
                      }}
                      className={`py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        theme === 'dark'
                          ? 'bg-[#14243A] text-[#38D9FF] shadow-sm'
                          : 'text-slate-600 dark:text-[#8EA6C5]'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Aurora Dark
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTheme('light');
                        document.documentElement.classList.remove('dark');
                      }}
                      className={`py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        theme === 'light'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 dark:text-[#8EA6C5]'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Light
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={finishSetup}
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm rounded-xl nx-btn-cyan disabled:opacity-60 cursor-pointer"
              >
                <span>{saving ? 'Launching assistant...' : `Launch ${assistantName.trim() || 'Nexora'}`}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 nx-card p-6 space-y-5">
            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#38D9FF] via-[#0EA5E9] to-[#1E3A8A] border border-[#38D9FF]/60 shadow-[0_0_40px_rgba(56,217,255,0.4)] flex items-center justify-center">
              <Mic className="w-9 h-9 text-[#090E1C]" />
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[#38D9FF]">Live Voice Activation Preview</p>
              <h2 className="font-display text-xl font-semibold">
                {assistantName.trim() || 'Nexora'}
              </h2>
            </div>
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#263851] text-sm">
              <div>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">You say</p>
                <p className="font-medium text-slate-900 dark:text-[#F4F7FF] mt-0.5">
                  “{wakeWord.trim() || 'Hey Nexora'}.”
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  {assistantName.trim() || 'Nexora'} responds
                </p>
                <p className="text-slate-700 dark:text-[#8EA6C5] mt-0.5">
                  {language === 'Hindi'
                    ? '“जी, मैं सुन रहा हूँ।”'
                    : language === 'Hinglish'
                      ? '“Haan, main sun raha hoon.”'
                      : '“Yes, I’m listening.”'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
