// lib/skill-matcher.ts
//
// PRD §6.3 — Skill Gap Analysis + Career Readiness Score.
//
// Pipeline:
//   1. Resolve target career (from ctx.careerMatch, onboarding hint, or explicit input).
//   2. Fetch the career's required-skills vector via FreeAIService (cached by
//      career title, process-memory LRU).
//   3. Fuzzy-match the user's skills against the required set.
//   4. Compute a weighted readiness score:
//        skillMatch  = sum(matched importance) / sum(all importance)   (60% weight)
//        breadth     = min(userSkillCount * 1.5, 20)                   (up to 20%)
//        experience  = min(yearsOfExperience * 2, 15)                  (up to 15%)
//        profile     = 5 if resume confirmed, 3 if onboarding-quiz     (up to 5%)
//   5. Produce XAI reasoning: matched / missing / weights / explanation.
//
// Rules satisfied:
//   - Reads UserContext (single source of truth).
//   - All AI through FreeAIService.
//   - No DB writes (pure read — UserContext cache handles staleness).
//   - XAI contract matches PRD §6.0.6 exactly so <SkillGapPanel> can be shared.

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';
import type { UserContext, SkillEntry } from './user-context';

// ============================================================
// Types + schemas
// ============================================================

export const RequiredSkillSchema = z.object({
  name: z.string().min(1),
  importance: z.number().min(0).max(1),
  category: z.string().optional(),
});
export type RequiredSkill = z.infer<typeof RequiredSkillSchema>;

export const CareerRequirementsSchema = z.object({
  career: z.string().min(1),
  summary: z.string().default(''),
  skills: z.array(RequiredSkillSchema).min(3).max(20),
});
export type CareerRequirements = z.infer<typeof CareerRequirementsSchema>;

export interface MatchedSkill {
  name: string;
  userSkillName: string; // the actual label from their profile (may differ)
  importance: number;
  matchStrength: number; // 1.0 exact, 0.6 alias, 0 missing
}

export interface GapAnalysis {
  target: string;
  readinessScore: number; // 0-100
  breakdown: {
    skillMatch: number; // points out of 60
    breadth: number; // points out of 20
    experience: number; // points out of 15
    profileQuality: number; // points out of 5
  };
  matched: string[]; // skill names the user has
  missing: string[]; // skill names they're missing
  weights: Record<string, number>; // per-skill importance (0-1)
  explanation: string;
  requirementsSummary: string;
  source: 'resume' | 'quiz' | 'none';
}

// ============================================================
// In-process cache for LLM-resolved career requirements
// ============================================================

type CacheEntry = { reqs: CareerRequirements; expiresAt: number };
const requirementsCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min

function cacheKey(career: string): string {
  return career.trim().toLowerCase();
}

// ============================================================
// Fetch required skills for a career (LLM)
// ============================================================

const SYSTEM_PROMPT = `You are a career-requirements engine. Given a career title, return the ~10 most important skills, each with an importance weight (0-1).

Rules:
- Include a mix of technical and soft skills — whatever the role actually needs.
- Importance reflects how critical the skill is for the role (0.0 = nice-to-have, 1.0 = non-negotiable).
- Prefer widely-recognized skill labels ("Python", "SQL", "Stakeholder Communication") over niche tool names.
- summary: 1 sentence describing what the role does day-to-day.
- Return ONLY valid JSON.`;

const SCHEMA_BLOCK = `Return JSON:
{
  "career": "<echo the career title>",
  "summary": "1-sentence description of what this role does",
  "skills": [
    { "name": "skill", "importance": 0.0-1.0, "category": "technical|soft|tool|framework|domain" }
  ]
}

Provide 8-14 skills total. Sort by importance descending.`;

