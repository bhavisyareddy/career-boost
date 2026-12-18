import { useState, useEffect } from 'react';
import {
  Briefcase,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Sparkles,
  Trash2,
  ChevronDown,
  ChevronUp,
  Send,
  AlertCircle,
} from 'lucide-react';
import type {
  InterviewDifficulty,
  InterviewSession,
  InterviewTrack,
} from '../types';
import {
  deleteInterviewSession,
  fetchInterviewSessions,
  saveInterviewSession,
} from '../lib/firestoreService';
import { formatUiError, postAiJson } from '../lib/apiClient';

interface InterviewPrepViewProps {
  uid: string;
}

const TECHNICAL_TOPICS = [
  'Programming Fundamentals',
  'Java',
  'Python',
  'C',
  'DBMS',
  'Operating Systems',
  'Computer Networks',
];

const HR_TOPICS = [
  'HR Behavioral & Motivation',
  'Strengths, Weaknesses & Teamwork',
  'Career Goals & Problem Solving',
];

export function InterviewPrepView({ uid }: InterviewPrepViewProps) {
  const [track, setTrack] = useState<InterviewTrack>('Technical');
  const [topic, setTopic] = useState<string>(TECHNICAL_TOPICS[0]);
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>('Beginner');

  const [currentQuestion, setCurrentQuestion] = useState<string | null>(null);
  const [hint, setHint] = useState<string>('');
  const [keyPoints, setKeyPoints] = useState<string[]>([]);
  const [showHint, setShowHint] = useState(false);

  const [studentAnswer, setStudentAnswer] = useState('');
  const [latestEvaluation, setLatestEvaluation] = useState<InterviewSession | null>(null);

  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingHistory(true);
      try {
        const list = await fetchInterviewSessions(uid);
        if (active) setSessions(list);
      } catch (err) {
        if (active) setError(formatUiError(err, 'Could not load interview practice history.'));
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  const handleTrackChange = (nextTrack: InterviewTrack) => {
    setTrack(nextTrack);
    setTopic(nextTrack === 'Technical' ? TECHNICAL_TOPICS[0] : HR_TOPICS[0]);
    setCurrentQuestion(null);
    setLatestEvaluation(null);
    setStudentAnswer('');
    setShowHint(false);
  };

  const handleGenerateQuestion = async () => {
    setError(null);
    setGenerating(true);
    setLatestEvaluation(null);
    setStudentAnswer('');
    setShowHint(false);
    try {
      const previousQuestions = sessions.slice(0, 6).map((s) => s.question);
      const res = await postAiJson<{
        question: string;
        hint: string;
        keyPointsToCover: string[];
      }>('/api/ai/interview-prep', {
        mode: 'generate',
        track,
        topic,
        difficulty,
        previousQuestions,
      });
      setCurrentQuestion(res.question);
      setHint(res.hint || '');
      setKeyPoints(res.keyPointsToCover || []);
    } catch (err) {
      setError(formatUiError(err, 'Could not generate an interview question. Please retry.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || !studentAnswer.trim()) return;
    setError(null);
    setEvaluating(true);
    try {
      const evalRes = await postAiJson<{
        score: number;
        feedback: string;
        conceptExplanation: string;
        modelAnswer: string;
        strengths: string[];
        improvements: string[];
      }>('/api/ai/interview-prep', {
        mode: 'evaluate',
        track,
        topic,
        difficulty,
        question: currentQuestion,
        studentAnswer: studentAnswer.trim(),
      });

      const saved = await saveInterviewSession(uid, {
        id: `int_${Date.now()}`,
        track,
        topic,
        difficulty,
        question: currentQuestion,
        studentAnswer: studentAnswer.trim(),
        feedback: evalRes.feedback,
        modelAnswer: evalRes.modelAnswer,
        conceptExplanation: evalRes.conceptExplanation,
        strengths: evalRes.strengths || [],
        improvements: evalRes.improvements || [],
        score: evalRes.score,
      });

      setLatestEvaluation(saved);
      setSessions((prev) => [saved, ...prev]);
    } catch (err) {
      setError(formatUiError(err, 'Could not evaluate your answer. Please retry.'));
    } finally {
      setEvaluating(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setError(null);
    try {
      await deleteInterviewSession(uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setError(formatUiError(err, 'Could not delete interview session.'));
    }
  };

  const avgScore =
    sessions.length > 0
      ? (sessions.reduce((sum, s) => sum + (s.score || 0), 0) / sessions.length).toFixed(1)
      : '—';

  const topicChoices = track === 'Technical' ? TECHNICAL_TOPICS : HR_TOPICS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Technical &amp; HR Interview Practice
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            AI Interview Preparation
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Practice Programming Fundamentals, Java, Python, C, DBMS, Operating Systems, Computer Networks, and HR interviews with instant feedback.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs shrink-0">
          <div className="px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block">Practiced</span>
            <span className="font-mono font-bold text-sm tabular-nums">{sessions.length}</span>
          </div>
          <div className="px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block">Avg Score</span>
            <span className="font-mono font-bold text-sm tabular-nums text-indigo-600 dark:text-indigo-400">
              {avgScore}{avgScore !== '—' ? '/10' : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Assessment Disclaimer */}
      <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>
          <strong>Practice Disclaimer:</strong> AI interview scores, feedback, and model answers are educational
          learning aids and are <strong>not equivalent to professional technical or HR hiring assessments</strong>.
        </span>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Setup Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Interview Track
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['Technical', 'HR'] as InterviewTrack[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTrackChange(t)}
                className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  track === t
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Subject / Topic
          </label>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            {topicChoices.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Difficulty
          </label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as InterviewDifficulty)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerateQuestion()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {currentQuestion ? 'Next Question' : 'Start Practice Question'}
        </button>
      </div>

      {/* Active Question & Answer Workspace */}
      {currentQuestion && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {track} · {topic} · {difficulty}
            </span>
            {hint && (
              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 cursor-pointer"
              >
                {showHint ? 'Hide Hint' : 'Show Thinking Hint'}
              </button>
            )}
          </div>

          <p className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
            {currentQuestion}
          </p>

          {showHint && (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              <p className="font-semibold text-slate-800 dark:text-slate-200">Hint: {hint}</p>
              {keyPoints.length > 0 && (
                <p className="text-slate-600 dark:text-slate-400">
                  Key concepts to address: {keyPoints.join(' · ')}
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmitAnswer} className="space-y-3">
            <textarea
              rows={5}
              value={studentAnswer}
              onChange={(e) => setStudentAnswer(e.target.value)}
              placeholder="Write your clear explanation, code snippet, or STAR behavioral answer here..."
              maxLength={7500}
              disabled={evaluating}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={evaluating || studentAnswer.trim().length < 5}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {evaluating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {evaluating ? 'Evaluating Answer...' : 'Submit for AI Feedback'}
              </button>
            </div>
          </form>

          {latestEvaluation && (
            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="font-display font-bold text-base">AI Feedback &amp; Model Answer</h3>
                </div>
                <span className="font-mono font-bold text-lg text-indigo-600 dark:text-indigo-400">
                  {latestEvaluation.score}/10
                </span>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {latestEvaluation.feedback}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-1.5">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">What Worked Well</p>
                  <ul className="list-disc pl-4 space-y-1 text-emerald-800 dark:text-emerald-300">
                    {latestEvaluation.strengths.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 space-y-1.5">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Areas to Strengthen</p>
                  <ul className="list-disc pl-4 space-y-1 text-amber-800 dark:text-amber-300">
                    {latestEvaluation.improvements.map((imp, idx) => (
                      <li key={idx}>{imp}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {latestEvaluation.conceptExplanation && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Core Concept Review</p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {latestEvaluation.conceptExplanation}
                  </p>
                </div>
              )}

              {latestEvaluation.modelAnswer && (
                <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 text-xs space-y-1">
                  <p className="font-semibold text-indigo-900 dark:text-indigo-200">Suggested Model Answer</p>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                    {latestEvaluation.modelAnswer}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Practice History */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="font-display font-bold text-base">Saved Practice History</h2>
        </div>

        {loadingHistory ? (
          <div className="py-8 text-center">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600 mx-auto" />
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
            Complete your first Technical or HR question above to track scores and feedback over time.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.map((sess) => {
              const expanded = expandedSessionId === sess.id;
              return (
                <div key={sess.id} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedSessionId(expanded ? null : sess.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                        {sess.track} · {sess.topic} · {sess.difficulty}
                      </p>
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {sess.question}
                      </p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800">
                        {sess.score}/10
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedSessionId(expanded ? null : sess.id)}
                        aria-label="Toggle session details"
                        className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(sess.id)}
                        aria-label="Delete session"
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2">
                      <p>
                        <strong>Your Answer:</strong> {sess.studentAnswer}
                      </p>
                      <p>
                        <strong>Feedback:</strong> {sess.feedback}
                      </p>
                      {sess.modelAnswer && (
                        <p>
                          <strong>Model Answer:</strong> {sess.modelAnswer}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
