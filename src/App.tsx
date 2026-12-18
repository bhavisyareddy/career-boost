import { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteCareerRoadmap,
  ensureUserProfile,
  fetchMockAttempts,
  fetchPlannerTasks,
  fetchUserExams,
  fetchUserRoadmaps,
  saveCareerRoadmap,
  updateUserProfile,
} from './lib/firestoreService';
import type {
  AgeGroup,
  CareerRoadmap,
  ExamPreparation,
  MockMode,
  MockTestAttempt,
  PlannerTask,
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
import { LegalSupportModal, type LegalTab } from './components/LegalSupportPages';
import { AccountSettingsView } from './components/AccountSettingsView';
import { CareerMentorView } from './components/CareerMentorView';
import { StudyPlannerView } from './components/StudyPlannerView';
import { ResumeBuilderView } from './components/ResumeBuilderView';
import { InterviewPrepView } from './components/InterviewPrepView';
import { formatUiError } from './lib/apiClient';
import { getAiUsageStatus } from './lib/usageMonitor';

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
  const [plannerTasks, setPlannerTasks] = useState<PlannerTask[]>([]);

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

  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [consentAgeGroup, setConsentAgeGroup] = useState<AgeGroup>('18_or_above');
  const [parentalCheck, setParentalCheck] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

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
      const [profile, rms, exs, atts, tasks] = await Promise.all([
        ensureUserProfile(firebaseUser),
        fetchUserRoadmaps(firebaseUser.uid),
        fetchUserExams(firebaseUser.uid),
        fetchMockAttempts(firebaseUser.uid),
        fetchPlannerTasks(firebaseUser.uid),
      ]);
      setUserProfile(profile);
      if (typeof profile.darkMode === 'boolean') {
        setDarkMode(profile.darkMode);
      }
      setRoadmaps(rms);
      setActiveRoadmapId(profile.activeRoadmapId || rms[0]?.id || '');
      setSavedExams(exs);
      setAttempts(atts);
      setPlannerTasks(tasks);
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
        setPlannerTasks([]);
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

  const handleQuickConsentAccept = async () => {
    if (!user || !userProfile) return;
    setConsentError(null);
    if (consentAgeGroup === 'under_18' && !parentalCheck) {
      setConsentError('Please confirm parental or guardian permission to continue.');
      return;
    }
    setConsentSaving(true);
    try {
      const consentUpdatedAt = new Date().toISOString().slice(0, 64);
      const patch = {
        ageGroup: consentAgeGroup,
        consentAccepted: true,
        consentUpdatedAt,
        parentalConsentConfirmed: consentAgeGroup === 'under_18' ? parentalCheck : false,
      };
      await updateUserProfile(user.uid, patch);
      setUserProfile({ ...userProfile, ...patch });
    } catch (err) {
      setConsentError(formatUiError(err, 'Unable to save privacy consent.'));
    } finally {
      setConsentSaving(false);
    }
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
      <>
        <LoginView
          onSignIn={handleSignIn}
          loading={authLoading}
          error={authError}
          darkMode={darkMode}
          onToggleDarkMode={handleToggleDarkMode}
          onOpenLegal={(tab) => setLegalModalTab(tab)}
        />
        {legalModalTab && (
          <LegalSupportModal
            activeTab={legalModalTab}
            onSelectTab={setLegalModalTab}
            onClose={() => setLegalModalTab(null)}
          />
        )}
      </>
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
            {userProfile && userProfile.consentAccepted !== true && (
              <div className="mb-6 p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                    Privacy &amp; Age Consent Confirmation
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Career Boost keeps only minimal profile and study data under your private Google UID. Please review our{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('privacy')}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('terms')}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                    >
                      Terms
                    </button>
                    .
                  </p>
                  {consentAgeGroup === 'under_18' && (
                    <label className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={parentalCheck}
                        onChange={(e) => setParentalCheck(e.target.checked)}
                        className="rounded border-amber-400"
                      />
                      My parent or guardian has reviewed and approved my use of Career Boost.
                    </label>
                  )}
                  {consentError && <p className="text-red-600 dark:text-red-400 font-medium">{consentError}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <select
                    value={consentAgeGroup}
                    onChange={(e) => setConsentAgeGroup(e.target.value as AgeGroup)}
                    aria-label="Select age group"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="18_or_above">Age 18 or older</option>
                    <option value="under_18">Under 18</option>
                  </select>
                  <button
                    type="button"
                    disabled={consentSaving}
                    onClick={() => void handleQuickConsentAccept()}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {consentSaving ? 'Saving...' : 'Accept & Continue'}
                  </button>
                </div>
              </div>
            )}

            {getAiUsageStatus().warningMessage && (
              <div className="mb-6 px-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
                {getAiUsageStatus().warningMessage}
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                studentName={userProfile?.displayName || user.displayName || 'Student'}
                roadmaps={roadmaps}
                activeRoadmap={activeRoadmap}
                savedExams={savedExams}
                attempts={attempts}
                plannerTasks={plannerTasks}
                onGoToGoalFinder={() => setActiveTab('goal')}
                onSelectRoadmap={handleSelectRoadmap}
                onDeleteRoadmap={handleDeleteRoadmap}
                onOpenExamPrep={handleOpenExamPrep}
                onOpenMockTests={handleOpenMockFromDashboard}
                onNavigateTab={setActiveTab}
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

            {activeTab === 'mentor' && (
              <CareerMentorView
                uid={user.uid}
                defaultEducationLevel={userProfile?.educationLevel || 'Class 11–12'}
                defaultTargetGoal={userProfile?.targetGoal || activeRoadmap?.careerTitle || ''}
                onOpenExamPrep={handleOpenExamPrep}
              />
            )}

            {activeTab === 'planner' && (
              <StudyPlannerView
                uid={user.uid}
                tasks={plannerTasks}
                onTasksChange={setPlannerTasks}
              />
            )}

            {activeTab === 'resume' && (
              <ResumeBuilderView
                uid={user.uid}
                userProfile={userProfile}
              />
            )}

            {activeTab === 'interview' && (
              <InterviewPrepView uid={user.uid} />
            )}

            {activeTab === 'account' && userProfile && (
              <AccountSettingsView
                user={user}
                userProfile={userProfile}
                onProfileUpdated={(next) => {
                  setUserProfile(next);
                  setDarkMode(next.darkMode);
                }}
                onStudyDataWiped={async () => {
                  await loadWorkspace(user);
                }}
                onSignOut={handleSignOut}
                onOpenLegal={(tab) => setLegalModalTab(tab)}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400 print:hidden">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>Career Boost · Personal Student Study Workspace · Verify official exam portals</span>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => setLegalModalTab('privacy')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Privacy Policy
            </button>
            <button type="button" onClick={() => setLegalModalTab('terms')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Terms
            </button>
            <button type="button" onClick={() => setLegalModalTab('about')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              About
            </button>
            <button type="button" onClick={() => setLegalModalTab('contact')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Contact
            </button>
            <button type="button" onClick={() => setLegalModalTab('help')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Help
            </button>
            <button type="button" onClick={() => setActiveTab('account')} className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer">
              Account &amp; Privacy
            </button>
          </div>
        </div>
      </footer>

      {legalModalTab && (
        <LegalSupportModal
          activeTab={legalModalTab}
          onSelectTab={setLegalModalTab}
          onClose={() => setLegalModalTab(null)}
          onOpenAccountSettings={() => setActiveTab('account')}
        />
      )}

      <DoubtAssistant
        careerContext={currentCareerContext}
        examContext={currentExamContext}
      />
    </div>
  );
}
