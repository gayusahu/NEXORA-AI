import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// ============================================================================
// NEXORA AI — Direct Mobile Number / Username Authentication & Per-User Store
// - Instant signup & login using mobile number or username (no OTP required)
// - Mobile numbers indexed via keyed HMAC-SHA256 (never stored plaintext in index)
// - HMAC-SHA256 signed session tokens with JTI revocation support
// ============================================================================

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const STORE_PATH = path.join(DATA_DIR, 'mobile-store.json');

const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 hours

// Ephemeral fallback secret when SESSION_SECRET is not set in environment
const RUNTIME_SIGNING_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const PHONE_INDEX_SECRET =
  process.env.PHONE_HASH_SECRET?.trim() ||
  crypto.createHash('sha256').update(`nexora-phone-index:${RUNTIME_SIGNING_SECRET}`).digest('hex');

export interface MobileUserProfileRecord {
  ownerId: string;
  email: string; // Masked mobile identifier or optional email
  phoneMasked: string;
  authProvider: 'mobile_otp' | 'firebase';
  displayName: string;
  photoURL: string;
  assistantName: string;
  wakeWord: string;
  preferredLanguage: 'English' | 'Hindi' | 'Hinglish';
  voiceSpeed: number;
  voiceVolume: number;
  voiceAutoSpeak: boolean;
  wakeWordEnabled: boolean;
  theme: 'dark' | 'light';
  accentColor: 'cobalt' | 'emerald' | 'amber' | 'slate' | 'indigo';
  fontSize: 'sm' | 'base' | 'lg';
  highContrast: boolean;
  reducedMotion: boolean;
  dashboardTemplate: 'personal' | 'student' | 'business' | 'developer' | 'productivity' | 'accessibility' | 'custom';
  activeWorkspace: 'personal' | 'study' | 'work' | 'coding' | 'business';
  widgets: string[];
  shortcuts: string[];
  onboardingCompleted: boolean;
  nightlyReviewTime: string;
  monthlyBudget: number;
  monitoringEnabled: boolean;
  trackingPaused: boolean;
  vaultSalt: string;
  vaultVerifier: string;
  vaultAutoLockMinutes: number;
  digitalTwinBio: string;
  workStyle: string;
  studyStyle: string;
  emergencyName: string;
  emergencyContact: string;
  emergencyNotes: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type MobileCollectionName =
  | 'memories'
  | 'reminders'
  | 'tasks'
  | 'activities'
  | 'vault'
  | 'documents'
  | 'goals'
  | 'expenses'
  | 'workflows'
  | 'reviews'
  | 'auditLogs'
  | 'chatMessages';

export const ALLOWED_MOBILE_COLLECTIONS = new Set<MobileCollectionName>([
  'memories',
  'reminders',
  'tasks',
  'activities',
  'vault',
  'documents',
  'goals',
  'expenses',
  'workflows',
  'reviews',
  'auditLogs',
  'chatMessages',
]);

interface StoredMobileUser {
  uid: string;
  phoneHash: string;
  phoneMasked: string;
  profile: MobileUserProfileRecord;
  collections: Record<MobileCollectionName, Array<Record<string, unknown>>>;
}

interface MobileStoreSchema {
  version: 1;
  phoneIndex: Record<string, string>; // phoneHash -> uid
  usernameIndex: Record<string, string>; // normalized lowercase username -> uid
  users: Record<string, StoredMobileUser>;
}

const revokedJtis = new Map<string, number>(); // jti -> expSec

function emptyCollections(): Record<MobileCollectionName, Array<Record<string, unknown>>> {
  return {
    memories: [],
    reminders: [],
    tasks: [],
    activities: [],
    vault: [],
    documents: [],
    goals: [],
    expenses: [],
    workflows: [],
    reviews: [],
    auditLogs: [],
    chatMessages: [],
  };
}

function normalizeUsernameKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

function loadStore(): MobileStoreSchema {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { version: 1, phoneIndex: {}, usernameIndex: {}, users: {} };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<MobileStoreSchema>;
    const users = parsed.users && typeof parsed.users === 'object' ? parsed.users : {};
    const usernameIndex: Record<string, string> =
      parsed.usernameIndex && typeof parsed.usernameIndex === 'object' ? { ...parsed.usernameIndex } : {};

    // Backfill usernameIndex for any existing accounts created prior to username login support
    for (const [uid, rec] of Object.entries(users)) {
      if (rec?.profile?.authProvider === 'mobile_otp' && rec.profile.displayName) {
        const key = normalizeUsernameKey(rec.profile.displayName);
        if (key && !usernameIndex[key]) {
          usernameIndex[key] = uid;
        }
      }
    }

    return {
      version: 1,
      phoneIndex: parsed.phoneIndex && typeof parsed.phoneIndex === 'object' ? parsed.phoneIndex : {},
      usernameIndex,
      users,
    };
  } catch {
    return { version: 1, phoneIndex: {}, usernameIndex: {}, users: {} };
  }
}

