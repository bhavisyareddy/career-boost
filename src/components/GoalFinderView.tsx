import { useState } from 'react';
import { ArrowRight, Compass, Loader2, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { CareerRoadmap, CareerSuggestion, EducationLevel } from '../types';
import { postAiJson } from '../lib/apiClient';

interface GoalFinderViewProps {
  defaultEducationLevel: string;
  onRoadmapCreated: (roadmap: Omit<CareerRoadmap, 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

const EDUCATION_LEVELS: EducationLevel[] = [
  'Class 10',
  'Class 11–12',
  'Undergraduate',
  'Graduate',
  'Working Professional',
];

const QUICK_GOALS = [
  'UPSC Civil Services (IAS / IPS)',
  'GATE Computer Science & M.Tech / PSU',
  'SSC CGL Government Officer',
  'IBPS PO / SBI PO Banking',
  'NDA Defence Officer',
  'Software Engineer (Product Companies)',
];

export function GoalFinderView({
  defaultEducationLevel,
  onRoadmapCreated,
}: GoalFinderViewProps) {
  const [mode, setMode] = useState<'guided' | 'direct'>('guided');
  const [educationLevel, setEducationLevel] = useState<string>(defaultEducationLevel || 'Class 11–12');
  const [interests, setInterests] = useState('');
  const [favoriteSubjects, setFavoriteSubjects] = useState('');
  const [strengths, setStrengths] = useState('');
  const [customGoal, setCustomGoal] = useState('');

  const [suggestions, setSuggestions] = useState<CareerSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [buildingRoadmapFor, setBuildingRoadmapFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleFindCareers = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (mode === 'direct' && !customGoal.trim()) {
      setError('Please enter your target career or exam goal.');
      return;
    }

    setLoadingSuggestions(true);
    try {
      const data = await postAiJson<{ suggestions: CareerSuggestion[] }>(
        '/api/ai/suggest-careers',
        {
          educationLevel,
          interests: interests.trim(),
          favoriteSubjects: favoriteSubjects.trim(),
          strengths: strengths.trim(),
          customGoal: mode === 'direct' ? customGoal.trim() : undefined,
        }
      );
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please retry.');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleSelectCareer = async (suggestion: CareerSuggestion) => {
    setError(null);
    setBuildingRoadmapFor(suggestion.careerTitle);
    try {
      const data = await postAiJson<{
        steps: CareerRoadmap['steps'];
        backupPaths: CareerRoadmap['backupPaths'];
      }>('/api/ai/generate-roadmap', {
        careerTitle: suggestion.careerTitle,
        category: suggestion.category,
        educationLevel,
        targetExam: suggestion.targetExam,
      });

      const idSlug = `${suggestion.careerTitle}_${Date.now()}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 80);

      await onRoadmapCreated({
        id: idSlug,
        careerTitle: suggestion.careerTitle,
        category: suggestion.category,
        reason: suggestion.reason,
        educationLevel,
        targetExam: suggestion.targetExam,
        steps: data.steps || [],
        backupPaths: data.backupPaths || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save career route map.');
    } finally {
      setBuildingRoadmapFor(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-1">
            Step 1 · Career Discovery
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Find your career goal
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Answer a few simple questions or type a career you already have in mind. We will suggest
            four tailored options spanning government exams, entrance tests, and private-sector paths.
          </p>
        </div>

        {/* Segmented Mode Selector */}
        <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 self-start">
          <button
            type="button"
            onClick={() => setMode('guided')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              mode === 'guided'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Help Me Decide
          </button>
          <button
            type="button"
            onClick={() => setMode('direct')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              mode === 'direct'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            I Already Have a Goal
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form Card */}
        <form
          onSubmit={handleFindCareers}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div>
            <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-2">
              Current education level
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {EDUCATION_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setEducationLevel(lvl)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer ${
                    educationLevel === lvl
                      ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          {mode === 'direct' ? (
            <div className="space-y-3">
              <label
                htmlFor="direct-goal-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Your target career or exam
              </label>
              <input
                id="direct-goal-input"
                type="text"
                value={customGoal}
                onChange={(e) => setCustomGoal(e.target.value)}
                placeholder="e.g., IAS Officer (UPSC CSE), GATE CS, Banking PO, Data Scientist"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Popular starting goals:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_GOALS.map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setCustomGoal(goal)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {goal}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="interests-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  What topics or activities interest you?
                </label>
                <input
                  id="interests-input"
                  type="text"
                  value={interests}
                  onChange={(e) => setInterests(e.target.value)}
                  placeholder="e.g., Public administration, technology, economics, teaching, defence"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="subjects-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Favorite school or college subjects
                </label>
                <input
                  id="subjects-input"
                  type="text"
                  value={favoriteSubjects}
                  onChange={(e) => setFavoriteSubjects(e.target.value)}
                  placeholder="e.g., Mathematics, History, Polity, Computer Science, Biology"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="strengths-input"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Your key strengths
                </label>
                <input
                  id="strengths-input"
                  type="text"
                  value={strengths}
                  onChange={(e) => setStrengths(e.target.value)}
                  placeholder="e.g., Logical reasoning, writing essays, memorizing facts, leadership"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </>
          )}

          {error && (
            <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => handleFindCareers()}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={loadingSuggestions || Boolean(buildingRoadmapFor)}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {loadingSuggestions ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Finding 4 tailored careers...</span>
              </>
            ) : (
              <>
                <span>Suggest 4 Career Options</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Results Panel */}
        <div className="lg:col-span-7">
          {loadingSuggestions ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-52 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse space-y-3"
                >
                  <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-5 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-16 w-full bg-slate-100 dark:bg-slate-800/60 rounded" />
                  <div className="h-9 w-full bg-slate-200 dark:bg-slate-800 rounded-lg" />
                </div>
              ))}
            </div>
          ) : suggestions.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col sm:flex-row items-center gap-6">
              <div className="w-32 h-32 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/career_compass_emblem_1797488048760.jpg"
                    alt="Navigation compass and branching career paths"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Compass className="w-10 h-10 text-indigo-600" />
                  </div>
                )}
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <h2 className="font-display font-semibold text-lg">
                  Ready to explore your options
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Submit your profile or type a dream career on the left. We will present four
                  concrete career paths—including government exams like UPSC, SSC, Banking, Defence,
                  and Railways alongside GATE/entrance tests and private-sector careers.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">
                  4 Career Recommendations
                </h2>
                <button
                  type="button"
                  onClick={() => handleFindCareers()}
                  disabled={loadingSuggestions}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Regenerate
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {suggestions.map((item) => {
                  const isBuilding = buildingRoadmapFor === item.careerTitle;
                  return (
                    <div
                      key={item.careerTitle}
                      className="flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-indigo-600 dark:text-indigo-400">
                            {item.sector}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.category}</span>
                        </div>
                        <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          {item.careerTitle}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.reason}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                          Key exam: <span className="font-medium text-slate-800 dark:text-slate-200">{item.targetExam}</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(buildingRoadmapFor)}
                        onClick={() => handleSelectCareer(item)}
                        className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {isBuilding ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Creating Route Map...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pick Career &amp; Build Route Map</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
