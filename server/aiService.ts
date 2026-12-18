import { GoogleGenAI } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_INTERACTION_TIMEOUT_MS = 25000;
const SEARCH_TIMEOUT_MS = 7000;

let searchQuotaCooldownUntil = 0;
let primaryQuotaCooldownUntil = 0;

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 22;
const requestWindows = new Map<string, number[]>();

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = (clientKey || 'default').slice(0, 80);
  const timestamps = (requestWindows.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(5, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    requestWindows.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  requestWindows.set(key, timestamps);
  if (requestWindows.size > 500) {
    for (const [k, list] of requestWindows.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        requestWindows.delete(k);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getAiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets or Vercel Environment Variables.'),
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
type ModelInteractionInput = Omit<InteractionParams, 'model' | 'stream'> & {
  model?: string;
  generation_config?: Record<string, unknown>;
};
type NonStreamInteraction = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { output_text?: string }
>;

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; code?: string };
  const msg = String(e.message || '').toLowerCase();
  return (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    e.name === 'APIConnectionTimeoutError' ||
    e.code === 'ABORT_ERR' ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('aborted')
  );
}

export function extractErrorDetails(err: unknown): { status: number; message: string } {
  if (isTimeoutError(err)) {
    return {
      status: 504,
      message: 'The AI service took too long to respond. Please try again.',
    };
  }

  const errObj = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    error?: { error?: { message?: string }; message?: string };
  };
  const status = Number(errObj?.statusCode || errObj?.status) || 500;
  const nestedMsg = errObj?.error?.error?.message || errObj?.error?.message;
  const rawMsg = nestedMsg || (err instanceof Error ? err.message : String(err));

  if (
    status === 401 ||
    status === 403 ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED')
  ) {
    return {
      status: status === 500 ? 403 : status,
      message: `Gemini API key error: ${rawMsg}`,
    };
  }
  if (
    status === 429 ||
    rawMsg.includes('RESOURCE_EXHAUSTED') ||
    rawMsg.includes('Rate limit') ||
    rawMsg.includes('quota')
  ) {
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callSingleInteraction(
  params: ModelInteractionInput & { model: string },
  timeoutMs: number
): Promise<NonStreamInteraction> {
  const { ai } = getAiClients();
  return (await ai.interactions.create(
    { ...params, stream: false } as InteractionParams,
    { maxRetries: 0, timeout: timeoutMs }
  )) as NonStreamInteraction;
}

async function createInteractionWithFallback(
  params: ModelInteractionInput,
  timeoutMs = DEFAULT_INTERACTION_TIMEOUT_MS
): Promise<NonStreamInteraction> {
  const requestedInitial = params.model || PRIMARY_MODEL;
  const skipPrimary =
    requestedInitial === PRIMARY_MODEL && Date.now() < primaryQuotaCooldownUntil;
  const initialModel = skipPrimary ? FALLBACK_MODEL : requestedInitial;
  const secondaryModel = initialModel === FALLBACK_MODEL ? PRIMARY_MODEL : FALLBACK_MODEL;

  const isTransientStatus = (s: number) =>
    s === 500 || s === 502 || s === 503 || s === 504;
  const isFallbackableStatus = (s: number) =>
    s === 404 || s === 429 || isTransientStatus(s);

  let lastErr: unknown;

  // Step 1: Try initial model (or skip directly to fallback if primary hit daily quota recently)
  try {
    return await callSingleInteraction({ ...params, model: initialModel }, timeoutMs);
  } catch (err) {
    lastErr = err;
    const { status } = extractErrorDetails(err);
    if (initialModel === PRIMARY_MODEL && status === 429) {
      primaryQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
    }
    if (!isFallbackableStatus(status)) {
      throw err;
    }
  }

  // Step 2: Try secondary model (unless secondary is primary on quota cooldown)
  const canTrySecondary = !(
    secondaryModel === PRIMARY_MODEL && Date.now() < primaryQuotaCooldownUntil
  );
  if (canTrySecondary) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        await sleep(attempt === 1 ? 900 : 1600);
      }
      try {
        return await callSingleInteraction({ ...params, model: secondaryModel }, timeoutMs);
      } catch (err) {
        lastErr = err;
        const { status } = extractErrorDetails(err);
        if (!isTransientStatus(status)) {
          break;
        }
      }
    }
  } else {
    // Primary was skipped due to quota, so initialModel WAS FALLBACK_MODEL and failed transiently: retry fallback
    const { status: firstStatus } = extractErrorDetails(lastErr);
    if (isTransientStatus(firstStatus)) {
      for (let attempt = 0; attempt < 2; attempt++) {
        await sleep(attempt === 0 ? 900 : 1600);
        try {
          return await callSingleInteraction({ ...params, model: FALLBACK_MODEL }, timeoutMs);
        } catch (err) {
          lastErr = err;
          const { status } = extractErrorDetails(err);
          if (!isTransientStatus(status)) {
            break;
          }
        }
      }
    }
  }

  throw lastErr;
}

