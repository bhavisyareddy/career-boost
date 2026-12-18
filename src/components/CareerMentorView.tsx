import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Sparkles,
  Send,
  Trash2,
  Loader2,
  AlertCircle,
  BookOpen,
  Compass,
  MessageSquarePlus,
} from 'lucide-react';
import type { MentorMessage } from '../types';
import {
  clearMentorHistory,
  fetchMentorMessages,
  saveMentorMessage,
} from '../lib/firestoreService';
import { formatUiError, postAiJson } from '../lib/apiClient';

interface CareerMentorViewProps {
  uid: string;
  defaultEducationLevel: string;
  defaultTargetGoal?: string;
  onOpenExamPrep: (examName: string, careerTitle: string) => void;
}

const STARTER_QUESTIONS = [
  'Compare UPSC Civil Services vs State PSC vs Private Tech Analyst careers with Plan B options.',
  'I enjoy Mathematics and Computer Science — suggest top entrance exams, government roles, and private careers.',
  'What is the step-by-step roadmap, eligibility, and backup path for SSC CGL & Banking PO?',
  'After B.Tech / Undergraduate graduation, how should I balance GATE preparation with campus placements?',
];

export function CareerMentorView({
  uid,
  defaultEducationLevel,
  defaultTargetGoal,
  onOpenExamPrep,
}: CareerMentorViewProps) {
  const [educationLevel, setEducationLevel] = useState(defaultEducationLevel || 'Class 11–12');
  const [subjectsOrSkills, setSubjectsOrSkills] = useState('');
  const [interests, setInterests] = useState(defaultTargetGoal || '');

  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingHistory(true);
      try {
        const list = await fetchMentorMessages(uid);
        if (active) setMessages(list);
      } catch (err) {
        if (active) setError(formatUiError(err, 'Could not load saved mentor conversation.'));
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    setError(null);
    setInput('');
    setSending(true);

    const userMsgId = `m_u_${Date.now()}`;
    const optimisticUser: MentorMessage = {
      id: userMsgId,
      userId: uid,
      role: 'user',
      text: trimmed,
      followUpQuestions: [],
      suggestedCareers: [],
      recommendedExams: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const savedUser = await saveMentorMessage(uid, {
        id: userMsgId,
        role: 'user',
        text: trimmed,
        followUpQuestions: [],
        suggestedCareers: [],
        recommendedExams: [],
      });

      const recentHistory = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
      const aiData = await postAiJson<{
        reply: string;
        followUpQuestions: string[];
        suggestedCareers: string[];
        recommendedExams: string[];
      }>('/api/ai/career-mentor', {
        message: trimmed,
        educationLevel,
        subjectsOrSkills,
        interests,
        history: recentHistory,
      });

      const assistantMsgId = `m_a_${Date.now() + 1}`;
      const savedAssistant = await saveMentorMessage(uid, {
        id: assistantMsgId,
        role: 'assistant',
        text: aiData.reply,
        followUpQuestions: aiData.followUpQuestions || [],
        suggestedCareers: aiData.suggestedCareers || [],
        recommendedExams: aiData.recommendedExams || [],
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== userMsgId),
        savedUser,
        savedAssistant,
      ]);
    } catch (err) {
      setError(
        formatUiError(
          err,
          'AI Career Mentor is temporarily unavailable under free-tier limits. Please wait briefly and try again.'
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleClearHistory = async () => {
    setClearing(true);
    setError(null);
    try {
      await clearMentorHistory(uid);
      setMessages([]);
    } catch (err) {
      setError(formatUiError(err, 'Could not clear mentor history.'));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Interactive Career Counseling
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            AI Career Mentor
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Ask about career fit, required degrees, government &amp; entrance exams, private-sector roles, and Plan B backups.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={() => void handleClearHistory()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
          >
            {clearing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Clear History
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Context & Quick Prompts */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="font-display font-bold text-sm">Your Student Context</h2>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Education Level
              </label>
              <select
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="Class 10">Class 10</option>
                <option value="Class 11–12">Class 11–12</option>
                <option value="Undergraduate">Undergraduate</option>
                <option value="Graduate">Graduate</option>
                <option value="Working Professional">Working Professional</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Subjects &amp; Key Skills
              </label>
              <input
                type="text"
                value={subjectsOrSkills}
                onChange={(e) => setSubjectsOrSkills(e.target.value)}
                placeholder="e.g., Python, Economics, History, Biology"
                maxLength={200}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Career Interests
              </label>
              <input
                type="text"
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                placeholder="e.g., Public policy, Software, Finance"
                maxLength={200}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Popular Questions</h3>
            <div className="space-y-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(q)}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 text-xs text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Mentor Conversation */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[540px] max-h-[72vh]">
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {loadingHistory ? (
              <div className="py-16 text-center space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Loading saved mentor history...
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-14 px-4 text-center max-w-md mx-auto space-y-3">
                <div className="w-12 h-12 mx-auto rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  Ask Career Boost Mentor Anything
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Fill in your subjects or interests on the left and ask any career question. Your guidance,
                  recommended exams, and follow-up paths are saved privately to your account.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-4 py-3 text-sm ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <div className="prose-notes text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    )}
                  </div>

                  {msg.role === 'assistant' &&
                    (msg.suggestedCareers.length > 0 || msg.recommendedExams.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap gap-2 max-w-[90%]">
                        {msg.suggestedCareers.map((career) => (
                          <button
                            key={career}
                            type="button"
                            onClick={() =>
                              void sendQuestion(
                                `Explain the step-by-step roadmap, required degrees, and backup career options for ${career}.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                          >
                            <Compass className="w-3 h-3" />
                            {career}
                          </button>
                        ))}
                        {msg.recommendedExams.map((exam) => (
                          <button
                            key={exam}
                            type="button"
                            onClick={() => onOpenExamPrep(exam, exam)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" />
                            Prep: {exam}
                          </button>
                        ))}
                      </div>
                    )}

                  {msg.role === 'assistant' && msg.followUpQuestions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2 max-w-[90%]">
                      {msg.followUpQuestions.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          disabled={sending}
                          onClick={() => void sendQuestion(fq)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-xs text-slate-700 dark:text-slate-300 text-left cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span>{fq}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Career Mentor is preparing tailored guidance...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-5 mb-3 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about career paths, exams, backup plans, or degree options..."
              maxLength={2000}
              disabled={sending}
              className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Ask Mentor</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
