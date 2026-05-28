// lib/roadmap-generator.ts
//
// PRD §6.4 — AI Career Roadmap generator.
//
// Pipeline:
//   1. Callers pass (ctx, target career, timeframe, learning style, budget).
//   2. We compute gap analysis to know which skills MUST be covered.
//   3. LLM generates a phased, milestone-based plan that references the user's
//      existing skills (so early phases skip mastered content) and closes the
//      gap-identified missing skills in order of importance.
//   4. Output is Zod-validated and includes the shared XAI contract so the
//      same <SkillGapPanel> can render "why this plan".
//
// Rules:
//   - All AI via FreeAIService.
//   - No DB writes here; the /api/roadmap/generate route owns persistence.
//   - Reasoning object is the PRD §6.0.6 shared contract.

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';
import type { UserContext } from './user-context';
import { analyzeGap, type GapAnalysis } from './skill-matcher';

// ============================================================
// Schemas
// ============================================================

export const LearningStyle = z.enum(['visual', 'reading', 'hands-on', 'video', 'mixed']);
export type LearningStyleType = z.infer<typeof LearningStyle>;

export const Budget = z.enum(['free', 'low', 'medium', 'high']);
export type BudgetType = z.infer<typeof Budget>;

export const MilestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  skills: z.array(z.string()).default([]),
  resources: z.array(z.string()).default([]),
  projects: z.array(z.string()).optional(),
  estimatedWeeks: z.number().min(0).max(52).default(2),
  isComplete: z.boolean().default(false),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

export const PhaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  orderIndex: z.number().int().nonnegative(),
  estimatedWeeks: z.number().min(0).max(104),
  milestones: z.array(MilestoneSchema).min(1).max(6),
});
export type Phase = z.infer<typeof PhaseSchema>;

export const RoadmapSchema = z.object({
  title: z.string().min(1),
  careerGoal: z.string().min(1),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  totalWeeks: z.number().min(1),
  timeframeMonths: z.number().int().min(1).max(36),
  learningStyle: LearningStyle,
  budget: Budget,
  phases: z.array(PhaseSchema).min(3).max(8),
  // Shared XAI contract (PRD §6.0.6)
  reasoning: z.object({
    matched: z.array(z.string()).default([]),
    missing: z.array(z.string()).default([]),
    weights: z.record(z.number()).default({}),
    explanation: z.string(),
  }),
  // What's already known — kept in case UI wants to show "you already know X"
  skippedSkills: z.array(z.string()).default([]),
});
export type Roadmap = z.infer<typeof RoadmapSchema>;

// ============================================================
// Input + helpers
// ============================================================

export interface RoadmapInput {
  careerGoal: string;
  timeframeMonths: number;
  learningStyle: LearningStyleType;
  budget: BudgetType;
}

function summarizeUserSkills(ctx: UserContext): string {
  const skills = ctx.profile.skills ?? [];
  if (skills.length === 0) return '(no skills in profile yet)';
  return skills
    .slice(0, 20)
    .map((s) => `${s.name}${s.level ? ` (${s.level})` : ''}`)
    .join(', ');
}

function summarizeExperience(ctx: UserContext): string {
  const exp = ctx.profile.experience ?? [];
  if (exp.length === 0) return '(no professional experience listed)';
  return exp
    .slice(0, 5)
    .map((e) => [e.title, e.company, e.duration].filter(Boolean).join(' · '))
    .join('\n');
}

function inferLevel(gap: GapAnalysis): 'beginner' | 'intermediate' | 'advanced' {
  // Map readiness score to a coarse level that the LLM uses to pace phases.
  if (gap.readinessScore >= 70) return 'advanced';
  if (gap.readinessScore >= 40) return 'intermediate';
  return 'beginner';
}

// ============================================================
// Prompting
// ============================================================

const SYSTEM_PROMPT = `You are a career-roadmap generator for Sensei.AI. Given a user's existing skills + a gap analysis + their learning preferences, you produce a phased, milestone-based learning plan.

Rules:
- Design 4-6 phases. Early phases should cover the FOUNDATION for the target career, skipping any skills the user has already mastered.
- Each phase has 2-4 milestones. A milestone is a concrete, checkable achievement (e.g. "Build a Node.js REST API with auth" not "Learn backend basics").
- Include specific, named resources (course titles, books, YouTube channels, free platforms). Respect the budget: "free" = free sources only; "low" = free + sub-$20 courses; "medium" = up to Coursera Plus / Udemy bundles; "high" = bootcamps / paid cohorts OK.
- Respect the learning style: "visual"/"video" = prioritize video courses; "reading" = books + docs; "hands-on" = projects + interactive platforms; "mixed" = balanced.
- Fit the total timeline to the user's timeframeMonths (totalWeeks ≈ timeframeMonths × 4).
- Address the "missing" skills from the gap analysis in order of importance weight — the higher weighted ones must be covered earlier in the plan.
- The reasoning object explains WHY this plan in 3-4 plain-text sentences, referencing specific skills and the user's current level.
- skippedSkills = skills the user already has that this plan therefore does NOT re-teach.
- Output ONLY valid JSON.`;

