import React from 'react';
import { Mic, Compass, Lock, Settings, ArrowRight } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';

export function HelpSupportView() {
  const { profile, setActivePage, sendCommand } = usePersona();
  const wake = profile?.wakeWord || 'Hey Jarvis';
  const name = profile?.assistantName || 'Jarvis';

  const voiceGroups = [
    {
      title: 'Voice Navigation',
      examples: [
        'Open my calendar',
        'Show my reminders',
        'Open task manager',
        'Open file manager',
        'Open notes',
        'Open voice settings',
        'Go home',
      ],
    },
    {
      title: 'Tasks, Reminders & Memory',
      examples: [
        'Remind me tomorrow at 8:00 AM to prepare my presentation',
        'Add a high priority task to finish system architecture notes',
        'Remember that my design review is every Thursday at 3 PM',
        'Log 45 minutes of study on distributed systems',
      ],
    },
    {
      title: 'Assistant & Settings Controls',
      examples: [
        'Switch to dark mode',
        'Switch to light mode',
        'Start a 25 minute focus timer',
        'Stop listening',
        'Mute microphone',
      ],
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-bold tracking-tight">Help & Support</h2>
        <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
          Voice command guide, hands-free wake activation, and security details for {name}.
        </p>
      </div>

      {/* How Wake Word Works */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-3">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Mic className="w-4 h-4 text-[#0284C7] dark:text-[#38D9FF]" />
          <span>Using Hands-Free Voice Activation</span>
        </div>
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-600 dark:text-[#B9CCE3] leading-relaxed">
          <li>
            Enable <span className="font-medium text-slate-900 dark:text-[#F4F7FF]">Wake Word On</span> on the main assistant screen or in Voice Settings.
          </li>
          <li>
            Say <span className="font-medium text-slate-900 dark:text-[#F4F7FF]">“{wake}”</span> from any page in the app. {name} will reply “Yes, I’m listening.”
          </li>
          <li>
            Speak your command immediately, or combine both in one sentence such as <span className="font-medium text-slate-900 dark:text-[#F4F7FF]">“{wake}, open my calendar.”</span>
          </li>
          <li>
            Say <span className="font-medium text-slate-900 dark:text-[#F4F7FF]">“Stop listening”</span> or tap <span className="font-medium text-slate-900 dark:text-[#F4F7FF]">Mute Mic</span> anytime to pause microphone access immediately.
          </li>
        </ol>
      </section>

      {/* Tryable Voice Command Directory */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Compass className="w-4 h-4 text-[#0284C7] dark:text-[#38D9FF]" />
          <span>Example Commands (Click any to test)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {voiceGroups.map((group) => (
            <div
              key={group.title}
              className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3"
            >
              <h3 className="font-display font-semibold text-sm">{group.title}</h3>
              <div className="space-y-2">
                {group.examples.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => void sendCommand(cmd, false)}
                    className="w-full text-left px-3 py-2 text-xs rounded-lg border border-slate-200/80 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C] text-slate-700 dark:text-[#B9CCE3] hover:border-[#38D9FF]/60/60 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    “{cmd}”
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & Troubleshooting */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-2.5">
          <div className="flex items-center gap-2 font-display font-semibold text-sm">
            <Lock className="w-4 h-4 text-[#0284C7] dark:text-[#38D9FF]" />
            <span>Private Vault & Confirmation Safety</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-[#8EA6C5] leading-relaxed">
            Private Vault entries are encrypted in your browser with AES-256-GCM before being stored in your isolated Firebase account. Sensitive commands such as opening the vault, drafting emails, or organizing files always ask for your explicit approval.
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3">
          <div className="flex items-center gap-2 font-display font-semibold text-sm">
            <Settings className="w-4 h-4 text-[#0284C7] dark:text-[#38D9FF]" />
            <span>Quick Configuration</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-[#8EA6C5] leading-relaxed">
            If your browser blocks microphone access, allow microphone permissions in the browser address bar and reload, then verify your settings below.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActivePage('voice-settings')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg nx-btn-cyan cursor-pointer"
            >
              <span>Voice Settings</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setActivePage('security')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span>Security Center</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
