// lib/onboarding-quiz.ts
//
// The "I don't have a resume yet" alternative onboarding path.
// 15 hardcoded, generalist questions. Deterministic — no LLM in the question
// stream — so the unblock path is instant and demo-reproducible.
//
// The LLM runs ONLY on submit, to extract:
//   - top skills (inferred from self-reports + interest cues)
//   - top interests
//   - personality snapshot (work style, values, strengths, motivators)
//   - a tentative career hint (not a final recommendation)
//
// Writes a QuizResult with kind='onboarding'. UserContext falls back to these
// skills for downstream features. `hasResume` stays false — the adaptive
// /quiz keeps its generic intro for these users until a real resume lands.

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';

// ============================================================
// Question bank (15 questions across 5 dimensions)
// ============================================================

export type OnbQuestionType = 'single' | 'scale' | 'multi';

export interface OnbQuestion {
  id: string;
  category: 'Interests' | 'Skills' | 'Work Values' | 'Personality' | 'Career Direction';
  type: OnbQuestionType;
  question: string;
  /** For single/multi: option labels. For scale: [lowLabel, highLabel]. */
  options: string[];
  /** For multi: max selections (defaults to 3). */
  maxSelect?: number;
}

export const ONBOARDING_QUESTIONS: OnbQuestion[] = [
  // ── Interests (3) ──────────────────────────────────────────────────
  {
    id: 'onb-1',
    category: 'Interests',
    type: 'multi',
    question: 'Which of these problems would you want to spend the next five years solving?',
    options: [
      'Making software that millions of people use every day',
      'Analysing data to uncover business insights',
      'Designing beautiful, intuitive user experiences',
      'Building AI systems that learn and adapt',
      'Protecting systems and data from attackers',
      'Bringing products to market and growing users',
    ],
    maxSelect: 3,
  },
  {
    id: 'onb-2',
    category: 'Interests',
    type: 'single',
    question: 'Which subject excited you most in school or college?',
    options: [
      'Mathematics & logic',
      'Computer science & programming',
      'Art, design, or creative writing',
      'Business, economics, or psychology',
      'Science (physics, biology, chemistry)',
      'Something else',
    ],
  },
  {
    id: 'onb-3',
    category: 'Interests',
    type: 'multi',
    question: 'Which activities do you lose track of time doing?',
    options: [
      'Writing or debugging code',
      'Playing with data in spreadsheets or dashboards',
      'Drawing, designing, or editing visuals',
      'Reading about tech, business, or science',
      'Building things with my hands',
      'Teaching or explaining ideas to others',
      'Playing strategy games or puzzles',
    ],
    maxSelect: 3,
  },

  // ── Skills self-report (3) ─────────────────────────────────────────
  {
    id: 'onb-4',
    category: 'Skills',
    type: 'scale',
    question: 'How comfortable are you writing code?',
    options: ['Never written any', 'Can ship production software'],
  },
  {
    id: 'onb-5',
    category: 'Skills',
    type: 'scale',
    question: 'How comfortable are you analysing data or numbers?',
    options: ['Avoid it when I can', 'I think in numbers'],
  },
  {
    id: 'onb-6',
    category: 'Skills',
    type: 'scale',
    question: 'How comfortable are you designing visuals or interfaces?',
    options: ['Not my thing', 'I have strong taste + design skills'],
  },

  // ── Work Values (3) ────────────────────────────────────────────────
  {
    id: 'onb-7',
    category: 'Work Values',
    type: 'single',
    question: 'Pick the work setting that sounds most like you:',
    options: [
      'Early-stage startup — move fast, wear many hats',
      'Mid-sized tech company — scale + structure',
      'Large enterprise — stability + mentorship',
      'Government or public sector',
      'Research or academia',
      'Independent / freelance',
    ],
  },
  {
    id: 'onb-8',
    category: 'Work Values',
    type: 'multi',
    question: 'What matters most in a job? (pick up to 3)',
    options: [
      'High salary',
      'Learning + growth',
      'Work-life balance',
      'Remote flexibility',
      'Mission / social impact',
      'Creative freedom',
      'Prestige / brand recognition',
      'Team I enjoy',
    ],
    maxSelect: 3,
  },
  {
    id: 'onb-9',
    category: 'Work Values',
    type: 'scale',
    question: 'Would you rather:',
    options: ['Go deep on one problem for years', 'Switch between many projects'],
  },

  // ── Personality (3) ────────────────────────────────────────────────
  {
    id: 'onb-10',
    category: 'Personality',
    type: 'scale',
    question: 'At the end of a workday, what energizes you?',
    options: ['Quiet time alone', 'Time with people'],
  },
  {
    id: 'onb-11',
    category: 'Personality',
    type: 'scale',
    question: 'Which feels more like you?',
    options: ['Plan everything upfront', 'Figure it out as I go'],
  },
  {
    id: 'onb-12',
    category: 'Personality',
    type: 'single',
    question: 'When a project goes off the rails, you tend to:',
    options: [
      'Lead the team back on track',
      'Dig into the root cause yourself',
      'Redesign the plan from scratch',
      'Rally the team emotionally',
      'Step back and let someone else decide',
    ],
  },

  // ── Career Direction (3) ───────────────────────────────────────────
  {
    id: 'onb-13',
    category: 'Career Direction',
    type: 'single',
    question: 'Five years from now, what would make you proud?',
    options: [
      'Shipping products that reach millions of users',
      'Being the go-to expert in a hard technical area',
      'Leading a team or founding a company',
      'Creating beautiful work I can point to',
      'Earning enough to support my family + interests',
      'Contributing to something bigger than myself',
    ],
  },
  {
    id: 'onb-14',
    category: 'Career Direction',
    type: 'multi',
    question: 'Which roles sound interesting right now? (pick up to 3)',
    options: [
      'Software Engineer',
      'Data Scientist / Analyst',
      'Product Manager',
      'UI/UX Designer',
      'AI/ML Engineer',
      'DevOps / Cloud Engineer',
      'Cybersecurity Analyst',
      'Entrepreneur / Founder',
      'Researcher',
      'Not sure yet',
    ],
    maxSelect: 3,
  },
  {
    id: 'onb-15',
    category: 'Career Direction',
    type: 'single',
    question: 'What is your biggest career question right now?',
    options: [
      'Which career path is right for me?',
      'What skills should I learn next?',
      'How do I land my first job?',
      'How do I switch fields?',
      'How do I grow into a senior role?',
    ],
  },
];

