import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { AGENT_CATALOG, type AgentId } from '../types/persona';

export function AgentCenterView() {
  const { profile, chatMessages, setActivePage } = usePersona();

  const launchAgent = (agentId: AgentId, prompt?: string) => {
    sessionStorage.setItem('persona_selected_agent', agentId);
    if (prompt) {
      sessionStorage.setItem('persona_pending_prompt', prompt);
    }
    setActivePage('assistant');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1 max-w-2xl">
        <h2 className="font-display text-2xl font-bold tracking-tight">AI Agent Center</h2>
        <p className="text-sm text-slate-600 dark:text-[#8EA6C5]">
          Five specialized agents coordinated through {profile?.assistantName || 'your personal'} orchestration layer. Select any agent to start a dedicated session or run a starter workflow.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {AGENT_CATALOG.map((agent) => {
          const msgCount = chatMessages.filter((m) => m.agent === agent.id).length;
          return (
            <div
              key={agent.id}
              className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-semibold text-base">{agent.name}</h3>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {msgCount} msgs
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">{agent.specialty}</p>
                <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-[#263851] text-xs text-slate-600 dark:text-[#B9CCE3]">
                  {agent.capabilities.map((cap) => (
                    <li key={cap} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38D9FF] shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-[#263851]">
                <button
                  type="button"
                  onClick={() => launchAgent(agent.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg nx-btn-cyan transition-colors cursor-pointer"
                >
                  Open {agent.name}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => launchAgent(agent.id, agent.starterPrompt)}
                  className="w-full text-left px-3 py-2 text-[11px] rounded-lg border border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white hover:border-slate-400 transition-colors cursor-pointer"
                >
                  Try: “{agent.starterPrompt}”
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
