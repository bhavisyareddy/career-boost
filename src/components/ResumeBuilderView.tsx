import { useState, useEffect } from 'react';
import {
  FileText,
  Sparkles,
  Save,
  Printer,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import type {
  ResumeCertification,
  ResumeEducation,
  ResumeInternship,
  ResumeProject,
  ResumeTemplate,
  StudentResume,
  UserProfile,
} from '../types';
import {
  deleteStudentResume,
  fetchResumes,
  saveStudentResume,
} from '../lib/firestoreService';
import { formatUiError, postAiJson } from '../lib/apiClient';

interface ResumeBuilderViewProps {
  uid: string;
  userProfile: UserProfile | null;
}

function createEmptyDraft(uid: string, userProfile: UserProfile | null): Omit<StudentResume, 'createdAt' | 'updatedAt'> {
  return {
    id: `res_${Date.now()}`,
    userId: uid,
    title: 'Student Resume',
    template: 'modern',
    profile: {
      fullName: userProfile?.displayName || 'Student Name',
      email: userProfile?.email || '',
      phone: '',
      location: '',
      headline: userProfile?.targetGoal || `${userProfile?.educationLevel || 'Undergraduate'} Student`,
      linkedin: '',
      githubOrPortfolio: '',
    },
    summary: '',
    education: [{ institution: '', degree: '', period: '', grade: '' }],
    skills: [],
    projects: [{ name: '', techStack: '', description: '', link: '' }],
    certifications: [],
    internships: [],
    achievements: [],
  };
}

export function ResumeBuilderView({ uid, userProfile }: ResumeBuilderViewProps) {
  const [savedResumes, setSavedResumes] = useState<StudentResume[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [draft, setDraft] = useState<Omit<StudentResume, 'createdAt' | 'updatedAt'>>(() =>
    createEmptyDraft(uid, userProfile)
  );
  const [skillsText, setSkillsText] = useState('');
  const [achievementInput, setAchievementInput] = useState('');

  const [polishing, setPolishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingList(true);
      try {
        const list = await fetchResumes(uid);
        if (!active) return;
        setSavedResumes(list);
        if (list[0]) {
          setDraft(list[0]);
          setSkillsText((list[0].skills || []).join(', '));
        }
      } catch (err) {
        if (active) setError(formatUiError(err, 'Could not load saved resumes.'));
      } finally {
        if (active) setLoadingList(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  const parsedSkills = skillsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 40);

  const handleLoadResume = (res: StudentResume) => {
    setDraft(res);
    setSkillsText((res.skills || []).join(', '));
    setStatusMessage(null);
    setError(null);
  };

  const handleNewResume = () => {
    const fresh = createEmptyDraft(uid, userProfile);
    setDraft(fresh);
    setSkillsText('');
    setStatusMessage(null);
    setError(null);
  };

  const handleAiPolish = async () => {
    setError(null);
    setStatusMessage(null);
    setPolishing(true);
    try {
      const cleanEdu = draft.education.filter((e) => e.institution.trim() || e.degree.trim());
      const cleanProjects = draft.projects.filter((p) => p.name.trim() || p.description.trim());
      const cleanInternships = draft.internships.filter((i) => i.role.trim() || i.organization.trim());
      const cleanCerts = draft.certifications.filter((c) => c.name.trim());

      const res = await postAiJson<{
        summary: string;
        improvedProjects: Array<{ name: string; description: string }>;
        improvedInternships: Array<{ role: string; highlights: string }>;
        reviewNote: string;
      }>('/api/ai/resume-assist', {
        targetRole: draft.profile.headline || draft.title,
        headline: draft.profile.headline,
        existingSummary: draft.summary,
        education: cleanEdu,
        skills: parsedSkills,
        projects: cleanProjects,
        internships: cleanInternships,
        certifications: cleanCerts,
        achievements: draft.achievements,
      });

      const updatedProjects = draft.projects.map((p, idx) => {
        const cleanIdx = cleanProjects.findIndex((cp) => cp === p);
        const improved = cleanIdx >= 0 ? res.improvedProjects?.[cleanIdx] : res.improvedProjects?.[idx];
        return improved?.description ? { ...p, description: improved.description } : p;
      });

      const updatedInternships = draft.internships.map((item, idx) => {
        const cleanIdx = cleanInternships.findIndex((ci) => ci === item);
        const improved = cleanIdx >= 0 ? res.improvedInternships?.[cleanIdx] : res.improvedInternships?.[idx];
        return improved?.highlights ? { ...item, highlights: improved.highlights } : item;
      });

      setDraft((prev) => ({
        ...prev,
        summary: res.summary || prev.summary,
        projects: updatedProjects,
        internships: updatedInternships,
      }));
      setStatusMessage(
        res.reviewNote ||
          'AI refined your phrasing strictly from your supplied facts. Please review and edit before saving or exporting.'
      );
    } catch (err) {
      setError(formatUiError(err, 'Could not generate AI resume wording refinements.'));
    } finally {
      setPolishing(false);
    }
  };

  const handleSave = async () => {
    setError(null);
    setStatusMessage(null);
    if (!draft.profile.fullName.trim()) {
      setError('Please enter your full name in Contact Profile before saving.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveStudentResume(uid, {
        ...draft,
        skills: parsedSkills,
        education: draft.education.filter((e) => e.institution.trim() || e.degree.trim()),
        projects: draft.projects.filter((p) => p.name.trim() || p.description.trim()),
        certifications: draft.certifications.filter((c) => c.name.trim() || c.issuer.trim()),
        internships: draft.internships.filter((i) => i.role.trim() || i.organization.trim()),
        achievements: draft.achievements.filter((a) => a.trim()),
      });
      setSavedResumes((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setDraft(saved);
      setStatusMessage('Resume saved privately to your account.');
    } catch (err) {
      setError(formatUiError(err, 'Could not save resume.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (resumeId: string) => {
    setDeletingId(resumeId);
    setError(null);
    try {
      await deleteStudentResume(uid, resumeId);
      const remaining = savedResumes.filter((r) => r.id !== resumeId);
      setSavedResumes(remaining);
      if (draft.id === resumeId) {
        if (remaining[0]) handleLoadResume(remaining[0]);
        else handleNewResume();
      }
    } catch (err) {
      setError(formatUiError(err, 'Could not delete resume.'));
    } finally {
      setDeletingId(null);
    }
  };

  const updateEdu = (idx: number, patch: Partial<ResumeEducation>) => {
    setDraft((prev) => ({
      ...prev,
      education: prev.education.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const updateProject = (idx: number, patch: Partial<ResumeProject>) => {
    setDraft((prev) => ({
      ...prev,
      projects: prev.projects.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const updateCert = (idx: number, patch: Partial<ResumeCertification>) => {
    setDraft((prev) => ({
      ...prev,
      certifications: prev.certifications.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const updateInternship = (idx: number, patch: Partial<ResumeInternship>) => {
    setDraft((prev) => ({
      ...prev,
      internships: prev.internships.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const template: ResumeTemplate = draft.template || 'modern';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 print:hidden">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Student Portfolio &amp; Applications
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            AI Resume Builder
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Build structured resumes from your real education, skills, projects, and internships, choose a clean template, and export to PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleNewResume}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            + New Resume
          </button>
          <button
            type="button"
            disabled={polishing}
            onClick={() => void handleAiPolish()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            {polishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            AI Refine Wording
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Resume
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Honesty / Review Notice */}
      <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-xs text-indigo-950 dark:text-indigo-200 flex items-center gap-2.5 print:hidden">
        <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
        <span>
          AI wording assistance uses strictly the facts you provide and never invents qualifications or companies. Review all details carefully before exporting.
        </span>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2 print:hidden">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2 print:hidden">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Saved Resumes Strip */}
      {!loadingList && savedResumes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Saved Resumes:
          </span>
          {savedResumes.map((res) => (
            <div
              key={res.id}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs ${
                draft.id === res.id
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              <button
                type="button"
                onClick={() => handleLoadResume(res)}
                className="inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{res.title}</span>
              </button>
              <button
                type="button"
                disabled={deletingId === res.id}
                onClick={() => void handleDelete(res.id)}
                aria-label={`Delete ${res.title}`}
                className="text-slate-400 hover:text-red-600 cursor-pointer ml-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Editor Panel */}
        <div className="lg:col-span-6 space-y-5 print:hidden">
          {/* Meta & Template */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Resume Document Title
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                  maxLength={160}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Resume Template
                </label>
                <select
                  value={template}
                  onChange={(e) => setDraft((p) => ({ ...p, template: e.target.value as ResumeTemplate }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="modern">Modern Clean</option>
                  <option value="classic">Classic Academic</option>
                  <option value="compact">Compact One-Page</option>
                </select>
              </div>
            </div>
          </div>

          {/* Contact Profile */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-sm">Contact &amp; Headline</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Full Name *"
                value={draft.profile.fullName}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, profile: { ...p.profile, fullName: e.target.value } }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                placeholder="Target Role / Headline"
                value={draft.profile.headline}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, profile: { ...p.profile, headline: e.target.value } }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="email"
                placeholder="Email"
                value={draft.profile.email}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, profile: { ...p.profile, email: e.target.value } }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                placeholder="Phone (Optional)"
                value={draft.profile.phone}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, profile: { ...p.profile, phone: e.target.value } }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                placeholder="City, Country"
                value={draft.profile.location}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, profile: { ...p.profile, location: e.target.value } }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <input
                type="text"
                placeholder="GitHub / Portfolio / LinkedIn URL"
                value={draft.profile.githubOrPortfolio}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    profile: { ...p.profile, githubOrPortfolio: e.target.value },
                  }))
                }
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <textarea
              rows={3}
              placeholder="Professional summary or career objective..."
              value={draft.summary}
              onChange={(e) => setDraft((p) => ({ ...p, summary: e.target.value }))}
              maxLength={2000}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>

          {/* Education */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">Education</h2>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    education: [...p.education, { institution: '', degree: '', period: '', grade: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            {draft.education.map((edu, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="School / University"
                    value={edu.institution}
                    onChange={(e) => updateEdu(idx, { institution: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Degree / Stream"
                    value={edu.degree}
                    onChange={(e) => updateEdu(idx, { degree: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Years (e.g., 2022–2026)"
                    value={edu.period}
                    onChange={(e) => updateEdu(idx, { period: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="CGPA / Percentage"
                    value={edu.grade}
                    onChange={(e) => updateEdu(idx, { grade: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                {draft.education.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, education: p.education.filter((_, i) => i !== idx) }))
                    }
                    className="text-[11px] text-red-600 cursor-pointer"
                  >
                    Remove entry
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Skills */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h2 className="font-display font-bold text-sm">Skills (comma-separated)</h2>
            <input
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="e.g., Java, Python, SQL, React, Data Structures, Communication"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>

          {/* Projects */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">Projects</h2>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    projects: [...p.projects, { name: '', techStack: '', description: '', link: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            {draft.projects.map((proj, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Project Title"
                    value={proj.name}
                    onChange={(e) => updateProject(idx, { name: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Tech Stack / Tools"
                    value={proj.techStack}
                    onChange={(e) => updateProject(idx, { techStack: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="What did you build and what problem did it solve?"
                  value={proj.description}
                  onChange={(e) => updateProject(idx, { description: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                {draft.projects.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, projects: p.projects.filter((_, i) => i !== idx) }))
                    }
                    className="text-[11px] text-red-600 cursor-pointer"
                  >
                    Remove project
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Internships & Certifications */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">Internships / Experience</h2>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    internships: [
                      ...p.internships,
                      { role: '', organization: '', duration: '', highlights: '' },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            {draft.internships.map((intern, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Role"
                    value={intern.role}
                    onChange={(e) => updateInternship(idx, { role: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Organization"
                    value={intern.organization}
                    onChange={(e) => updateInternship(idx, { organization: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Duration"
                    value={intern.duration}
                    onChange={(e) => updateInternship(idx, { duration: e.target.value })}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Key responsibilities or deliverables..."
                  value={intern.highlights}
                  onChange={(e) => updateInternship(idx, { highlights: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({ ...p, internships: p.internships.filter((_, i) => i !== idx) }))
                  }
                  className="text-[11px] text-red-600 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-sm">Certifications</h2>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    certifications: [...p.certifications, { name: '', issuer: '', year: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            {draft.certifications.map((cert, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  placeholder="Certificate Name"
                  value={cert.name}
                  onChange={(e) => updateCert(idx, { name: e.target.value })}
                  className="col-span-5 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <input
                  type="text"
                  placeholder="Issuer"
                  value={cert.issuer}
                  onChange={(e) => updateCert(idx, { issuer: e.target.value })}
                  className="col-span-4 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <input
                  type="text"
                  placeholder="Year"
                  value={cert.year}
                  onChange={(e) => updateCert(idx, { year: e.target.value })}
                  className="col-span-2 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      certifications: p.certifications.filter((_, i) => i !== idx),
                    }))
                  }
                  className="col-span-1 text-red-600 text-xs cursor-pointer"
                  aria-label="Remove certification"
                >
                  ×
                </button>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <h2 className="font-display font-bold text-sm">Achievements</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={achievementInput}
                  onChange={(e) => setAchievementInput(e.target.value)}
                  placeholder="Add an award, scholarship, or competition rank..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!achievementInput.trim()) return;
                    setDraft((p) => ({
                      ...p,
                      achievements: [...p.achievements, achievementInput.trim()],
                    }));
                    setAchievementInput('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
              {draft.achievements.map((ach, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                  <span>• {ach}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        achievements: p.achievements.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-red-600 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Live Sheet Preview (Also target for PDF print!) */}
        <div className="lg:col-span-6">
          <div
            id="resume-print-sheet"
            className={`bg-white text-slate-900 border border-slate-200 rounded-xl shadow-sm ${
              template === 'compact' ? 'p-6 text-[12px] leading-snug' : 'p-8 text-[13px] leading-relaxed'
            } ${template === 'classic' ? 'font-serif' : 'font-sans'}`}
          >
            {/* Header */}
            <header
              className={`pb-4 mb-4 ${
                template === 'modern'
                  ? 'border-b-2 border-indigo-600'
                  : 'border-b border-slate-400 text-center'
              }`}
            >
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {draft.profile.fullName || 'Your Name'}
              </h2>
              {draft.profile.headline && (
                <p
                  className={`text-sm font-medium mt-0.5 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-700'
                  }`}
                >
                  {draft.profile.headline}
                </p>
              )}
              <p className="text-xs text-slate-600 mt-1.5">
                {[
                  draft.profile.email,
                  draft.profile.phone,
                  draft.profile.location,
                  draft.profile.githubOrPortfolio,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </header>

            {draft.summary.trim() && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Summary
                </h3>
                <p className="text-slate-700 whitespace-pre-line">{draft.summary}</p>
              </section>
            )}

            {draft.education.some((e) => e.institution || e.degree) && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1.5 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Education
                </h3>
                <div className="space-y-2">
                  {draft.education
                    .filter((e) => e.institution || e.degree)
                    .map((edu, idx) => (
                      <div key={idx} className="flex items-baseline justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{edu.institution}</p>
                          <p className="text-slate-700">
                            {edu.degree}
                            {edu.grade ? ` · ${edu.grade}` : ''}
                          </p>
                        </div>
                        <span className="text-xs text-slate-600 shrink-0">{edu.period}</span>
                      </div>
                    ))}
                </div>
              </section>
            )}

            {parsedSkills.length > 0 && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Skills
                </h3>
                <p className="text-slate-700">{parsedSkills.join(' · ')}</p>
              </section>
            )}

            {draft.internships.some((i) => i.role || i.organization) && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1.5 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Internships &amp; Experience
                </h3>
                <div className="space-y-2">
                  {draft.internships
                    .filter((i) => i.role || i.organization)
                    .map((intern, idx) => (
                      <div key={idx}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-semibold text-slate-900">
                            {intern.role}
                            {intern.organization ? ` — ${intern.organization}` : ''}
                          </p>
                          <span className="text-xs text-slate-600 shrink-0">{intern.duration}</span>
                        </div>
                        {intern.highlights && (
                          <p className="text-slate-700 whitespace-pre-line mt-0.5">{intern.highlights}</p>
                        )}
                      </div>
                    ))}
                </div>
              </section>
            )}

            {draft.projects.some((p) => p.name || p.description) && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1.5 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Projects
                </h3>
                <div className="space-y-2">
                  {draft.projects
                    .filter((p) => p.name || p.description)
                    .map((proj, idx) => (
                      <div key={idx}>
                        <p className="font-semibold text-slate-900">
                          {proj.name}
                          {proj.techStack && (
                            <span className="font-normal text-slate-600"> ({proj.techStack})</span>
                          )}
                        </p>
                        {proj.description && (
                          <p className="text-slate-700 whitespace-pre-line">{proj.description}</p>
                        )}
                      </div>
                    ))}
                </div>
              </section>
            )}

            {draft.certifications.some((c) => c.name) && (
              <section className="mb-4">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Certifications
                </h3>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                  {draft.certifications
                    .filter((c) => c.name)
                    .map((c, idx) => (
                      <li key={idx}>
                        {c.name}
                        {c.issuer ? ` — ${c.issuer}` : ''}
                        {c.year ? ` (${c.year})` : ''}
                      </li>
                    ))}
                </ul>
              </section>
            )}

            {draft.achievements.length > 0 && (
              <section>
                <h3
                  className={`text-xs font-bold uppercase tracking-wider mb-1 ${
                    template === 'modern' ? 'text-indigo-700' : 'text-slate-800'
                  }`}
                >
                  Achievements
                </h3>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                  {draft.achievements.map((a, idx) => (
                    <li key={idx}>{a}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
