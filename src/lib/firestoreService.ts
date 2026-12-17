import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  CareerRoadmap,
  ExamPreparation,
  MockTestAttempt,
  PreviousPaperSet,
  StudyNote,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

export function makeSafeId(raw: string, maxLen = 100): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const newProfile = {
      uid: user.uid,
      displayName: (user.displayName || 'Student').slice(0, 120),
      email: (user.email || '').slice(0, 254),
      photoURL: (user.photoURL || '').slice(0, 500),
      educationLevel: 'Class 11–12',
      activeRoadmapId: '',
      activeExamId: '',
      darkMode: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    return {
      ...newProfile,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      'displayName' | 'photoURL' | 'educationLevel' | 'activeRoadmapId' | 'activeExamId' | 'darkMode'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) cleanPatch.displayName = patch.displayName.slice(0, 120);
    if (patch.photoURL !== undefined) cleanPatch.photoURL = patch.photoURL.slice(0, 500);
    if (patch.educationLevel !== undefined) cleanPatch.educationLevel = patch.educationLevel.slice(0, 80);
    if (patch.activeRoadmapId !== undefined) cleanPatch.activeRoadmapId = patch.activeRoadmapId.slice(0, 128);
    if (patch.activeExamId !== undefined) cleanPatch.activeExamId = patch.activeExamId.slice(0, 128);
    if (patch.darkMode !== undefined) cleanPatch.darkMode = Boolean(patch.darkMode);
    await updateDoc(ref, cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserRoadmaps(uid: string): Promise<CareerRoadmap[]> {
  const path = `users/${uid}/roadmaps`;
  try {
    const q = query(
      collection(db, 'users', uid, 'roadmaps'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CareerRoadmap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCareerRoadmap(
  uid: string,
  roadmap: Omit<CareerRoadmap, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<CareerRoadmap> {
  const safeId = makeSafeId(roadmap.id, 128);
  const path = `users/${uid}/roadmaps/${safeId}`;
  try {
    const payload = {
      id: safeId,
      userId: uid,
      careerTitle: roadmap.careerTitle.slice(0, 160),
      category: roadmap.category.slice(0, 100),
      reason: roadmap.reason.slice(0, 1200),
      educationLevel: roadmap.educationLevel.slice(0, 80),
      targetExam: roadmap.targetExam.slice(0, 160),
      steps: roadmap.steps.slice(0, 15),
      backupPaths: roadmap.backupPaths.slice(0, 4),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'roadmaps', safeId), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCareerRoadmap(uid: string, roadmapId: string): Promise<void> {
  const path = `users/${uid}/roadmaps/${roadmapId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'roadmaps', roadmapId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserExams(uid: string): Promise<ExamPreparation[]> {
  const path = `users/${uid}/exams`;
  try {
    const q = query(
      collection(db, 'users', uid, 'exams'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ExamPreparation);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getExamPreparation(uid: string, examId: string): Promise<ExamPreparation | null> {
  const safeId = makeSafeId(examId, 128);
  const path = `users/${uid}/exams/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'exams', safeId));
    return snap.exists() ? (snap.data() as ExamPreparation) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveExamPreparation(
  uid: string,
  exam: Omit<ExamPreparation, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<ExamPreparation> {
  const safeId = makeSafeId(exam.id, 128);
  const path = `users/${uid}/exams/${safeId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'users', uid, 'exams', safeId));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as ExamPreparation;
      const updatePayload = {
        deadlines: exam.deadlines,
        details: exam.details,
        syllabus: exam.syllabus.slice(0, 20),
        sources: exam.sources.slice(0, 10),
        officialWebsite: exam.officialWebsite.slice(0, 500),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'users', uid, 'exams', safeId), updatePayload);
      return {
        ...existingData,
        ...updatePayload,
        updatedAt: new Date().toISOString(),
      };
    }

    const createPayload = {
      id: safeId,
      userId: uid,
      examName: exam.examName.slice(0, 160),
      conductingBody: exam.conductingBody.slice(0, 160),
      officialWebsite: exam.officialWebsite.slice(0, 500),
      careerTitle: exam.careerTitle.slice(0, 160),
      deadlines: exam.deadlines,
      details: exam.details,
      syllabus: exam.syllabus.slice(0, 20),
      completedTopics: (exam.completedTopics || []).slice(0, 300).map((t) => t.slice(0, 180)),
      sources: (exam.sources || []).slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'exams', safeId), createPayload);
    return {
      ...createPayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCompletedTopics(
  uid: string,
  examId: string,
  completedTopics: string[]
): Promise<void> {
  const safeId = makeSafeId(examId, 128);
  const path = `users/${uid}/exams/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'exams', safeId), {
      completedTopics: completedTopics.slice(0, 300).map((t) => t.slice(0, 180)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getStudyNote(uid: string, noteId: string): Promise<StudyNote | null> {
  const safeId = makeSafeId(noteId, 128);
  const path = `users/${uid}/studyNotes/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'studyNotes', safeId));
    return snap.exists() ? (snap.data() as StudyNote) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudyNote(
  uid: string,
  note: Omit<StudyNote, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<StudyNote> {
  const safeId = makeSafeId(note.id, 128);
  const path = `users/${uid}/studyNotes/${safeId}`;
  try {
    const payload = {
      id: safeId,
      userId: uid,
      examId: makeSafeId(note.examId, 128),
      examName: note.examName.slice(0, 160),
      subjectName: note.subjectName.slice(0, 160),
      topicId: makeSafeId(note.topicId, 128),
      topicTitle: note.topicTitle.slice(0, 200),
      overview: note.overview.slice(0, 4000),
      coreConceptsMarkdown: note.coreConceptsMarkdown.slice(0, 45000),
      workedExamples: note.workedExamples.slice(0, 10),
      commonMistakes: note.commonMistakes.slice(0, 15).map((m) => m.slice(0, 600)),
      quickRevisionPoints: note.quickRevisionPoints.slice(0, 20).map((p) => p.slice(0, 600)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'studyNotes', safeId), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getPreviousPaperSet(uid: string, paperId: string): Promise<PreviousPaperSet | null> {
  const safeId = makeSafeId(paperId, 128);
  const path = `users/${uid}/previousPapers/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'previousPapers', safeId));
    return snap.exists() ? (snap.data() as PreviousPaperSet) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePreviousPaperSet(
  uid: string,
  paper: Omit<PreviousPaperSet, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<PreviousPaperSet> {
  const safeId = makeSafeId(paper.id, 128);
  const path = `users/${uid}/previousPapers/${safeId}`;
  try {
    const payload = {
      id: safeId,
      userId: uid,
      examId: makeSafeId(paper.examId, 128),
      examName: paper.examName.slice(0, 160),
      year: paper.year.slice(0, 20),
      disclaimer: paper.disclaimer.slice(0, 400),
      officialSources: paper.officialSources.slice(0, 10),
      questions: paper.questions.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'previousPapers', safeId), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMockAttempts(uid: string): Promise<MockTestAttempt[]> {
  const path = `users/${uid}/mockAttempts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mockAttempts'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MockTestAttempt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMockAttempt(
  uid: string,
  attempt: Omit<MockTestAttempt, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<MockTestAttempt> {
  const safeId = makeSafeId(attempt.id, 128);
  const path = `users/${uid}/mockAttempts/${safeId}`;
  try {
    const payload = {
      id: safeId,
      userId: uid,
      examId: makeSafeId(attempt.examId, 128),
      examName: attempt.examName.slice(0, 160),
      subjectName: attempt.subjectName.slice(0, 160),
      topicTitle: attempt.topicTitle.slice(0, 200),
      mode: attempt.mode,
      difficulty: attempt.difficulty,
      questionCount: attempt.questionCount,
      score: attempt.score,
      accuracy: attempt.accuracy,
      timeTakenSeconds: attempt.timeTakenSeconds,
      level: attempt.level,
      strongTopics: attempt.strongTopics.slice(0, 20).map((t) => t.slice(0, 200)),
      weakTopics: attempt.weakTopics.slice(0, 20).map((t) => t.slice(0, 200)),
      whatToStudyNext: attempt.whatToStudyNext.slice(0, 2000),
      questions: attempt.questions.slice(0, 35),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'mockAttempts', safeId), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