const SCHEMA_BLOCK = `Return JSON:
{
  "title": "Short plan title like 'Become a Full-Stack Developer in 6 months'",
  "careerGoal": "<echo target career>",
  "experienceLevel": "beginner" | "intermediate" | "advanced",
  "totalWeeks": number (sum of phase durations),
  "timeframeMonths": number (echo input),
  "learningStyle": "visual" | "reading" | "hands-on" | "video" | "mixed",
  "budget": "free" | "low" | "medium" | "high",
  "phases": [
    {
      "id": "phase-1",
      "name": "Phase name",
      "description": "1-2 sentence description",
      "orderIndex": 0,
      "estimatedWeeks": number,
      "milestones": [
        {
          "id": "phase-1-m1",
          "title": "Milestone title (checkable achievement)",
          "description": "What exactly to do",
          "skills": ["skill covered 1", "skill 2"],
          "resources": ["Specific course name (Platform)", "Book: Title by Author"],
          "projects": ["optional concrete project to build"],
          "estimatedWeeks": number,
          "isComplete": false
        }
      ]
    }
  ],
  "reasoning": {
    "matched": [<strengths we're leveraging>],
    "missing": [<gaps this plan closes, in priority order>],
    "weights": { "skill": 0.0-1.0 },
    "explanation": "3-4 sentences referencing the user's current skills and why these phases are sequenced this way"
  },
  "skippedSkills": ["skills user already has that we didn't reteach"]
}`;

export async function generateRoadmap(
  ctx: UserContext,
  input: RoadmapInput,
): Promise<Roadmap> {
  // 1. Gap analysis gives us the priority-ordered missing skills
  const gap = await analyzeGap(ctx, { explicitCareer: input.careerGoal });

  // Keep prompt tight so we stay inside Groq's 6000 TPM free-tier budget.
  // Experience gets one line, missing skills capped at 10 with weight rounded.
  const expTop = (ctx.profile.experience ?? [])
    .slice(0, 3)
    .map((e) => [e.title, e.company].filter(Boolean).join(' at '))
    .filter((s) => s.length > 0)
    .join('; ');

  const userPrompt = [
    `TARGET: ${input.careerGoal} (${inferLevel(gap)} · readiness ${gap.readinessScore}/100)`,
    `CURRENT SKILLS: ${summarizeUserSkills(ctx)}`,
    expTop ? `EXPERIENCE: ${expTop}` : '',
    gap.matched.length > 0 ? `ALREADY HAVE: ${gap.matched.slice(0, 8).join(', ')}` : '',
    `MUST COVER (priority order):`,
    ...gap.missing
      .slice(0, 10)
      .map((s, i) => `${i + 1}. ${s} (w=${(gap.weights[s] ?? 0.5).toFixed(1)})`),
    `PREFS: ${input.timeframeMonths}mo · ${input.learningStyle} · ${input.budget} budget`,
    '',
    SCHEMA_BLOCK,
  ]
    .filter(Boolean)
    .join('\n');

  let raw: unknown;
  try {
    const result = await FreeAIService.generateJSON<unknown>({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.5,
      maxTokens: 2400, // Groq free tier: 6000 TPM. Input ~1200 + output 2400 = safe margin.
      jsonMode: true,
    });
    raw = result.data;
  } catch (err) {
    // If every AI provider failed OR the output wasn't valid JSON, degrade to
    // the hand-built fallback so the user sees something useful instead of a
    // 500. We keep the fallback tight — caller can regenerate later.
    const code = (err as Error & { code?: string }).code;
    if (code === 'AI_ALL_PROVIDERS_FAILED' || code === 'AI_JSON_PARSE_FAILED') {
      console.warn('[roadmap-generator] AI chain unavailable, using fallback plan:', code);
      return buildFallbackRoadmap(input, gap);
    }
    throw err;
  }

  const parsed = RoadmapSchema.safeParse(raw);
  if (parsed.success) {
    return normalizeRoadmap(parsed.data, input, gap);
  }

  // Repair pass — coerce sloppy AI output, re-validate
  const repaired = coerceRoadmap(raw, input, gap);
  const repairedParsed = RoadmapSchema.safeParse(repaired);
  if (repairedParsed.success) {
    console.warn('[roadmap-generator] schema needed repair', parsed.error.flatten());
    return normalizeRoadmap(repairedParsed.data, input, gap);
  }

  // Last-resort fallback: a minimal safe plan so the user isn't stuck.
  console.error(
    '[roadmap-generator] schema validation failed; returning fallback plan',
    parsed.error.flatten(),
  );
  return buildFallbackRoadmap(input, gap);
}

