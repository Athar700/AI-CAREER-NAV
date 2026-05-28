// lib/quiz-engine.ts
//
// PRD §6.2 — Adaptive Career Quiz.
//
// The adaptive engine picks the NEXT best question based on (a) the user's
// resume profile and (b) the answers they've given so far. Instead of serving
// a fixed 50-question battery we run 10–12 high-signal items chosen live by
// the LLM. Questions can REFERENCE the user's actual skills by name — that's
// the visibly-personalized moment (WOW #3).
//
// Contract with the rest of the app:
//   - Reads user state through getUserContext() (PRD §6.0.2 — single source of truth)
//   - No DB writes here; the /api/quiz/next and /api/quiz/submit routes own that
//   - All AI via FreeAIService.generateJSON (PRD §9)

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';
import type { UserContext } from './user-context';

// ============================================================
// Types + schemas
// ============================================================

export const QUIZ_CATEGORIES = [
  'Personality',
  'Interests',
  'Work Values',
  'Work Style',
  'Career Goals',
  'Skills',
] as const;

export type QuizCategory = (typeof QUIZ_CATEGORIES)[number];

export const QuestionSchema = z.object({
  id: z.string().min(1), // opaque id from the engine; stored in answers map
  category: z.enum(QUIZ_CATEGORIES),
  type: z.enum(['single', 'scale', 'multi']),
  question: z.string().min(5),
  // For single/multi: 2-6 option labels. For scale: [lowLabel, highLabel].
  options: z.array(z.string()).min(2).max(6),
  // When true, this question references the user's resume by name (WOW signal)
  referencesResume: z.boolean().default(false),
  // LLM explains WHY this question was chosen next — lets us surface it in UI later
  reasoning: z.string().optional(),
});
export type Question = z.infer<typeof QuestionSchema>;

export const AnswerSchema = z.object({
  questionId: z.string(),
  category: z.enum(QUIZ_CATEGORIES),
  questionText: z.string(),
  value: z.union([z.string(), z.number(), z.array(z.string())]),
});
export type Answer = z.infer<typeof AnswerSchema>;

