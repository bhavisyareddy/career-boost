import { useState } from 'react';
import { ArrowRight, Compass, Moon, Sun, AlertCircle, BookOpen } from 'lucide-react';
import type { LegalTab } from './LegalSupportPages';

interface LoginViewProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenLegal: (tab: LegalTab) => void;
}

export function LoginView({
  onSignIn,
  loading,
  error,
  darkMode,
  onToggleDarkMode,
  onOpenLegal,
}: LoginViewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            <img
              src="/logo.svg"
              alt="Career Boost logo"
              className="h-10 w-10 shrink-0 object-contain"
            />
            <span>Career Boost</span>
          </span>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#features" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              Career Discovery
            </a>
            <a href="#features" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              Route Maps
            </a>
            <a href="#features" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              Government &amp; Entrance Prep
            </a>
            <a href="#features" className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0">
              Mock Tests
            </a>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {loading ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-indigo-600 dark:text-indigo-400">
              Career Planning · Government &amp; Entrance Exams · Mock Analytics
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.12] [text-wrap:balance]">
              Turn uncertainty into a clear career route map
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
              Discover careers matched to your subjects and strengths, explore step-by-step timelines
              with Plan B and Plan C backup routes, track official exam deadlines, study cached notes,
              and practice unlimited topic-wise mock tests.
            </p>

            {error && (
              <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">Sign-in could not be completed</p>
                  <p className="text-xs mt-1 opacity-90">{error}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>{loading ? 'Connecting to Google...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/hero_pathfinder_study_1797488048342.jpg"
                  alt="Organized student study desk with notebooks, brass compass, and career route map"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-indigo-50 to-slate-100 dark:from-slate-800 dark:to-slate-900 flex flex-col items-center justify-center p-8 text-center">
                  <Compass className="w-12 h-12 text-indigo-600 dark:text-indigo-400 mb-3" />
                  <p className="font-display font-semibold text-lg text-slate-800 dark:text-slate-200">
                    Career Boost Study Workspace
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-width 4-column feature strip below the hero split */}
        <section id="features" className="mt-14 pt-10 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2">01 · Career Discovery</p>
            <h2 className="font-display font-semibold text-base mb-1.5">Government &amp; Private Paths</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Compare UPSC, SSC, Banking, Railways, Defence, GATE, and private-sector careers with Plan B and Plan C backups.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2">02 · Verified Deadlines</p>
            <h2 className="font-display font-semibold text-base mb-1.5">Dates, Age &amp; Attempt Rules</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Track application windows, exam dates, age limits, and direct links to official portals.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2">03 · Cached Study Notes</p>
            <h2 className="font-display font-semibold text-base mb-1.5">Syllabus &amp; Topic Mastery</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Every topic includes saved explanations, worked examples, common mistakes, and past-pattern practice.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2">04 · Unlimited Mocks</p>
            <h2 className="font-display font-semibold text-base mb-1.5">Timed Tests &amp; Voice Tutor</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Take 10, 20, or 30-question timed mocks, track accuracy charts, and ask photo or voice doubts anytime.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            Career Boost — Student Career &amp; Exam Preparation Platform
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Privacy Policy
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Terms &amp; Conditions
            </button>
            <button type="button" onClick={() => onOpenLegal('about')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              About Us
            </button>
            <button type="button" onClick={() => onOpenLegal('contact')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Contact Us
            </button>
            <button type="button" onClick={() => onOpenLegal('help')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              Help &amp; Support
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
