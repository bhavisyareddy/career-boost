import { ArrowDown, ArrowRight, BookOpen, Compass, GitBranch, Clock, ExternalLink } from 'lucide-react';
import type { CareerRoadmap } from '../types';

interface RouteMapViewProps {
  roadmaps: CareerRoadmap[];
  activeRoadmap: CareerRoadmap | null;
  onSelectRoadmap: (roadmapId: string) => void;
  onOpenExamPrep: (examName: string, careerTitle: string) => void;
  onGoToGoalFinder: () => void;
}

function hasExamLink(examNeeded: string): boolean {
  const lower = examNeeded.toLowerCase();
  return (
    Boolean(examNeeded.trim()) &&
    !lower.startsWith('none') &&
    !lower.includes('no exam') &&
    !lower.includes('portfolio')
  );
}

export function RouteMapView({
  roadmaps,
  activeRoadmap,
  onSelectRoadmap,
  onOpenExamPrep,
  onGoToGoalFinder,
}: RouteMapViewProps) {
  if (!activeRoadmap) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
          <Compass className="w-6 h-6" />
        </div>
        <h2 className="font-display text-xl font-bold">No Career Route Map Yet</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Use Find My Goal to choose a career or enter your dream role. We will map every step
          from your current stage along with Plan B and Plan C backup options.
        </p>
        <button
          type="button"
          onClick={onGoToGoalFinder}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
        >
          <span>Find My Goal</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header & Saved Roadmap Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Career Route Map · {activeRoadmap.category} · {activeRoadmap.educationLevel}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {activeRoadmap.careerTitle}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {activeRoadmap.reason}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {roadmaps.length > 1 && (
            <select
              aria-label="Switch saved career roadmap"
              value={activeRoadmap.id}
              onChange={(e) => onSelectRoadmap(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {roadmaps.map((rm) => (
                <option key={rm.id} value={rm.id}>
                  {rm.careerTitle}
                </option>
              ))}
            </select>
          )}
          {activeRoadmap.targetExam && (
            <button
              type="button"
              onClick={() => onOpenExamPrep(activeRoadmap.targetExam, activeRoadmap.careerTitle)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Prepare: {activeRoadmap.targetExam}</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary Route Map (Main Path) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Primary Career Route (Plan A)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any exam milestone to open its official deadlines, complete syllabus, study notes, and mock tests.
            </p>
          </div>
        </div>

        <div className="relative space-y-4">
          {activeRoadmap.steps.map((step, index) => {
            const clickableExam = hasExamLink(step.examNeeded);
            const isLast = index === activeRoadmap.steps.length - 1;
            return (
              <div key={`${step.stepNumber}-${step.title}`} className="relative">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors">
                  <div className="flex items-start gap-4">
                    <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white font-mono text-sm font-semibold flex items-center justify-center shrink-0 tabular-nums">
                      {String(step.stepNumber).padStart(2, '0')}
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span className="font-medium text-indigo-600 dark:text-indigo-400">
                          {step.milestoneType}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {step.duration}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Exam: {step.examNeeded}</span>
                      </div>
                      <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                        {step.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {step.description}
                      </p>
                    </div>
                  </div>

                  {clickableExam && (
                    <button
                      type="button"
                      onClick={() => onOpenExamPrep(step.examNeeded, activeRoadmap.careerTitle)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold whitespace-nowrap shrink-0 self-start md:self-center cursor-pointer transition-colors"
                    >
                      <span>Open Exam Prep</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {!isLast && (
                  <div className="flex justify-start pl-7 py-1 text-slate-400 dark:text-slate-600">
                    <ArrowDown className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Color-Coded Backup Paths: Plan B & Plan C */}
      <section className="space-y-4 pt-4">
        <div className="flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Backup Routes (Plan B &amp; Plan C)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Color-coded safety nets if you miss a cutoff, want a parallel exam, or pivot later.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {activeRoadmap.backupPaths.map((backup) => {
            const isAmber = backup.colorTheme === 'amber' || backup.label === 'Plan B';
            const cardColors = isAmber
              ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800/70'
              : 'bg-teal-50/70 dark:bg-teal-950/20 border-teal-300 dark:border-teal-800/70';
            const labelColor = isAmber
              ? 'text-amber-800 dark:text-amber-300'
              : 'text-teal-800 dark:text-teal-300';
            const stepDotColor = isAmber
              ? 'bg-amber-600 text-white'
              : 'bg-teal-600 text-white';

            return (
              <div
                key={backup.label}
                className={`rounded-xl border p-6 space-y-5 ${cardColors}`}
              >
                <div className="space-y-1">
                  <p className={`text-xs font-bold uppercase tracking-wide ${labelColor}`}>
                    {backup.label} · Backup Path
                  </p>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    {backup.title}
                  </h3>
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    When to switch: {backup.triggerCondition}
                  </p>
                </div>

                <div className="space-y-3">
                  {backup.steps.map((bStep, sIdx) => {
                    const clickable = hasExamLink(bStep.examNeeded);
                    return (
                      <div
                        key={`${backup.label}-${sIdx}`}
                        className="bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-lg p-4 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 ${stepDotColor}`}
                            >
                              {sIdx + 1}
                            </span>
                            <h4 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                              {bStep.title}
                            </h4>
                          </div>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {bStep.duration}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 pl-8">
                          {bStep.description}
                        </p>
                        <div className="pl-8 pt-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Exam: <strong className="text-slate-700 dark:text-slate-200">{bStep.examNeeded}</strong>
                          </span>
                          {clickable && (
                            <button
                              type="button"
                              onClick={() => onOpenExamPrep(bStep.examNeeded, backup.title)}
                              className={`text-xs font-semibold underline cursor-pointer ${labelColor}`}
                            >
                              Prep {bStep.examNeeded}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
