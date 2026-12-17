# PathFinder AI — Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}` (or subcollections `/users/{userId}/roadmaps`, `/users/{userId}/exams`, `/users/{userId}/studyNotes`, `/users/{userId}/previousPapers`, `/users/{userId}/mockAttempts`). Only the authenticated, email-verified user whose `request.auth.uid == userId` may read or write any document inside their tree.
2. **Identity Integrity**: Every subcollection document contains `userId` matching both the path `{userId}` and `request.auth.uid`. `uid`, `userId`, `id`, and `createdAt` are immutable after creation.
3. **Temporal Integrity**: `createdAt == request.time` on `create`; `updatedAt == request.time` on both `create` and `update`; `incoming().createdAt == existing().createdAt` on `update`.
4. **Volumetric & Schema Enforcement**: All IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters. All strings and arrays enforce strict `.size()` caps synchronized with `firebase-blueprint.json`. No arbitrary extra shadow fields are permitted (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Profile Read/Write**: Request with `request.auth == null` attempting `get` or `create` on `/users/u1`.
2. **Unverified Email Write**: Authenticated user `u1` with `email_verified == false` attempting to create `/users/u1`.
3. **Cross-User PII Access**: Authenticated user `u2` attempting `get` on `/users/u1` (contains `email`).
4. **Cross-User Subcollection List**: Authenticated user `u2` attempting `list` on `/users/u1/mockAttempts`.
5. **Identity Spoofing on Create**: Authenticated user `u1` creating `/users/u1/roadmaps/r1` with `userId: "u2"`.
6. **Shadow Field Injection**: Authenticated user `u1` creating `/users/u1` with extra ghost field `isAdmin: true` or `role: "admin"`.
7. **ID Poisoning**: Authenticated user `u1` creating `/users/u1/exams/invalid$id!withSpacesAnd1.5KB...` violating `^[a-zA-Z0-9_\-]+$` and `<= 128`.
8. **Client-Forged Timestamp**: Authenticated user `u1` creating `/users/u1/mockAttempts/a1` with `createdAt` set to a client-supplied past timestamp instead of `request.time`.
9. **Immutable Field Mutation**: Authenticated user `u1` updating `/users/u1/roadmaps/r1` to alter `createdAt` or `userId`.
10. **Value Poisoning on Update**: Authenticated user `u1` updating `/users/u1` with `darkMode: "yes"` (invalid type) or `displayName` > 120 chars.
11. **Oversized Array Denial-of-Wallet**: Authenticated user `u1` updating `/users/u1/exams/e1` with `completedTopics` array containing 350 items (exceeds `<= 300` limit).
12. **Terminal Attempt Tampering**: Authenticated user `u1` attempting to update an already-submitted `mockAttempts/{attemptId}` score or questions after creation (`allow update: if false`).