// ============================================================
// Answer schema
// ============================================================

export const OnbAnswerSchema = z.object({
  questionId: z.string(),
  value: z.union([z.string(), z.number(), z.array(z.string())]),
});
export type OnbAnswer = z.infer<typeof OnbAnswerSchema>;

// ============================================================
// Extraction — LLM turns answers into a profile shell
// ============================================================

export const ExtractedProfileSchema = z.object({
  skills: z
    .array(z.string())
    .default([])
    .describe('Top 8-12 inferred skills, generalist-friendly'),
  interests: z
    .array(z.string())
    .default([])
    .describe('Top 5-8 interests'),
  personality: z
    .object({
      workStyle: z.string().optional(),
      values: z.array(z.string()).optional(),
      strengths: z.array(z.string()).optional(),
      motivators: z.array(z.string()).optional(),
    })
    .default({}),
  careerHint: z.string().nullable().default(null),
  careerHintScore: z.number().min(0).max(100).default(0),
  explanation: z
    .string()
    .default('Profile extracted from onboarding-quiz answers.'),
});
export type ExtractedProfile = z.infer<typeof ExtractedProfileSchema>;

const SYSTEM_PROMPT = `You are extracting a professional profile from a 15-question career onboarding quiz.
The user has NOT uploaded a resume, so this is your only signal.

Rules:
- skills must be concrete capability labels (e.g. "Python", "Data Analysis", "User Research", "Team Communication", "Writing"). Infer from self-reports AND interest signals — if they claim "very comfortable with code" AND pick technical roles, list specific programming-adjacent skills.
- Prefer general, transferable skills over niche tools the user hasn't explicitly claimed.
- Use lower confidence for self-reported skills — that's handled by the caller.
- careerHint is a LIGHT suggestion, not a final call. Score reflects how strongly the answers point there.
- explanation must be plain text, 2-3 sentences, referencing specific answers.
- Return ONLY valid JSON.`;