// ============================================================
// Normalization — stamp missing IDs, recompute totalWeeks
// ============================================================

function normalizeRoadmap(r: Roadmap, input: RoadmapInput, gap: GapAnalysis): Roadmap {
  const phases = r.phases.map((phase, pIdx) => ({
    ...phase,
    id: phase.id || `phase-${pIdx + 1}`,
    orderIndex: pIdx,
    milestones: phase.milestones.map((m, mIdx) => ({
      ...m,
      id: m.id || `phase-${pIdx + 1}-m${mIdx + 1}`,
      isComplete: false, // brand-new roadmap — nothing complete yet
    })),
  }));

  const totalWeeks = phases.reduce((s, p) => s + (p.estimatedWeeks || 0), 0) || r.totalWeeks;

  return {
    ...r,
    phases,
    totalWeeks,
    timeframeMonths: input.timeframeMonths,
    learningStyle: input.learningStyle,
    budget: input.budget,
    careerGoal: input.careerGoal,
    reasoning: {
      matched: r.reasoning.matched.length > 0 ? r.reasoning.matched : gap.matched,
      missing: r.reasoning.missing.length > 0 ? r.reasoning.missing : gap.missing,
      weights:
        Object.keys(r.reasoning.weights).length > 0 ? r.reasoning.weights : gap.weights,
      explanation: r.reasoning.explanation || gap.explanation,
    },
  };
}

// ============================================================
// Defensive coercion for drifted AI output
// ============================================================

function coerceRoadmap(raw: unknown, input: RoadmapInput, gap: GapAnalysis): unknown {
  const r = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

  const phasesRaw = Array.isArray(r.phases) ? r.phases : [];
  const phases = phasesRaw.map((p, pIdx) => {
    const po = (p ?? {}) as Record<string, unknown>;
    const milestonesRaw = Array.isArray(po.milestones) ? po.milestones : [];
    const milestones = milestonesRaw.map((m, mIdx) => {
      const mo = (m ?? {}) as Record<string, unknown>;
      return {
        id: str(mo.id) || `phase-${pIdx + 1}-m${mIdx + 1}`,
        title: str(mo.title) || `Milestone ${mIdx + 1}`,
        description: str(mo.description),
        skills: strArr(mo.skills),
        resources: strArr(mo.resources),
        projects: strArr(mo.projects),
        estimatedWeeks: num(mo.estimatedWeeks, 2),
        isComplete: false,
      };
    });

    return {
      id: str(po.id) || `phase-${pIdx + 1}`,
      name: str(po.name) || `Phase ${pIdx + 1}`,
      description: str(po.description),
      orderIndex: pIdx,
      estimatedWeeks: num(po.estimatedWeeks, 4),
      milestones: milestones.length > 0 ? milestones : [
        {
          id: `phase-${pIdx + 1}-m1`,
          title: 'Foundational milestone',
          description: '',
          skills: [],
          resources: [],
          estimatedWeeks: 2,
          isComplete: false,
        },
      ],
    };
  });

  const reasoningRaw = (r.reasoning ?? {}) as Record<string, unknown>;

  return {
    title: str(r.title) || `${input.careerGoal} Roadmap`,
    careerGoal: str(r.careerGoal) || input.careerGoal,
    experienceLevel:
      (['beginner', 'intermediate', 'advanced'] as const).find(
        (l) => l === str(r.experienceLevel),
      ) ?? inferLevel(gap),
    totalWeeks: num(r.totalWeeks, input.timeframeMonths * 4),
    timeframeMonths: input.timeframeMonths,
    learningStyle: input.learningStyle,
    budget: input.budget,
    phases,
    reasoning: {
      matched: strArr(reasoningRaw.matched).length > 0 ? strArr(reasoningRaw.matched) : gap.matched,
      missing: strArr(reasoningRaw.missing).length > 0 ? strArr(reasoningRaw.missing) : gap.missing,
      weights:
        reasoningRaw.weights && typeof reasoningRaw.weights === 'object'
          ? (reasoningRaw.weights as Record<string, number>)
          : gap.weights,
      explanation: str(reasoningRaw.explanation) || gap.explanation,
    },
    skippedSkills: strArr(r.skippedSkills),
  };
}

