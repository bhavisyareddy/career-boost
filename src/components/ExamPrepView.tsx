import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {
  ExamPreparation,
  PreviousPaperSet,
  StudyNote,
  SyllabusSubject,
  SyllabusTopic,
} from '../types';
import {
  getExamPreparation,
  getPreviousPaperSet,
  getStudyNote,
  makeSafeId,
  saveExamPreparation,
  savePreviousPaperSet,
  saveStudyNote,
  updateCompletedTopics,
} from '../lib/firestoreService';
import { postAiJson, formatUiError } from '../lib/apiClient';

interface ExamPrepViewProps {
  uid: string;
  savedExams: ExamPreparation[];
  initialExamName: string;
  initialCareerTitle: string;
  onExamSaved: (exam: ExamPreparation) => void;
  onExamUpdated: (exam: ExamPreparation) => void;
  onLaunchTopicMock: (exam: ExamPreparation, subjectName: string, topicTitle: string) => void;
}

const POPULAR_EXAMS = [
  'UPSC Civil Services (CSE)',
  'SSC CGL',
  'IBPS PO',
  'GATE Computer Science',
  'RRB NTPC',
  'NDA',
  'JEE Main',
  'NEET UG',
];

const EXAM_ALIASES: Record<string, string> = {
  upsc: 'UPSC Civil Services (CSE)',
  'upsc cse': 'UPSC Civil Services (CSE)',
  'upsc cse (ias / ips)': 'UPSC Civil Services (CSE)',
  'upsc civil services': 'UPSC Civil Services (CSE)',
  'upsc civil services (cse)': 'UPSC Civil Services (CSE)',
  'upsc civil services (ias / ips)': 'UPSC Civil Services (CSE)',
  'civil services': 'UPSC Civil Services (CSE)',
  ssc: 'SSC CGL',
  'ssc cgl': 'SSC CGL',
  ibps: 'IBPS PO',
  'ibps po': 'IBPS PO',
  'sbi po': 'SBI PO',
  gate: 'GATE Computer Science',
  'gate cs': 'GATE Computer Science',
  'gate cse': 'GATE Computer Science',
  'gate computer science': 'GATE Computer Science',
  rrb: 'RRB NTPC',
  'rrb ntpc': 'RRB NTPC',
  nda: 'NDA',
  'upsc nda': 'NDA',
  jee: 'JEE Main',
  'jee main': 'JEE Main',
  'jee mains': 'JEE Main',
  neet: 'NEET UG',
  'neet ug': 'NEET UG',
};

function resolveCanonicalExamName(raw: string): string {
  const trimmed = raw.trim();
  const alias = EXAM_ALIASES[trimmed.toLowerCase()];
  return alias || trimmed;
}

function formatCountdown(isoDate: string): string {
  if (!isoDate) return 'Check official portal';
  const target = new Date(isoDate);
  if (Number.isNaN(target.getTime())) return 'Check official portal';
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'Window passed — check next cycle';
  if (diffDays === 0) return 'Today';
  return `${diffDays} day${diffDays === 1 ? '' : 's'} remaining`;
}

