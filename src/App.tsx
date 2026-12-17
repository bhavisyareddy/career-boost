import { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteCareerRoadmap,
  ensureUserProfile,
  fetchMockAttempts,
  fetchUserExams,
  fetchUserRoadmaps,
  saveCareerRoadmap,
  updateUserProfile,
} from './lib/firestoreService';
import type {
  CareerRoadmap,
  ExamPreparation,
  MockMode,
  MockTestAttempt,
  UserProfile,
} from './types';
import { Navbar, type AppTab } from './components/Navbar';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { GoalFinderView } from './components/GoalFinderView';
import { RouteMapView } from './components/RouteMapView';
import { ExamPrepView } from './components/ExamPrepView';
import { MockTestsView } from './components/MockTestsView';
import { DoubtAssistant } from './components/DoubtAssistant';
import { formatUiError } from './lib/apiClient';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('pathfinder_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [activeRoadmapId, setActiveRoadmapId] = useState<string>('');
  const [savedExams, setSavedExams] = useState<ExamPreparation[]>([]);
  const [attempts, setAttempts] = useState<MockTestAttempt[]>([]);

  const [examPrepTarget, setExamPrepTarget] = useState<{
    examName: string;
    careerTitle: string;
  }>({ examName: '', careerTitle: '' });

  const [mockTarget, setMockTarget] = useState<{
    examId: string;
    examName: string;
    subjectName: string;
    topicTitle: string;
    mode?: MockMode;
    weakTopics?: string[];
  } | null>(null);

  // Sync dark class onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('pathfinder_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const loadWorkspace = async (firebaseUser: User) => {
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const [profile, rms, exs, atts] = await Promise.all([
        ensureUserProfile(firebaseUser),
        fetchUserRoadmaps(firebaseUser.uid),
        fetchUserExams(firebaseUser.uid),
        fetchMockAttempts(firebaseUser.uid),
      ]);
      setUserProfile(profile);
      if (typeof profile.darkMode === 'boolean') {
        setDarkMode(profile.darkMode);
      }
      setRoadmaps(rms);
      setActiveRoadmapId(profile.activeRoadmapId || rms[0]?.id || '');
      setSavedExams(exs);
      setAttempts(atts);
    } catch (err) {
      setWorkspaceError(
        formatUiError(err, 'Unable to load your saved progress.')
      );
    } finally {
      setWorkspaceLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadWorkspace(firebaseUser);
      } else {
        setUserProfile(null);
        setRoadmaps([]);
        setSavedExams([]);
        setAttempts([]);
      }
    });
    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('dashboard');
  };

  const handleToggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    if (user) {
      void updateUserProfile(user.uid, { darkMode: next });
    }
  };

  const activeRoadmap =
    roadmaps.find((r) => r.id === activeRoadmapId) || roadmaps[0] || null;

  const handleRoadmapCreated = async (
    newRoadmap: Omit<CareerRoadmap, 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const saved = await saveCareerRoadmap(user.uid, newRoadmap);
    setRoadmaps((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
    setActiveRoadmapId(saved.id);
    await updateUserProfile(user.uid, {
      activeRoadmapId: saved.id,
      educationLevel: saved.educationLevel,
    });
    setActiveTab('roadmap');
  };

  const handleDeleteRoadmap = async (roadmapId: string) => {
    if (!user) return;
    await deleteCareerRoadmap(user.uid, roadmapId);
    const remaining = roadmaps.filter((r) => r.id !== roadmapId);
    setRoadmaps(remaining);
    if (activeRoadmapId === roadmapId) {
      const nextId = remaining[0]?.id || '';
      setActiveRoadmapId(nextId);
      void updateUserProfile(user.uid, { activeRoadmapId: nextId });
    }
  };

  const handleSelectRoadmap = (roadmapId: string) => {
    setActiveRoadmapId(roadmapId);
    setActiveTab('roadmap');
    if (user) {
      void updateUserProfile(user.uid, { activeRoadmapId: roadmapId });
    }
  };

  const handleOpenExamPrep = (examName: string, careerTitle: string) => {
    setExamPrepTarget({ examName, careerTitle });
    setActiveTab('exam');
  };

  const handleExamSaved = (exam: ExamPreparation) => {
    setSavedExams((prev) => [exam, ...prev.filter((e) => e.id !== exam.id)]);
    if (user) {
      void updateUserProfile(user.uid, { activeExamId: exam.id });
    }
  };

  const handleExamUpdated = (exam: ExamPreparation) => {
    setSavedExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
  };

  const handleLaunchTopicMock = (
    exam: ExamPreparation,
    subjectName: string,
    topicTitle: string
  ) => {
    setMockTarget({
      examId: exam.id,
      examName: exam.examName,
      subjectName,
      topicTitle,
      mode: 'topic',
    });
    setActiveTab('mock');
  };

  const handleOpenMockFromDashboard = (weakTopics?: string[]) => {
    if (weakTopics && weakTopics.length > 0 && savedExams[0]) {
      setMockTarget({
        examId: savedExams[0].id,
        examName: savedExams[0].examName,
        subjectName: 'Targeted Weak Areas',
        topicTitle: weakTopics[0],
        mode: 'weak-retake',
        weakTopics,
      });
    } else {
      setMockTarget(null);
    }
    setActiveTab('mock');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
        darkMode={darkMode}
        onToggleDarkMode={handleToggleDarkMode}
      />
    );
  }

  const currentCareerContext =
    activeRoadmap?.careerTitle || examPrepTarget.careerTitle || 'Exploring Career Options';
  const currentExamContext =
    examPrepTarget.examName ||
    activeRoadmap?.targetExam ||
    savedExams[0]?.examName ||
    'General Preparation';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <Navbar
        activeTab={activeTab}
        onNavigate={setActiveTab}
        userProfile={userProfile}
        darkMode={darkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8">
        {workspaceLoading ? (
          <div className="py-20 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
              Loading your saved roadmaps, syllabus progress, and test scores...
            </p>
          </div>
        ) : workspaceError ? (
          <div className="max-w-lg mx-auto my-12 p-6 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
            <p className="text-sm text-red-800 dark:text-red-200">{workspaceError}</p>
            <button
              type="button"
              onClick={() => void loadWorkspace(user)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                studentName={userProfile?.displayName || user.displayName || 'Student'}
                roadmaps={roadmaps}
                activeRoadmap={activeRoadmap}
                savedExams={savedExams}
                attempts={attempts}
                onGoToGoalFinder={() => setActiveTab('goal')}
                onSelectRoadmap={handleSelectRoadmap}
                onDeleteRoadmap={handleDeleteRoadmap}
                onOpenExamPrep={handleOpenExamPrep}
                onOpenMockTests={handleOpenMockFromDashboard}
              />
            )}

            {activeTab === 'goal' && (
              <GoalFinderView
                defaultEducationLevel={userProfile?.educationLevel || 'Class 11–12'}
                onRoadmapCreated={handleRoadmapCreated}
              />
            )}

            {activeTab === 'roadmap' && (
              <RouteMapView
                roadmaps={roadmaps}
                activeRoadmap={activeRoadmap}
                onSelectRoadmap={handleSelectRoadmap}
                onOpenExamPrep={handleOpenExamPrep}
                onGoToGoalFinder={() => setActiveTab('goal')}
              />
            )}

            {activeTab === 'exam' && (
              <ExamPrepView
                uid={user.uid}
                savedExams={savedExams}
                initialExamName={examPrepTarget.examName}
                initialCareerTitle={examPrepTarget.careerTitle}
                onExamSaved={handleExamSaved}
                onExamUpdated={handleExamUpdated}
                onLaunchTopicMock={handleLaunchTopicMock}
              />
            )}

            {activeTab === 'mock' && (
              <MockTestsView
                uid={user.uid}
                savedExams={savedExams}
                attempts={attempts}
                preselectedTarget={mockTarget}
                onAttemptSaved={(att) => setAttempts((prev) => [att, ...prev])}
                onGoToExamPrep={() => setActiveTab('exam')}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>Career Boost · Personal Student Study Workspace</span>
          <span>Always verify all exam dates, eligibility, and official syllabi on the official website.</span>
        </div>
      </footer>

      <DoubtAssistant
        careerContext={currentCareerContext}
        examContext={currentExamContext}
      />
    </div>
  );
}