async function runOptionalSearch(
  input: string
): Promise<{ text: string; sources: Array<{ title: string; url: string }> }> {
  if (Date.now() < searchQuotaCooldownUntil) {
    return { text: '', sources: [] };
  }
  try {
    const res = await callSingleInteraction(
      {
        model: PRIMARY_MODEL,
        input,
        tools: [{ type: 'google_search' }],
        store: false,
      },
      SEARCH_TIMEOUT_MS
    );
    const sources: Array<{ title: string; url: string }> = [];
    const seenUrls = new Set<string>();
    for (const step of res.steps ?? []) {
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
    return { text: getInteractionText(res), sources };
  } catch (err) {
    const { status } = extractErrorDetails(err);
    if (status === 429) {
      searchQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
    }
    return { text: '', sources: [] };
  }
}

function getInteractionText(interaction: NonStreamInteraction): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  const steps = Array.isArray(interaction.steps) ? [...interaction.steps].reverse() : [];
  for (const step of steps) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      const text = step.content
        .filter((block): block is { type: 'text'; text: string } => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('\n')
        .trim();
      if (text) return text;
    }
  }
  return '';
}

function parseJsonResponse<T>(interaction: NonStreamInteraction): T {
  const rawText = getInteractionText(interaction);
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('AI returned an empty response. Please try again.');
  }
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

export function getHealthStatus() {
  return {
    ok: true,
    hasGeminiKey: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
    primaryModel: PRIMARY_MODEL,
    fallbackModel: FALLBACK_MODEL,
  };
}

export interface ApiResult {
  status: number;
  data: unknown;
}