function saveStore(store: MobileStoreSchema): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function normalizeMobileNumber(raw: string): {
  valid: boolean;
  e164: string;
  masked: string;
  error?: string;
} {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (digits.length < 10 || digits.length > 15) {
    return {
      valid: false,
      e164: '',
      masked: '',
      error: 'Please enter a valid 10 to 15 digit mobile number (e.g., +91 9876543210).',
    };
  }

  // If 10-digit local number without country code, default to +91 (or keep explicit country code)
  const e164 = hasPlus ? `+${digits}` : digits.length === 10 ? `+91${digits}` : `+${digits}`;
  const last4 = e164.slice(-4);
  const countryPrefix = e164.slice(0, Math.max(2, e164.length - 10));
  const masked = `${countryPrefix} ••••••${last4}`;

  return { valid: true, e164, masked };
}

function hashPhoneLookup(e164: string): string {
  return crypto.createHmac('sha256', PHONE_INDEX_SECRET).update(e164).digest('hex');
}

function base64UrlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export interface MobileTokenPayload {
  sub: string;
  username: string;
  phoneMasked: string;
  provider: 'mobile_otp';
  iat: number;
  exp: number;
  jti: string;
}

export function signMobileSessionToken(user: {
  uid: string;
  username: string;
  phoneMasked: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'NEXORA-MOB' }));
  const payloadObj: MobileTokenPayload = {
    sub: user.uid,
    username: user.username,
    phoneMasked: user.phoneMasked,
    provider: 'mobile_otp',
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const sig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(sig)}`;
}

export function verifyMobileSessionToken(token: string): MobileTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256' || header.typ !== 'NEXORA-MOB') {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', RUNTIME_SIGNING_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const providedSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as Partial<MobileTokenPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.provider !== 'mobile_otp' ||
      !payload.sub ||
      !payload.jti ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    // Prune expired revocations opportunistically
    if (revokedJtis.has(payload.jti)) {
      return null;
    }

    return payload as MobileTokenPayload;
  } catch {
    return null;
  }
}

export function revokeMobileSessionToken(token: string): void {
  const payload = verifyMobileSessionToken(token);
  if (!payload) return;
  revokedJtis.set(payload.jti, payload.exp);
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [jti, exp] of revokedJtis.entries()) {
    if (exp <= nowSec) revokedJtis.delete(jti);
  }
}

function createDefaultMobileProfile(params: {
  uid: string;
  username: string;
  phoneMasked: string;
}): MobileUserProfileRecord {
  const nowIso = new Date().toISOString();
  return {
    ownerId: params.uid,
    email: params.phoneMasked || `${params.username.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@nexora.local`,
    phoneMasked: params.phoneMasked,
    authProvider: 'mobile_otp',
    displayName: params.username,
    photoURL: '',
    assistantName: 'NEXORA',
    wakeWord: 'Hey Nexora',
    preferredLanguage: 'English',
    voiceSpeed: 1,
    voiceVolume: 0.9,
    voiceAutoSpeak: true,
    wakeWordEnabled: false,
    theme: 'dark',
    accentColor: 'cobalt',
    fontSize: 'base',
    highContrast: false,
    reducedMotion: false,
    dashboardTemplate: 'personal',
    activeWorkspace: 'personal',
    widgets: ['assistant', 'tasks', 'reminders', 'activity', 'goals', 'notes'],
    shortcuts: ['Morning Routine', 'Study Mode', 'Nightly Review'],
    onboardingCompleted: true,
    nightlyReviewTime: '21:30',
    monthlyBudget: 0,
    monitoringEnabled: true,
    trackingPaused: false,
    vaultSalt: '',
    vaultVerifier: '',
    vaultAutoLockMinutes: 15,
    digitalTwinBio: '',
    workStyle: 'Focused and organized',
    studyStyle: 'Concept-first with examples',
    emergencyName: '',
    emergencyContact: '',
    emergencyNotes: '',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export interface DirectAuthResult {
  ok: boolean;
  status: number;
  error?: string;
  accountExists?: boolean;
  token?: string;
  profile?: MobileUserProfileRecord;
  isNewUser?: boolean;
}

function looksLikeMobileNumber(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/[a-zA-Z\u0900-\u097F]/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function validateUsername(raw: string): { valid: boolean; cleaned: string; error?: string } {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2 || cleaned.length > 40) {
    return {
      valid: false,
      cleaned: '',
      error: 'Username must be between 2 and 40 characters.',
    };
  }
  if (!/^[a-zA-Z0-9\u0900-\u097F ._-]+$/.test(cleaned)) {
    return {
      valid: false,
      cleaned: '',
      error: 'Username can contain letters, numbers, spaces, dots, hyphens, or underscores.',
    };
  }
  return { valid: true, cleaned };
}

export function directMobileAuth(params: {
  mode: 'signup' | 'login';
  username?: string;
  mobile?: string;
  identifier?: string;
}): DirectAuthResult {
  const mode = params.mode === 'login' ? 'login' : 'signup';
  const store = loadStore();

  if (mode === 'login') {
    const rawId = (params.identifier ?? params.mobile ?? params.username ?? '').trim();
    if (!rawId) {
      return {
        ok: false,
        status: 400,
        error: 'Enter your mobile number or username to sign in.',
      };
    }

    let uid: string | undefined;

    if (looksLikeMobileNumber(rawId)) {
      const norm = normalizeMobileNumber(rawId);
      if (norm.valid) {
        const phoneHash = hashPhoneLookup(norm.e164);
        uid = store.phoneIndex[phoneHash];
      }
    }

    if (!uid) {
      const usernameKey = normalizeUsernameKey(rawId);
      uid = store.usernameIndex[usernameKey];
    }

    if (!uid || !store.users[uid]) {
      return {
        ok: false,
        status: 404,
        error: 'No account found for that mobile number or username. Create an account in Smart Signup.',
        accountExists: false,
      };
    }

    const userRecord = store.users[uid];
    userRecord.collections.auditLogs.unshift({
      id: `aud_${crypto.randomBytes(8).toString('hex')}`,
      ownerId: uid,
      eventType: 'quick_login_started',
      category: 'auth',
      severity: 'info',
      summary: `Signed in directly as ${userRecord.profile.displayName}.`,
      createdAtIso: new Date().toISOString(),
    });
    userRecord.collections.auditLogs = userRecord.collections.auditLogs.slice(0, 80);
    saveStore(store);

    const token = signMobileSessionToken({
      uid: userRecord.uid,
      username: userRecord.profile.displayName,
      phoneMasked: userRecord.phoneMasked || userRecord.profile.displayName,
    });

    return {
      ok: true,
      status: 200,
      token,
      profile: userRecord.profile,
      isNewUser: false,
    };
  }

  // Signup mode: accepts mobile number, username, or both (at least one required)
  const rawUsername = (params.username || '').trim();
  const rawMobile = (params.mobile || '').trim();

  if (!rawUsername && !rawMobile) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter a username or a mobile number to create your account.',
    };
  }

  let cleanUsername = '';
  let usernameKey = '';
  if (rawUsername) {
    const check = validateUsername(rawUsername);
    if (!check.valid) {
      return { ok: false, status: 400, error: check.error };
    }
    cleanUsername = check.cleaned;
    usernameKey = normalizeUsernameKey(cleanUsername);
    if (store.usernameIndex[usernameKey] && store.users[store.usernameIndex[usernameKey]]) {
      return {
        ok: false,
        status: 409,
        error: 'That username is already registered. Switch to Quick Login to sign in.',
        accountExists: true,
      };
    }
  }

  let phoneHash = '';
  let phoneMasked = '';
  if (rawMobile) {
    const norm = normalizeMobileNumber(rawMobile);
    if (!norm.valid) {
      return { ok: false, status: 400, error: norm.error };
    }
    phoneHash = hashPhoneLookup(norm.e164);
    phoneMasked = norm.masked;
    if (store.phoneIndex[phoneHash] && store.users[store.phoneIndex[phoneHash]]) {
      return {
        ok: false,
        status: 409,
        error: 'That mobile number is already registered. Switch to Quick Login to sign in.',
        accountExists: true,
      };
    }
  }

  const uid = `mob_${crypto.randomBytes(12).toString('hex')}`;
  const displayName = cleanUsername || `User ${phoneMasked.slice(-4) || uid.slice(-4)}`;
  const profile = createDefaultMobileProfile({
    uid,
    username: displayName,
    phoneMasked,
  });

  const newRecord: StoredMobileUser = {
    uid,
    phoneHash,
    phoneMasked,
    profile,
    collections: emptyCollections(),
  };

  newRecord.collections.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(8).toString('hex')}`,
    ownerId: uid,
    eventType: 'account_created',
    category: 'auth',
    severity: 'info',
    summary: `Account created for ${displayName}.`,
    createdAtIso: new Date().toISOString(),
  });

  if (phoneHash) {
    store.phoneIndex[phoneHash] = uid;
  }
  if (usernameKey) {
    store.usernameIndex[usernameKey] = uid;
  }
  store.users[uid] = newRecord;
  saveStore(store);

  const token = signMobileSessionToken({
    uid,
    username: profile.displayName,
    phoneMasked: phoneMasked || profile.displayName,
  });

  return {
    ok: true,
    status: 200,
    token,
    profile,
    isNewUser: true,
  };
}

