export type EducationLevel =
  | 'Class 10'
  | 'Class 11–12'
  | 'Undergraduate'
  | 'Graduate'
  | 'Working Professional';

export type AgeGroup = 'under_18' | '18_or_above' | 'unspecified';

export interface CareerSuggestion {
  careerTitle: string;
  category: string;
  reason: string;
  targetExam: string;
  sector: 'Government' | 'Entrance' | 'Private';
}

export interface RoadmapStep {
  stepNumber: number;
  title: string;
  duration: string;
  examNeeded: string;
  description: string;
  milestoneType: 'School' | 'Exam' | 'Degree' | 'Experience' | 'Career';
}

export interface BackupPath {
  label: 'Plan B' | 'Plan C';
  title: string;
  triggerCondition: string;
  colorTheme: 'amber' | 'teal';
  steps: {
    title: string;
    duration: string;
    examNeeded: string;
    description: string;
  }[];
}

export interface CareerRoadmap {
  id: string;
  userId: string;
  careerTitle: string;
  category: string;
  reason: string;
  educationLevel: string;
  targetExam: string;
  steps: RoadmapStep[];
  backupPaths: BackupPath[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamDeadlines {
  applicationStart: string;
  applicationEnd: string;
  examDate: string;
  resultDate: string;
  nextDeadlineIso: string;
  nextDeadlineLabel: string;
  ageLimit: string;
  attemptLimit: string;
  verificationNote: string;
}

export interface ExamDetailsInfo {
  eligibility: string;
  pattern: string;
  markingScheme: string;
  durationMinutes: string;
  totalMarks: string;
  negativeMarking: string;
}

export interface SyllabusTopic {
  id: string;
  title: string;
  subtopics: string[];
  estimatedHours: number;
  importance: 'High' | 'Medium' | 'Foundational';
}

export interface SyllabusSubject {
  id: string;
  name: string;
  description: string;
  topics: SyllabusTopic[];
}

export interface ExamSourceLink {
  title: string;
  url: string;
}

export interface ExamPreparation {
  id: string;
  userId: string;
  examName: string;
  conductingBody: string;
  officialWebsite: string;
  careerTitle: string;
  deadlines: ExamDeadlines;
  details: ExamDetailsInfo;
  syllabus: SyllabusSubject[];
  completedTopics: string[];
  sources: ExamSourceLink[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyNoteExample {
  problem: string;
  solution: string;
}

export interface StudyNote {
  id: string;
  userId: string;
  examId: string;
  examName: string;
  subjectName: string;
  topicId: string;
  topicTitle: string;
  overview: string;
  coreConceptsMarkdown: string;
  workedExamples: StudyNoteExample[];
  commonMistakes: string[];
  quickRevisionPoints: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PreviousPaperQuestion {
  questionNumber: number;
  subject: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface PreviousPaperSet {
  id: string;
  userId: string;
  examId: string;
  examName: string;
  year: string;
  disclaimer: string;
  officialSources: ExamSourceLink[];
  questions: PreviousPaperQuestion[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MockDifficulty = 'Easy' | 'Moderate' | 'Hard';
export type MockMode = 'topic' | 'full' | 'weak-retake';
export type ProficiencyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface MockQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  topicTag: string;
  explanation: string;
  selectedIndex?: number | null;
  markedForReview?: boolean;
}

export interface MockTestAttempt {
  id: string;
  userId: string;
  examId: string;
  examName: string;
  subjectName: string;
  topicTitle: string;
  mode: MockMode;
  difficulty: MockDifficulty;
  questionCount: number;
  score: number;
  accuracy: number;
  timeTakenSeconds: number;
  level: ProficiencyLevel;
  strongTopics: string[];
  weakTopics: string[];
  whatToStudyNext: string;
  questions: MockQuestion[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  educationLevel: string;
  activeRoadmapId: string;
  activeExamId: string;
  darkMode: boolean;
  targetGoal?: string;
  bio?: string;
  ageGroup?: AgeGroup;
  consentAccepted?: boolean;
  consentUpdatedAt?: string;
  parentalConsentConfirmed?: boolean;
  deletionRequestedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
  attachmentPreview?: string;
  timestamp: string;
}

// --- Phase 4 Types ---

export type PlannerPriority = 'High' | 'Medium' | 'Low';
export type PlannerStatus = 'pending' | 'completed';

export interface PlannerTask {
  id: string;
  userId: string;
  subject: string;
  topic: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  priority: PlannerPriority;
  status: PlannerStatus;
  estimatedMinutes: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MentorMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  text: string;
  followUpQuestions: string[];
  suggestedCareers: string[];
  recommendedExams: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ResumeTemplate = 'classic' | 'modern' | 'compact';

export interface ResumeEducation {
  institution: string;
  degree: string;
  period: string;
  grade: string;
}

export interface ResumeProject {
  name: string;
  techStack: string;
  description: string;
  link: string;
}

export interface ResumeCertification {
  name: string;
  issuer: string;
  year: string;
}

export interface ResumeInternship {
  role: string;
  organization: string;
  duration: string;
  highlights: string;
}

export interface ResumeContactProfile {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  linkedin: string;
  githubOrPortfolio: string;
}

export interface StudentResume {
  id: string;
  userId: string;
  title: string;
  template: ResumeTemplate;
  profile: ResumeContactProfile;
  summary: string;
  education: ResumeEducation[];
  skills: string[];
  projects: ResumeProject[];
  certifications: ResumeCertification[];
  internships: ResumeInternship[];
  achievements: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InterviewTrack = 'Technical' | 'HR';
export type InterviewDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface InterviewSession {
  id: string;
  userId: string;
  track: InterviewTrack;
  topic: string;
  difficulty: InterviewDifficulty;
  question: string;
  studentAnswer: string;
  feedback: string;
  modelAnswer: string;
  conceptExplanation: string;
  strengths: string[];
  improvements: string[];
  score: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}
