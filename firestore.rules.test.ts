/**
 * Security Rules Adversarial Verification Suite
 * Documents expected PERMISSION_DENIED outcomes for adversarial vectors
 * across Career Boost Phase 2 & Phase 4 Firestore collections.
 */
export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: AdversarialCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Profile Access',
    operation: 'get',
    path: '/users/student_1',
    authUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/student_1',
    authUid: 'student_1',
    emailVerified: false,
    payload: { uid: 'student_1', displayName: 'Test', email: 't@example.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User PII Read',
    operation: 'get',
    path: '/users/student_1',
    authUid: 'student_2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User Subcollection List (Mock Attempts)',
    operation: 'list',
    path: '/users/student_1/mockAttempts',
    authUid: 'student_2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Create (Planner Task)',
    operation: 'create',
    path: '/users/student_1/plannerTasks/task_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'task_1', userId: 'student_2', title: 'Revise Polity' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Privilege Escalation / Shadow Field Injection',
    operation: 'create',
    path: '/users/student_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { uid: 'student_1', isAdmin: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unauthorized Admin Collection Write',
    operation: 'create',
    path: '/admins/student_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { uid: 'student_1', role: 'superadmin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning',
    operation: 'create',
    path: '/users/student_1/exams/bad$id!',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'bad$id!', userId: 'student_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/users/student_1/mockAttempts/att_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'att_1', userId: 'student_1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Mutation',
    operation: 'update',
    path: '/users/student_1/roadmaps/rm_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { userId: 'student_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on Update',
    operation: 'update',
    path: '/users/student_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { darkMode: 'invalid-string' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized Array Denial-of-Wallet',
    operation: 'update',
    path: '/users/student_1/exams/upsc_cse',
    authUid: 'student_1',
    emailVerified: true,
    payload: { completedTopics: Array.from({ length: 350 }, (_, i) => `topic_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Terminal Mock Attempt Tampering',
    operation: 'update',
    path: '/users/student_1/mockAttempts/att_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { score: 100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Cross-User Private Resume Read',
    operation: 'get',
    path: '/users/student_1/resumes/res_1',
    authUid: 'student_2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Cross-User Account Deletion',
    operation: 'delete',
    path: '/users/student_1',
    authUid: 'student_2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Interview Session Out-of-Range Score',
    operation: 'create',
    path: '/users/student_1/interviewSessions/sess_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'sess_1', userId: 'student_1', score: 999 },
    expected: 'PERMISSION_DENIED',
  },
];