const SCHEMA_BLOCK = `Return JSON:
{
  "skills": ["skill 1", "skill 2", ...],         // 8-12 items
  "interests": ["interest 1", ...],              // 5-8 items
  "personality": {
    "workStyle": "short phrase",
    "values": ["value 1", ...],
    "strengths": ["strength 1", ...],
    "motivators": ["motivator 1", ...]
  },
  "careerHint": "career title" or null,
  "careerHintScore": 0-100,
  "explanation": "2-3 sentences explaining the skill/interest inference"
}`;

function formatAnswersForPrompt(answers: OnbAnswer[]): string {
  return answers
    .map((a, i) => {
      const q = ONBOARDING_QUESTIONS.find((qq) => qq.id === a.questionId);
      const label = q ? `[${q.category}] ${q.question}` : `[unknown] ${a.questionId}`;
      const v = Array.isArray(a.value) ? a.value.join(', ') : String(a.value);
      return `${i + 1}. ${label}\n   -> ${v}`;
    })
    .join('\n');
}

export async function extractProfileFromOnboardingQuiz(
  answers: OnbAnswer[],
): Promise<ExtractedProfile> {
  const userPrompt = [
    '15-QUESTION ONBOARDING-QUIZ ANSWERS:',
    formatAnswersForPrompt(answers),
    '',
    SCHEMA_BLOCK,
  ].join('\n');

  const { data: raw } = await FreeAIService.generateJSON<unknown>({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.3,
    maxTokens: 1200,
    jsonMode: true,
  });

  const parsed = ExtractedProfileSchema.safeParse(raw);
  if (parsed.success) return parsed.data;

  // Repair pass — coerce sloppy AI output rather than fail outright
  const repaired = coerceExtracted(raw);
  const repairedParsed = ExtractedProfileSchema.safeParse(repaired);
  if (repairedParsed.success) {
    console.warn('[onboarding-quiz] extraction needed repair', parsed.error.flatten());
    return repairedParsed.data;
  }

  // Last-ditch fallback: minimal profile based on declared role interests.
  // Pull the multi-select role answer (onb-14) and use those as interests.
  const rolePick = answers.find((a) => a.questionId === 'onb-14');
  const roles = Array.isArray(rolePick?.value) ? (rolePick?.value as string[]) : [];
  return {
    skills: [],
    interests: roles,
    personality: {},
    careerHint: roles[0] ?? null,
    careerHintScore: 50,
    explanation:
      'Profile inferred from your declared interests. Upload a resume later to unlock deeper personalization.',
  };
}

function coerceExtracted(raw: unknown): unknown {
  const r = (raw ?? {}) as Record<string, unknown>;
  const asString = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const asStringArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];

  const personality = (r.personality ?? {}) as Record<string, unknown>;

  return {
    skills: asStringArr(r.skills),
    interests: asStringArr(r.interests),
    personality: {
      workStyle: asString(personality.workStyle) || undefined,
      values: asStringArr(personality.values),
      strengths: asStringArr(personality.strengths),
      motivators: asStringArr(personality.motivators),
    },
    careerHint: asString(r.careerHint) || null,
    careerHintScore:
      typeof r.careerHintScore === 'number' ? Math.max(0, Math.min(100, r.careerHintScore)) : 0,
    explanation: asString(r.explanation) || 'Profile extracted from onboarding-quiz answers.',
  };
}