export function ensureFirebaseWorkspaceUser(params: {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
}): {
  profile: MobileUserProfileRecord;
  collections: Record<MobileCollectionName, Array<Record<string, unknown>>>;
} {
  const store = loadStore();
  let record = store.users[params.uid];
  if (!record) {
    const cleanEmail = (params.email || `${params.uid}@nexora.local`).trim().slice(0, 254);
    const cleanName = (params.displayName || cleanEmail.split('@')[0] || 'NEXORA User').trim().slice(0, 120);
    const cleanPhoto = (params.photoURL || '').trim().slice(0, 1000);
    const profile: MobileUserProfileRecord = {
      ...createDefaultMobileProfile({
        uid: params.uid,
        username: cleanName,
        phoneMasked: '',
      }),
      email: cleanEmail,
      photoURL: cleanPhoto,
      authProvider: 'firebase',
    };
    record = {
      uid: params.uid,
      phoneHash: '',
      phoneMasked: '',
      profile,
      collections: emptyCollections(),
    };
    store.users[params.uid] = record;
    saveStore(store);
  }
  return {
    profile: record.profile,
    collections: record.collections,
  };
}

export function getMobileUserBundle(uid: string): {
  profile: MobileUserProfileRecord;
  collections: Record<MobileCollectionName, Array<Record<string, unknown>>>;
} | null {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return null;
  return {
    profile: record.profile,
    collections: record.collections,
  };
}

