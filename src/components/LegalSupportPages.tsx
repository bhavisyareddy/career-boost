import {
  ShieldCheck,
  FileText,
  Info,
  Mail,
  HelpCircle,
  X,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';

export type LegalTab = 'privacy' | 'terms' | 'about' | 'contact' | 'help';

interface LegalSupportModalProps {
  activeTab: LegalTab;
  onSelectTab: (tab: LegalTab) => void;
  onClose: () => void;
  onOpenAccountSettings?: () => void;
}

const TABS: { id: LegalTab; label: string; icon: typeof ShieldCheck }[] = [
  { id: 'privacy', label: 'Privacy Policy', icon: ShieldCheck },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'about', label: 'About Us', icon: Info },
  { id: 'contact', label: 'Contact Us', icon: Mail },
  { id: 'help', label: 'Help & Support', icon: HelpCircle },
];

export function LegalSupportModal({
  activeTab,
  onSelectTab,
  onClose,
  onOpenAccountSettings,
}: LegalSupportModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Career Boost Privacy, Terms, and Support"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Privacy, Terms &amp; Student Support
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Career Boost · Transparency &amp; Public Launch Information
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close legal and support modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation tabs */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 bg-slate-50 dark:bg-slate-950/50">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {(activeTab === 'privacy' || activeTab === 'terms') && (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Template Notice — Legal Review Required</p>
                <p className="mt-1">
                  This document is a structured public-launch starter template designed for clarity and transparency.
                  Career Boost does not claim formal legal compliance (such as GDPR, COPPA, or Indian DPDP Act
                  certification) without qualified legal review tailored to your jurisdiction and organization.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Privacy Policy
              </h3>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">1. Minimal Data Collection</h4>
                <p>
                  Career Boost collects only the information necessary to run your personal study workspace: your
                  Google account display name, email address, profile photo URL, chosen education level, optional target
                  goal or short bio, and study records you create (career roadmaps, exam prep notes, mock test
                  attempts, study planner tasks, mentor messages, resumes, and interview practice sessions).
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">2. Strict Private Storage &amp; No Tracking Ads</h4>
                <p>
                  Your records are stored under your own Firebase user ID using strict Firestore security rules so
                  other students cannot view, edit, or delete your data. We do not sell student information or run
                  third-party advertising trackers.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">3. Students Under 18 &amp; Parental Consent</h4>
                <p>
                  If you are under 18 years of age (or below the digital consent age in your country), please review
                  these policies with a parent or legal guardian and confirm guardian permission inside Account &amp;
                  Privacy Settings before saving resumes or personal profile details.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">4. AI Processing Transparency</h4>
                <p>
                  Prompts you submit to Goal Finder, Career Mentor, Resume Enhancer, Doubt Assistant, and Interview
                  Prep are sent via secure backend routes to the Google Gemini API solely to generate your educational
                  response. Do not include sensitive government IDs, bank details, or private passwords in AI prompts.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">5. Data Deletion Workflow</h4>
                <p>
                  You can delete all saved study data or permanently delete your entire account (including all Firestore
                  subcollections, your profile document, and your Firebase Authentication sign-in record) at any time
                  inside <strong>Account &amp; Privacy Settings</strong>.
                </p>
                {onOpenAccountSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAccountSettings();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Open Account &amp; Privacy Settings <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </section>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Terms and Conditions
              </h3>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">1. Educational Purpose Only</h4>
                <p>
                  Career Boost provides career roadmaps, study notes, mock tests, resume formatting tools, and
                  interview practice for educational support. All outputs are advisory and should not replace official
                  career counseling, legal advice, or official exam notifications.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">2. Official Exam Verification</h4>
                <p>
                  Exam deadlines, age limits, attempt counts, fees, and syllabi change frequently. Students must
                  always verify final rules and dates directly on the official conducting body&apos;s website.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">3. Responsible Use &amp; Fair Quotas</h4>
                <p>
                  Career Boost runs on free-tier cloud and AI quotas to remain free for students. Automated scraping,
                  scripted flooding, or sharing abusive content is prohibited and may be rate-limited.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">4. Resume &amp; Interview Accuracy</h4>
                <p>
                  Resume AI enhancements only polish phrasing of details you provide—you are solely responsible for
                  reviewing your final resume before sending it to employers. AI interview scores and feedback are
                  practice aids and are not equivalent to professional hiring evaluations.
                </p>
              </section>
            </div>
          )}

          {activeTab === 'about' && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                About Career Boost
              </h3>
              <p>
                Career Boost helps school, college, and graduate students replace career confusion with structured,
                actionable plans—combining government exam discovery (UPSC, SSC, Banking, Railways, Defence, State PSC),
                higher-education entrance prep (GATE, JEE, NEET, CAT), and private-sector career readiness in one place.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Mission</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Give every student clear route maps with Plan B/C backups, daily study discipline, verified exam
                    prep links, and practical resume and interview training—without paywalls.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Built with Safeguards</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Secured with Firebase Google Authentication, strict user-scoped Firestore rules, optional App Check
                    bot protection, and transparent free-tier AI safeguards.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'contact' && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Contact Us
              </h3>
              <p>
                Need help with your account, want to report an inaccurate exam date link, or have privacy questions?
              </p>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-2 text-xs">
                <p>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Support Channel:</span>{' '}
                  Use your project administrator contact email configured for this deployment before public launch
                  (e.g., <span className="font-mono">support@careerboost.example</span> — update before publishing).
                </p>
                <p>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Data &amp; Deletion Requests:</span>{' '}
                  Instant self-service deletion is built into Account &amp; Privacy Settings so you never need to wait
                  for manual processing.
                </p>
                <p>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Security Reports:</span>{' '}
                  Do not share passwords or secret tokens; report suspected bugs with clear reproduction steps.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'help' && (
            <div className="space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Help &amp; Support FAQ
              </h3>
              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs mb-1">
                    Why did an AI request say free-tier limit reached?
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Career Boost operates on free-tier Gemini API quotas. If many requests run at once, wait 30–60
                    seconds and try again. All saved roadmaps, notes, planner tasks, and resumes remain available
                    immediately from cloud storage.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs mb-1">
                    How do I export my resume as a clean PDF?
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Open Study Suite → AI Resume Builder, choose Classic, Modern, or Compact template, verify your
                    facts in the preview, and click &quot;Print / Save PDF&quot;. Select &quot;Save as PDF&quot; in
                    your browser print dialog.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 text-xs mb-1">
                    How do I delete my study data or full account?
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Click your profile name in the top right → Account &amp; Privacy. You can wipe only study records
                    or permanently delete your entire account and Google Auth link.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
