import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  UserProfile,
  MemoryItem,
  ReminderItem,
  TaskItem,
  ActivityItem,
  VaultItem,
  DocumentItem,
  GoalItem,
  ExpenseItem,
  WorkflowItem,
  ReviewItem,
  AuditLogItem,
  ChatMessageItem,
} from '../types/persona';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    // Force HTTPS long-polling to avoid 10s WebChannel streaming timeouts behind proxies, mobile networks, and sandboxed iframes
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('the client is offline') ||
    lower.includes('could not reach cloud firestore backend') ||
    lower.includes('unavailable') ||
    lower.includes('network error') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isFirestoreOfflineError(error)) {
    console.warn('Firestore temporarily unreachable (offline):', errInfo.path);
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity test (required by Firebase integration skill)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline during startup probe; server workspace fallback is ready.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export function generateSafeId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}_${Date.now().toString(36)}_${rand[0].toString(36)}${rand[1].toString(36)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

// ============================================================================
// User Profile Operations
// ============================================================================
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createDefaultUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const payload = {
    ownerId: user.uid,
    email: clampStr(user.email || 'user@persona.local', 254),
    displayName: clampStr(user.displayName || 'Persona User', 120),
    photoURL: clampStr(user.photoURL || '', 1000),
    assistantName: 'Jarvis',
    wakeWord: 'Hey Jarvis',
    preferredLanguage: 'English' as const,
    voiceSpeed: 1.0,
    voiceVolume: 0.9,
    voiceAutoSpeak: false,
    wakeWordEnabled: false,
    theme: 'dark' as const,
    accentColor: 'cobalt' as const,
    fontSize: 'base' as const,
    highContrast: false,
    reducedMotion: false,
    dashboardTemplate: 'personal' as const,
    activeWorkspace: 'personal' as const,
    widgets: ['assistant', 'reminders', 'tasks', 'goals', 'activity', 'vault'] as UserProfile['widgets'],
    shortcuts: ['assistant', 'vault', 'documents', 'nightly-review'],
    onboardingCompleted: false,
    nightlyReviewTime: '21:30',
    monthlyBudget: 1500,
    monitoringEnabled: true,
    trackingPaused: false,
    vaultSalt: '',
    vaultVerifier: '',
    vaultAutoLockMinutes: 15,
    digitalTwinBio: '',
    workStyle: 'Focused 50-minute deep work blocks',
    studyStyle: 'Concept first, then short revision notes and MCQs',
    emergencyName: '',
    emergencyContact: '',
    emergencyNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', user.uid), payload);
    const created = await getDoc(doc(db, 'users', user.uid));
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<Omit<UserProfile, 'ownerId' | 'email' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  try {
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Generic User-Scoped Subcollection Helpers (Strict UID + Limit Enforcement)
// ============================================================================
async function listUserSubcollection<T extends { id: string }>(
  uid: string,
  subcollection: string,
  maxItems = 80
): Promise<T[]> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserItem(uid: string, subcollection: string, id: string): Promise<void> {
  const path = `users/${uid}/${subcollection}/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, subcollection, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Memories ---
export const listMemories = (uid: string) => listUserSubcollection<MemoryItem>(uid, 'memories', 80);

export async function createMemory(
  uid: string,
  data: Omit<MemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('mem');
  const path = `users/${uid}/memories/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'memories', id), {
      ownerId: uid,
      title: clampStr(data.title, 140) || 'Untitled Memory',
      content: clampStr(data.content, 4000) || '-',
      category: data.category,
      source: clampStr(data.source, 120),
      pinned: Boolean(data.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemory(
  uid: string,
  id: string,
  updates: Partial<Pick<MemoryItem, 'title' | 'content' | 'category' | 'source' | 'pinned'>>
): Promise<void> {
  const path = `users/${uid}/memories/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'memories', id), {
      ...updates,
      ...(updates.title !== undefined ? { title: clampStr(updates.title, 140) } : {}),
      ...(updates.content !== undefined ? { content: clampStr(updates.content, 4000) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Reminders ---
export const listReminders = (uid: string) => listUserSubcollection<ReminderItem>(uid, 'reminders', 80);

export async function createReminder(
  uid: string,
  data: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('rem');
  const path = `users/${uid}/reminders/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'reminders', id), {
      ownerId: uid,
      title: clampStr(data.title, 200) || 'Reminder',
      notes: clampStr(data.notes, 1000),
      dueAt: clampStr(data.dueAt, 64) || new Date(Date.now() + 3600_000).toISOString().slice(0, 16),
      recurrence: data.recurrence,
      priority: data.priority,
      status: data.status,
      category: clampStr(data.category, 60) || 'general',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReminder(
  uid: string,
  id: string,
  updates: Partial<Pick<ReminderItem, 'title' | 'notes' | 'dueAt' | 'recurrence' | 'priority' | 'status' | 'category'>>
): Promise<void> {
  const path = `users/${uid}/reminders/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reminders', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Tasks ---
export const listTasks = (uid: string) => listUserSubcollection<TaskItem>(uid, 'tasks', 100);

export async function createTask(
  uid: string,
  data: Omit<TaskItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('tsk');
  const path = `users/${uid}/tasks/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'tasks', id), {
      ownerId: uid,
      title: clampStr(data.title, 200) || 'Untitled Task',
      workspace: data.workspace,
      priority: data.priority,
      status: data.status,
      dueDate: clampStr(data.dueDate, 32),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTask(
  uid: string,
  id: string,
  updates: Partial<Pick<TaskItem, 'title' | 'workspace' | 'priority' | 'status' | 'dueDate'>>
): Promise<void> {
  const path = `users/${uid}/tasks/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Activities ---
export const listActivities = (uid: string) => listUserSubcollection<ActivityItem>(uid, 'activities', 100);

export async function createActivity(
  uid: string,
  data: Omit<ActivityItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('act');
  const path = `users/${uid}/activities/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activities', id), {
      ownerId: uid,
      title: clampStr(data.title, 180) || 'Activity',
      category: data.category,
      durationMinutes: Math.max(0, Math.min(1440, Number(data.durationMinutes) || 0)),
      notes: clampStr(data.notes, 1200),
      activityDate: clampStr(data.activityDate, 16) || new Date().toISOString().slice(0, 10),
      source: data.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateActivity(
  uid: string,
  id: string,
  updates: Partial<Pick<ActivityItem, 'title' | 'category' | 'durationMinutes' | 'notes' | 'activityDate' | 'source'>>
): Promise<void> {
  const path = `users/${uid}/activities/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'activities', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Encrypted Private Vault ---
export const listVaultItems = (uid: string) => listUserSubcollection<VaultItem>(uid, 'vault', 80);

export async function createVaultItem(
  uid: string,
  data: Omit<VaultItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('vlt');
  const path = `users/${uid}/vault/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'vault', id), {
      ownerId: uid,
      title: clampStr(data.title, 140) || 'Encrypted Record',
      category: data.category,
      fileType: clampStr(data.fileType, 80) || 'text/plain',
      sizeBytes: Math.max(0, Math.min(500000, Number(data.sizeBytes) || 0)),
      ciphertext: data.ciphertext.slice(0, 350000),
      iv: data.iv.slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Documents ---
export const listDocuments = (uid: string) => listUserSubcollection<DocumentItem>(uid, 'documents', 80);

export async function createDocumentRecord(
  uid: string,
  data: Omit<DocumentItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('doc');
  const path = `users/${uid}/documents/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'documents', id), {
      ownerId: uid,
      name: clampStr(data.name, 200) || 'Untitled',
      folder: clampStr(data.folder, 80) || 'Inbox',
      fileType: clampStr(data.fileType, 100) || 'text/plain',
      sizeBytes: Math.max(0, Math.min(20000000, Number(data.sizeBytes) || 0)),
      contentText: (data.contentText || '').slice(0, 200000),
      summary: (data.summary || '').slice(0, 8000),
      contentHash: clampStr(data.contentHash, 128),
      tags: (data.tags || []).slice(0, 8).map((t) => clampStr(t, 60)).filter(Boolean),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocumentRecord(
  uid: string,
  id: string,
  updates: Partial<Pick<DocumentItem, 'name' | 'folder' | 'summary' | 'tags'>>
): Promise<void> {
  const path = `users/${uid}/documents/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Goals & Habits ---
export const listGoals = (uid: string) => listUserSubcollection<GoalItem>(uid, 'goals', 60);

export async function createGoal(
  uid: string,
  data: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('gol');
  const path = `users/${uid}/goals/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'goals', id), {
      ownerId: uid,
      title: clampStr(data.title, 160) || 'Goal',
      horizon: data.horizon,
      targetValue: Math.max(1, Math.min(1000000, Number(data.targetValue) || 1)),
      currentValue: Math.max(0, Math.min(1000000, Number(data.currentValue) || 0)),
      unit: clampStr(data.unit, 40) || 'units',
      streak: Math.max(0, Number(data.streak) || 0),
      lastCheckedDate: clampStr(data.lastCheckedDate, 16),
      status: data.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGoal(
  uid: string,
  id: string,
  updates: Partial<Pick<GoalItem, 'title' | 'horizon' | 'targetValue' | 'currentValue' | 'unit' | 'streak' | 'lastCheckedDate' | 'status'>>
): Promise<void> {
  const path = `users/${uid}/goals/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Expenses ---
export const listExpenses = (uid: string) => listUserSubcollection<ExpenseItem>(uid, 'expenses', 100);

export async function createExpense(
  uid: string,
  data: Omit<ExpenseItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('exp');
  const path = `users/${uid}/expenses/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'expenses', id), {
      ownerId: uid,
      title: clampStr(data.title, 160) || 'Expense',
      amount: Math.max(0.01, Math.min(100000000, Number(data.amount) || 0.01)),
      category: data.category,
      expenseDate: clampStr(data.expenseDate, 16) || new Date().toISOString().slice(0, 10),
      notes: clampStr(data.notes, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  uid: string,
  id: string,
  updates: Partial<Pick<ExpenseItem, 'title' | 'amount' | 'category' | 'expenseDate' | 'notes'>>
): Promise<void> {
  const path = `users/${uid}/expenses/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'expenses', id), {
      ...updates,
      ...(updates.title !== undefined ? { title: clampStr(updates.title, 160) } : {}),
      ...(updates.amount !== undefined
        ? { amount: Math.max(0.01, Math.min(100000000, Number(updates.amount) || 0.01)) }
        : {}),
      ...(updates.notes !== undefined ? { notes: clampStr(updates.notes, 500) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Workflows & Personal Skills ---
export const listWorkflows = (uid: string) => listUserSubcollection<WorkflowItem>(uid, 'workflows', 60);

export async function createWorkflow(
  uid: string,
  data: Omit<WorkflowItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeId('wfl');
  const path = `users/${uid}/workflows/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'workflows', id), {
      ownerId: uid,
      name: clampStr(data.name, 120) || 'Custom Skill',
      kind: data.kind,
      triggerType: data.triggerType,
      triggerValue: clampStr(data.triggerValue, 200) || 'manual',
      actions: (data.actions || []).slice(0, 10).map((a) => clampStr(a, 120)).filter(Boolean),
      enabled: Boolean(data.enabled),
      requireConfirmation: Boolean(data.requireConfirmation),
      lastRunAt: clampStr(data.lastRunAt, 64),
      runCount: Math.max(0, Number(data.runCount) || 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkflow(
  uid: string,
  id: string,
  updates: Partial<Pick<WorkflowItem, 'name' | 'kind' | 'triggerType' | 'triggerValue' | 'actions' | 'enabled' | 'requireConfirmation' | 'lastRunAt' | 'runCount'>>
): Promise<void> {
  const path = `users/${uid}/workflows/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'workflows', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Nightly Reviews ---
export const listReviews = (uid: string) => listUserSubcollection<ReviewItem>(uid, 'reviews', 40);

export async function saveReview(
  uid: string,
  data: Omit<ReviewItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `rev_${data.reviewDate.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const path = `users/${uid}/reviews/${id}`;
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'reviews', id));
    if (existing.exists()) {
      await updateDoc(doc(db, 'users', uid, 'reviews', id), {
        summary: (data.summary || '').slice(0, 8000),
        journalNotes: (data.journalNotes || '').slice(0, 4000),
        completedCount: Math.max(0, Number(data.completedCount) || 0),
        pendingCount: Math.max(0, Number(data.pendingCount) || 0),
        gapsNoted: (data.gapsNoted || '').slice(0, 2000),
        tomorrowPlan: (data.tomorrowPlan || '').slice(0, 4000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'reviews', id), {
        ownerId: uid,
        reviewDate: clampStr(data.reviewDate, 16),
        summary: (data.summary || '').slice(0, 8000),
        journalNotes: (data.journalNotes || '').slice(0, 4000),
        completedCount: Math.max(0, Number(data.completedCount) || 0),
        pendingCount: Math.max(0, Number(data.pendingCount) || 0),
        gapsNoted: (data.gapsNoted || '').slice(0, 2000),
        tomorrowPlan: (data.tomorrowPlan || '').slice(0, 4000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Append-Only Audit Logs ---
export const listAuditLogs = (uid: string) => listUserSubcollection<AuditLogItem>(uid, 'auditLogs', 80);

export async function appendAuditLog(
  uid: string,
  data: Omit<AuditLogItem, 'id' | 'ownerId' | 'createdAt'>
): Promise<void> {
  const id = generateSafeId('aud');
  const path = `users/${uid}/auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'auditLogs', id), {
      ownerId: uid,
      eventType: clampStr(data.eventType, 80) || 'event',
      category: data.category,
      severity: data.severity,
      summary: clampStr(data.summary, 500) || 'Recorded event',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal in background audit logging unless permission denied
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Assistant & Agent Chat Messages ---
export async function listChatMessages(uid: string): Promise<ChatMessageItem[]> {
  const path = `users/${uid}/chatMessages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chatMessages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as DocumentData) }) as ChatMessageItem)
      .reverse();
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function appendChatMessage(
  uid: string,
  data: Omit<ChatMessageItem, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  const id = generateSafeId('msg');
  const path = `users/${uid}/chatMessages/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'chatMessages', id), {
      ownerId: uid,
      role: data.role,
      content: (data.content || '').slice(0, 12000) || '-',
      agent: data.agent,
      language: data.language,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
