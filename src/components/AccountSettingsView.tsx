import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Shield,
  UserCheck,
  Trash2,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Loader2,
  Eraser,
} from 'lucide-react';
import type { AgeGroup, EducationLevel, UserProfile } from '../types';
import { getAppCheckDiagnostics } from '../lib/firebase';
import {
  clearErrorEvents,
  getRecentErrorEvents,
} from '../lib/monitoring';
import { getAiUsageStatus } from '../lib/usageMonitor';
import {
  deleteAccountAndAllData,
  updateUserProfile,
  wipeAllStudyProgress,
} from '../lib/firestoreService';
import { formatUiError } from '../lib/apiClient';
import type { LegalTab } from './LegalSupportPages';

interface AccountSettingsViewProps {
  user: User;
  userProfile: UserProfile;
  onProfileUpdated: (next: UserProfile) => void;
  onStudyDataWiped: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenLegal: (tab: LegalTab) => void;
}

const EDUCATION_OPTIONS: EducationLevel[] = [
  'Class 10',
  'Class 11–12',
  'Undergraduate',
  'Graduate',
  'Working Professional',
];

export function AccountSettingsView({
  user,
  userProfile,
  onProfileUpdated,
  onStudyDataWiped,
  onSignOut,
  onOpenLegal,
}: AccountSettingsViewProps) {
  const [displayName, setDisplayName] = useState(userProfile.displayName || user.displayName || 'Student');
  const [educationLevel, setEducationLevel] = useState(userProfile.educationLevel || 'Class 11–12');
  const [targetGoal, setTargetGoal] = useState(userProfile.targetGoal || '');
  const [bio, setBio] = useState(userProfile.bio || '');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(userProfile.ageGroup || 'unspecified');
  const [consentAccepted, setConsentAccepted] = useState(Boolean(userProfile.consentAccepted));
  const [parentalConsentConfirmed, setParentalConsentConfirmed] = useState(
    Boolean(userProfile.parentalConsentConfirmed)
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);
  const [wiping, setWiping] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteConsentCheck, setDeleteConsentCheck] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [errorEvents, setErrorEvents] = useState(() => getRecentErrorEvents());
  const usage = getAiUsageStatus();
  const appCheck = getAppCheckDiagnostics();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSaveMessage(null);

    if (!displayName.trim()) {
      setErrorMessage('Display name cannot be empty.');
      return;
    }
    if (ageGroup === 'under_18' && consentAccepted && !parentalConsentConfirmed) {
      setErrorMessage(
        'Students under 18 must confirm parental or guardian permission along with privacy consent.'
      );
      return;
    }

    setSaving(true);
    try {
      const consentTimestamp = new Date().toISOString().slice(0, 64);
      const patch = {
        displayName: displayName.trim().slice(0, 120),
        educationLevel: educationLevel.slice(0, 80),
        targetGoal: targetGoal.trim().slice(0, 160),
        bio: bio.trim().slice(0, 500),
        ageGroup,
        consentAccepted,
        consentUpdatedAt: consentTimestamp,
        parentalConsentConfirmed: ageGroup === 'under_18' ? parentalConsentConfirmed : false,
      };
      await updateUserProfile(user.uid, patch);
      onProfileUpdated({
        ...userProfile,
        ...patch,
      });
      setSaveMessage('Your profile and privacy preferences have been saved.');
    } catch (err) {
      setErrorMessage(formatUiError(err, 'Could not update your profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleWipeStudyProgress = async () => {
    setWiping(true);
    setErrorMessage(null);
    setSaveMessage(null);
    try {
      const count = await wipeAllStudyProgress(user.uid);
      await onStudyDataWiped();
      setWipeConfirmOpen(false);
      setSaveMessage(
        `Cleared ${count} saved study record(s). Your Google account and profile remain active.`
      );
    } catch (err) {
      setErrorMessage(formatUiError(err, 'Could not clear study records.'));
    } finally {
      setWiping(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE' || !deleteConsentCheck) {
      setErrorMessage('Please check the confirmation box and type DELETE to proceed.');
      return;
    }
    setDeletingAccount(true);
    setErrorMessage(null);
    try {
      await deleteAccountAndAllData(user);
      // Auth listener in App.tsx automatically clears state when user becomes null
    } catch (err) {
      setErrorMessage(
        formatUiError(
          err,
          'Could not complete account deletion. If prompted by Google, please complete re-authentication and try again.'
        )
      );
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            Account, Privacy &amp; Data Controls
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage your student profile, privacy consents, free-tier usage, and permanent data deletion.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {saveMessage && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-800 dark:text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Profile & Consent Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <UserCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
              Student Profile &amp; Consents
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Signed in as {userProfile.email || user.email}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={120}
              required
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Education Level
            </label>
            <select
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              {EDUCATION_OPTIONS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Target Career or Exam (Optional)
            </label>
            <input
              type="text"
              value={targetGoal}
              onChange={(e) => setTargetGoal(e.target.value)}
              maxLength={160}
              placeholder="e.g., UPSC CSE, Software Engineer, GATE CS"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Age Group (for Privacy Consent)
            </label>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="18_or_above">18 years or older</option>
              <option value="under_18">Under 18 (Parent/Guardian permission needed)</option>
              <option value="unspecified">Prefer not to specify</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Short Learning Bio / Interests (Optional, max 500 chars)
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Share your favorite subjects or preparation timeline..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 space-y-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300">
              I have read and agree to the starter{' '}
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
              >
                Privacy Policy
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
              >
                Terms &amp; Conditions
              </button>{' '}
              for storing my private study data.
            </span>
          </label>

          {ageGroup === 'under_18' && (
            <label className="flex items-start gap-3 cursor-pointer pl-6">
              <input
                type="checkbox"
                checked={parentalConsentConfirmed}
                onChange={(e) => setParentalConsentConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                Parental / Guardian Consent: My parent or legal guardian has reviewed Career Boost and
                consents to my use of this student workspace.
              </span>
            </label>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Profile &amp; Consents
          </button>
        </div>
      </form>

      {/* Free-Tier Monitoring & App Check Diagnostics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Security &amp; App Check
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Status:{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100 uppercase">
              {appCheck.mode}
            </span>{' '}
            ({appCheck.provider})
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{appCheck.enforcedWarning}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Free-Tier AI Usage &amp; Error Log
            </h2>
          </div>
          <div className="flex items-center gap-6 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Today&apos;s AI Requests</p>
              <p className="font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm">
                {usage.dayCount} / {usage.dailyLimit}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">This Hour</p>
              <p className="font-bold text-slate-900 dark:text-slate-100 tabular-nums text-sm">
                {usage.hourCount} / {usage.hourlyLimit}
              </p>
            </div>
          </div>
          {usage.warningMessage && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{usage.warningMessage}</p>
          )}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Sanitized diagnostics ({errorEvents.length} recent non-PII events)
            </span>
            {errorEvents.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearErrorEvents();
                  setErrorEvents([]);
                }}
                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
              >
                Clear Log
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Data Reset & Permanent Account Deletion */}
      <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl p-6 space-y-6">
        <div>
          <h2 className="font-display font-bold text-lg text-red-700 dark:text-red-400">
            Data Wipe &amp; Permanent Account Deletion
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            You own your study workspace. You can clear saved study items or permanently delete your entire account.
          </p>
        </div>

        {/* Option 1: Wipe study records only */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              Delete Personal Study Progress Only
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Removes all roadmaps, exams, study notes, mock attempts, planner tasks, resumes, and mentor chats, while keeping your account active.
            </p>
          </div>
          {!wipeConfirmOpen ? (
            <button
              type="button"
              onClick={() => setWipeConfirmOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
            >
              <Eraser className="w-4 h-4" />
              Clear Study Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={wiping}
                onClick={handleWipeStudyProgress}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                {wiping ? 'Clearing...' : 'Confirm Wipe'}
              </button>
              <button
                type="button"
                onClick={() => setWipeConfirmOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Option 2: Permanent full account deletion */}
        <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 space-y-4">
          <div>
            <p className="font-semibold text-sm text-red-800 dark:text-red-300">
              Permanently Delete Account &amp; All Data
            </p>
            <p className="text-xs text-red-700/90 dark:text-red-300/90 mt-1">
              This irreversible action removes all study subcollections, your profile document, and your Firebase
              Authentication account. Google may ask you to confirm sign-in right before deletion.
            </p>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-red-900 dark:text-red-200 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteConsentCheck}
              onChange={(e) => setDeleteConsentCheck(e.target.checked)}
              className="mt-0.5 rounded border-red-300 text-red-600 focus:ring-red-500"
            />
            <span>
              I understand that my career roadmaps, resumes, mock scores, study planner, and profile will be permanently
              erased and cannot be recovered.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder='Type "DELETE" to confirm'
              className="px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 text-xs w-56"
            />
            <button
              type="button"
              disabled={
                deletingAccount ||
                !deleteConsentCheck ||
                deleteConfirmText.trim().toUpperCase() !== 'DELETE'
              }
              onClick={handleDeleteAccount}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {deletingAccount ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              {deletingAccount ? 'Deleting Account...' : 'Delete My Account Forever'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