export function ExamPrepView({
  uid,
  savedExams,
  initialExamName,
  initialCareerTitle,
  onExamSaved,
  onExamUpdated,
  onLaunchTopicMock,
}: ExamPrepViewProps) {
  const [searchInput, setSearchInput] = useState(initialExamName || '');
  const [activeExam, setActiveExam] = useState<ExamPreparation | null>(null);
  const [loadingExam, setLoadingExam] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'syllabus' | 'details' | 'papers'>('syllabus');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [activeTopic, setActiveTopic] = useState<{ subject: SyllabusSubject; topic: SyllabusTopic } | null>(null);

  const [studyNote, setStudyNote] = useState<StudyNote | null>(null);
  const [loadingNote, setLoadingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const [paperYear, setPaperYear] = useState<string>('2025');
  const [paperSet, setPaperSet] = useState<PreviousPaperSet | null>(null);
  const [loadingPapers, setLoadingPapers] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [paperAnswers, setPaperAnswers] = useState<Record<number, number>>({});

  useEffect(() => {
    if (initialExamName) {
      setSearchInput(initialExamName);
      void loadExam(initialExamName, initialCareerTitle || initialExamName, false);
    } else if (savedExams.length > 0 && !activeExam) {
      setActiveExam(savedExams[0]);
      const firstSyllabus = Array.isArray(savedExams[0].syllabus) ? savedExams[0].syllabus : [];
      setSelectedSubjectId(firstSyllabus[0]?.id || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialExamName]);

  const selectSavedExam = (ex: ExamPreparation) => {
    setExamError(null);
    setNoteError(null);
    setPaperError(null);
    setSearchInput(ex.examName);
    setActiveExam(ex);
    const syllabusList = Array.isArray(ex.syllabus) ? ex.syllabus : [];
    setSelectedSubjectId(syllabusList[0]?.id || '');
    setActiveTopic(null);
    setStudyNote(null);
    setPaperSet(null);
  };

  const loadExam = async (examName: string, careerTitle: string, forceRefresh: boolean) => {
    const cleanName = resolveCanonicalExamName(examName);
    if (!cleanName) return;

    const examId = makeSafeId(cleanName, 90);
    setExamError(null);
    setLoadingExam(true);
    setActiveTopic(null);
    setStudyNote(null);
    setPaperSet(null);

    try {
      // Check Firestore cache first so syllabus & exam details are never generated twice!
      if (!forceRefresh) {
        const localMatch = savedExams.find(
          (e) =>
            e.id === examId ||
            e.examName.toLowerCase() === cleanName.toLowerCase() ||
            resolveCanonicalExamName(e.examName).toLowerCase() === cleanName.toLowerCase()
        );
        if (localMatch && Array.isArray(localMatch.syllabus) && localMatch.syllabus.length > 0) {
          setActiveExam(localMatch);
          setSelectedSubjectId(localMatch.syllabus[0]?.id || '');
          setLoadingExam(false);
          return;
        }
        try {
          const cached = await getExamPreparation(uid, examId);
          if (cached && Array.isArray(cached.syllabus) && cached.syllabus.length > 0) {
            setActiveExam(cached);
            setSelectedSubjectId(cached.syllabus[0]?.id || '');
            onExamSaved(cached);
            setLoadingExam(false);
            return;
          }
        } catch {
          // Proceed to fetch from AI API if cache lookup fails
        }
      }

      const data = await postAiJson<{
        examName: string;
        conductingBody: string;
        officialWebsite: string;
        deadlines: ExamPreparation['deadlines'];
        details: ExamPreparation['details'];
        syllabus: ExamPreparation['syllabus'];
        sources: ExamPreparation['sources'];
      }>('/api/ai/exam-details', {
        examName: cleanName,
        careerTitle: careerTitle?.trim() || cleanName,
      });

      const saved = await saveExamPreparation(uid, {
        id: examId,
        examName: data.examName || cleanName,
        conductingBody: data.conductingBody || 'Official Exam Body',
        officialWebsite: data.officialWebsite || 'https://www.india.gov.in',
        careerTitle: careerTitle?.trim() || cleanName,
        deadlines: data.deadlines,
        details: data.details,
        syllabus: Array.isArray(data.syllabus) ? data.syllabus : [],
        completedTopics: activeExam?.id === examId ? activeExam.completedTopics : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
      });

      setActiveExam(saved);
      setSelectedSubjectId(saved.syllabus[0]?.id || '');
      onExamSaved(saved);
    } catch (err) {
      setExamError(formatUiError(err, `Unable to load exam data for "${cleanName}".`));
    } finally {
      setLoadingExam(false);
    }
  };

  const handleOpenTopicNotes = async (subject: SyllabusSubject, topic: SyllabusTopic) => {
    if (!activeExam) return;
    setActiveTopic({ subject, topic });
    setNoteError(null);
    setStudyNote(null);
    setLoadingNote(true);

    const noteId = makeSafeId(`${activeExam.id}__${subject.id}__${topic.id}`, 120);
    try {
      // Check Firestore cache first so study notes are NEVER generated twice!
      const cached = await getStudyNote(uid, noteId);
      if (cached) {
        setStudyNote(cached);
        setLoadingNote(false);
        return;
      }

      const data = await postAiJson<{
        overview: string;
        coreConceptsMarkdown: string;
        workedExamples: StudyNote['workedExamples'];
        commonMistakes: string[];
        quickRevisionPoints: string[];
      }>('/api/ai/study-notes', {
        examName: activeExam.examName,
        subjectName: subject.name,
        topicTitle: topic.title,
        subtopics: topic.subtopics,
      });

      const saved = await saveStudyNote(uid, {
        id: noteId,
        examId: activeExam.id,
        examName: activeExam.examName,
        subjectName: subject.name,
        topicId: makeSafeId(topic.id, 100),
        topicTitle: topic.title,
        overview: data.overview || '',
        coreConceptsMarkdown: data.coreConceptsMarkdown || '',
        workedExamples: data.workedExamples || [],
        commonMistakes: data.commonMistakes || [],
        quickRevisionPoints: data.quickRevisionPoints || [],
      });
      setStudyNote(saved);
    } catch (err) {
      setNoteError(formatUiError(err, 'Failed to load study notes.'));
    } finally {
      setLoadingNote(false);
    }
  };

  const handleToggleTopicDone = async (topicKey: string) => {
    if (!activeExam) return;
    const exists = activeExam.completedTopics.includes(topicKey);
    const updatedList = exists
      ? activeExam.completedTopics.filter((k) => k !== topicKey)
      : [...activeExam.completedTopics, topicKey];

    const optimistic: ExamPreparation = {
      ...activeExam,
      completedTopics: updatedList,
    };
    setActiveExam(optimistic);
    onExamUpdated(optimistic);

    try {
      await updateCompletedTopics(uid, activeExam.id, updatedList);
    } catch (err) {
      setExamError(formatUiError(err, 'Could not save topic progress.'));
    }
  };

  const handleLoadPreviousPapers = async (yearToLoad: string) => {
    if (!activeExam) return;
    setPaperYear(yearToLoad);
    setPaperError(null);
    setPaperSet(null);
    setPaperAnswers({});
    setLoadingPapers(true);

    const paperId = makeSafeId(`${activeExam.id}_paper_${yearToLoad}`, 120);
    try {
      try {
        const cached = await getPreviousPaperSet(uid, paperId);
        if (cached) {
          setPaperSet(cached);
          setLoadingPapers(false);
          return;
        }
      } catch {
        // Proceed to generate if cache lookup fails
      }

      const data = await postAiJson<{
        disclaimer: string;
        officialSources: PreviousPaperSet['officialSources'];
        questions: PreviousPaperSet['questions'];
      }>('/api/ai/previous-papers', {
        examName: activeExam.examName,
        year: yearToLoad,
      });

      const saved = await savePreviousPaperSet(uid, {
        id: paperId,
        examId: activeExam.id,
        examName: activeExam.examName,
        year: yearToLoad,
        disclaimer: data.disclaimer,
        officialSources: data.officialSources || [],
        questions: data.questions || [],
      });
      setPaperSet(saved);
    } catch (err) {
      setPaperError(formatUiError(err, 'Failed to load practice papers.'));
    } finally {
      setLoadingPapers(false);
    }
  };

  const activeSyllabus = Array.isArray(activeExam?.syllabus) ? activeExam.syllabus : [];
  const activeCompletedTopics = Array.isArray(activeExam?.completedTopics) ? activeExam.completedTopics : [];

  const allTopicKeys = activeExam
    ? activeSyllabus.flatMap((s) => (Array.isArray(s.topics) ? s.topics : []).map((t) => `${s.id}::${t.id}`))
    : [];
  const totalTopicsCount = allTopicKeys.length;
  const completedCount = activeExam
    ? activeCompletedTopics.filter((k) => allTopicKeys.includes(k)).length
    : 0;
  const progressPct = totalTopicsCount > 0 ? Math.round((completedCount / totalTopicsCount) * 100) : 0;

  const activeSubject =
    activeSyllabus.find((s) => s.id === selectedSubjectId) || activeSyllabus[0] || null;

  return (
    <div className="space-y-8">
      {/* Search & Exam Picker */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              Exam Preparation · Syllabus · Study Notes · Previous Papers
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight mt-0.5">
              {activeExam ? activeExam.examName : 'Select or Search an Exam'}
            </h1>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadExam(searchInput, searchInput, false);
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto"
          >
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search any exam (e.g., UPSC CSE, GATE, SSC CGL)"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={loadingExam}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              {loadingExam ? 'Loading...' : 'Load Exam'}
            </button>
          </form>
        </div>

        {/* Quick Selectors for Saved Exams & Popular Exams */}
        <div className="space-y-2.5 pt-1">
          {savedExams.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                Your exams:
              </span>
              {savedExams.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => selectSavedExam(ex)}
                  className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                    activeExam?.id === ex.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {ex.examName}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              Popular exams:
            </span>
            {POPULAR_EXAMS.map((ex) => {
              const popularId = makeSafeId(ex, 90);
              const isSelected =
                activeExam?.id === popularId ||
                activeExam?.examName.toLowerCase() === ex.toLowerCase();
              return (
                <button
                  key={ex}
                  type="button"
                  disabled={loadingExam}
                  onClick={() => {
                    setSearchInput(ex);
                    void loadExam(ex, ex, false);
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {ex}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loadingExam && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
          <p className="font-display font-semibold text-base">
            Gathering official dates, exam pattern, and syllabus...
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Once saved, your syllabus and notes are cached automatically so they load instantly next time.
          </p>
        </div>
      )}

      {examError && !loadingExam && (
        <div className="p-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-sm text-red-700 dark:text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to load exam preparation data</p>
              <p className="text-xs mt-0.5 opacity-90">{examError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void loadExam(
                searchInput || activeExam?.examName || 'UPSC Civil Services (CSE)',
                initialCareerTitle || searchInput || activeExam?.examName || '',
                true
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shrink-0 self-start sm:self-center cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {activeExam && !loadingExam && (
        <>
          {/* Official Verification Notice */}
          <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                Verify all exam details, dates, eligibility, and syllabus updates on the official website.{' '}
                {activeExam.deadlines?.verificationNote}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <a
                href={activeExam.officialWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
              >
                <span>Verify on official website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => void loadExam(activeExam.examName, activeExam.careerTitle, true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh dates
              </button>
            </div>
          </div>

          {/* Key Deadlines & Progress Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Application Window</p>
                <p className="text-sm font-semibold mt-1">
                  {activeExam.deadlines?.applicationStart} – {activeExam.deadlines?.applicationEnd}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Exam Date</p>
                <p className="text-sm font-semibold mt-1">{activeExam.deadlines?.examDate}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Result Date</p>
                <p className="text-sm font-semibold mt-1">{activeExam.deadlines?.resultDate}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeExam.deadlines?.nextDeadlineLabel || 'Next Countdown'}
                </p>
                <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums mt-1">
                  {formatCountdown(activeExam.deadlines?.nextDeadlineIso)}
                </p>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold">Syllabus Completion</span>
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {completedCount}/{totalTopicsCount} ({progressPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-3">
                <div
                  className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                Age: {activeExam.deadlines?.ageLimit} · Attempts: {activeExam.deadlines?.attemptLimit}
              </p>
            </div>
          </div>

          {/* Sub-section Tabs */}
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSubTab('syllabus')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer transition-colors ${
                subTab === 'syllabus'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Syllabus &amp; Study Notes
            </button>
            <button
              type="button"
              onClick={() => setSubTab('details')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer transition-colors ${
                subTab === 'details'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Eligibility &amp; Pattern
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('papers');
                if (!paperSet && !loadingPapers) {
                  void handleLoadPreviousPapers(paperYear);
                }
              }}
              className={`px-4 py-1.5 rounded-md text-sm font-medium cursor-pointer transition-colors ${
                subTab === 'papers'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Previous Papers
            </button>
          </div>

          {/* TAB 1: Syllabus + Cached Study Notes */}
          {subTab === 'syllabus' && (
            activeSyllabus.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                <h3 className="font-display font-semibold text-base">
                  Syllabus data is currently unavailable for {activeExam.examName}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Try refreshing to fetch the complete subject-wise syllabus and topic list.
                </p>
                <button
                  type="button"
                  onClick={() => void loadExam(activeExam.examName, activeExam.careerTitle, true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reload Syllabus
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Subject List + Topic Checklist */}
              <div className="lg:col-span-5 space-y-4">
                <div className="flex flex-wrap gap-2">
                  {activeSyllabus.map((subj) => {
                    const isSel = (activeSubject?.id || '') === subj.id;
                    return (
                      <button
                        key={subj.id}
                        type="button"
                        onClick={() => setSelectedSubjectId(subj.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {subj.name}
                      </button>
                    );
                  })}
                </div>

                {activeSubject && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    <div className="p-4">
                      <h3 className="font-display font-bold text-base">{activeSubject.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeSubject.description}
                      </p>
                    </div>

                    {activeSubject.topics.map((topic) => {
                      const topicKey = `${activeSubject.id}::${topic.id}`;
                      const done = activeExam.completedTopics.includes(topicKey);
                      const isOpened = activeTopic?.topic.id === topic.id;
                      return (
                        <div
                          key={topic.id}
                          className={`p-4 space-y-3 transition-colors ${
                            isOpened ? 'bg-indigo-50/50 dark:bg-indigo-950/25' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => void handleToggleTopicDone(topicKey)}
                              className="mt-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                              aria-label={done ? 'Mark topic incomplete' : 'Mark topic completed'}
                            >
                              {done ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Circle className="w-5 h-5" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0">
                              <p
                                className={`font-medium text-sm ${
                                  done
                                    ? 'line-through text-slate-500 dark:text-slate-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {topic.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {topic.importance} priority · ~{topic.estimatedHours} hrs
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pl-8">
                            <button
                              type="button"
                              onClick={() => void handleOpenTopicNotes(activeSubject, topic)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                              <span>Study Notes</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onLaunchTopicMock(activeExam, activeSubject.name, topic.title)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Take Mock Test</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Study Notes Reader */}
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 min-h-[420px]">
                {!activeTopic ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-3">
                    <FileText className="w-10 h-10 text-slate-300 dark:text-slate-700" />
                    <h3 className="font-display font-semibold text-base">
                      Select a topic to read study notes
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">
                      Click Study Notes on any topic to view explanations, worked examples, and
                      common mistakes. Notes are saved to your account so they open instantly next time.
                    </p>
                  </div>
                ) : loadingNote ? (
                  <div className="py-16 text-center space-y-3">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                    <p className="text-sm font-medium">
                      Writing study notes for {activeTopic.topic.title}...
                    </p>
                  </div>
                ) : noteError ? (
                  <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
                    <span>{noteError}</span>
                    <button
                      type="button"
                      onClick={() => void handleOpenTopicNotes(activeTopic.subject, activeTopic.topic)}
                      className="text-xs font-semibold underline cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : studyNote ? (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                      <div>
                        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                          {studyNote.subjectName} · Cached Study Notes
                        </p>
                        <h2 className="font-display text-xl font-bold mt-1">
                          {studyNote.topicTitle}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchTopicMock(activeExam, studyNote.subjectName, studyNote.topicTitle)
                        }
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <PlayCircle className="w-4 h-4" />
                        <span>Take Mock Test</span>
                      </button>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg">
                      {studyNote.overview}
                    </p>

                    <div className="prose-notes text-sm text-slate-800 dark:text-slate-200">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {studyNote.coreConceptsMarkdown}
                      </ReactMarkdown>
                    </div>

                    {studyNote.workedExamples.length > 0 && (
                      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <h3 className="font-display font-bold text-base">Worked Examples</h3>
                        {studyNote.workedExamples.map((ex, i) => (
                          <div
                            key={i}
                            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              Example {i + 1}: {ex.problem}
                            </p>
                            <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                              {ex.solution}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {studyNote.commonMistakes.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <h3 className="font-display font-bold text-base text-amber-700 dark:text-amber-400">
                          Common Mistakes to Avoid
                        </h3>
                        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                          {studyNote.commonMistakes.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {studyNote.quickRevisionPoints.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <h3 className="font-display font-bold text-base">Quick Revision Summary</h3>
                        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                          {studyNote.quickRevisionPoints.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            )
          )}

          {/* TAB 2: Exam Details & Sources */}
          {subTab === 'details' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Eligibility &amp; Exam Pattern</h3>
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Conducting Body</p>
                    <p className="font-medium mt-0.5">{activeExam.conductingBody}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Eligibility</p>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{activeExam.details?.eligibility}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Exam Pattern</p>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{activeExam.details?.pattern}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Duration</p>
                      <p className="font-mono font-semibold mt-0.5">{activeExam.details?.durationMinutes}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Total Marks</p>
                      <p className="font-mono font-semibold mt-0.5">{activeExam.details?.totalMarks}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="font-display font-bold text-lg">Marking Scheme &amp; Official Links</h3>
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Marking Scheme</p>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{activeExam.details?.markingScheme}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Negative Marking</p>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{activeExam.details?.negativeMarking}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Official Reference Links</p>
                    <a
                      href={activeExam.officialWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                    >
                      <span>{activeExam.officialWebsite}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    {activeExam.sources?.map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Previous Year Papers */}
          {subTab === 'papers' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-base">
                    Previous Year Pattern Practice
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Clearly labeled practice questions based on past patterns, plus links to official paper archives.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  {['2025', '2024', '2023', '2022'].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => void handleLoadPreviousPapers(yr)}
                      className={`px-3 py-1 rounded-md text-xs font-mono font-medium cursor-pointer ${
                        paperYear === yr
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              </div>

              {loadingPapers ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                  <p className="text-sm font-medium">
                    Preparing {paperYear} pattern practice questions and official links...
                  </p>
                </div>
              ) : paperError ? (
                <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 flex items-center justify-between">
                  <span className="text-sm text-red-700 dark:text-red-300">{paperError}</span>
                  <button
                    type="button"
                    onClick={() => void handleLoadPreviousPapers(paperYear)}
                    className="text-xs font-semibold underline text-red-700 dark:text-red-300 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : paperSet ? (
                <div className="space-y-5">
                  {/* Explicit AI-Pattern Disclaimer & Official Links */}
                  <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 rounded-xl p-5 space-y-3">
                    <div className="flex items-start gap-2.5 text-sm text-indigo-950 dark:text-indigo-200">
                      <Calendar className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                      <div>
                        <p className="font-semibold">
                          Practice questions based on past patterns ({paperSet.year})
                        </p>
                        <p className="text-xs mt-0.5 opacity-90">{paperSet.disclaimer}</p>
                      </div>
                    </div>
                    {paperSet.officialSources.length > 0 && (
                      <div className="pt-2 border-t border-indigo-200/70 dark:border-indigo-800/60 flex flex-wrap gap-3">
                        {paperSet.officialSources.map((src, i) => (
                          <a
                            key={i}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Interactive Past-Pattern Questions */}
                  <div className="space-y-4">
                    {paperSet.questions.map((q) => {
                      const chosen = paperAnswers[q.questionNumber];
                      const answered = chosen !== undefined;
                      return (
                        <div
                          key={q.questionNumber}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                        >
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Question {q.questionNumber} · {q.subject} · Practice question based on past pattern
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {q.question}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt, optIdx) => {
                              const isCorrect = optIdx === q.correctIndex;
                              const isSelected = chosen === optIdx;
                              let cls =
                                'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800';
                              if (answered) {
                                if (isCorrect) {
                                  cls =
                                    'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200';
                                } else if (isSelected) {
                                  cls =
                                    'border-red-500 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200';
                                }
                              }
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  onClick={() =>
                                    setPaperAnswers((prev) => ({
                                      ...prev,
                                      [q.questionNumber]: optIdx,
                                    }))
                                  }
                                  className={`p-3 rounded-lg border text-left text-xs sm:text-sm transition-colors cursor-pointer ${cls}`}
                                >
                                  <span className="font-mono font-semibold mr-2">
                                    {String.fromCharCode(65 + optIdx)}.
                                  </span>
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {answered && (
                            <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-lg">
                              <strong>Explanation:</strong> {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
