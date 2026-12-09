import React, { useState, useMemo } from 'react';
import { Plus, Search, Pin, Trash2, Edit3, Check, X } from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { MemoryItem } from '../types/persona';

const CATEGORIES: Array<{ value: MemoryItem['category']; label: string }> = [
  { value: 'fact', label: 'Confirmed Fact' },
  { value: 'preference', label: 'User Preference' },
  { value: 'idea', label: 'Project / Idea' },
  { value: 'document_ref', label: 'Document Reference' },
  { value: 'context', label: 'Temporary Context' },
];

export function MemoryView() {
  const { memories, addMemory, editMemory, removeMemory, pushToast } = usePersona();
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | MemoryItem['category']>('all');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('fact');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryItem['category']>('fact');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...memories]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned))
      .filter((m) => (filterCat === 'all' ? true : m.category === filterCat))
      .filter(
        (m) =>
          !q ||
          m.title.toLowerCase().includes(q) ||
          m.content.toLowerCase().includes(q) ||
          m.source.toLowerCase().includes(q)
      );
  }, [filterCat, memories, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      pushToast('warning', 'Provide both a title and memory content.');
      return;
    }
    setSaving(true);
    try {
      await addMemory({
        title: title.trim(),
        content: content.trim(),
        category,
        source: 'Manual entry',
        pinned: false,
      });
      setTitle('');
      setContent('');
      pushToast('success', 'Memory saved to your Second Brain.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (m: MemoryItem) => {
    setEditingId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content);
    setEditCategory(m.category);
  };

  const saveEdit = async () => {
    if (!editingId || !editTitle.trim() || !editContent.trim()) return;
    await editMemory(editingId, {
      title: editTitle.trim(),
      content: editContent.trim(),
      category: editCategory,
    });
    setEditingId(null);
    pushToast('success', 'Memory updated.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add Memory Form */}
      <form
        onSubmit={handleCreate}
        className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="font-display font-semibold text-base">Save to Personal Memory</h2>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            Only user-approved items here are shared as context with your personal assistant.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="mem-title" className="block text-xs text-slate-500 mb-1">
              Memory Title
            </label>
            <input
              id="mem-title"
              type="text"
              maxLength={140}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Preferred study schedule"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>

          <div>
            <label htmlFor="mem-cat" className="block text-xs text-slate-500 mb-1">
              Memory Classification
            </label>
            <select
              id="mem-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="mem-content" className="block text-xs text-slate-500 mb-1">
              Details
            </label>
            <textarea
              id="mem-content"
              rows={4}
              maxLength={4000}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write confirmed facts, preferences, or project notes..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Memory'}
        </button>
      </form>

      {/* Memory Timeline & Search */}
      <div className="lg:col-span-8 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories, facts, preferences, ideas..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851] overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilterCat('all')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                filterCat === 'all'
                  ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                  : 'text-slate-600 dark:text-[#8EA6C5]'
              }`}
            >
              All ({memories.length})
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setFilterCat(c.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  filterCat === c.value
                    ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                    : 'text-slate-600 dark:text-[#8EA6C5]'
                }`}
              >
                {c.label.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-8 text-center space-y-2">
            <p className="text-sm font-medium">No matching memories</p>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Add a confirmed fact, preference, or idea on the left—or tell your assistant “Remember this idea”.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((mem) => (
              <div
                key={mem.id}
                className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3"
              >
                {editingId === mem.id ? (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as MemoryItem['category'])}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void saveEdit()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-slate-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <h3 className="font-display font-semibold text-sm">{mem.title}</h3>
                        <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
                          {CATEGORIES.find((c) => c.value === mem.category)?.label || mem.category} · Source: {mem.source}
                          {mem.pinned ? ' · Pinned' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void editMemory(mem.id, { pinned: !mem.pinned })}
                          title={mem.pinned ? 'Unpin' : 'Pin memory'}
                          className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                            mem.pinned ? 'text-[#0284C7] dark:text-[#38D9FF]' : 'text-slate-400'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(mem)}
                          title="Edit memory"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void removeMemory(mem.id);
                            pushToast('info', 'Memory permanently deleted.');
                          }}
                          title="Delete memory"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-[#B9CCE3] leading-relaxed whitespace-pre-wrap">
                      {mem.content}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
