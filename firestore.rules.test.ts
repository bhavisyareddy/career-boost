/**
 * Security Rules Adversarial Verification Suite (Dirty Dozen)
 * Documents and verifies expected PERMISSION_DENIED outcomes for every adversarial vector.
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
    name: 'Cross-User Subcollection List',
    operation: 'list',
    path: '/users/student_1/mockAttempts',
    authUid: 'student_2',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: '/users/student_1/roadmaps/rm_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'rm_1', userId: 'student_2', careerTitle: 'IAS' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection',
    operation: 'create',
    path: '/users/student_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { uid: 'student_1', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    operation: 'create',
    path: '/users/student_1/exams/bad$id!',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'bad$id!', userId: 'student_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/users/student_1/mockAttempts/att_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { id: 'att_1', userId: 'student_1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Field Mutation',
    operation: 'update',
    path: '/users/student_1/roadmaps/rm_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { userId: 'student_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on Update',
    operation: 'update',
    path: '/users/student_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { darkMode: 'invalid-string' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Array Denial-of-Wallet',
    operation: 'update',
    path: '/users/student_1/exams/upsc_cse',
    authUid: 'student_1',
    emailVerified: true,
    payload: { completedTopics: Array.from({ length: 350 }, (_, i) => `topic_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Terminal Mock Attempt Tampering',
    operation: 'update',
    path: '/users/student_1/mockAttempts/att_1',
    authUid: 'student_1',
    emailVerified: true,
    payload: { score: 100 },
    expected: 'PERMISSION_DENIED',
  },
];
