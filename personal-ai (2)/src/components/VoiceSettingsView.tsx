import React, { useState } from 'react';
import { Mic, MicOff, Radio, Volume2, Save } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { LanguageCode } from '../types/persona';

export function VoiceSettingsView() {
  const { profile, saveProfilePatch, recordAudit, pushToast, voice, toggleWakeWordMode } = usePersona();

  const [assistantName, setAssistantName] = useState(profile?.assistantName || 'Jarvis');
  const [wakeWord, setWakeWord] = useState(profile?.wakeWord || 'Hey Jarvis');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(
    profile?.preferredLanguage || 'English'
  );
  const [saving, setSaving] = useState(false);

  if (!profile) return null;

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanName = assistantName.trim().slice(0, 40) || 'Jarvis';
      const cleanWake = wakeWord.trim().slice(0, 60) || `Hey ${cleanName}`;
      await saveProfilePatch({
        assistantName: cleanName,
        wakeWord: cleanWake,
        preferredLanguage,
      });
      await recordAudit({
        eventType: 'voice_settings_updated',
        category: 'permission',
        severity: 'info',
        summary: `Updated wake word to "${cleanWake}" and voice language to ${preferredLanguage}.`,
      });
      pushToast('success', 'Voice identity and wake word saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestVoice = () => {
    const sample =
      preferredLanguage === 'Hindi'
        ? `नमस्ते! मैं ${assistantName || 'Jarvis'} हूँ। मैं आपकी मदद के लिए तैयार हूँ।`
        : preferredLanguage === 'Hinglish'
          ? `Hello! Main ${assistantName || 'Jarvis'} hoon. Aap mujhe "${wakeWord}" bol kar activate kar sakte hain.`
          : `Hello! I am ${assistantName || 'Jarvis'}. Say "${wakeWord}" anytime and I will be ready to help.`;
    voice.speak(sample);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Wake Word & Identity */}
      <form
        onSubmit={handleSaveIdentity}
        className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5"
      >
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold">Wake Name & Voice Recognition</h2>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            Configure the custom assistant name and wake phrase used to activate hands-free voice commands throughout the dashboard.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="vs-name" className="block text-xs text-slate-500 mb-1">
              Assistant Name
            </label>
            <input
              id="vs-name"
              type="text"
              required
              maxLength={40}
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>

          <div>
            <label htmlFor="vs-wake" className="block text-xs text-slate-500 mb-1">
              Wake Phrase
            </label>
            <input
              id="vs-wake"
              type="text"
              required
              maxLength={60}
              value={wakeWord}
              onChange={(e) => setWakeWord(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              You can say “{wakeWord || 'Hey Jarvis'}” or start a command directly with “{assistantName || 'Jarvis'}”.
            </p>
          </div>

          <div>
            <label htmlFor="vs-lang" className="block text-xs text-slate-500 mb-1">
              Voice Recognition & Speech Language
            </label>
            <select
              id="vs-lang"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              <option value="English">English (en-US)</option>
              <option value="Hindi">Hindi (hi-IN)</option>
              <option value="Hinglish">Hinglish (en-IN)</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Voice Identity'}</span>
        </button>
      </form>

      {/* Live Controls & Speech Output */}
      <div className="lg:col-span-6 space-y-5">
        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold">Microphone & Hands-Free Controls</h2>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Continuous Wake-Word Detection</p>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  Listens for “{profile.wakeWord}” across every page without clicking the microphone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void toggleWakeWordMode()}
                disabled={!voice.isSupported}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-40 ${
                  voice.wakeModeActive
                    ? 'nx-btn-cyan'
                    : 'border border-slate-300 dark:border-[#263851] text-slate-700 dark:text-[#F4F7FF] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{voice.wakeModeActive ? 'Enabled' : 'Disabled'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Microphone Mute</p>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  Immediately stops all microphone capture until you unmute.
                </p>
              </div>
              <button
                type="button"
                onClick={voice.toggleMicMute}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer shrink-0 ${
                  voice.micMuted
                    ? 'bg-[#FF5C70] text-[#F4F7FF] hover:bg-[#FF7385] shadow-[0_0_18px_rgba(255,92,112,0.3)]'
                    : 'border border-slate-300 dark:border-[#263851] text-slate-700 dark:text-[#F4F7FF] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {voice.micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{voice.micMuted ? 'Muted' : 'Active'}</span>
              </button>
            </div>
          </div>

          {!voice.isSupported && (
            <p className="text-xs text-[#D97706] dark:text-[#FFB547]">
              Web Speech recognition is not available in this browser. Text commands remain fully functional.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold">Voice Response Output</h2>
            <button
              type="button"
              onClick={handleTestVoice}
              disabled={!voice.ttsSupported}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Test Voice</span>
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF]">Auto-Speak Text Replies</p>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                  Voice commands always speak back; enable this to also read typed command replies aloud.
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(profile.voiceAutoSpeak)}
                onChange={(e) => void saveProfilePatch({ voiceAutoSpeak: e.target.checked })}
                className="accent-[#38D9FF] w-4 h-4 shrink-0"
              />
            </label>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-[#8EA6C5]">Speaking Speed</span>
                <span className="font-mono tabular-nums">{(profile.voiceSpeed || 1).toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.1}
                value={profile.voiceSpeed || 1}
                onChange={(e) => void saveProfilePatch({ voiceSpeed: Number(e.target.value) })}
                className="w-full accent-[#38D9FF]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-[#8EA6C5]">Voice Volume</span>
                <span className="font-mono tabular-nums">
                  {Math.round((profile.voiceVolume ?? 0.9) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.1}
                value={profile.voiceVolume ?? 0.9}
                onChange={(e) => void saveProfilePatch({ voiceVolume: Number(e.target.value) })}
                className="w-full accent-[#38D9FF]"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
