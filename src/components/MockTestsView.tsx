import { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Target,
  TrendingUp,
} from 'lucide-react';
import type {
  ExamPreparation,
  MockDifficulty,
  MockMode,
  MockQuestion,
  MockTestAttempt,
  ProficiencyLevel,
} from '../types';
import { saveMockAttempt, makeSafeId } from '../lib/firestoreService';
import { postAiJson } from '../lib/apiClient';

interface MockTestsViewProps {
  uid: string;
  savedExams: ExamPreparation[];
  attempts: MockTestAttempt[];
  preselectedTarget?: {
    examId: string;
    examName: string;
    subjectName: string;
    topicTitle: string;
    mode?: MockMode;
    weakTopics?: string[];
  } | null;
  onAttemptSaved: (attempt: MockTestAttempt) => void;
  onGoToExamPrep: () => void;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeLevel(accuracy: number): ProficiencyLevel {
  if (accuracy >= 75) return 'Advanced';
  if (accuracy >= 45) return 'Intermediate';
  return 'Beginner';
}

export function ProgressTrendChart({ attempts }: { attempts: MockTestAttempt[] }) {
  const ordered = [...attempts].slice(0, 12).reverse();
  if (ordered.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
        Complete your first mock test to see your accuracy trend over time.
      </div>
    );
  }

  const width = 560;
  const height = 170;
  const padX = 36;
  const padY = 22;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = ordered.map((a, idx) => {
    const x = ordered.length === 1 ? padX + innerW / 2 : padX + (idx / (ordered.length - 1)) * innerW;
    const y = padY + innerH - (Math.min(100, Math.max(0, a.accuracy)) / 100) * innerH;
    return { x, y, attempt: a };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 min-w-[340px]"
        role="img"
        aria-label="Mock test accuracy over time chart"
      >
        {[0, 25, 50, 75, 100].map((val) => {
          const y = padY + innerH - (val / 100) * innerH;
          return (
            <g key={val}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={6}
                y={y + 4}
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
              >
                {val}%
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#4F46E5"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {points.map((p, idx) => (
          <g key={p.attempt.id || idx}>
            <circle cx={p.x} cy={p.y} r="5" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="2" />
            <text
              x={p.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
            >
              #{idx + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function MockTestsView({
  uid,
  savedExams,
  attempts,
  preselectedTarget,
  onAttemptSaved,
  onGoToExamPrep,
}: MockTestsViewProps) {
  const [selectedExamId, setSelectedExamId] = useState<string>(
    preselectedTarget?.examId || savedExams[0]?.id || ''
  );
  const [mode, setMode] = useState<MockMode>(preselectedTarget?.mode || 'topic');
  const [selectedSubject, setSelectedSubject] = useState<string>(
    preselectedTarget?.subjectName || ''
  );
  const [selectedTopic, setSelectedTopic] = useState<string>(
    preselectedTarget?.topicTitle || ''
  );
  const [difficulty, setDifficulty] = useState<MockDifficulty>('Moderate');
  const [questionCount, setQuestionCount] = useState<10 | 20 | 30>(10);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active test state
  const [phase, setPhase] = useState<'setup' | 'running' | 'review'>('setup');
  const [questions, setQuestions] = useState<MockQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(600);
  const [savingResult, setSavingResult] = useState(false);
  const [latestResult, setLatestResult] = useState<MockTestAttempt | null>(null);

  const timerRef = useRef<number | null>(null);

  const selectedExam = savedExams.find((e) => e.id === selectedExamId) || savedExams[0] || null;
  const subjects = selectedExam?.syllabus || [];
  const activeSubjectObj =
    subjects.find((s) => s.name === selectedSubject) || subjects[0] || null;
  const topics = activeSubjectObj?.topics || [];

  useEffect(() => {
    if (preselectedTarget) {
      setSelectedExamId(preselectedTarget.examId);
      setSelectedSubject(preselectedTarget.subjectName);
      setSelectedTopic(preselectedTarget.topicTitle);
      setMode(preselectedTarget.mode || 'topic');
      setPhase('setup');
    }
  }, [preselectedTarget]);

  useEffect(() => {
    if (selectedExam && (!selectedSubject || !subjects.some((s) => s.name === selectedSubject))) {
      const firstSub = subjects[0]?.name || '';
      setSelectedSubject(firstSub);
      setSelectedTopic(subjects[0]?.topics[0]?.title || '');
    }
  }, [selectedExamId, selectedExam, selectedSubject, subjects]);

  useEffect(() => {
    if (activeSubjectObj && (!selectedTopic || !activeSubjectObj.topics.some((t) => t.title === selectedTopic))) {
      setSelectedTopic(activeSubjectObj.topics[0]?.title || '');
    }
  }, [selectedSubject, activeSubjectObj, selectedTopic]);

  useEffect(() => {
    if (phase !== 'running') {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }

    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          void handleSubmitTest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const startMockTest = async (overrideMode?: MockMode, overrideWeakTopics?: string[]) => {
    if (!selectedExam) {
      setError('Please load an exam in Exam Prep first so topics are available.');
      return;
    }

    const useMode = overrideMode || mode;
    const allTopics = selectedExam.syllabus.flatMap((s) => s.topics.map((t) => t.title));
    const topicName =
      useMode === 'full'
        ? `Full-Length Mixed Mock (${selectedExam.examName})`
        : useMode === 'weak-retake'
          ? `Weak Topics Practice: ${(overrideWeakTopics || ['Mixed']).slice(0, 3).join(', ')}`
          : selectedTopic || activeSubjectObj?.topics[0]?.title || 'Core Topic';

    const subjectName =
      useMode === 'full'
        ? 'All Subjects'
        : useMode === 'weak-retake'
          ? 'Targeted Weak Areas'
          : activeSubjectObj?.name || 'General';

    setError(null);
    setGenerating(true);
    try {
      const data = await postAiJson<{ questions: MockQuestion[] }>(
        '/api/ai/generate-mock-test',
        {
          examName: selectedExam.examName,
          subjectName,
          topicTitle: topicName,
          difficulty,
          questionCount,
          mode: useMode,
          weakTopics: overrideWeakTopics,
          allTopics,
        }
      );

      const qs: MockQuestion[] = data.questions || [];
      if (qs.length === 0) {
        throw new Error('No questions were returned. Please retry.');
      }

      const duration = qs.length * 60; // 1 min per question
      setMode(useMode);
      setQuestions(qs);
      setCurrentIndex(0);
      setTotalDurationSeconds(duration);
      setSecondsLeft(duration);
      setLatestResult(null);
      setPhase('running');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start mock test.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (optIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === currentIndex ? { ...q, selectedIndex: optIdx } : q))
    );
  };

  const handleToggleMarkReview = () => {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === currentIndex ? { ...q, markedForReview: !q.markedForReview } : q
      )
    );
  };

  const handleSkipQuestion = () => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === currentIndex ? { ...q, selectedIndex: null } : q))
    );
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((i) => i + 1);
    }
  };

