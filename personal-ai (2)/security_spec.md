# PERSONA AI — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Strict Per-User Isolation (PII & Private Data)**: Every collection lives under `/users/{userId}` and requires `request.auth != null && request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid`. Cross-user reads, lists, writes, and deletes are universally denied. Listing `/users` is strictly forbidden.
2. **Master Gate Parent Existence**: Every subcollection document creation/update requires `exists(/databases/$(database)/documents/users/$(userId))`.
3. **Verified Identity Enforcement**: All write operations mandate `request.auth.token.email_verified == true`.
4. **Immutable Ownership & Server Timestamps**: `ownerId` and `createdAt` cannot be modified after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **Append-Only Audit Trail**: `/users/{userId}/auditLogs/{logId}` allows `create`, `get`, and `list` only for the owning user; `update` and `delete` are permanently denied so audit history cannot be tampered with.
6. **Zero-Trust Encryption Boundary**: `/users/{userId}/vault/{itemId}` accepts only bounded ciphertext + IV strings; no plaintext secret fields are permitted in the schema.
7. **Strict Schema & Volumetric Guards**: Every string, array, and document ID is validated via `isValidId()`, `.size()`, `hasAll()`, `hasOnly()`, and action-based `affectedKeys().hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read (`GET /users/victimUid`)**: Authenticated as `attackerUid`, attempting to read another user's profile PII (`email`, `emergencyContact`). Expected: `PERMISSION_DENIED`.
2. **Blanket User List Scraping (`LIST /users`)**: Authenticated user attempting to enumerate all registered users. Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Create (`CREATE /users/attackerUid/memories/m1` with `ownerId: "victimUid"`)**: Attempting to forge ownership field. Expected: `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection (`CREATE /users/u1/tasks/t1` with extra `isAdmin: true`)**: Attempting to inject undeclared fields. Expected: `PERMISSION_DENIED`.
5. **Unverified Email Write (`CREATE /users/u1/reminders/r1` with `email_verified: false`)**: Attempting to mutate data without a verified email token. Expected: `PERMISSION_DENIED`.
6. **Client Timestamp Forgery (`CREATE /users/u1/activities/a1` with backdated `createdAt`)**: Attempting to fake `createdAt` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
7. **Immutable Field Mutation (`UPDATE /users/u1/memories/m1` changing `ownerId` or `createdAt`)**: Attempting to reassign document ownership or creation time. Expected: `PERMISSION_DENIED`.
8. **ID Poisoning Attack (`CREATE /users/u1/tasks/<200-char-junk-id>`)**: Injecting oversized or invalid characters into document ID. Expected: `PERMISSION_DENIED`.
9. **Audit Log Tampering (`UPDATE` or `DELETE /users/u1/auditLogs/log1`)**: Owner attempting to erase or alter security audit records. Expected: `PERMISSION_DENIED`.
10. **Unbounded Array Exhaustion (`UPDATE /users/u1` with 50 widgets or `CREATE workflow` with 25 actions)**: Attempting Denial-of-Wallet via oversized arrays. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning on Update (`UPDATE /users/u1/reminders/r1` setting `status: "hacked_state"` or `priority: 999`)**: Passing wrong type/enum inside an allowed update key. Expected: `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write (`CREATE /users/u1/vault/v1` when `/users/u1` profile does not exist)**: Bypassing Master Gate parent check. Expected: `PERMISSION_DENIED`.
