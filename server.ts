import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function getAiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets.'),
      { statusCode: 503 }
    );
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const audioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return { ai, audioAi };
}

type InteractionParams = Parameters<GoogleGenAI['interactions']['create']>[0];

function extractErrorDetails(err: unknown): { status: number; message: string } {
  const errObj = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    error?: { error?: { message?: string }; message?: string };
  };
  const status = Number(errObj?.statusCode || errObj?.status) || 500;
  const nestedMsg = errObj?.error?.error?.message || errObj?.error?.message;
  const rawMsg = nestedMsg || (err instanceof Error ? err.message : String(err));

  if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    return {
      status: status === 500 ? 403 : status,
      message: `Gemini API key error: ${rawMsg}`,
    };
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('Rate limit') || rawMsg.includes('quota')) {
    return {
      status: 429,
      message: rawMsg,
    };
  }
  if (status === 404 || rawMsg.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `Gemini model or endpoint not found: ${rawMsg}`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg || 'Unexpected error calling Gemini API.',
  };
}

type NonStreamInteraction = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { output_text?: string }
>;

async function createInteractionWithFallback(
  params: Omit<InteractionParams, 'model' | 'stream'> & { model?: string }
): Promise<NonStreamInteraction> {
  const { ai } = getAiClients();
  const initialModel = params.model || PRIMARY_MODEL;

  try {
    return (await ai.interactions.create(
      { ...params, model: initialModel, stream: false } as InteractionParams,
      { maxRetries: 0 }
    )) as NonStreamInteraction;
  } catch (err) {
    const { status } = extractErrorDetails(err);
    if (status === 429 && initialModel !== FALLBACK_MODEL) {
      return (await ai.interactions.create(
        { ...params, model: FALLBACK_MODEL, stream: false } as InteractionParams,
        { maxRetries: 0 }
      )) as NonStreamInteraction;
    }
    throw err;
  }
}

