import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Play,
  Calendar,
  Clock,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { ChatMessageItem } from '../types/persona';

interface ConversationSession {
  id: string;
  dateLabel: string;
  timeLabel: string;
  preview: string;
  messages: ChatMessageItem[];
  completedCount: number;
  failedCount: number;
}

function parseTaskTags(content: string): {
  cleanText: string;
  completedTasks: string[];
  failedTasks: string[];
} {
  const completedTasks: string[] = [];
  const failedTasks: string[] = [];
  const lines = content.split('\n');
  const kept: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const okMatch = trimmed.match(/^\[Task Completed:\s*(.+)\]$/i);
    if (okMatch) {
      completedTasks.push(okMatch[1].trim());
      continue;
    }
    const failMatch = trimmed.match(/^\[Task Failed:\s*(.+)\]$/i);
    if (failMatch) {
      failedTasks.push(failMatch[1].trim());
      continue;
    }
    kept.push(line);
  }

  return {
    cleanText: kept.join('\n').trim(),
    completedTasks,
    failedTasks,
  };
}

function tsToDate(ts: ChatMessageItem['createdAt']): Date {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate();
  }
  return new Date();
}

function formatSessionDate(ts: ChatMessageItem['createdAt']): string {
  const d = tsToDate(ts);
  if (Number.isNaN(d.getTime())) return 'Saved Session';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(ts: ChatMessageItem['createdAt']): string {
  const d = tsToDate(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function HistoryView() {
  const {
    profile,
    chatMessages,
    removeChatMessage,
    removeChatMessagesBatch,
    clearChatHistory,
    continueConversationFromMessages,
  } = usePersona();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'completed' | 'failed'>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const sessions = useMemo<ConversationSession[]>(() => {
    if (chatMessages.length === 0) return [];
    const sorted = [...chatMessages].sort(
      (a, b) => tsToDate(a.createdAt).getTime() - tsToDate(b.createdAt).getTime()
    );

    const groups: ChatMessageItem[][] = [];
    let current: ChatMessageItem[] = [];

    for (const msg of sorted) {
      if (current.length === 0) {
        current.push(msg);
        continue;
      }
      const prev = current[current.length - 1];
      const prevDate = tsToDate(prev.createdAt);
      const currDate = tsToDate(msg.createdAt);
      const sameDay = prevDate.toDateString() === currDate.toDateString();
      const withinWindow = Math.abs(currDate.getTime() - prevDate.getTime()) <= 20 * 60 * 1000;

      if (sameDay && withinWindow) {
        current.push(msg);
      } else {
        groups.push(current);
        current = [msg];
      }
    }
    if (current.length > 0) groups.push(current);

    return groups
      .map((msgs) => {
        let completedCount = 0;
        let failedCount = 0;
        for (const m of msgs) {
          const parsed = parseTaskTags(m.content);
          completedCount += parsed.completedTasks.length;
          failedCount += parsed.failedTasks.length;
        }
        const firstUser = msgs.find((m) => m.role === 'user');
        const preview = (firstUser?.content || msgs[0].content).slice(0, 90);
        const startTs = msgs[0].createdAt;
        return {
          id: msgs[0].id,
          dateLabel: formatSessionDate(startTs),
          timeLabel: formatTime(startTs),
          preview,
          messages: msgs,
          completedCount,
          failedCount,
        };
      })
      .reverse();
  }, [chatMessages]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (filterMode === 'completed' && s.completedCount === 0) return false;
      if (filterMode === 'failed' && s.failedCount === 0) return false;
      if (!q) return true;
      return s.messages.some((m) => m.content.toLowerCase().includes(q));
    });
  }, [sessions, search, filterMode]);

  const activeSession =
    filteredSessions.find((s) => s.id === selectedSessionId) || filteredSessions[0] || null;

  const totalCompleted = useMemo(
    () => sessions.reduce((sum, s) => sum + s.completedCount, 0),
    [sessions]
  );
  const totalFailed = useMemo(
    () => sessions.reduce((sum, s) => sum + s.failedCount, 0),
    [sessions]
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#263851]">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
            Conversation History
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-1">
            {sessions.length} conversation{sessions.length === 1 ? '' : 's'} · {chatMessages.length} saved messages · {totalCompleted} completed tasks · {totalFailed} failed tasks
          </p>
        </div>

        <div className="flex items-center gap-2">
          {confirmClearAll ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#E11D48] dark:text-[#FF5C70] font-medium">Clear all history?</span>
              <button
                type="button"
                onClick={async () => {
                  await clearChatHistory();
                  setConfirmClearAll(false);
                  setSelectedSessionId(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={chatMessages.length === 0}
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] text-[#E11D48] dark:text-[#FF5C70] hover:bg-[#FF5C70]/12 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All History
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Strip */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search voice commands, replies, or task outcomes..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 focus:outline-none focus:border-[#38D9FF]"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/80 self-start">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'completed', label: 'Completed Tasks' },
              { id: 'failed', label: 'Failed Tasks' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]'
                  : 'text-slate-600 dark:text-[#8EA6C5] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Conversation Browser */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/80 dark:bg-[#14243A]/80 p-10 text-center space-y-2">
          <MessageSquare className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-[#F4F7FF]">
            {chatMessages.length === 0 ? 'No conversations recorded yet' : 'No matching conversations found'}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            Every voice command, assistant reply, and executed task outcome is saved automatically here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Session List */}
          <div className="lg:col-span-4 space-y-2 max-h-[65vh] overflow-y-auto pr-1">
            {filteredSessions.map((session) => {
              const selected = activeSession?.id === session.id;
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => setSelectedSessionId(session.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#38D9FF]/60 bg-[#38D9FF]/10'
                      : 'border-slate-200 dark:border-[#263851] bg-white/85 dark:bg-[#14243A]/85 hover:border-slate-400 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {session.dateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {session.timeLabel}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF] mt-1.5 line-clamp-2">
                    {session.preview}
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                    <span>{session.messages.length} turns</span>
                    {session.completedCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-[#059669] dark:text-[#00D68F]">
                          {session.completedCount} completed
                        </span>
                      </>
                    )}
                    {session.failedCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-[#E11D48] dark:text-[#FF5C70]">
                          {session.failedCount} failed
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Session Transcript */}
          {activeSession && (
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-[#263851] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-[#F4F7FF]">
                    {activeSession.dateLabel} · {activeSession.timeLabel}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                    {activeSession.messages.length} saved entries
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      continueConversationFromMessages(
                        activeSession.messages,
                        `${activeSession.dateLabel} (${activeSession.timeLabel})`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] text-xs font-medium hover:bg-blue-700 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Continue Conversation
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void removeChatMessagesBatch(activeSession.messages.map((m) => m.id))
                    }
                    title="Delete this conversation"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#263851] text-xs text-[#E11D48] dark:text-[#FF5C70] hover:bg-[#FF5C70]/12 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Thread
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
                {activeSession.messages.map((msg) => {
                  const parsed = parseTaskTags(msg.content);
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#8EA6C5]">
                        <span className="font-medium text-slate-700 dark:text-[#B9CCE3]">
                          {isUser ? 'You' : profile?.assistantName || 'Assistant'}
                        </span>
                        <span>·</span>
                        <span>{formatTime(msg.createdAt)}</span>
                        <button
                          type="button"
                          onClick={() => void removeChatMessage(msg.id)}
                          aria-label="Delete message"
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-[#FF5C70] transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div
                        className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]'
                            : 'bg-slate-100 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] text-slate-800 dark:text-[#F4F7FF]'
                        }`}
                      >
                        {parsed.cleanText}

                        {(parsed.completedTasks.length > 0 || parsed.failedTasks.length > 0) && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 dark:border-[#263851]/70 space-y-1 text-xs">
                            {parsed.completedTasks.map((task, idx) => (
                              <div
                                key={`ok-${idx}`}
                                className="flex items-center gap-1.5 text-[#059669] dark:text-[#00D68F]"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Task Completed: {task}</span>
                              </div>
                            ))}
                            {parsed.failedTasks.map((task, idx) => (
                              <div
                                key={`fail-${idx}`}
                                className="flex items-center gap-1.5 text-[#E11D48] dark:text-[#FF5C70]"
                              >
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>Task Failed: {task}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
