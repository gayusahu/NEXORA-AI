import React, { useState } from 'react';
import {
  Lock,
  Unlock,
  Plus,
  Eye,
  EyeOff,
  Trash2,
  Download,
  ShieldCheck,
  Search,
  Upload,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import {
  createVaultVerifier,
  decryptVaultText,
  deriveVaultKey,
  encryptVaultText,
  generateSaltBase64,
  verifyVaultKey,
} from '../lib/crypto';
import { ASSET_URLS, type VaultItem } from '../types/persona';

const VAULT_CATEGORIES: Array<{ value: VaultItem['category']; label: string }> = [
  { value: 'note', label: 'Private Note' },
  { value: 'document', label: 'Personal Document' },
  { value: 'credential', label: 'Sensitive Information' },
  { value: 'record', label: 'Personal Record' },
  { value: 'memory', label: 'Protected AI Memory' },
  { value: 'media', label: 'Protected File' },
];

export function PrivateVaultView() {
  const {
    profile,
    saveProfilePatch,
    vaultItems,
    addVaultItem,
    removeVaultItem,
    vaultKey,
    setVaultKey,
    lockVault,
    auditLogs,
    recordAudit,
    pushToast,
  } = usePersona();

  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [discreetMode, setDiscreetMode] = useState(false);
  const [search, setSearch] = useState('');
  const [imgError, setImgError] = useState(false);

  // Create item state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<VaultItem['category']>('note');
  const [secretBody, setSecretBody] = useState('');
  const [fileType, setFileType] = useState('text/plain');

  // Decrypted preview map (in-memory only)
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!profile) return null;

  const isVaultInitialized = Boolean(profile.vaultSalt && profile.vaultVerifier);
  const vaultAuditLogs = auditLogs.filter((l) => l.category === 'vault').slice(0, 8);

  const handleInitializeVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (passphrase.length < 8) {
      setUnlockError('Choose a passphrase with at least 8 characters.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setUnlockError('Passphrases do not match.');
      return;
    }
    setWorking(true);
    try {
      const salt = generateSaltBase64();
      const key = await deriveVaultKey(passphrase, salt);
      const verifier = await createVaultVerifier(key);
      await saveProfilePatch({ vaultSalt: salt, vaultVerifier: verifier });
      setVaultKey(key);
      setPassphrase('');
      setConfirmPassphrase('');
      await recordAudit({
        eventType: 'vault_initialized',
        category: 'vault',
        severity: 'info',
        summary: 'Initialized AES-256-GCM Private Vault with client-side PBKDF2 key derivation.',
      });
      pushToast('success', 'Private Vault initialized and unlocked.');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Failed initializing vault.');
    } finally {
      setWorking(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (!passphrase) return;
    setWorking(true);
    try {
      const key = await deriveVaultKey(passphrase, profile.vaultSalt);
      const ok = await verifyVaultKey(key, profile.vaultVerifier);
      if (!ok) {
        setUnlockError('Incorrect vault passphrase.');
        await recordAudit({
          eventType: 'vault_unlock_failed',
          category: 'vault',
          severity: 'warning',
          summary: 'Failed Private Vault passphrase verification attempt.',
        });
        return;
      }
      setVaultKey(key);
      setPassphrase('');
      await recordAudit({
        eventType: 'vault_unlocked',
        category: 'vault',
        severity: 'info',
        summary: 'Private Vault unlocked by authenticated owner.',
      });
      pushToast('success', 'Private Vault unlocked.');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Unable to unlock vault.');
    } finally {
      setWorking(false);
    }
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 180_000) {
      pushToast('warning', 'For encrypted vault records, select a file under 180 KB.');
      return;
    }
    if (!title) setTitle(file.name);
    setFileType(file.type || 'application/octet-stream');
    if (file.type.startsWith('text/') || file.name.endsWith('.md') || file.name.endsWith('.json')) {
      setSecretBody(await file.text());
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setSecretBody(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEncryptAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey || !title.trim() || !secretBody.trim()) return;
    setWorking(true);
    try {
      const { ciphertext, iv } = await encryptVaultText(secretBody, vaultKey);
      await addVaultItem({
        title: title.trim(),
        category,
        fileType,
        sizeBytes: new Blob([secretBody]).size,
        ciphertext,
        iv,
      });
      await recordAudit({
        eventType: 'vault_item_encrypted',
        category: 'vault',
        severity: 'info',
        summary: `Encrypted and saved "${title.trim()}" (${category}) to Private Vault.`,
      });
      setTitle('');
      setSecretBody('');
      setFileType('text/plain');
      pushToast('success', 'Record encrypted locally and stored.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setWorking(false);
    }
  };

  const toggleDecrypt = async (item: VaultItem) => {
    if (!vaultKey) return;
    if (decryptedMap[item.id] !== undefined) {
      setDecryptedMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }
    try {
      const plain = await decryptVaultText(item.ciphertext, item.iv, vaultKey);
      setDecryptedMap((prev) => ({ ...prev, [item.id]: plain }));
      await recordAudit({
        eventType: 'vault_item_viewed',
        category: 'vault',
        severity: 'info',
        summary: `Decrypted Private Vault record "${item.title}" in browser session.`,
      });
    } catch {
      pushToast('error', 'Could not decrypt this record with the current key.');
    }
  };

  const exportEncryptedBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      encryption: 'AES-256-GCM (PBKDF2-SHA256 120,000 iterations)',
      vaultSalt: profile.vaultSalt,
      records: vaultItems.map((v) => ({
        id: v.id,
        title: v.title,
        category: v.category,
        fileType: v.fileType,
        sizeBytes: v.sizeBytes,
        iv: v.iv,
        ciphertext: v.ciphertext,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `persona-ai-encrypted-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    void recordAudit({
      eventType: 'vault_backup_exported',
      category: 'vault',
      severity: 'info',
      summary: `Exported encrypted backup (${vaultItems.length} records).`,
    });
    pushToast('success', 'Encrypted backup downloaded.');
  };

  // Locked / First-Time Setup Screen
  if (!vaultKey) {
    return (
      <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
        <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 dark:border-[#263851] aspect-[4/3] bg-slate-900">
          {!imgError ? (
            <img
              src={ASSET_URLS.vaultCube}
              alt="NEXORA AI Private Vault"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Lock className="w-10 h-10 text-blue-400" />
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#0284C7] dark:text-[#38D9FF]">
              AES-256-GCM · PBKDF2-SHA256 · Client-Side Key Derivation
            </p>
            <h2 className="font-display text-2xl font-bold tracking-tight">
              {isVaultInitialized ? 'Unlock Private Vault' : 'Initialize Your Private Vault'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-[#8EA6C5] leading-relaxed">
              {isVaultInitialized
                ? `Enter your Vault Passphrase to decrypt your ${vaultItems.length} stored record${vaultItems.length === 1 ? '' : 's'} locally. Passphrases are never transmitted or stored.`
                : 'Create a strong Vault Passphrase (minimum 8 characters). All private documents and notes are encrypted inside your browser before saving to Firestore.'}
            </p>
          </div>

          <form onSubmit={isVaultInitialized ? handleUnlock : handleInitializeVault} className="space-y-4">
            <div>
              <label htmlFor="vault-pass" className="block text-xs text-slate-500 mb-1">
                Vault Passphrase
              </label>
              <input
                id="vault-pass"
                type="password"
                autoComplete="current-password"
                required
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter vault passphrase..."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>

            {!isVaultInitialized && (
              <div>
                <label htmlFor="vault-pass-confirm" className="block text-xs text-slate-500 mb-1">
                  Confirm Vault Passphrase
                </label>
                <input
                  id="vault-pass-confirm"
                  type="password"
                  required
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  placeholder="Re-enter vault passphrase..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                />
              </div>
            )}

            {unlockError && (
              <p className="text-xs text-[#E11D48] dark:text-[#FF5C70]">{unlockError}</p>
            )}

            <button
              type="submit"
              disabled={working}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              {working
                ? 'Deriving 256-bit key...'
                : isVaultInitialized
                  ? 'Unlock Vault'
                  : 'Create Encrypted Vault'}
            </button>
          </form>

          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] border-t border-slate-100 dark:border-[#263851] pt-3">
            Sensitive Private Vault data is isolated from external AI prompts unless you explicitly decrypt and copy content yourself.
          </p>
        </div>
      </div>
    );
  }

  const filteredItems = vaultItems.filter((v) => {
    const q = search.trim().toLowerCase();
    return !q || v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Unlocked Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-[#059669] dark:text-[#00D68F] shrink-0" />
          <div>
            <h2 className="font-display font-semibold text-base">Private Vault Unlocked</h2>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5] tabular-nums">
              {vaultItems.length} AES-256-GCM records · Auto-locks in {profile.vaultAutoLockMinutes || 15} min
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDiscreetMode((d) => !d)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {discreetMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {discreetMode ? 'Show Titles' : 'Discreet Mode'}
          </button>

          <button
            type="button"
            onClick={exportEncryptedBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Encrypted Backup
          </button>

          <button
            type="button"
            onClick={() => {
              setDecryptedMap({});
              lockVault();
              void recordAudit({
                eventType: 'vault_locked',
                category: 'vault',
                severity: 'info',
                summary: 'Private Vault manually locked and key cleared from memory.',
              });
              pushToast('info', 'Private Vault locked.');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-[#101A2B] text-white hover:bg-slate-700 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Now
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Create Encrypted Record */}
        <form
          onSubmit={handleEncryptAndSave}
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-4"
        >
          <h3 className="font-display font-semibold text-sm">Create Encrypted Vault Record</h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Custom File / Record Name</label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Personal Recovery Codes, Passport Info"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as VaultItem['category'])}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                >
                  {VAULT_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Attach File (optional)</label>
                <label className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-dashed border-slate-300 dark:border-[#263851] hover:border-[#38D9FF]/60 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Select file</span>
                  <input type="file" onChange={handleFileAttach} className="hidden" />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Private Content (Encrypted Locally Before Upload)
              </label>
              <textarea
                rows={5}
                required
                value={secretBody}
                onChange={(e) => setSecretBody(e.target.value)}
                placeholder="Enter private note, sensitive information, or attached file payload..."
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={working}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg nx-btn-cyan disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {working ? 'Encrypting...' : 'Encrypt & Store in Vault'}
          </button>
        </form>

        {/* Encrypted Records List + Access History */}
        <div className="lg:col-span-7 space-y-5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vault records by title or category..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A]"
            />
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-8 text-center text-sm text-slate-500">
              No encrypted records yet. Create your first protected entry on the left.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const decrypted = decryptedMap[item.id];
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="font-display font-semibold text-sm truncate">
                          {discreetMode ? '••••••••••••' : item.title}
                        </h4>
                        <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {item.category} · {(item.sizeBytes / 1024).toFixed(1)} KB · IV {item.iv.slice(0, 10)}…
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void toggleDecrypt(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#263851] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {decrypted !== undefined ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {decrypted !== undefined ? 'Hide' : 'Decrypt'}
                        </button>
                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await removeVaultItem(item.id);
                              setConfirmDeleteId(null);
                              await recordAudit({
                                eventType: 'vault_item_deleted',
                                category: 'vault',
                                severity: 'warning',
                                summary: `Permanently deleted encrypted record "${item.title}".`,
                              });
                              pushToast('info', 'Encrypted record deleted.');
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-red-600 text-white cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label="Delete record"
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {decrypted !== undefined && (
                      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#090E1C] border border-slate-200 dark:border-[#263851] text-xs font-mono whitespace-pre-wrap break-all max-h-60 overflow-y-auto">
                        {decrypted.startsWith('data:image/') ? (
                          <img src={decrypted} alt={item.title} className="max-h-48 rounded" />
                        ) : (
                          decrypted
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Vault Access History */}
          <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white dark:bg-[#14243A] p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm">Vault Access History</h3>
            {vaultAuditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No vault access events recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#263851] text-xs">
                {vaultAuditLogs.map((log) => (
                  <li key={log.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-700 dark:text-[#B9CCE3]">{log.summary}</span>
                    <span className="font-mono text-slate-400 shrink-0">{log.eventType}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