function parseJsonResponse<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function slugifyId(input: string, maxLen = 40): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen) || 'item'
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      primaryModel: PRIMARY_MODEL,
      fallbackModel: FALLBACK_MODEL,
    });
  });

  // 1. Suggest 4 suitable careers
  app.post('/api/ai/suggest-careers', async (req: Request, res: Response) => {
    try {
      const { educationLevel, interests, favoriteSubjects, strengths, customGoal } = req.body ?? {};
      if (!educationLevel) {
        return res.status(400).json({ error: 'Please select your education level.' });
      }

      const prompt = customGoal
        ? `A student at "${educationLevel}" level already has a goal in mind: "${customGoal}".
Interests: ${interests || 'Not specified'}
Favorite subjects: ${favoriteSubjects || 'Not specified'}
Strengths: ${strengths || 'Not specified'}

Suggest exactly 4 career options centered on their goal and realistic adjacent paths:
- Option 1 must directly match or refine their stated goal ("${customGoal}") with the exact real-world exam or entry path.
- Ensure the 4 options overall cover a diverse, realistic mix including Government careers & exams (such as UPSC CSE / IAS / IPS, SSC CGL, IBPS PO / SBI PO, RRB NTPC, NDA / CDS, State PSC), Entrance exams (such as GATE, JEE, NEET, CAT, CLAT), and Private-sector careers as relevant.
- Never invent fictional exam names. Only cite genuine, established exams.`
        : `A student is deciding their career path.
Education level: ${educationLevel}
Interests: ${interests || 'General exploration'}
Favorite subjects: ${favoriteSubjects || 'Balanced'}
Strengths: ${strengths || 'Problem solving'}

Suggest exactly 4 suitable career options tailored to this student.
CRITICAL REQUIREMENTS:
- Across the 4 suggestions, include a well-balanced mix of:
  1. Government careers & exams (e.g., UPSC Civil Services IAS/IPS, SSC CGL, Banking IBPS/SBI PO, Railways RRB, Defence NDA/CDS, or State PSC)
  2. Competitive entrance exams (e.g., GATE, JEE, NEET, CAT, CLAT, CUET)
  3. Private-sector careers (e.g., Software Engineering, Data Science, Product Design, Finance)
- Give a crisp, encouraging reason (2-3 sentences) explaining why each fits the student's profile.
- Never invent fictional exam names. Only name real, established exams.`;

      const interaction = await createInteractionWithFallback({
        input: prompt,
        system_instruction:
          'You are PathFinder AI, an accurate student career counselor. Always cite real exams and realistic pathways. Never invent fake exams.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    careerTitle: { type: 'string' },
                    category: { type: 'string' },
                    reason: { type: 'string' },
                    targetExam: { type: 'string' },
                    sector: { type: 'string', enum: ['Government', 'Entrance', 'Private'] },
                  },
                  required: ['careerTitle', 'category', 'reason', 'targetExam', 'sector'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const data = parseJsonResponse<{ suggestions: unknown[] }>(interaction.output_text);
      return res.json({ suggestions: (data.suggestions ?? []).slice(0, 4) });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 2. Generate visual career route map + Plan B & Plan C backup paths
  app.post('/api/ai/generate-roadmap', async (req: Request, res: Response) => {
    try {
      const { careerTitle, category, educationLevel, targetExam } = req.body ?? {};
      if (!careerTitle) {
        return res.status(400).json({ error: 'Career title is required.' });
      }

      const prompt = `Create a clear, step-by-step career route map for a student currently at "${educationLevel || 'Class 12 / Undergraduate'}" aiming for "${careerTitle}" (Category: ${category || 'General'}, Primary Exam: ${targetExam || 'Relevant exam/portfolio'}).

Requirements:
1. Primary Route Map ("steps"): 5 to 7 sequential stages from their current stage through exams, degrees, internships/training, to landing the role. Each step must state:
   - stepNumber (1..N)
   - title (short milestone name)
   - duration (e.g., "1–2 Years", "6 Months")
   - examNeeded (real exam name, or "None / Portfolio & Interviews" for private-sector steps)
   - description (practical 1-2 sentence action plan)
   - milestoneType ("School", "Exam", "Degree", "Experience", or "Career")
2. Backup Paths ("backupPaths"): Exactly 2 realistic backup plans:
   - First item: label "Plan B", colorTheme "amber", triggerCondition (e.g., "If you miss the main exam cutoff or want a parallel safety option") with 3-4 concise steps.
   - Second item: label "Plan C", colorTheme "teal", triggerCondition (e.g., "Alternative skill-based or lateral entry career route") with 3-4 concise steps.
Never invent fictional exams.`;

      const interaction = await createInteractionWithFallback({
        input: prompt,
        system_instruction:
          'You are PathFinder AI, an expert academic and career planner. Provide accurate, practical steps and real exams only.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    stepNumber: { type: 'integer' },
                    title: { type: 'string' },
                    duration: { type: 'string' },
                    examNeeded: { type: 'string' },
                    description: { type: 'string' },
                    milestoneType: { type: 'string', enum: ['School', 'Exam', 'Degree', 'Experience', 'Career'] },
                  },
                  required: ['stepNumber', 'title', 'duration', 'examNeeded', 'description', 'milestoneType'],
                },
              },
              backupPaths: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string', enum: ['Plan B', 'Plan C'] },
                    title: { type: 'string' },
                    triggerCondition: { type: 'string' },
                    colorTheme: { type: 'string', enum: ['amber', 'teal'] },
                    steps: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          duration: { type: 'string' },
                          examNeeded: { type: 'string' },
                          description: { type: 'string' },
                        },
                        required: ['title', 'duration', 'examNeeded', 'description'],
                      },
                    },
                  },
                  required: ['label', 'title', 'triggerCondition', 'colorTheme', 'steps'],
                },
              },
            },
            required: ['steps', 'backupPaths'],
          },
        },
      });

      const data = parseJsonResponse<{ steps: unknown[]; backupPaths: unknown[] }>(interaction.output_text);
      return res.json(data);
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 3. Exam details, deadlines (with optional search grounding), official URL, and syllabus
  app.post('/api/ai/exam-details', async (req: Request, res: Response) => {
    try {
      const { examName, careerTitle } = req.body ?? {};
      if (!examName) {
        return res.status(400).json({ error: 'Exam name is required.' });
      }

      const todayStr = new Date().toISOString().split('T')[0];
      const sources: Array<{ title: string; url: string }> = [];
      let researchNotes = '';

      // Best-effort Google Search grounding; falls back cleanly if search quota is unavailable
      try {
        const grounded = await createInteractionWithFallback({
          input: `Today's date is ${todayStr}. Search for verified official information about the "${examName}" exam (related to career: "${careerTitle || examName}").
Find official conducting body, official portal URL, latest key dates (application start/end, exam date, result date), age limit, attempt limit, eligibility, pattern, and marking scheme.`,
          tools: [{ type: 'google_search' }],
          store: false,
        });
        researchNotes = grounded.output_text || '';
        const seenUrls = new Set<string>();
        for (const step of grounded.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                    seenUrls.add(ann.url);
                    sources.push({
                      title: (ann.title || ann.url).slice(0, 120),
                      url: ann.url.slice(0, 450),
                    });
                  }
                }
              }
            }
          }
        }
      } catch {
        // Proceed without search grounding; strict prompt rules below forbid inventing dates
        researchNotes = '';
      }

      const structured = await createInteractionWithFallback({
        input: `Provide verified official structure, eligibility, pattern, and complete syllabus for "${examName}" (career: "${careerTitle || examName}"). Today is ${todayStr}.
${researchNotes ? `\nLive search findings:\n${researchNotes}` : ''}

CRITICAL RULES:
- NEVER invent exam dates. If an exact upcoming date is uncertain or not confirmed in live search findings, write "Check official website (TBA)" for that date field and set "nextDeadlineIso" to "".
- If a clear upcoming YYYY-MM-DD deadline is confirmed after ${todayStr}, set "nextDeadlineIso" to that YYYY-MM-DD date and "nextDeadlineLabel" accordingly.
- Set "officialWebsite" to the genuine official portal URL (starting with https://).
- Organize the syllabus into 4 to 6 major subjects, each with 4 to 6 specific study topics.`,
        system_instruction:
          'Output accurate exam structure and syllabus JSON. Never fabricate dates or fake URLs. Include a clear verificationNote reminding students to verify on the official website.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              examName: { type: 'string' },
              conductingBody: { type: 'string' },
              officialWebsite: { type: 'string' },
              deadlines: {
                type: 'object',
                properties: {
                  applicationStart: { type: 'string' },
                  applicationEnd: { type: 'string' },
                  examDate: { type: 'string' },
                  resultDate: { type: 'string' },
                  nextDeadlineIso: { type: 'string' },
                  nextDeadlineLabel: { type: 'string' },
                  ageLimit: { type: 'string' },
                  attemptLimit: { type: 'string' },
                  verificationNote: { type: 'string' },
                },
                required: [
                  'applicationStart',
                  'applicationEnd',
                  'examDate',
                  'resultDate',
                  'nextDeadlineIso',
                  'nextDeadlineLabel',
                  'ageLimit',
                  'attemptLimit',
                  'verificationNote',
                ],
              },
              details: {
                type: 'object',
                properties: {
                  eligibility: { type: 'string' },
                  pattern: { type: 'string' },
                  markingScheme: { type: 'string' },
                  durationMinutes: { type: 'string' },
                  totalMarks: { type: 'string' },
                  negativeMarking: { type: 'string' },
                },
                required: [
                  'eligibility',
                  'pattern',
                  'markingScheme',
                  'durationMinutes',
                  'totalMarks',
                  'negativeMarking',
                ],
              },
              syllabus: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    description: { type: 'string' },
                    topics: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          subtopics: { type: 'array', items: { type: 'string' } },
                          estimatedHours: { type: 'integer' },
                          importance: { type: 'string', enum: ['High', 'Medium', 'Foundational'] },
                        },
                        required: ['title', 'subtopics', 'estimatedHours', 'importance'],
                      },
                    },
                  },
                  required: ['name', 'description', 'topics'],
                },
              },
            },
            required: ['examName', 'conductingBody', 'officialWebsite', 'deadlines', 'details', 'syllabus'],
          },
        },
      });

      const parsed = parseJsonResponse<{
        examName: string;
        conductingBody: string;
        officialWebsite: string;
        deadlines: Record<string, string>;
        details: Record<string, string>;
        syllabus: Array<{
          name: string;
          description: string;
          topics: Array<{
            title: string;
            subtopics: string[];
            estimatedHours: number;
            importance: 'High' | 'Medium' | 'Foundational';
          }>;
        }>;
      }>(structured.output_text);

      const syllabusWithIds = (parsed.syllabus ?? []).slice(0, 15).map((subj, sIdx) => {
        const sId = `sub_${sIdx + 1}_${slugifyId(subj.name, 24)}`;
        return {
          id: sId,
          name: subj.name,
          description: subj.description,
          topics: (subj.topics ?? []).slice(0, 12).map((top, tIdx) => ({
            id: `${sId}_t_${tIdx + 1}_${slugifyId(top.title, 24)}`,
            title: top.title,
            subtopics: (top.subtopics ?? []).slice(0, 8),
            estimatedHours: Math.max(1, Math.min(60, Number(top.estimatedHours) || 4)),
            importance: top.importance || 'Medium',
          })),
        };
      });

      return res.json({
        examName: parsed.examName || examName,
        conductingBody: parsed.conductingBody || 'Official Examination Authority',
        officialWebsite: parsed.officialWebsite || (sources[0]?.url ?? 'https://www.india.gov.in'),
        deadlines: parsed.deadlines,
        details: parsed.details,
        syllabus: syllabusWithIds,
        sources: sources.slice(0, 6),
      });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 4. Generate comprehensive study notes for a syllabus topic
  app.post('/api/ai/study-notes', async (req: Request, res: Response) => {
    try {
      const { examName, subjectName, topicTitle, subtopics } = req.body ?? {};
      if (!examName || !topicTitle) {
        return res.status(400).json({ error: 'Exam name and topic title are required.' });
      }

      const prompt = `Write comprehensive, student-friendly exam preparation study notes for:
Exam: ${examName}
Subject: ${subjectName || 'Core Subject'}
Topic: ${topicTitle}
Subtopics to cover: ${Array.isArray(subtopics) && subtopics.length > 0 ? subtopics.join(', ') : topicTitle}

Include:
1. "overview": Clear 2-3 sentence summary explaining why this topic matters in ${examName}.
2. "coreConceptsMarkdown": Well-structured, thorough study notes in Markdown (headings, bullet points, definitions, rules/formulas, comparisons, memory tricks) written in clear, simple language.
3. "workedExamples": 2 to 3 solved examples or exam-style scenarios with step-by-step solutions.
4. "commonMistakes": 3 to 5 common mistakes students make on this topic and how to avoid them.
5. "quickRevisionPoints": 4 to 6 crisp last-minute revision takeaways.`;

      const interaction = await createInteractionWithFallback({
        input: prompt,
        system_instruction:
          'You are an expert tutor creating crystal-clear, thorough study notes for competitive and entrance exams.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              overview: { type: 'string' },
              coreConceptsMarkdown: { type: 'string' },
              workedExamples: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    problem: { type: 'string' },
                    solution: { type: 'string' },
                  },
                  required: ['problem', 'solution'],
                },
              },
              commonMistakes: { type: 'array', items: { type: 'string' } },
              quickRevisionPoints: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'overview',
              'coreConceptsMarkdown',
              'workedExamples',
              'commonMistakes',
              'quickRevisionPoints',
            ],
          },
        },
      });

      const data = parseJsonResponse(interaction.output_text);
      return res.json(data);
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 5. Previous year pattern practice questions + official download portals
  app.post('/api/ai/previous-papers', async (req: Request, res: Response) => {
    try {
      const { examName, year, subjectFilter } = req.body ?? {};
      if (!examName || !year) {
        return res.status(400).json({ error: 'Exam name and year are required.' });
      }

      const officialSources: Array<{ title: string; url: string }> = [];
      try {
        const searchRes = await createInteractionWithFallback({
          input: `Find official government or examination board webpage links where students can download authentic previous year question papers for "${examName}".`,
          tools: [{ type: 'google_search' }],
          store: false,
        });

        const seen = new Set<string>();
        for (const step of searchRes.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                    seen.add(ann.url);
                    officialSources.push({
                      title: (ann.title || 'Official Question Paper Archive').slice(0, 120),
                      url: ann.url.slice(0, 450),
                    });
                  }
                }
              }
            }
          }
        }
      } catch {
        // Fallback: model provides known official exam portal URL without inventing fake links
      }

      const interaction = await createInteractionWithFallback({
        input: `Generate 10 high-quality practice questions modeled in the exact style, difficulty, and pattern of "${examName}" (${year} cycle)${subjectFilter ? ` focusing on ${subjectFilter}` : ' across core exam subjects'}.
IMPORTANT:
- Do NOT claim these are verbatim leaked papers; they are original practice questions based on past patterns.
- Provide 4 options per question, the zero-based correctIndex (0-3), subject name, and a clear explanation.
- Include the official portal link(s) for downloading real past papers if known.`,
        system_instruction:
          'Generate exam-accurate practice questions based on past exam patterns. Never fabricate fake official URLs.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              disclaimer: { type: 'string' },
              officialPortalUrl: { type: 'string' },
              officialPortalTitle: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    questionNumber: { type: 'integer' },
                    subject: { type: 'string' },
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['questionNumber', 'subject', 'question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['disclaimer', 'officialPortalUrl', 'officialPortalTitle', 'questions'],
          },
        },
      });

      const parsed = parseJsonResponse<{
        disclaimer: string;
        officialPortalUrl?: string;
        officialPortalTitle?: string;
        questions: unknown[];
      }>(interaction.output_text);

      const finalSources =
        officialSources.length > 0
          ? officialSources.slice(0, 5)
          : parsed.officialPortalUrl?.startsWith('https://')
            ? [{ title: parsed.officialPortalTitle || `${examName} Official Portal`, url: parsed.officialPortalUrl }]
            : [];

      return res.json({
        disclaimer:
          parsed.disclaimer ||
          `Practice questions based on past patterns of ${examName} (${year}). Download authentic official question papers from the official portal links below.`,
        officialSources: finalSources,
        questions: (parsed.questions ?? []).slice(0, 15),
      });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 6. Generate fresh mock test questions
  app.post('/api/ai/generate-mock-test', async (req: Request, res: Response) => {
    try {
      const { examName, subjectName, topicTitle, difficulty, questionCount, mode, weakTopics, allTopics } =
        req.body ?? {};

      const count = [10, 20, 30].includes(Number(questionCount)) ? Number(questionCount) : 10;
      const diff = ['Easy', 'Moderate', 'Hard'].includes(difficulty) ? difficulty : 'Moderate';
      const testMode = ['topic', 'full', 'weak-retake'].includes(mode) ? mode : 'topic';

      const uniquenessToken = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      let scopeInstruction = '';
      if (testMode === 'full') {
        scopeInstruction = `This is a FULL-LENGTH mixed mock test covering multiple subjects and topics of "${examName}".
Available topics to mix evenly across the test: ${Array.isArray(allTopics) && allTopics.length > 0 ? allTopics.slice(0, 25).join(', ') : 'All core syllabus subjects'}.`;
      } else if (testMode === 'weak-retake') {
        scopeInstruction = `This is a targeted WEAK TOPICS RETAKE mock test for "${examName}".
Focus heavily on helping the student master these weak topics: ${Array.isArray(weakTopics) && weakTopics.length > 0 ? weakTopics.join(', ') : topicTitle}.`;
      } else {
        scopeInstruction = `This is a focused TOPIC-WISE mock test for:
Exam: "${examName}"
Subject: "${subjectName}"
Topic: "${topicTitle}"`;
      }

      const prompt = `Generate a brand-new set of exactly ${count} multiple-choice questions.
Unique generation seed: ${uniquenessToken} (produce completely fresh, varied questions).
${scopeInstruction}
Difficulty level: ${diff}

Rules:
- Every question must have exactly 4 distinct options.
- "correctIndex" must be an integer 0, 1, 2, or 3.
- "topicTag" must name the specific sub-topic or topic tested (concise, <= 60 chars).
- "explanation" must give a clear step-by-step reason why the correct answer is right and why distractors are wrong.`;

      const interaction = await createInteractionWithFallback({
        input: prompt,
        system_instruction:
          'You are an exam question author creating fresh, accurate, unambiguous multiple-choice mock test questions.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    topicTag: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctIndex', 'topicTag', 'explanation'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = parseJsonResponse<{
        questions: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          topicTag: string;
          explanation: string;
        }>;
      }>(interaction.output_text);

      const formatted = (parsed.questions ?? []).slice(0, count).map((q, idx) => ({
        id: `q_${idx + 1}_${Date.now()}`,
        question: q.question,
        options: (q.options ?? []).slice(0, 4),
        correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
        topicTag: (q.topicTag || topicTitle || 'General').slice(0, 80),
        explanation: q.explanation,
        selectedIndex: null,
        markedForReview: false,
      }));

      if (formatted.length === 0) {
        return res.status(500).json({ error: 'Could not generate questions. Please retry.' });
      }

      return res.json({ questions: formatted });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 7. Doubt assistant (supports text, images/PDFs, conversation history, active career/exam context)
  app.post('/api/ai/doubt-assistant', async (req: Request, res: Response) => {
    try {
      const { message, careerContext, examContext, history, fileData } = req.body ?? {};
      if (!message && !fileData) {
        return res.status(400).json({ error: 'Please type a question or attach an image/file.' });
      }

      const systemInstruction = `You are PathFinder AI Doubt Assistant, a patient, friendly tutor helping a student step by step.
Student's current career goal: ${careerContext || 'Exploring careers'}
Student's current target exam: ${examContext || 'General study'}
Instructions:
- Explain in simple, clear language, breaking solutions down step by step.
- Relate tips to their current exam/career when helpful.
- If the student uploads an image or PDF (e.g., a textbook page or exam question), read it carefully, solve or explain it clearly, and point out key concepts.`;

      const historyTurns: Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }> = [];
      if (Array.isArray(history)) {
        for (const item of history.slice(-8)) {
          if (item?.text && (item.role === 'user' || item.role === 'assistant')) {
            historyTurns.push({
              type: item.role === 'user' ? 'user_input' : 'model_output',
              content: [{ type: 'text', text: String(item.text).slice(0, 4000) }],
            });
          }
        }
      }

      const currentBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      if (fileData?.base64 && fileData?.mimeType) {
        const mime = String(fileData.mimeType);
        if (mime.startsWith('image/')) {
          currentBlocks.push({
            type: 'image',
            mime_type: mime,
            data: String(fileData.base64),
          });
        } else {
          currentBlocks.push({
            type: 'document',
            mime_type: mime,
            data: String(fileData.base64),
          });
        }
      }

      currentBlocks.push({
        type: 'text',
        text: message || 'Please examine the attached study material or question and explain it step by step.',
      });

      const inputPayload =
        historyTurns.length > 0
          ? [...historyTurns, { type: 'user_input' as const, content: currentBlocks }]
          : currentBlocks;

      const interaction = await createInteractionWithFallback({
        input: inputPayload as unknown as string,
        system_instruction: systemInstruction,
        store: false,
      });

      return res.json({
        reply: interaction.output_text || 'I could not generate an explanation for that. Please try rephrasing.',
      });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 8. Text-to-Speech via Gemini TTS (v1beta audioAi)
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    try {
      const { text } = req.body ?? {};
      if (!text) {
        return res.status(400).json({ error: 'Text is required for speech playback.' });
      }

      const { audioAi } = getAiClients();
      const cleanText = String(text)
        .replace(/[#*_`>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1500);

      const interaction = await audioAi.interactions.create(
        {
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: cleanText,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: 'Warm, clear, encouraging tutor explaining concepts to a student',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: 'en-US',
                voice: 'Kore',
              },
            ],
          },
          store: false,
        },
        { maxRetries: 0 }
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(500).json({ error: 'Audio output unavailable.' });
      }
      return res.json({ audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // 9. Audio transcription via Gemini Transcribe (v1beta audioAi)
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType } = req.body ?? {};
      if (!audioBase64) {
        return res.status(400).json({ error: 'Audio recording is required.' });
      }

      const { audioAi } = getAiClients();
      const interaction = await audioAi.interactions.create(
        {
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: String(audioBase64),
              mime_type: String(mimeType || 'audio/webm'),
            },
            {
              type: 'text',
              text: 'Transcribe the student spoken question accurately in plain text.',
            },
          ],
          store: false,
        },
        { maxRetries: 0 }
      );

      return res.json({ text: (interaction.output_text || '').trim() });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      return res.status(status).json({ error: message });
    }
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PathFinder AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