// ============================================================
// Fallback — hand-built minimal plan if the LLM totally fails
// ============================================================

function buildFallbackRoadmap(input: RoadmapInput, gap: GapAnalysis): Roadmap {
  const perPhaseWeeks = Math.max(2, Math.round((input.timeframeMonths * 4) / 4));
  const topMissing = gap.missing.slice(0, 8);

  return {
    title: `${input.careerGoal} — starter plan`,
    careerGoal: input.careerGoal,
    experienceLevel: inferLevel(gap),
    totalWeeks: perPhaseWeeks * 4,
    timeframeMonths: input.timeframeMonths,
    learningStyle: input.learningStyle,
    budget: input.budget,
    phases: [
      {
        id: 'phase-1',
        name: 'Foundations',
        description: 'Core concepts you need before anything else.',
        orderIndex: 0,
        estimatedWeeks: perPhaseWeeks,
        milestones: topMissing.slice(0, 3).map((s, i) => ({
          id: `phase-1-m${i + 1}`,
          title: `Learn ${s}`,
          description: `Build a working knowledge of ${s}.`,
          skills: [s],
          resources: ['Official documentation', 'Free introductory course'],
          estimatedWeeks: Math.max(1, Math.round(perPhaseWeeks / 3)),
          isComplete: false,
        })),
      },
      {
        id: 'phase-2',
        name: 'Build real projects',
        description: 'Apply the foundations to portfolio-worthy projects.',
        orderIndex: 1,
        estimatedWeeks: perPhaseWeeks,
        milestones: [
          {
            id: 'phase-2-m1',
            title: 'Ship one substantial project',
            description: 'A project that demonstrates the core skills of the role.',
            skills: topMissing.slice(0, 3),
            resources: ['GitHub public repository'],
            projects: ['Portfolio project #1'],
            estimatedWeeks: perPhaseWeeks,
            isComplete: false,
          },
        ],
      },
      {
        id: 'phase-3',
        name: 'Deepen + specialize',
        description: 'Close the remaining gaps identified in the analysis.',
        orderIndex: 2,
        estimatedWeeks: perPhaseWeeks,
        milestones: topMissing.slice(3, 6).map((s, i) => ({
          id: `phase-3-m${i + 1}`,
          title: `Get comfortable with ${s}`,
          description: '',
          skills: [s],
          resources: [],
          estimatedWeeks: Math.max(1, Math.round(perPhaseWeeks / 3)),
          isComplete: false,
        })),
      },
      {
        id: 'phase-4',
        name: 'Interview-ready',
        description: 'Polish portfolio, practice interviews, apply.',
        orderIndex: 3,
        estimatedWeeks: perPhaseWeeks,
        milestones: [
          {
            id: 'phase-4-m1',
            title: 'Write a strong resume',
            description: 'Tailor your resume to the target role.',
            skills: [],
            resources: [],
            estimatedWeeks: 1,
            isComplete: false,
          },
          {
            id: 'phase-4-m2',
            title: 'Complete 3 mock interviews',
            description: 'Pramp or Interviewing.io sessions.',
            skills: [],
            resources: ['Pramp.com', 'Interviewing.io'],
            estimatedWeeks: 2,
            isComplete: false,
          },
        ],
      },
    ],
    reasoning: {
      matched: gap.matched,
      missing: gap.missing,
      weights: gap.weights,
      explanation: gap.explanation,
    },
    skippedSkills: gap.matched,
  };
}

// ============================================================
// Progress helpers — used by the milestone toggle endpoint
// ============================================================

export function computeProgress(roadmap: Roadmap): {
  totalMilestones: number;
  completedMilestones: number;
  progressPct: number;
} {
  let total = 0;
  let done = 0;
  for (const p of roadmap.phases) {
    for (const m of p.milestones) {
      total += 1;
      if (m.isComplete) done += 1;
    }
  }
  return {
    totalMilestones: total,
    completedMilestones: done,
    progressPct: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function toggleMilestoneInRoadmap(
  roadmap: Roadmap,
  milestoneId: string,
  nextValue?: boolean,
): { roadmap: Roadmap; changed: boolean; isNowComplete: boolean } {
  let changed = false;
  let isNowComplete = false;
  const nextPhases = roadmap.phases.map((p) => ({
    ...p,
    milestones: p.milestones.map((m) => {
      if (m.id !== milestoneId) return m;
      const next = typeof nextValue === 'boolean' ? nextValue : !m.isComplete;
      if (next !== m.isComplete) {
        changed = true;
        isNowComplete = next;
      }
      return { ...m, isComplete: next };
    }),
  }));
  return { roadmap: { ...roadmap, phases: nextPhases }, changed, isNowComplete };
}