async function fetchCareerRequirements(career: string): Promise<CareerRequirements> {
  const key = cacheKey(career);
  const cached = requirementsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.reqs;

  // Safety net: if the AI chain throws (rate limit / all providers down),
  // cache and return a generic skeleton instead of crashing the caller.
  let raw: unknown;
  try {
    const result = await FreeAIService.generateJSON<unknown>({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Career: ${career}\n\n${SCHEMA_BLOCK}` },
      ],
      temperature: 0.2,
      maxTokens: 900,
      jsonMode: true,
    });
    raw = result.data;
  } catch (err) {
    const code = (err as Error & { code?: string }).code;
    console.warn(
      '[skill-matcher] AI chain unavailable, using generic career skeleton:',
      code ?? (err as Error).message,
    );
    const skeleton: CareerRequirements = {
      career,
      summary: `${career} — live requirements unavailable right now.`,
      skills: [
        { name: 'Communication', importance: 0.9, category: 'soft' },
        { name: 'Problem Solving', importance: 0.9, category: 'soft' },
        { name: 'Collaboration', importance: 0.8, category: 'soft' },
        { name: 'Domain Knowledge', importance: 0.8, category: 'domain' },
        { name: 'Continuous Learning', importance: 0.7, category: 'soft' },
      ],
    };
    // Cache briefly so retries within the next minute don't hammer the failing provider
    requirementsCache.set(key, { reqs: skeleton, expiresAt: Date.now() + 60 * 1000 });
    return skeleton;
  }

  const parsed = CareerRequirementsSchema.safeParse(raw);
  if (parsed.success) {
    requirementsCache.set(key, { reqs: parsed.data, expiresAt: Date.now() + CACHE_TTL_MS });
    return parsed.data;
  }

  // Repair pass
  const repaired = coerceRequirements(raw, career);
  const repairedParsed = CareerRequirementsSchema.safeParse(repaired);
  if (repairedParsed.success) {
    requirementsCache.set(key, {
      reqs: repairedParsed.data,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return repairedParsed.data;
  }

  console.warn(
    '[skill-matcher] LLM returned malformed career requirements; using safe fallback',
    parsed.error.flatten(),
  );
  return {
    career,
    summary: `${career} — industry overview unavailable.`,
    skills: [
      { name: 'Communication', importance: 0.9, category: 'soft' },
      { name: 'Problem Solving', importance: 0.9, category: 'soft' },
      { name: 'Collaboration', importance: 0.8, category: 'soft' },
      { name: 'Domain Knowledge', importance: 0.8, category: 'domain' },
      { name: 'Continuous Learning', importance: 0.7, category: 'soft' },
    ],
  };
}

function coerceRequirements(raw: unknown, careerFallback: string): unknown {
  const r = (raw ?? {}) as Record<string, unknown>;
  const asString = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const skills = Array.isArray(r.skills)
    ? r.skills
        .map((s) => {
          const obj = (s ?? {}) as Record<string, unknown>;
          const name = asString(obj.name);
          if (!name) return null;
          const importance =
            typeof obj.importance === 'number'
              ? Math.max(0, Math.min(1, obj.importance))
              : 0.5;
          const category = asString(obj.category) || undefined;
          return { name, importance, category };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
    : [];

  return {
    career: asString(r.career) || careerFallback,
    summary: asString(r.summary),
    skills: skills.length >= 3 ? skills : undefined, // let validation fall to fallback if too thin
  };
}

// ============================================================
// Fuzzy skill matching
// ============================================================

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9+#./]/g, '');
}

/**
 * Strength of match between user skill and required skill.
 *   1.0  exact or near-exact
 *   0.6  alias / substring
 *   0    no relation
 */
function matchStrength(userSkill: string, requiredSkill: string): number {
  const u = normalize(userSkill);
  const r = normalize(requiredSkill);
  if (!u || !r) return 0;
  if (u === r) return 1;

  // Substring — only when the shorter side is ≥3 chars (avoid 'js' → 'javascript')
  const shorter = u.length < r.length ? u : r;
  const longer = u.length < r.length ? r : u;
  if (shorter.length >= 3 && longer.includes(shorter)) return 0.9;

  // Common aliases (small hand-crafted set; LLM handles the long tail via
  // careful careerRequirements prompting that prefers canonical labels)
  const aliases: Record<string, string[]> = {
    javascript: ['js'],
    typescript: ['ts'],
    python: ['py'],
    react: ['reactjs', 'reactnative'],
    'node.js': ['nodejs', 'node'],
    postgresql: ['postgres', 'pg'],
    kubernetes: ['k8s'],
    ci_cd: ['continuousintegration', 'continuousdelivery'],
  };
  for (const [canon, forms] of Object.entries(aliases)) {
    const canonN = normalize(canon);
    const all = [canonN, ...forms.map(normalize)];
    if (all.includes(u) && all.includes(r)) return 1;
  }

  return 0;
}

function bestMatchForRequired(
  required: RequiredSkill,
  userSkills: SkillEntry[],
): { strength: number; userSkillName: string } {
  let best = 0;
  let bestLabel = '';
  for (const u of userSkills) {
    const s = matchStrength(u.name, required.name);
    if (s > best) {
      best = s;
      bestLabel = u.name;
    }
    if (s === 1) break;
  }
  return { strength: best, userSkillName: bestLabel };
}

// ============================================================
// XAI explanation (short, plain-text)
// ============================================================

function buildExplanation(
  target: string,
  scorePct: number,
  matched: string[],
  missing: string[],
  source: 'resume' | 'quiz' | 'none',
): string {
  const sourcePhrase =
    source === 'resume'
      ? 'from your uploaded resume'
      : source === 'quiz'
        ? 'from your onboarding-quiz answers'
        : 'from a still-empty profile';

  if (source === 'none') {
    return `We could not find any skills in your profile yet, so the readiness score is a baseline. Upload a resume or finish the onboarding quiz to get a real gap analysis for ${target}.`;
  }

  if (matched.length === 0) {
    return `You are at ${scorePct}/100 for ${target}. None of your current skills ${sourcePhrase} match the core requirements yet — the top priorities to learn are: ${missing
      .slice(0, 3)
      .join(', ')}.`;
  }

  if (missing.length === 0) {
    return `You are at ${scorePct}/100 for ${target}. Your skills ${sourcePhrase} cover every core requirement — ${matched
      .slice(0, 3)
      .join(', ')} being the most important. Focus now on depth and projects.`;
  }

  return `You are at ${scorePct}/100 for ${target}. Strongest matches ${sourcePhrase}: ${matched
    .slice(0, 3)
    .join(', ')}. Biggest gaps to close: ${missing.slice(0, 3).join(', ')}.`;
}

// ============================================================
// Main entry: analyze the gap
// ============================================================

export function resolveTargetCareer(ctx: UserContext, explicit?: string | null): string | null {
  const pick = (s?: string | null) => (s && s.trim().length > 0 ? s.trim() : null);

  if (pick(explicit)) return pick(explicit);
  if (pick(ctx.careerMatch?.primaryCareer)) return pick(ctx.careerMatch?.primaryCareer);

  // Onboarding quiz career hint lives on the hidden QuizResult(kind='onboarding').
  // UserContext doesn't expose it directly to keep careerMatch clean, so we
  // can't grab it here. That's fine — the API route can fall back to "General
  // Career" if the user has literally no signal.
  return null;
}

export function experienceYearsFromProfile(ctx: UserContext): number {
  // Naive parse: count distinct experience entries ≈ years. Real month-math
  // can wait; hackathon priority is directional accuracy.
  const exp = ctx.profile.experience ?? [];
  if (exp.length === 0) return 0;
  // Try to parse a "duration" like "2 years" or fall back to count-based estimate.
  let total = 0;
  for (const e of exp) {
    const d = e.duration ?? '';
    const yMatch = /(\d+(?:\.\d+)?)\s*year/i.exec(d);
    const mMatch = /(\d+)\s*mon/i.exec(d);
    if (yMatch) total += parseFloat(yMatch[1]);
    else if (mMatch) total += parseInt(mMatch[1], 10) / 12;
    else total += 1; // one role, at least a year
  }
  return Math.min(Math.round(total), 15);
}

function profileSource(ctx: UserContext): 'resume' | 'quiz' | 'none' {
  if (ctx.profile.hasResume) return 'resume';
  // profile.skills could have been filled from the onboarding quiz
  if ((ctx.profile.skills?.length ?? 0) > 0) return 'quiz';
  return 'none';
}

export async function analyzeGap(
  ctx: UserContext,
  opts: { explicitCareer?: string | null } = {},
): Promise<GapAnalysis> {
  const target =
    resolveTargetCareer(ctx, opts.explicitCareer) ?? 'General Technology Professional';

  const userSkills = ctx.profile.skills ?? [];
  const source = profileSource(ctx);

  // 1. Pull required-skills vector for the target
  const requirements = await fetchCareerRequirements(target);

  // 2. Per-required-skill best match
  const matched: string[] = [];
  const missing: string[] = [];
  const weights: Record<string, number> = {};
  let matchedImportanceSum = 0;
  let totalImportanceSum = 0;

  for (const req of requirements.skills) {
    totalImportanceSum += req.importance;
    weights[req.name] = req.importance;

    const { strength } = bestMatchForRequired(req, userSkills);
    if (strength >= 0.9) {
      matched.push(req.name);
      matchedImportanceSum += req.importance * strength;
    } else {
      missing.push(req.name);
    }
  }

  // 3. Score components
  const skillMatchPct =
    totalImportanceSum > 0 ? matchedImportanceSum / totalImportanceSum : 0;
  const skillMatch = Math.round(skillMatchPct * 60); // 60% weight

  const breadth = Math.min(Math.round(userSkills.length * 1.5), 20); // up to 20%

  const years = experienceYearsFromProfile(ctx);
  const experience = Math.min(years * 2, 15); // up to 15%

  const profileQuality =
    source === 'resume' && ctx.profile.resumeConfirmed ? 5 : source === 'quiz' ? 3 : 0;

  const readinessScore = Math.max(
    0,
    Math.min(100, skillMatch + breadth + experience + profileQuality),
  );

  // 4. Plain-English explanation
  const explanation = buildExplanation(target, readinessScore, matched, missing, source);

  return {
    target,
    readinessScore,
    breakdown: { skillMatch, breadth, experience, profileQuality },
    matched,
    missing,
    weights,
    explanation,
    requirementsSummary: requirements.summary,
    source,
  };
}
