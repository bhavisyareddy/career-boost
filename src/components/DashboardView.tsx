import {
  ArrowRight,
  Calendar,
  CalendarDays,
  Compass,
  ExternalLink,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { CareerRoadmap, ExamPreparation, MockTestAttempt, PlannerTask } from '../types';
import type { AppTab } from './Navbar';
import { ProgressTrendChart } from './MockTestsView';

interface DashboardViewProps {
  studentName: string;
  roadmaps: CareerRoadmap[];
  activeRoadmap: CareerRoadmap | null;
  savedExams: ExamPreparation[];
  attempts: MockTestAttempt[];
  plannerTasks: PlannerTask[];
  onGoToGoalFinder: () => void;
  onSelectRoadmap: (id: string) => void;
  onDeleteRoadmap: (id: string) => void;
  onOpenExamPrep: (examName: string, careerTitle: string) => void;
  onOpenMockTests: (weakTopics?: string[]) => void;
  onNavigateTab: (tab: AppTab) => void;
}

function getDaysUntil(iso: string): string {
  if (!iso) return 'Check portal';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Check portal';
  const diff = Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diff < 0) return 'Cycle passed';
  if (diff === 0) return 'Today';
  return `${diff}d left`;
}

export function DashboardView({
  studentName,
  roadmaps,
  activeRoadmap,
  savedExams,
  attempts,
  plannerTasks,
  onGoToGoalFinder,
  onSelectRoadmap,
  onDeleteRoadmap,
  onOpenExamPrep,
  onOpenMockTests,
  onNavigateTab,
}: DashboardViewProps) {
  // Compute overall syllabus progress across saved exams
  let totalTopics = 0;
  let completedTopics = 0;
  savedExams.forEach((ex) => {
    const keys = ex.syllabus.flatMap((s) => s.topics.map((t) => `${s.id}::${t.id}`));
    totalTopics += keys.length;
    completedTopics += ex.completedTopics.filter((k) => keys.includes(k)).length;
  });
  const syllabusPct = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  const avgAccuracy =
    attempts.length > 0
      ? Math.round(attempts.reduce((sum, a) => sum + a.accuracy, 0) / attempts.length)
      : 0;

  const nextExamDeadline = savedExams.find((ex) => ex.deadlines?.nextDeadlineIso) || savedExams[0] || null;
  const weakTopics = Array.from(new Set(attempts.flatMap((a) => a.weakTopics))).slice(0, 6);
  const latestSuggestion =
    attempts[0]?.whatToStudyNext ||
    (savedExams[0]
      ? `Open ${savedExams[0].examName} syllabus notes and take a 10-question diagnostic mock test.`
      : 'Use Find My Goal to discover a career path and generate your first exam roadmap.');

  return (
    <div className="space-y-8">
      {/* Greeting & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Student Workspace
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            Welcome back, {studentName.split(' ')[0]}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {activeRoadmap
              ? `Active goal: ${activeRoadmap.careerTitle} (${activeRoadmap.targetExam})`
              : 'Pick your career goal to build a personalized roadmap with backup routes.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToGoalFinder}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Compass className="w-4 h-4" />
          <span>{activeRoadmap ? 'Explore New Goal' : 'Find My Goal'}</span>
        </button>
      </div>

      {/* 4-column Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Saved Roadmaps</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1">{roadmaps.length}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Next Exam Deadline</p>
          <p className="font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
            {nextExamDeadline ? getDaysUntil(nextExamDeadline.deadlines?.nextDeadlineIso) : '—'}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Syllabus Progress</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1">{syllabusPct}%</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Mock Accuracy</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1">
            {attempts.length > 0 ? `${avgAccuracy}%` : '—'}
          </p>
        </div>
      </div>

      {/* Main 2-Column Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Roadmaps + Deadlines */}
        <div className="lg:col-span-6 space-y-6">
          {/* Saved Career Roadmaps */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">Saved Career Roadmaps</h2>
              <button
                type="button"
                onClick={onGoToGoalFinder}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                + New Goal
              </button>
            </div>

            {roadmaps.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  You have not saved a career roadmap yet.
                </p>
                <button
                  type="button"
                  onClick={onGoToGoalFinder}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <span>Start Career Discovery</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {roadmaps.map((rm) => {
                  const isActive = activeRoadmap?.id === rm.id;
                  return (
                    <div key={rm.id} className="py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {rm.category} · {rm.steps.length} steps + Plan B &amp; C
                        </p>
                        <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {rm.careerTitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectRoadmap(rm.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isActive
                              ? 'bg-indigo-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {isActive ? 'View Route' : 'Open'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRoadmap(rm.id)}
                          aria-label={`Delete ${rm.careerTitle}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Deadlines Section */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display font-bold text-lg">Deadlines &amp; Key Dates</h2>
              </div>
            </div>

            {savedExams.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Open any exam from your Route Map or Exam Prep to track application windows,
                exam dates, age limits, and official links here.
              </p>
            ) : (
              <div className="space-y-4">
                {savedExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenExamPrep(ex.examName, ex.careerTitle)}
                        className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 text-left cursor-pointer"
                      >
                        {ex.examName}
                      </button>
                      <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {getDaysUntil(ex.deadlines?.nextDeadlineIso)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>Apply: {ex.deadlines?.applicationStart} – {ex.deadlines?.applicationEnd}</span>
                      <span>Exam: {ex.deadlines?.examDate}</span>
                      <span>Age: {ex.deadlines?.ageLimit}</span>
                      <span>Attempts: {ex.deadlines?.attemptLimit}</span>
                    </div>
                    <div className="pt-1 flex items-center justify-between text-xs">
                      <a
                        href={ex.officialWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                      >
                        <span>Verify on official website</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenExamPrep(ex.examName, ex.careerTitle)}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:underline cursor-pointer"
                      >
                        Open Syllabus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: What to Study Next, Weak Topics, Mock Scores & Chart */}
        <div className="lg:col-span-6 space-y-6">
          {/* What to Study Next & Weak Topics */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">What to Study Next</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed bg-indigo-50/70 dark:bg-indigo-950/30 p-4 rounded-lg">
              {latestSuggestion}
            </p>

            {weakTopics.length > 0 && (
              <div className="pt-2 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                    Weak Topics Detected
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenMockTests(weakTopics)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake weak topics
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {weakTopics.join(' · ')}
                </p>
              </div>
            )}
          </section>

          {/* Compact Daily Study Planner & Career Readiness Progress */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display font-bold text-lg">Study Planner &amp; Readiness</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('planner')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Open Planner
              </button>
            </div>

            {(() => {
              const today = new Date().toISOString().slice(0, 10);
              const todayItems = plannerTasks.filter((t) => t.dueDate === today);
              const todayDone = todayItems.filter((t) => t.status === 'completed').length;
              const pendingCount = plannerTasks.filter((t) => t.status === 'pending').length;
              return (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Today</p>
                    <p className="font-mono font-bold text-base tabular-nums">
                      {todayDone}/{todayItems.length}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Pending</p>
                    <p className="font-mono font-bold text-base tabular-nums">{pendingCount}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Tasks</p>
                    <p className="font-mono font-bold text-base tabular-nums">{plannerTasks.length}</p>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigateTab('mentor')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                AI Career Mentor
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('resume')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                Resume Builder
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('interview')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                Interview Prep
              </button>
            </div>
          </section>

          {/* Progress Over Time & Recent Scores */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">Mock Test Progress</h2>
              <button
                type="button"
                onClick={() => onOpenMockTests()}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Take a Mock Test
              </button>
            </div>
            <ProgressTrendChart attempts={attempts} />

            {attempts.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {attempts.slice(0, 4).map((att) => (
                  <div key={att.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {att.topicTitle}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {att.examName} · {att.level}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums">
                      {att.score}/{att.questionCount} ({att.accuracy}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