export const AnalysisSchema = z.object({
  careerPath: z.string(),
  score: z.number().min(0).max(100),
  interests: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  personality: z
    .object({
      workStyle: z.string().optional(),
      values: z.array(z.string()).optional(),
      strengths: z.array(z.string()).optional(),
      motivators: z.array(z.string()).optional(),
    })
    .default({}),
  // XAI per PRD §6.0.6 shared contract
  reasoning: z.object({
    matched: z.array(z.string()).default([]),
    missing: z.array(z.string()).default([]),
    weights: z.record(z.number()).default({}),
    explanation: z.string(),
  }),
  relatedCareers: z.array(
    z.object({
      path: z.string(),
      fitScore: z.number().min(0).max(100),
      whyItFits: z.string(),
    }),
  ).default([]),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

// ============================================================
// Configuration
// ============================================================

/** Total questions. Adaptive — may finish early if confidence is high. */
export const QUIZ_TARGET_LENGTH = 10;

/** Hard upper bound, so a bad LLM run can't keep generating. */
export const QUIZ_MAX_LENGTH = 12;

// ============================================================
// Context summary for prompts
// ============================================================

function summarizeContextForPrompt(ctx: UserContext): string {
  const parts: string[] = [];

  if (ctx.profile.hasResume) {
    const topSkills = ctx.profile.skills
      .slice(0, 12)
      .map((s) => s.name)
      .filter(Boolean);
    if (topSkills.length > 0) {
      parts.push(`Skills from resume: ${topSkills.join(', ')}`);
    }

    const recentRole = ctx.profile.experience[0];
    if (recentRole?.title || recentRole?.company) {
      parts.push(
        `Most recent role: ${recentRole.title ?? '(title n/a)'}` +
          (recentRole.company ? ` at ${recentRole.company}` : ''),
      );
    }

    const highestEdu = ctx.profile.education[0];
    if (highestEdu?.degree) {
      parts.push(
        `Education: ${highestEdu.degree}` +
          (highestEdu.field ? `, ${highestEdu.field}` : '') +
          (highestEdu.institution ? ` (${highestEdu.institution})` : ''),
      );
    }
  } else {
    parts.push('No resume uploaded yet. Keep questions general.');
  }

  return parts.join('\n');
}

function summarizeAnswersForPrompt(answers: Answer[]): string {
  if (answers.length === 0) return '(no answers yet — this is question 1)';
  return answers
    .map((a, i) => {
      const val = Array.isArray(a.value) ? a.value.join(', ') : String(a.value);
      return `${i + 1}. [${a.category}] ${a.questionText} -> ${val}`;
    })
    .join('\n');
}

// ============================================================
// Pick the NEXT question (adaptive)
// ============================================================

const NEXT_QUESTION_SYSTEM = `You are an expert adaptive career-assessment engine. You select the single most informative NEXT question to ask based on (a) the user's resume profile and (b) the answers they've given so far.

Rules:
- Keep questions short (≤ 160 chars), concrete, and answerable without technical jargon.
- Don't ask about skills obviously present in the resume (that's wasted entropy).
- PREFER questions that reference the user's actual skills/role by name when the resume gives you something to anchor on. That's where personalization shines.
- Balance across categories; don't ask 3 Personality questions in a row.
- Vary question type: single (multiple choice), scale (1-5 between two labels), multi (up to 3 selections).
- Never repeat a question that was already answered.
- Return ONLY valid JSON matching the schema.`;

const NEXT_QUESTION_SCHEMA = `Return JSON:
{
  "id": "q-<short kebab id>",
  "category": "Personality" | "Interests" | "Work Values" | "Work Style" | "Career Goals" | "Skills",
  "type": "single" | "scale" | "multi",
  "question": "the question text (≤160 chars)",
  "options": ["option 1", "option 2", ...],
  "referencesResume": true | false,
  "reasoning": "1 sentence explaining why you picked this question next"
}

For "scale" type, options MUST be exactly 2 items: [lowLabel, highLabel]. The user picks a 1-5 value.
For "single" and "multi", provide 3-5 options.`;

export async function pickNextQuestion(
  ctx: UserContext,
  answers: Answer[],
): Promise<Question | null> {
  if (answers.length >= QUIZ_MAX_LENGTH) return null;

  const asked = answers.map((a) => `- [${a.category}] "${a.questionText}"`).join('\n') || '(none)';
  const userPrompt = [
    'USER CONTEXT:',
    summarizeContextForPrompt(ctx),
    '',
    'QUESTIONS ALREADY ASKED (do not repeat):',
    asked,
    '',
    'ANSWERS SO FAR:',
    summarizeAnswersForPrompt(answers),
    '',
    `This is question ${answers.length + 1} of ~${QUIZ_TARGET_LENGTH}.`,
    '',
    NEXT_QUESTION_SCHEMA,
  ].join('\n');

  const { data: raw } = await FreeAIService.generateJSON<unknown>({
    messages: [
      { role: 'system', content: NEXT_QUESTION_SYSTEM },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.7, // some creativity, but not wild
    maxTokens: 600,
    jsonMode: true,
  });

  const parsed = QuestionSchema.safeParse(raw);
  if (parsed.success) {
    // Guarantee uniqueness by prefixing with the answer count
    return {
      ...parsed.data,
      id: `q${answers.length + 1}-${parsed.data.id.replace(/^q-?/, '')}`,
    };
  }

  // Repair-and-retry: coerce the raw object, clip options, pick defaults
  const repaired = coerceToQuestion(raw, answers.length + 1);
  const repairedParsed = QuestionSchema.safeParse(repaired);
  if (repairedParsed.success) return repairedParsed.data;

  console.error('[quiz-engine] could not parse next question', parsed.error.flatten());
  return null;
}

function coerceToQuestion(raw: unknown, qNumber: number): unknown {
  const r = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const type = (['single', 'scale', 'multi'] as const).find((t) => t === str(r.type)) ?? 'single';
  const category =
    (QUIZ_CATEGORIES as readonly string[]).find((c) => c === str(r.category)) ?? 'Interests';

  let options = Array.isArray(r.options)
    ? r.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
    : [];
  if (type === 'scale') {
    options = options.slice(0, 2);
    if (options.length < 2) options = ['Strongly disagree', 'Strongly agree'];
  } else {
    options = options.slice(0, 5);
    if (options.length < 2) options = ['Yes', 'No'];
  }

  return {
    id: `q${qNumber}-${str(r.id).replace(/^q-?/, '') || 'auto'}`,
    category,
    type,
    question: str(r.question) || 'What matters most to you in your next role?',
    options,
    referencesResume: Boolean(r.referencesResume),
    reasoning: str(r.reasoning) || undefined,
  };
}

// ============================================================
// Analyze completed quiz -> career match (with XAI reasoning)
// ============================================================

const ANALYZE_SYSTEM = `You are a career analyst. Given a user's resume + their adaptive-quiz answers, determine the best-fit career path and a compatibility score.

Rules:
- Never invent skills the user doesn't have. Base recommendations on evidence from resume + answers.
- "matched" = skills/signals that support the chosen career.
- "missing" = skills the target career requires but the user doesn't have yet.
- "weights" = dictionary mapping each MATCHED/MISSING signal to its importance (0-1) for this career.
- "explanation" = 3-5 sentences in plain English, plain text (NO markdown), referencing specific answers or resume items.
- Provide 2-4 related careers with fitScore and whyItFits.
- Return ONLY valid JSON.`;

const ANALYZE_SCHEMA = `Return JSON:
{
  "careerPath": "single best-fit career title",
  "score": 0-100 (confidence in the match),
  "interests": [top interests inferred from answers],
  "skills": [top skills — pull from resume + answers],
  "personality": {
    "workStyle": "short phrase",
    "values": [...],
    "strengths": [...],
    "motivators": [...]
  },
  "reasoning": {
    "matched": ["skill/signal 1", "skill/signal 2"],
    "missing": ["gap 1", "gap 2"],
    "weights": { "signalA": 0.9, "signalB": 0.6, ... },
    "explanation": "3-5 sentences referencing specific resume items and quiz answers"
  },
  "relatedCareers": [
    { "path": "Career Title", "fitScore": 0-100, "whyItFits": "one sentence" }
  ]
}`;

export async function analyzeQuizWithContext(
  ctx: UserContext,
  answers: Answer[],
): Promise<Analysis> {
  const userPrompt = [
    'USER CONTEXT:',
    summarizeContextForPrompt(ctx),
    '',
    'QUIZ ANSWERS:',
    summarizeAnswersForPrompt(answers),
    '',
    ANALYZE_SCHEMA,
  ].join('\n');

  const { data: raw } = await FreeAIService.generateJSON<unknown>({
    messages: [
      { role: 'system', content: ANALYZE_SYSTEM },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.4,
    maxTokens: 1800,
    jsonMode: true,
  });

  const parsed = AnalysisSchema.safeParse(raw);
  if (parsed.success) return parsed.data;

  // Salvage: coerce minimally so the UI still has something to render
  const fallback: Analysis = {
    careerPath:
      (raw as Record<string, unknown>)?.careerPath as string | undefined ??
      'Generalist — more data needed',
    score: 60,
    interests: [],
    skills: ctx.profile.skills.map((s) => s.name).slice(0, 8),
    personality: {},
    reasoning: {
      matched: [],
      missing: [],
      weights: {},
      explanation:
        'The AI output did not validate against the expected schema, so this is a conservative fallback. Retake the quiz or try again later for a full analysis.',
    },
    relatedCareers: [],
  };
  console.warn('[quiz-engine] analyze validation failed', parsed.error.flatten());
  return fallback;
}