  const handleSubmitTest = async () => {
    if (phase !== 'running' || !selectedExam) return;
    if (timerRef.current) window.clearInterval(timerRef.current);

    setSavingResult(true);
    const timeTaken = Math.max(1, totalDurationSeconds - secondsLeft);
    let score = 0;
    const topicPerf: Record<string, { right: number; total: number }> = {};

    questions.forEach((q) => {
      const tag = q.topicTag || selectedTopic || 'General';
      if (!topicPerf[tag]) topicPerf[tag] = { right: 0, total: 0 };
      topicPerf[tag].total += 1;
      if (q.selectedIndex === q.correctIndex) {
        score += 1;
        topicPerf[tag].right += 1;
      }
    });

    const totalQ = questions.length;
    const accuracy = Math.round((score / totalQ) * 100);
    const level = computeLevel(accuracy);

    const strongTopics: string[] = [];
    const weakTopics: string[] = [];
    Object.entries(topicPerf).forEach(([tag, stats]) => {
      const ratio = stats.right / stats.total;
      if (ratio >= 0.7) strongTopics.push(tag);
      else weakTopics.push(tag);
    });

    const whatToStudyNext =
      weakTopics.length > 0
        ? `Revise study notes for ${weakTopics.slice(0, 3).join(', ')} and retake a targeted mock on those weak topics.`
        : `Strong performance! Try increasing difficulty to Hard or take a Full-Length mixed mock test for ${selectedExam.examName}.`;

    const attemptId = makeSafeId(`att_${selectedExam.id}_${Date.now()}`, 120);
    try {
      const saved = await saveMockAttempt(uid, {
        id: attemptId,
        examId: selectedExam.id,
        examName: selectedExam.examName,
        subjectName: mode === 'full' ? 'All Subjects' : activeSubjectObj?.name || 'General',
        topicTitle:
          mode === 'full'
            ? 'Full-Length Mixed Mock'
            : selectedTopic || questions[0]?.topicTag || 'Topic Mock',
        mode,
        difficulty,
        questionCount: totalQ,
        score,
        accuracy,
        timeTakenSeconds: timeTaken,
        level,
        strongTopics,
        weakTopics,
        whatToStudyNext,
        questions,
      });

      setLatestResult(saved);
      onAttemptSaved(saved);
      setPhase('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your attempt.');
      setPhase('review');
    } finally {
      setSavingResult(false);
    }
  };

