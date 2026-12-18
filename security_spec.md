# Career Boost — Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}` (or private subcollections `/users/{userId}/roadmaps`, `/users/{userId}/exams`, `/users/{userId}/studyNotes`, `/users/{userId}/previousPapers`, `/users/{userId}/mockAttempts`, `/users/{userId}/plannerTasks`, `/users/{userId}/mentorMessages`, `/users/{userId}/resumes`, `/users/{userId}/interviewSessions`). Only the authenticated, email-verified user whose `request.auth.uid == userId` may write or delete any document inside their tree; read (`get`/`list`) requires `request.auth.uid == userId` plus `userId` query matching on `list`.
2. **Default-Deny Catch-All**: `match /{document=**} { allow read, write: if false; }` blocks every unconfigured path, including any unauthorized `admins`, `roles`, or global shared collections.
3. **Identity & Privilege Integrity**: Every subcollection document contains `userId` matching both `{userId}` and `request.auth.uid`. `uid`, `userId`, `id`, and `createdAt` are immutable after creation. Shadow fields such as `isAdmin`, `role`, `roles`, `admin`, or `tier` are rejected by strict `hasOnly(...)` allowlists.
4. **Temporal Integrity**: `createdAt == request.time` on `create`; `updatedAt == request.time` on both `create` and `update`; `incoming().createdAt == existing().createdAt` on `update`.
5. **Volumetric & Schema Enforcement**: All IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters. All strings, integers, booleans, maps, and arrays enforce strict type and `.size()` caps synchronized with `firebase-blueprint.json`. Verified owners may delete their own `/users/{userId}` document and subcollections during account deletion.

## 2. Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Profile Read/Write**: Request with `request.auth == null` attempting `get` or `create` on `/users/u1`.
2. **Unverified Email Write**: Authenticated user `u1` with `email_verified == false` attempting to create `/users/u1`.
3. **Cross-User PII Access**: Authenticated user `u2` attempting `get` on `/users/u1` (contains `email`, bio, profile).
4. **Cross-User Subcollection List**: Authenticated user `u2` attempting `list` on `/users/u1/mockAttempts`, `/users/u1/plannerTasks`, `/users/u1/resumes`, `/users/u1/mentorMessages`, or `/users/u1/interviewSessions`.
5. **Identity Spoofing on Create**: Authenticated user `u1` creating `/users/u1/roadmaps/r1` or `/users/u1/plannerTasks/t1` with `userId: "u2"`.
6. **Privilege Escalation / Shadow Field Injection**: Authenticated user `u1` creating or updating `/users/u1` or `/users/u1/resumes/res_1` with `isAdmin: true`, `role: "admin"`, or writing to `/admins/u1`.
7. **ID Poisoning**: Authenticated user `u1` creating `/users/u1/exams/invalid$id!withSpaces` violating `^[a-zA-Z0-9_\-]+$` and `<= 128`.
8. **Client-Forged Timestamp**: Authenticated user `u1` creating `/users/u1/mockAttempts/a1` with `createdAt` set to a client-supplied past timestamp instead of `request.time`.
9. **Immutable Field Mutation**: Authenticated user `u1` updating `/users/u1/roadmaps/r1` or `/users/u1/plannerTasks/t1` to alter `createdAt` or `userId`.
10. **Value Poisoning on Update**: Authenticated user `u1` updating `/users/u1` with `darkMode: "yes"` or `ageGroup: "invalid"` or oversized `bio`.
11. **Oversized Array Denial-of-Wallet**: Authenticated user `u1` updating `/users/u1/exams/e1` with `completedTopics` array containing 350 items (exceeds `<= 300` limit) or oversized `resumes` skill list.
12. **Terminal Log Tampering**: Authenticated user `u1` attempting to update an already-submitted `mockAttempts/{attemptId}`, `mentorMessages/{messageId}`, or `interviewSessions/{sessionId}` (`allow update: if false`).
13. **Cross-User Account Deletion**: Authenticated user `u2` attempting `delete` on `/users/u1` or `/users/u1/resumes/res_1`.
14. **Invalid Interview Score Range**: Authenticated user `u1` creating `/users/u1/interviewSessions/s1` with `score: 999` (exceeds `0..10` range).
