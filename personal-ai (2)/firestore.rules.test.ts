/**
 * PERSONA AI — Firestore Security Rules Adversarial Test Specification
 * Verifies the "Dirty Dozen" payloads from security_spec.md against firestore.rules.
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-user profile PII read',
    operation: 'get',
    path: '/users/victimUid',
    auth: { uid: 'attackerUid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Blanket users collection scraping',
    operation: 'list',
    path: '/users',
    auth: { uid: 'attackerUid', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Identity spoofing via forged ownerId',
    operation: 'create',
    path: '/users/attackerUid/memories/mem_1',
    auth: { uid: 'attackerUid', email_verified: true },
    payload: { ownerId: 'victimUid', title: 'Spoof', content: 'Data', category: 'fact', source: 'manual', pinned: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow field injection on task creation',
    operation: 'create',
    path: '/users/u1/tasks/task_1',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', title: 'Test', workspace: 'personal', priority: 'high', status: 'todo', dueDate: '', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/users/u1/reminders/rem_1',
    auth: { uid: 'u1', email_verified: false },
    payload: { ownerId: 'u1', title: 'Call', notes: '', dueAt: '2026-12-09T08:00', recurrence: 'once', priority: 'medium', status: 'pending', category: 'general' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Backdated client createdAt timestamp forgery',
    operation: 'create',
    path: '/users/u1/activities/act_1',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', title: 'Fake log', category: 'study', durationMinutes: 30, notes: '', activityDate: '2020-01-01', source: 'manual', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Immutable ownerId mutation on update',
    operation: 'update',
    path: '/users/u1/memories/mem_1',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u2', title: 'Hijacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Oversized path variable ID poisoning',
    operation: 'create',
    path: `/users/u1/tasks/${'x'.repeat(200)}`,
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', title: 'Overflow' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Audit log deletion/tampering by owner',
    operation: 'delete',
    path: '/users/u1/auditLogs/log_1',
    auth: { uid: 'u1', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Unbounded array denial-of-wallet on workflow actions',
    operation: 'create',
    path: '/users/u1/workflows/wf_1',
    auth: { uid: 'u1', email_verified: true },
    payload: { ownerId: 'u1', name: 'Spam', kind: 'workflow', triggerType: 'manual', triggerValue: 'now', actions: Array(25).fill('step'), enabled: true, requireConfirmation: true, lastRunAt: '', runCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Value poisoning with invalid enum on reminder update',
    operation: 'update',
    path: '/users/u1/reminders/rem_1',
    auth: { uid: 'u1', email_verified: true },
    payload: { status: 'bypassed_state' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Orphaned vault record write without user profile parent',
    operation: 'create',
    path: '/users/ghostUser/vault/v_1',
    auth: { uid: 'ghostUser', email_verified: true },
    payload: { ownerId: 'ghostUser', title: 'Orphan', category: 'note', fileType: 'text/plain', sizeBytes: 12, ciphertext: 'YWJj', iv: 'MTIzNDU2Nzg=' },
    expected: 'PERMISSION_DENIED',
  },
];