const ALLOWED_PROFILE_PATCH_KEYS = new Set<string>([
  'displayName',
  'assistantName',
  'wakeWord',
  'preferredLanguage',
  'voiceSpeed',
  'voiceVolume',
  'voiceAutoSpeak',
  'wakeWordEnabled',
  'theme',
  'accentColor',
  'fontSize',
  'highContrast',
  'reducedMotion',
  'dashboardTemplate',
  'activeWorkspace',
  'widgets',
  'shortcuts',
  'onboardingCompleted',
  'nightlyReviewTime',
  'monthlyBudget',
  'monitoringEnabled',
  'trackingPaused',
  'vaultSalt',
  'vaultVerifier',
  'vaultAutoLockMinutes',
  'digitalTwinBio',
  'workStyle',
  'studyStyle',
  'emergencyName',
  'emergencyContact',
  'emergencyNotes',
]);

export function updateMobileUserProfile(
  uid: string,
  patch: Record<string, unknown>
): MobileUserProfileRecord | null {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return null;

  const cleanPatch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (ALLOWED_PROFILE_PATCH_KEYS.has(key)) {
      cleanPatch[key] = value;
    }
  }

  record.profile = {
    ...record.profile,
    ...cleanPatch,
    ownerId: uid,
    authProvider: record.profile.authProvider || 'mobile_otp',
    updatedAtIso: new Date().toISOString(),
  };
  saveStore(store);
  return record.profile;
}

