import React, { useState, useMemo } from 'react';
import {
  Upload,
  FileText,
  Search,
  FolderInput,
  Sparkles,
  Trash2,
  AlertTriangle,
  Loader2,
  Check,
  Send,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import { callDocumentAI } from '../lib/api';
import { sha256Hex } from '../lib/crypto';
import type { DocumentItem } from '../types/persona';

const FOLDERS = ['Inbox', 'Study', 'Work', 'Finance', 'Personal', 'Research'];

function suggestFolder(name: string, type: string): string {
  const lower = `${name} ${type}`.toLowerCase();
  if (/invoice|receipt|tax|budget|bank|expense/.test(lower)) return 'Finance';
  if (/lecture|exam|notes|assignment|syllabus|chapter|study|course/.test(lower)) return 'Study';
  if (/report|proposal|meeting|contract|brief|project|roadmap/.test(lower)) return 'Work';
  if (/paper|research|benchmark|dataset|analysis/.test(lower)) return 'Research';
  return 'Personal';
}

export function DocumentsView() {
  const { profile, documents, addDocument, editDocument, removeDocument, recordAudit, pushToast } = usePersona();

  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [inlineFilesMap, setInlineFilesMap] = useState<Record<string, { base64: string; mimeType: string }>>({});

  // Paste/Create text note document
  const [showCreateText, setShowCreateText] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocFolder, setNewDocFolder] = useState('Inbox');
  const [newDocText, setNewDocText] = useState('');

  // AI Q&A / Analysis state
  const [question, setQuestion] = useState('');
  const [aiResult, setAiResult] = useState<{ text: string; source: string; action: string } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Proposed auto-organization review
  const [proposedMoves, setProposedMoves] = useState<Array<{ doc: DocumentItem; targetFolder: string }>>([]);

  const duplicateHashes = useMemo(() => {
    const counts = new Map<string, number>();
    documents.forEach((d) => {
      if (d.contentHash) counts.set(d.contentHash, (counts.get(d.contentHash) || 0) + 1);
    });
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([h]) => h));
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents
      .filter((d) => (selectedFolder === 'All' ? true : d.folder === selectedFolder))
      .filter(
        (d) =>
          !q ||
          d.name.toLowerCase().includes(q) ||
          d.folder.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q)
      );
  }, [documents, search, selectedFolder]);

  const activeDoc = documents.find((d) => d.id === activeDocId) || filteredDocs[0] || null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      pushToast('warning', 'Please upload a file smaller than 7 MB.');
      return;
    }

    const isTextLike =
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      /\.(txt|md|csv|json|ts|tsx|js|py)$/i.test(file.name);

    try {
      let contentText = '';
      let hashInput = `${file.name}:${file.size}`;
      let inlinePayload: { base64: string; mimeType: string } | null = null;

      if (isTextLike) {
        contentText = (await file.text()).slice(0, 180_000);
        hashInput = contentText;
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        const base64 = btoa(binary);
        hashInput = base64.slice(0, 50_000);
        inlinePayload = { base64, mimeType: file.type || 'application/pdf' };
        contentText = `[Binary ${file.type || 'document'} uploaded (${(file.size / 1024).toFixed(1)} KB) — ready for multimodal Gemini analysis in this session]`;
      }

      const contentHash = await sha256Hex(hashInput);
      const isDuplicate = documents.some((d) => d.contentHash === contentHash);

      const newId = await addDocument({
        name: file.name,
        folder: 'Inbox',
        fileType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        contentText,
        summary: '',
        contentHash,
        tags: [suggestFolder(file.name, file.type).toLowerCase()],
      });

      if (inlinePayload && newId) {
        setInlineFilesMap((prev) => ({ ...prev, [newId]: inlinePayload }));
      }
      setActiveDocId(newId);
      pushToast(
        isDuplicate ? 'warning' : 'success',
        isDuplicate
          ? `Uploaded "${file.name}" — Duplicate content detected by SHA-256 hash.`
          : `Uploaded "${file.name}" to Inbox.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateTextDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocName.trim() || !newDocText.trim()) return;
    const hash = await sha256Hex(newDocText.trim());
    const id = await addDocument({
      name: newDocName.trim().endsWith('.txt') ? newDocName.trim() : `${newDocName.trim()}.txt`,
      folder: newDocFolder,
      fileType: 'text/plain',
      sizeBytes: new Blob([newDocText]).size,
      contentText: newDocText.trim(),
      summary: '',
      contentHash: hash,
      tags: [newDocFolder.toLowerCase()],
    });
    setActiveDocId(id);
    setNewDocName('');
    setNewDocText('');
    setShowCreateText(false);
    pushToast('success', 'Document saved.');
  };

  const runDocAnalysis = async (action: 'summarize' | 'qa' | 'extract' | 'study_notes') => {
    if (!activeDoc || !profile) return;
    if (action === 'qa' && !question.trim()) {
      pushToast('warning', 'Enter a question about this document.');
      return;
    }
    setAnalyzing(true);
    try {
      const inline = inlineFilesMap[activeDoc.id];
      const resp = await callDocumentAI({
        docName: activeDoc.name,
        action,
        question: question.trim(),
        language: profile.preferredLanguage,
        contentText: inline ? undefined : activeDoc.contentText,
        inlineBase64: inline?.base64,
        mimeType: inline?.mimeType,
      });
      setAiResult({ text: resp.result, source: resp.source, action });
      if (action === 'summarize') {
        await editDocument(activeDoc.id, { summary: resp.result.slice(0, 7500) });
      }
      await recordAudit({
        eventType: `document_ai_${action}`,
        category: 'ai_access',
        severity: 'info',
        summary: `Analyzed "${activeDoc.name}" (${action}) with grounded source reference.`,
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const previewAutoOrganize = () => {
    const proposals = documents
      .map((doc) => ({ doc, targetFolder: suggestFolder(doc.name, doc.fileType) }))
      .filter((p) => p.doc.folder !== p.targetFolder);
    if (proposals.length === 0) {
      pushToast('info', 'All documents are already organized in matching folders.');
      return;
    }
    setProposedMoves(proposals);
  };

  const applyProposedMoves = async () => {
    for (const move of proposedMoves) {
      await editDocument(move.doc.id, { folder: move.targetFolder });
    }
    await recordAudit({
      eventType: 'documents_organized',
      category: 'system',
      severity: 'info',
      summary: `User approved organizing ${proposedMoves.length} document(s) into categorized folders.`,
    });
    pushToast('success', `Organized ${proposedMoves.length} document(s).`);
    setProposedMoves([]);
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg nx-btn-cyan cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Upload PDF / TXT / Image
            <input
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowCreateText((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] hover:border-slate-400 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Paste Text Document
          </button>

          <button
            type="button"
            onClick={previewAutoOrganize}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] hover:border-slate-400 cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5" />
            Propose Folder Organization
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files & summaries..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A]"
          />
        </div>
      </div>

      {/* User-Approved Folder Organization Preview */}
      {proposedMoves.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-sm">Review Proposed Folder Changes</h3>
              <p className="text-xs text-slate-600 dark:text-[#8EA6C5]">
                Approve below before NEXORA AI moves any files.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={applyProposedMoves}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg nx-btn-cyan cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Approve & Move ({proposedMoves.length})
              </button>
              <button
                type="button"
                onClick={() => setProposedMoves([])}
                className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
          <ul className="text-xs space-y-1 text-slate-700 dark:text-[#B9CCE3] font-mono">
            {proposedMoves.map((m) => (
              <li key={m.doc.id}>
                {m.doc.name}: {m.doc.folder} → {m.targetFolder}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Paste Text Document Drawer */}
      {showCreateText && (
        <form
          onSubmit={handleCreateTextDoc}
          className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newDocName}
              onChange={(e) => setNewDocName(e.target.value)}
              placeholder="Document filename (e.g. Q4_Project_Brief)"
              className="sm:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            />
            <select
              value={newDocFolder}
              onChange={(e) => setNewDocFolder(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
            >
              {FOLDERS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={5}
            required
            value={newDocText}
            onChange={(e) => setNewDocText(e.target.value)}
            placeholder="Paste lecture notes, meeting transcript, article, or report text..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateText(false)}
              className="px-3 py-1.5 text-xs text-slate-500 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold rounded-lg nx-btn-cyan cursor-pointer"
            >
              Save Document
            </button>
          </div>
        </form>
      )}

      {/* Folder Filter Bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#101A2B] border border-slate-200 dark:border-[#263851] overflow-x-auto">
        {['All', ...FOLDERS].map((folder) => (
          <button
            key={folder}
            type="button"
            onClick={() => setSelectedFolder(folder)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              selectedFolder === folder
                ? 'bg-white dark:bg-[#101A2B] text-slate-900 dark:text-[#F4F7FF] shadow-sm'
                : 'text-slate-600 dark:text-[#8EA6C5]'
            }`}
          >
            {folder}
          </button>
        ))}
      </div>

      {/* Main Split: File List + Grounded AI Document Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] divide-y divide-slate-100 dark:divide-[#263851]">
          {filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No documents in this folder yet. Upload a PDF, image, or text note above.
            </div>
          ) : (
            filteredDocs.map((doc) => {
              const isDup = duplicateHashes.has(doc.contentHash);
              const selected = activeDoc?.id === doc.id;
              return (
                <div
                  key={doc.id}
                  onClick={() => {
                    setActiveDocId(doc.id);
                    setAiResult(null);
                  }}
                  className={`p-4 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                    selected ? 'bg-blue-600/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium truncate">{doc.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {doc.folder} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                      {doc.summary ? ' · Summarized' : ''}
                    </p>
                    {isDup && (
                      <p className="text-[11px] text-[#D97706] dark:text-[#FFB547] inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Duplicate hash detected
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void removeDocument(doc.id);
                      pushToast('info', `Deleted ${doc.name}.`);
                    }}
                    aria-label="Delete document"
                    className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
          {!activeDoc ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a document on the left to summarize, extract key facts, generate study notes, or ask grounded questions.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#263851]">
                <div className="space-y-1">
                  <h3 className="font-display font-semibold text-base">{activeDoc.name}</h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    Folder: {activeDoc.folder} · SHA-256: {activeDoc.contentHash.slice(0, 12)}…
                  </p>
                </div>
                <select
                  aria-label="Move document folder"
                  value={activeDoc.folder}
                  onChange={(e) => void editDocument(activeDoc.id, { folder: e.target.value })}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                >
                  {FOLDERS.map((f) => (
                    <option key={f} value={f}>
                      Move to {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void runDocAnalysis('summarize')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Summarize Document
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void runDocAnalysis('extract')}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  Extract Key Facts
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void runDocAnalysis('study_notes')}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  Create Short Notes
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runDocAnalysis('qa');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={`Ask a grounded question about ${activeDoc.name}...`}
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
                <button
                  type="submit"
                  disabled={analyzing || !question.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-[#101A2B] text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Ask
                </button>
              </form>

              {analyzing && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  Analyzing {activeDoc.name} with Gemini...
                </div>
              )}

              {(aiResult || activeDoc.summary) && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] space-y-2">
                  <p className="text-[11px] font-mono text-[#0284C7] dark:text-[#38D9FF]">
                    Source: {aiResult?.source || activeDoc.name} · {aiResult?.action || 'Saved summary'}
                  </p>
                  <div className="text-sm text-slate-800 dark:text-[#F4F7FF] whitespace-pre-wrap leading-relaxed">
                    {aiResult?.text || activeDoc.summary}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Document Preview</p>
                <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] text-xs font-mono whitespace-pre-wrap max-h-56 overflow-y-auto text-slate-700 dark:text-[#B9CCE3]">
                  {activeDoc.contentText.slice(0, 6000)}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