export async function handleAiAction(
  action: string,
  body: Record<string, unknown>,
  clientKey = 'default'
): Promise<ApiResult> {
  if (action !== 'tts') {
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      return {
        status: 429,
        data: {
          error: `Free-tier AI request limit reached. Please wait ${rate.retryAfterSec} seconds before making another AI request.`,
        },
      };
    }
  }

  try {
    switch (action) {
      case 'suggest-careers': {
        const { educationLevel, interests, favoriteSubjects, strengths, customGoal } = body ?? {};
        if (!educationLevel) {
          return { status: 400, data: { error: 'Please select your education level.' } };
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
            'You are Career Boost, an accurate student career counselor. Always cite real exams and realistic pathways. Never invent fake exams.',
          generation_config: { thinking_level: 'low' },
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

        const data = parseJsonResponse<{ suggestions: unknown[] }>(interaction);
        return { status: 200, data: { suggestions: (data.suggestions ?? []).slice(0, 4) } };
      }

      case 'generate-roadmap': {
        const { careerTitle, category, educationLevel, targetExam } = body ?? {};
        if (!careerTitle) {
          return { status: 400, data: { error: 'Career title is required.' } };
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
            'You are Career Boost, an expert academic and career planner. Provide accurate, practical steps and real exams only.',
          generation_config: { thinking_level: 'low' },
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
                      milestoneType: {
                        type: 'string',
                        enum: ['School', 'Exam', 'Degree', 'Experience', 'Career'],
                      },
                    },
                    required: [
                      'stepNumber',
                      'title',
                      'duration',
                      'examNeeded',
                      'description',
                      'milestoneType',
                    ],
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

        const data = parseJsonResponse<{ steps: unknown[]; backupPaths: unknown[] }>(
          interaction
        );
        return { status: 200, data };
      }

      case 'exam-details': {
        const { examName, careerTitle } = body ?? {};
        if (!examName || typeof examName !== 'string' || !examName.trim()) {
          return { status: 400, data: { error: 'Exam name is required.' } };
        }

        const cleanExamName = examName.trim();
        const todayStr = new Date().toISOString().split('T')[0];
        const { text: researchNotes, sources } = await runOptionalSearch(
          `Today's date is ${todayStr}. Search for verified official information about the "${cleanExamName}" exam (related to career: "${careerTitle || cleanExamName}").
Find official conducting body, official portal URL, latest key dates (application start/end, exam date, result date), age limit, attempt limit, eligibility, pattern, and marking scheme.`
        );

        const structured = await createInteractionWithFallback({
          input: `Provide verified official structure, eligibility, pattern, and complete syllabus for "${cleanExamName}" (career: "${careerTitle || cleanExamName}"). Today is ${todayStr}.
${researchNotes ? `\nLive search findings:\n${researchNotes}` : ''}

CRITICAL RULES:
- NEVER invent exam dates. If an exact upcoming date is uncertain or not confirmed in live search findings, write "Check official website (TBA)" for that date field and set "nextDeadlineIso" to "".
- If a clear upcoming YYYY-MM-DD deadline is confirmed after ${todayStr}, set "nextDeadlineIso" to that YYYY-MM-DD date and "nextDeadlineLabel" accordingly.
- Set "officialWebsite" to the genuine official portal URL (starting with https://).
- Organize the syllabus into 4 to 5 major subjects, each with 4 to 5 specific study topics (keep subtopics concise: 3-5 items per topic).`,
          system_instruction:
            'Output accurate exam structure and syllabus JSON. Never fabricate dates or fake URLs. Include a clear verificationNote reminding students to verify on the official website.',
          generation_config: { thinking_level: 'low' },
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
                            importance: {
                              type: 'string',
                              enum: ['High', 'Medium', 'Foundational'],
                            },
                          },
                          required: ['title', 'subtopics', 'estimatedHours', 'importance'],
                        },
                      },
                    },
                    required: ['name', 'description', 'topics'],
                  },
                },
              },
              required: [
                'examName',
                'conductingBody',
                'officialWebsite',
                'deadlines',
                'details',
                'syllabus',
              ],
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
        }>(structured);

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

        return {
          status: 200,
          data: {
            examName: parsed.examName || cleanExamName,
            conductingBody: parsed.conductingBody || 'Official Examination Authority',
            officialWebsite:
              parsed.officialWebsite || (sources[0]?.url ?? 'https://www.india.gov.in'),
            deadlines: parsed.deadlines,
            details: parsed.details,
            syllabus: syllabusWithIds,
            sources: sources.slice(0, 6),
          },
        };
      }

      case 'study-notes': {
        const { examName, subjectName, topicTitle, subtopics } = body ?? {};
        if (!examName || !topicTitle) {
          return { status: 400, data: { error: 'Exam name and topic title are required.' } };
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

        const data = parseJsonResponse(interaction);
        return { status: 200, data };
      }

      case 'previous-papers': {
        const { examName, year, subjectFilter } = body ?? {};
        if (!examName || !year) {
          return { status: 400, data: { error: 'Exam name and year are required.' } };
        }

        const { sources: officialSources } = await runOptionalSearch(
          `Find official government or examination board webpage links where students can download authentic previous year question papers for "${examName}".`
        );

        const interaction = await createInteractionWithFallback({
          input: `Generate 10 high-quality practice questions modeled in the exact style, difficulty, and pattern of "${examName}" (${year} cycle)${subjectFilter ? ` focusing on ${subjectFilter}` : ' across core exam subjects'}.
IMPORTANT:
- Do NOT claim these are verbatim leaked papers; they are original practice questions based on past patterns.
- Provide 4 options per question, the zero-based correctIndex (0-3), subject name, and a clear explanation.
- Include the official portal link(s) for downloading real past papers if known.`,
          system_instruction:
            'Generate exam-accurate practice questions based on past exam patterns. Never fabricate fake official URLs.',
          generation_config: { thinking_level: 'low' },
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
                    required: [
                      'questionNumber',
                      'subject',
                      'question',
                      'options',
                      'correctIndex',
                      'explanation',
                    ],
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
        }>(interaction);

        const finalSources =
          officialSources.length > 0
            ? officialSources.slice(0, 5)
            : parsed.officialPortalUrl?.startsWith('https://')
              ? [
                  {
                    title: parsed.officialPortalTitle || `${examName} Official Portal`,
                    url: parsed.officialPortalUrl,
                  },
                ]
              : [];

        return {
          status: 200,
          data: {
            disclaimer:
              parsed.disclaimer ||
              `Practice questions based on past patterns of ${examName} (${year}). Download authentic official question papers from the official portal links below.`,
            officialSources: finalSources,
            questions: (parsed.questions ?? []).slice(0, 15),
          },
        };
      }

      case 'generate-mock-test': {
        const {
          examName,
          subjectName,
          topicTitle,
          difficulty,
          questionCount,
          mode,
          weakTopics,
          allTopics,
        } = body ?? {};

        const count = [10, 20, 30].includes(Number(questionCount)) ? Number(questionCount) : 10;
        const diff =
          typeof difficulty === 'string' && ['Easy', 'Moderate', 'Hard'].includes(difficulty)
            ? difficulty
            : 'Moderate';
        const testMode =
          typeof mode === 'string' && ['topic', 'full', 'weak-retake'].includes(mode)
            ? mode
            : 'topic';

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
          generation_config: { thinking_level: 'low' },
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
        }>(interaction);

        const formatted = (parsed.questions ?? []).slice(0, count).map((q, idx) => ({
          id: `q_${idx + 1}_${Date.now()}`,
          question: q.question,
          options: (q.options ?? []).slice(0, 4),
          correctIndex: Math.min(3, Math.max(0, Number(q.correctIndex) || 0)),
          topicTag: (q.topicTag || String(topicTitle || 'General')).slice(0, 80),
          explanation: q.explanation,
          selectedIndex: null,
          markedForReview: false,
        }));

        if (formatted.length === 0) {
          return { status: 500, data: { error: 'Could not generate questions. Please retry.' } };
        }

        return { status: 200, data: { questions: formatted } };
      }

      case 'doubt-assistant': {
        const { message, careerContext, examContext, history, fileData } = body ?? {};
        if (!message && !fileData) {
          return {
            status: 400,
            data: { error: 'Please type a question or attach an image/file.' },
          };
        }

        const systemInstruction = `You are Career Boost Doubt Assistant, a patient, friendly tutor helping a student step by step.
Student's current career goal: ${careerContext || 'Exploring careers'}
Student's current target exam: ${examContext || 'General study'}
Instructions:
- Explain in simple, clear language, breaking solutions down step by step.
- Relate tips to their current exam/career when helpful.
- If the student uploads an image or PDF (e.g., a textbook page or exam question), read it carefully, solve or explain it clearly, and point out key concepts.`;

        const historyTurns: Array<{
          type: 'user_input' | 'model_output';
          content: Array<{ type: 'text'; text: string }>;
        }> = [];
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

        const typedFileData = fileData as { base64?: string; mimeType?: string } | undefined;
        if (typedFileData?.base64 && typedFileData?.mimeType) {
          const mime = String(typedFileData.mimeType);
          if (mime.startsWith('image/')) {
            currentBlocks.push({
              type: 'image',
              mime_type: mime,
              data: String(typedFileData.base64),
            });
          } else {
            currentBlocks.push({
              type: 'document',
              mime_type: mime,
              data: String(typedFileData.base64),
            });
          }
        }

        currentBlocks.push({
          type: 'text',
          text:
            String(message || '') ||
            'Please examine the attached study material or question and explain it step by step.',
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

        return {
          status: 200,
          data: {
            reply:
              getInteractionText(interaction) ||
              'I could not generate an explanation for that. Please try rephrasing.',
          },
        };
      }

      case 'tts': {
        const { text } = body ?? {};
        if (!text) {
          return { status: 400, data: { error: 'Text is required for speech playback.' } };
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
              speech_config: [{ language: 'en-US', voice: 'Kore' }],
            },
            store: false,
          },
          { maxRetries: 0 }
        );

        const audio = interaction.output_audio;
        if (!audio?.data) {
          return { status: 500, data: { error: 'Audio output unavailable.' } };
        }
        return {
          status: 200,
          data: { audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' },
        };
      }

      case 'transcribe': {
        const { audioBase64, mimeType } = body ?? {};
        if (!audioBase64) {
          return { status: 400, data: { error: 'Audio recording is required.' } };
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

        return { status: 200, data: { text: (interaction.output_text || '').trim() } };
      }

      case 'career-mentor': {
        const { message, educationLevel, subjectsOrSkills, interests, history } = body ?? {};
        if (!message || typeof message !== 'string' || !message.trim()) {
          return { status: 400, data: { error: 'Please enter a career question for the AI Career Mentor.' } };
        }

        const historySnippet = Array.isArray(history)
          ? history
              .slice(-8)
              .map((h) => `${h?.role === 'assistant' ? 'Mentor' : 'Student'}: ${String(h?.text || '').slice(0, 600)}`)
              .join('\n')
          : '';

        const prompt = `Student Profile:
- Education Level: ${educationLevel || 'Not specified'}
- Subjects / Skills: ${subjectsOrSkills || 'Not specified'}
- Interests: ${interests || 'Not specified'}
${historySnippet ? `\nRecent Conversation:\n${historySnippet}\n` : ''}
Student's Question:
"${message.trim().slice(0, 2000)}"

Respond as an encouraging, structured Career Boost AI Career Mentor. Include where relevant:
1. Clear guidance answering the student's question in Markdown (concise sections, bullet points).
2. Career options matched to their skills/interests (covering Government paths like UPSC/SSC/Banking/Railways/Defence/State PSC, competitive exams like GATE/JEE/CAT/CLAT, AND Private-sector tech/business careers when relevant).
3. Required education, key entrance/government exams, realistic timeline/roadmap summary, and practical backup careers (Plan B).
4. Suggest 3 to 4 natural clickable follow-up questions the student might want to ask next.
Never invent fake exam names or guaranteed salaries/cutoffs.`;

        const interaction = await createInteractionWithFallback({
          input: prompt,
          system_instruction:
            'You are Career Boost AI Career Mentor. Give practical, realistic career advice covering government exams, entrance tests, and private-sector options with backup plans.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                reply: { type: 'string' },
                followUpQuestions: { type: 'array', items: { type: 'string' } },
                suggestedCareers: { type: 'array', items: { type: 'string' } },
                recommendedExams: { type: 'array', items: { type: 'string' } },
              },
              required: ['reply', 'followUpQuestions', 'suggestedCareers', 'recommendedExams'],
            },
          },
        });

        const parsed = parseJsonResponse<{
          reply: string;
          followUpQuestions: string[];
          suggestedCareers: string[];
          recommendedExams: string[];
        }>(interaction);

        return {
          status: 200,
          data: {
            reply: (parsed.reply || '').trim() || 'Let us explore this career path step by step.',
            followUpQuestions: (parsed.followUpQuestions ?? []).slice(0, 4),
            suggestedCareers: (parsed.suggestedCareers ?? []).slice(0, 6),
            recommendedExams: (parsed.recommendedExams ?? []).slice(0, 6),
          },
        };
      }

      case 'resume-assist': {
        const {
          targetRole,
          headline,
          existingSummary,
          education,
          skills,
          projects,
          internships,
          certifications,
          achievements,
        } = body ?? {};

        const hasFacts =
          Boolean(headline) ||
          Boolean(existingSummary) ||
          (Array.isArray(education) && education.length > 0) ||
          (Array.isArray(skills) && skills.length > 0) ||
          (Array.isArray(projects) && projects.length > 0) ||
          (Array.isArray(internships) && internships.length > 0);

        if (!hasFacts) {
          return {
            status: 400,
            data: { error: 'Please fill in at least your education, skills, or a project before asking AI to polish your resume.' },
          };
        }

        const safeData = JSON.stringify({
          targetRole: String(targetRole || headline || 'Entry-Level Candidate').slice(0, 140),
          headline: String(headline || '').slice(0, 160),
          existingSummary: String(existingSummary || '').slice(0, 1200),
          education: Array.isArray(education) ? education.slice(0, 6) : [],
          skills: Array.isArray(skills) ? skills.slice(0, 30) : [],
          projects: Array.isArray(projects) ? projects.slice(0, 8) : [],
          internships: Array.isArray(internships) ? internships.slice(0, 6) : [],
          certifications: Array.isArray(certifications) ? certifications.slice(0, 8) : [],
          achievements: Array.isArray(achievements) ? achievements.slice(0, 8) : [],
        });

        const prompt = `Polish the wording and ATS clarity of this student's resume using ONLY the facts supplied below.

STRICT HONESTY RULES:
- NEVER invent companies, degrees, percentages, metrics, awards, tools, or dates that are not present in the student's supplied input.
- Only rewrite their summary and project/internship descriptions into concise, impactful, factual resume phrasing.
- Preserve the exact count and order of "projects" and "internships" provided. If none were provided, return empty arrays for those fields.

Student-supplied resume facts:
${safeData}`;

        const interaction = await createInteractionWithFallback({
          input: prompt,
          system_instruction:
            'You are an ethical student career resume editor. Improve clarity, grammar, and action verbs strictly from user-provided facts. Never fabricate credentials or numbers.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                improvedProjects: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      description: { type: 'string' },
                    },
                    required: ['name', 'description'],
                  },
                },
                improvedInternships: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      role: { type: 'string' },
                      highlights: { type: 'string' },
                    },
                    required: ['role', 'highlights'],
                  },
                },
                reviewNote: { type: 'string' },
              },
              required: ['summary', 'improvedProjects', 'improvedInternships', 'reviewNote'],
            },
          },
        });

        const parsed = parseJsonResponse<{
          summary: string;
          improvedProjects: Array<{ name: string; description: string }>;
          improvedInternships: Array<{ role: string; highlights: string }>;
          reviewNote: string;
        }>(interaction);

        return { status: 200, data: parsed };
      }

      case 'interview-prep': {
        const { mode, track, topic, difficulty, question, studentAnswer, previousQuestions } = body ?? {};
        const safeTrack = track === 'HR' ? 'HR' : 'Technical';
        const safeDiff = ['Beginner', 'Intermediate', 'Advanced'].includes(String(difficulty))
          ? String(difficulty)
          : 'Beginner';
        const safeTopic = String(topic || (safeTrack === 'HR' ? 'HR Behavioral & Communication' : 'Programming Fundamentals')).slice(0, 120);

        if (mode === 'evaluate') {
          if (!question || !studentAnswer || String(studentAnswer).trim().length < 3) {
            return {
              status: 400,
              data: { error: 'Please write your interview answer before requesting AI evaluation.' },
            };
          }

          const prompt = `Evaluate this student's interview response constructively.
Track: ${safeTrack}
Topic: ${safeTopic}
Difficulty: ${safeDiff}
Question: "${String(question).slice(0, 1800)}"
Student's Answer: "${String(studentAnswer).slice(0, 7000)}"

Provide:
1. "score": integer from 0 to 10 based on accuracy, clarity, and completeness for ${safeDiff} level.
2. "feedback": constructive, encouraging critique (2-4 sentences).
3. "conceptExplanation": clear core concept review or STAR framework tip explaining what strong interviewers look for.
4. "modelAnswer": well-structured sample answer at ${safeDiff} level.
5. "strengths": 2-3 specific things the student did well (or "Attempted the question" if very short).
6. "improvements": 2-4 specific actionable tips to strengthen the answer.`;

          const interaction = await createInteractionWithFallback({
            input: prompt,
            system_instruction:
              'You are a supportive technical and HR interview coach for students. Give clear, fair scores (0-10), honest constructive feedback, and practical model answers.',
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  score: { type: 'integer' },
                  feedback: { type: 'string' },
                  conceptExplanation: { type: 'string' },
                  modelAnswer: { type: 'string' },
                  strengths: { type: 'array', items: { type: 'string' } },
                  improvements: { type: 'array', items: { type: 'string' } },
                },
                required: [
                  'score',
                  'feedback',
                  'conceptExplanation',
                  'modelAnswer',
                  'strengths',
                  'improvements',
                ],
              },
            },
          });

          const parsed = parseJsonResponse<{
            score: number;
            feedback: string;
            conceptExplanation: string;
            modelAnswer: string;
            strengths: string[];
            improvements: string[];
          }>(interaction);

          return {
            status: 200,
            data: {
              score: Math.min(10, Math.max(0, Math.round(Number(parsed.score) || 0))),
              feedback: parsed.feedback || 'Keep practicing structured explanations.',
              conceptExplanation: parsed.conceptExplanation || '',
              modelAnswer: parsed.modelAnswer || '',
              strengths: (parsed.strengths ?? []).slice(0, 6),
              improvements: (parsed.improvements ?? []).slice(0, 6),
            },
          };
        }

        // Default: mode === 'generate'
        const avoidList = Array.isArray(previousQuestions)
          ? previousQuestions.slice(-6).map((q) => String(q).slice(0, 180)).join(' | ')
          : '';

        const prompt = `Generate one clear, realistic ${safeTrack} interview question for a student.
Topic: ${safeTopic}
Difficulty: ${safeDiff}
${avoidList ? `Avoid repeating these recent questions: ${avoidList}` : ''}
Provide:
- "question": the interview question (for Technical coding/concept questions, keep it answerable cleanly in text).
- "hint": a brief 1-sentence hint to guide the student's thinking without giving away the answer.
- "keyPointsToCover": 3-4 concise points a good answer should mention.`;

        const interaction = await createInteractionWithFallback({
          input: prompt,
          system_instruction:
            'You are a technical and HR interviewer preparing students for campus placements and entry-level roles.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                hint: { type: 'string' },
                keyPointsToCover: { type: 'array', items: { type: 'string' } },
              },
              required: ['question', 'hint', 'keyPointsToCover'],
            },
          },
        });

        const parsed = parseJsonResponse<{
          question: string;
          hint: string;
          keyPointsToCover: string[];
        }>(interaction);

        return {
          status: 200,
          data: {
            question: parsed.question,
            hint: parsed.hint || '',
            keyPointsToCover: (parsed.keyPointsToCover ?? []).slice(0, 5),
          },
        };
      }

      default:
        return { status: 404, data: { error: `Unknown AI action: ${action}` } };
    }
  } catch (err) {
    const { status, message } = extractErrorDetails(err);
    return { status, data: { error: message } };
  }
}