export function listMobileCollection(
  uid: string,
  collection: MobileCollectionName
): Array<Record<string, unknown>> {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return [];
  return record.collections[collection] || [];
}

export function createMobileCollectionItem(
  uid: string,
  collection: MobileCollectionName,
  item: Record<string, unknown>
): Record<string, unknown> | null {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return null;

  const nowIso = new Date().toISOString();
  const id =
    typeof item.id === 'string' && item.id.trim().length > 0 && collection === 'reviews'
      ? item.id.trim().slice(0, 64)
      : `${collection.slice(0, 3)}_${crypto.randomBytes(8).toString('hex')}`;

  const doc: Record<string, unknown> = {
    ...item,
    id,
    ownerId: uid,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };

  const list = record.collections[collection] || [];
  if (collection === 'reviews') {
    const idx = list.findIndex((existing) => existing.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...doc };
    } else {
      list.unshift(doc);
    }
  } else if (collection === 'chatMessages') {
    list.push(doc);
    if (list.length > 250) list.splice(0, list.length - 250);
  } else {
    list.unshift(doc);
    if (list.length > 200) list.length = 200;
  }

  record.collections[collection] = list;
  saveStore(store);
  return doc;
}

export function updateMobileCollectionItem(
  uid: string,
  collection: MobileCollectionName,
  id: string,
  patch: Record<string, unknown>
): Record<string, unknown> | null {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return null;

  const list = record.collections[collection] || [];
  const idx = list.findIndex((item) => item.id === id && item.ownerId === uid);
  if (idx === -1) return null;

  const safePatch = { ...patch };
  delete safePatch.id;
  delete safePatch.ownerId;

  list[idx] = {
    ...list[idx],
    ...safePatch,
    updatedAtIso: new Date().toISOString(),
  };
  record.collections[collection] = list;
  saveStore(store);
  return list[idx];
}

export function deleteMobileCollectionItem(
  uid: string,
  collection: MobileCollectionName,
  id: string
): boolean {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return false;

  const list = record.collections[collection] || [];
  const next = list.filter((item) => !(item.id === id && item.ownerId === uid));
  if (next.length === list.length) return false;

  record.collections[collection] = next;
  saveStore(store);
  return true;
}

export function clearMobileCollection(
  uid: string,
  collection: MobileCollectionName
): boolean {
  const store = loadStore();
  const record = store.users[uid];
  if (!record) return false;
  record.collections[collection] = [];
  saveStore(store);
  return true;
}