  if (savedExams.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <Target className="w-10 h-10 text-indigo-600 mx-auto" />
        <h2 className="font-display text-xl font-bold">Load an Exam First</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Open Exam Prep to choose or search an exam (like UPSC CSE, SSC CGL, GATE, or IBPS PO).
          Its subjects and topics will automatically appear here for unlimited topic-wise and full-length mock tests.
        </p>
        <button
          type="button"
          onClick={onGoToExamPrep}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
        >
          Open Exam Prep
        </button>
      </div>
    );
  }

  // RUNNING TEST VIEW
  if (phase === 'running' && questions[currentIndex]) {
    const q = questions[currentIndex];
    const answeredCount = questions.filter((item) => item.selectedIndex !== null && item.selectedIndex !== undefined).length;
    const reviewCount = questions.filter((item) => item.markedForReview).length;

    return (
      <div className="space-y-6">
        {/* Top Timer Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedExam?.examName} · {difficulty} · {questions.length} Questions
            </p>
            <h2 className="font-display font-bold text-base">
              Question {currentIndex + 1} of {questions.length}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-sm font-semibold tabular-nums">
              <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span className={secondsLeft < 60 ? 'text-red-600 dark:text-red-400' : ''}>
                {formatTimer(secondsLeft)}
              </span>
            </div>
            <button
              type="button"
              disabled={savingResult}
              onClick={() => void handleSubmitTest()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              {savingResult ? 'Submitting...' : 'Submit Test'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Question Body */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Topic: {q.topicTag}</span>
              {q.markedForReview && (
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  Marked for Review
                </span>
              )}
            </div>

            <p className="text-base sm:text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
              {q.question}
            </p>

            <div className="space-y-2.5">
              {q.options.map((opt, idx) => {
                const selected = q.selectedIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectOption(idx)}
                    className={`w-full p-4 rounded-xl border text-left text-sm flex items-start gap-3 transition-colors cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="pt-0.5">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={handleToggleMarkReview}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    q.markedForReview
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  {q.markedForReview ? 'Unmark Review' : 'Mark for Review'}
                </button>
                <button
                  type="button"
                  onClick={handleSkipQuestion}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  currentIndex < questions.length - 1
                    ? setCurrentIndex((i) => i + 1)
                    : void handleSubmitTest()
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <span>{currentIndex < questions.length - 1 ? 'Save & Next' : 'Finish & Submit'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Question Navigator */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="font-display font-bold text-sm">Question Navigator</h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((item, idx) => {
                const isCurr = idx === currentIndex;
                const isAns = item.selectedIndex !== null && item.selectedIndex !== undefined;
                let cls =
                  'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-transparent';
                if (item.markedForReview) {
                  cls =
                    'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-400';
                } else if (isAns) {
                  cls =
                    'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-400';
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-9 rounded-lg border font-mono text-xs font-semibold tabular-nums cursor-pointer ${cls} ${
                      isCurr ? 'ring-2 ring-indigo-600' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p>Answered: {answeredCount} / {questions.length}</p>
              <p>Marked for review: {reviewCount}</p>
              <p>Unanswered / skipped: {questions.length - answeredCount}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // POST-SUBMIT REVIEW VIEW
  if (phase === 'review' && latestResult) {
    return (
      <div className="space-y-8">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
            <div>
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Mock Test Results · {latestResult.examName} · {latestResult.difficulty}
              </p>
              <h1 className="font-display text-2xl font-bold mt-1">{latestResult.topicTitle}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {latestResult.weakTopics.length > 0 && (
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void startMockTest('weak-retake', latestResult.weakTopics)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake Weak Topics</span>
                </button>
              )}
              <button
                type="button"
                disabled={generating}
                onClick={() => void startMockTest(latestResult.mode)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Take New Test (Fresh Questions)</span>
              </button>
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Back to Test Setup
              </button>
            </div>
          </div>

          {/* 4-metric KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Score</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {latestResult.score}/{latestResult.questionCount}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
              <p className="font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
                {latestResult.accuracy}%
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Time Taken</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatTimer(latestResult.timeTakenSeconds)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Performance Level</p>
              <p className="font-display text-xl font-bold mt-1">{latestResult.level}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                Strong Topics
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {latestResult.strongTopics.length > 0
                  ? latestResult.strongTopics.join(', ')
                  : 'Keep practicing to build strong topic mastery.'}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1.5">
                Weak Topics
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {latestResult.weakTopics.length > 0
                  ? latestResult.weakTopics.join(', ')
                  : 'No weak topics flagged in this attempt!'}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 mb-1.5">
                What to Study Next
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {latestResult.whatToStudyNext}
              </p>
            </div>
          </div>
        </div>

        {/* Detailed Question Explanations */}
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold">Answer Key &amp; Step-by-Step Explanations</h2>
          {latestResult.questions.map((q, idx) => {
            const isRight = q.selectedIndex === q.correctIndex;
            const skipped = q.selectedIndex === null || q.selectedIndex === undefined;
            return (
              <div
                key={q.id || idx}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Q{idx + 1} · {q.topicTag}
                  </span>
                  <span
                    className={`font-semibold ${
                      isRight
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : skipped
                          ? 'text-slate-500'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {isRight ? 'Correct' : skipped ? 'Skipped' : 'Incorrect'}
                  </span>
                </div>
                <p className="text-sm font-medium">{q.question}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((opt, optIdx) => {
                    const correct = optIdx === q.correctIndex;
                    const userPicked = optIdx === q.selectedIndex;
                    let cls = 'border-slate-200 dark:border-slate-800';
                    if (correct) {
                      cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 font-medium';
                    } else if (userPicked) {
                      cls = 'border-red-500 bg-red-50 dark:bg-red-950/30';
                    }
                    return (
                      <div key={optIdx} className={`p-2.5 rounded-lg border ${cls}`}>
                        <span className="font-mono mr-1.5">{String.fromCharCode(65 + optIdx)}.</span>
                        {opt}
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-lg">
                  <strong>Explanation:</strong> {q.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // SETUP & HISTORY VIEW
  const recentWeak = Array.from(new Set(attempts.flatMap((a) => a.weakTopics))).slice(0, 6);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-1">
          Unlimited Practice · Timed Simulator · Performance Analytics
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          Mock Tests &amp; Progress
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Choose an exam, subject, and topic (or take a full-length mixed mock). Every test
          generates a fresh set of questions and saves your score to track progress over time.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Mock Test Builder */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              1. Select Exam
            </label>
            <select
              value={selectedExam?.id || ''}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm cursor-pointer"
            >
              {savedExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.examName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              2. Test Mode
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('topic')}
                className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                  mode === 'topic'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Topic-Wise Mock
              </button>
              <button
                type="button"
                onClick={() => setMode('full')}
                className={`py-2 rounded-md text-xs font-semibold cursor-pointer ${
                  mode === 'full'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Full-Length Mixed
              </button>
            </div>
          </div>

          {mode !== 'full' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  3. Select Subject
                </label>
                <select
                  value={activeSubjectObj?.name || ''}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm cursor-pointer"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.name}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  4. Select Specific Topic
                </label>
                <select
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm cursor-pointer"
                >
                  {topics.map((top) => (
                    <option key={top.id} value={top.title}>
                      {top.title}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Difficulty
              </label>
              <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(['Easy', 'Moderate', 'Hard'] as MockDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`flex-1 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      difficulty === d
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Questions
              </label>
              <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {([10, 20, 30] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setQuestionCount(cnt)}
                    className={`flex-1 py-1.5 rounded-md text-xs font-mono font-medium cursor-pointer ${
                      questionCount === cnt
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                onClick={() => void startMockTest()}
                className="font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={generating}
            onClick={() => void startMockTest()}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating {questionCount} fresh questions...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Start Timed Mock Test</span>
              </>
            )}
          </button>

          {recentWeak.length > 0 && (
            <button
              type="button"
              disabled={generating}
              onClick={() => void startMockTest('weak-retake', recentWeak)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retake Weak Topics ({recentWeak.slice(0, 2).join(', ')})</span>
            </button>
          )}
        </div>

        {/* Analytics Chart & Past Attempts */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display font-bold text-base">Accuracy Progress Over Time</h2>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {attempts.length} saved attempt{attempts.length === 1 ? '' : 's'}
              </span>
            </div>
            <ProgressTrendChart attempts={attempts} />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-base">Recent Attempt History</h2>
            {attempts.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No attempts recorded yet. Start a topic-wise or full-length mock on the left!
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {attempts.slice(0, 8).map((att) => (
                  <div
                    key={att.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {att.topicTitle}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {att.examName} · {att.difficulty} · {att.level}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {att.score}/{att.questionCount} ({att.accuracy}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setLatestResult(att);
                          setPhase('review');
                        }}
                        className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
