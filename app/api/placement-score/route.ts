// app/api/placement-score/route.ts
//
// GET /api/placement-score
//
// Returns placement probability for the authenticated user.
//
// Flow:
//   1. Auth + getUserContext
//   2. Run analyzeGap to get readiness features
//   3. Build feature vector (mirrors ml/features.py FEATURE_NAMES exactly)
//   4. POST to local prediction server (5_predict.py on :8002)
//   5. On server offline → rule-based fallback (never returns error to UI)
//   6. Cache result in ai_recommendations for 6h (type: "placement_score")

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { analyzeGap } from '@/lib/skill-matcher';

export const runtime = 'nodejs';

// ── Feature vector order — MUST match ml/features.py FEATURE_NAMES ───────────
// [0]  skill_count
// [1]  tech_skill_count
// [2]  soft_skill_count
// [3]  experience_years
// [4]  experience_count
// [5]  project_count
// [6]  cert_count
// [7]  education_tier
// [8]  has_github
// [9]  has_linkedin
// [10] has_portfolio
// [11] readiness_score
// [12] skill_match_pct
// [13] missing_critical
// [14] quiz_score
// [15] has_quiz
// [16] resume_confirmed
// [17] career_domain
// [18] summary_words
// [19] profile_completeness

const PREDICT_URL = process.env.PREDICT_SERVER_URL ?? 'http://localhost:8002';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type FactorDetail = {
  feature: string;
  value: number;
  impact: 'positive' | 'negative' | 'neutral';
  label: string;
};

export type PlacementScorePayload = {
  p_interview: number;        // 0-1
  p_offer: number;            // 0-1
  interview_pct: number;      // rounded %
  offer_pct: number;
  confidence: 'high' | 'medium' | 'low';
  top_factors: FactorDetail[];
  bottom_factors: FactorDetail[];
  source: 'model' | 'fallback';
  cached: boolean;
  model_version: string;
};

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

// ── Career domain encoder (mirrors ml/features.py encode_career_domain) ───────
function encodeCareerDomain(career?: string | null): number {
  if (!career) return 4;
  const c = career.toLowerCase();
  if (/software|backend|frontend|full.?stack|mobile|devops|cloud|sre/.test(c)) return 0;
  if (/data|analyst|machine.?learn|ml\b|ai\b/.test(c)) return 1;
  if (/product|program|project|business/.test(c)) return 2;
  if (/design|ui|ux/.test(c)) return 3;
  return 4;
}

// ── Education tier encoder ────────────────────────────────────────────────────
function encodeEducationTier(education: Array<{ degree?: string; field?: string }>): number {
  let best = 0;
  for (const edu of education) {
    const text = `${edu.degree ?? ''} ${edu.field ?? ''}`.toLowerCase();
    if (/phd|ph\.d|doctorate/.test(text)) best = Math.max(best, 4);
    else if (/master|m\.tech|m\.sc|mba|m\.e\./.test(text)) best = Math.max(best, 3);
    else if (/bachelor|b\.tech|b\.e\.|b\.sc|btech|be /.test(text)) best = Math.max(best, 2);
    else if (/diploma|polytechnic|12th|hsc/.test(text)) best = Math.max(best, 1);
  }
  return best;
}

// ── Experience years parser ───────────────────────────────────────────────────
function parseExperienceYears(experience: Array<{ duration?: string }>): number {
  let total = 0;
  for (const e of experience) {
    const d = e.duration ?? '';
    const y = /(\d+(?:\.\d+)?)\s*year/i.exec(d);
    const m = /(\d+)\s*mon/i.exec(d);
    if (y) total += parseFloat(y[1]);
    else if (m) total += parseInt(m[1]) / 12;
    else total += 1;
  }
  return Math.min(total, 20);
}

// ── Build feature vector ──────────────────────────────────────────────────────
function buildFeatureVector(ctx: Awaited<ReturnType<typeof getUserContext>>, gap: Awaited<ReturnType<typeof analyzeGap>>): number[] {
  const profile = ctx.profile;
  const skills = profile.skills ?? [];
  const experience = profile.experience ?? [];
  const projects = profile.projects ?? [];
  const certifications = profile.certifications ?? [];
  const education = profile.education ?? [];
  const links = (profile as unknown as { links?: Record<string, string> }).links ?? {};
  const summary = (profile as unknown as { summary?: string }).summary ?? '';

  const techCats = new Set(['technical', 'tool', 'framework']);
  const skillCount = skills.length;
  const techSkillCount = skills.filter(s => techCats.has((s as { category?: string }).category ?? '')).length;
  const softSkillCount = skills.filter(s => (s as { category?: string }).category === 'soft').length;

  const experienceYears = parseExperienceYears(experience as Array<{ duration?: string }>);
  const experienceCount = experience.length;
  const projectCount = projects.length;
  const certCount = certifications.length;
  const educationTier = encodeEducationTier(education as Array<{ degree?: string; field?: string }>);

  const hasGithub = Number(!!(links.github || skills.some(s => (s as { name?: string }).name?.toLowerCase() === 'github')));
  const hasLinkedin = Number(!!links.linkedin);
  const hasPortfolio = Number(!!links.portfolio);

  const readinessScore = gap.readinessScore;
  const allSkills = gap.matched.length + gap.missing.length;
  const skillMatchPct = allSkills > 0 ? gap.matched.length / allSkills : 0;
  const missingCritical = gap.missing.filter(m => (gap.weights[m] ?? 0.5) > 0.7).length;

  const quizScore = ctx.quizResult ? ((ctx.quizResult as unknown as { score?: number }).score ?? 0) : 0;
  const hasQuiz = Number(!!ctx.quizResult);
  const resumeConfirmed = Number(profile.resumeConfirmed);

  const careerDomain = encodeCareerDomain(ctx.careerMatch?.primaryCareer ?? ctx.roadmap?.careerGoal);

  const summaryWords = summary ? summary.split(/\s+/).length : 0;

  const completenessItems = [
    profile.hasResume,
    profile.resumeConfirmed,
    hasGithub > 0,
    hasLinkedin > 0,
    projectCount >= 1,
    skillCount >= 5,
    hasQuiz > 0,
  ];
  const profileCompleteness = completenessItems.filter(Boolean).length / completenessItems.length;

  return [
    skillCount,          // [0]
    techSkillCount,      // [1]
    softSkillCount,      // [2]
    experienceYears,     // [3]
    experienceCount,     // [4]
    projectCount,        // [5]
    certCount,           // [6]
    educationTier,       // [7]
    hasGithub,           // [8]
    hasLinkedin,         // [9]
    hasPortfolio,        // [10]
    readinessScore,      // [11]
    skillMatchPct,       // [12]
    missingCritical,     // [13]
    quizScore,           // [14]
    hasQuiz,             // [15]
    resumeConfirmed,     // [16]
    careerDomain,        // [17]
    summaryWords,        // [18]
    profileCompleteness, // [19]
  ];
}

// ── Rule-based fallback (when prediction server is offline) ───────────────────
function ruleFallback(gap: Awaited<ReturnType<typeof analyzeGap>>): PlacementScorePayload {
  const rs = gap.readinessScore;
  const allSkills = gap.matched.length + gap.missing.length;
  const smp = allSkills > 0 ? gap.matched.length / allSkills : 0;

  // Simple heuristic: weighted combination of readiness + skill match
  let pIv = rs / 100 * 0.60 + smp * 0.25 + 0.05;
  pIv = Math.max(0.05, Math.min(0.95, pIv));
  const pOf = pIv * 0.45;

  const topFactors: FactorDetail[] = [];
  const botFactors: FactorDetail[] = [];

  if (rs >= 65) topFactors.push({ feature: 'readiness_score', value: rs, impact: 'positive', label: `Career readiness ${Math.round(rs)}/100` });
  else botFactors.push({ feature: 'readiness_score', value: rs, impact: 'negative', label: `Low readiness (${Math.round(rs)}/100) — close gaps via roadmap` });

  if (smp >= 0.60) topFactors.push({ feature: 'skill_match_pct', value: smp, impact: 'positive', label: `${Math.round(smp * 100)}% of required skills matched` });
  else botFactors.push({ feature: 'skill_match_pct', value: smp, impact: 'negative', label: `Only ${Math.round(smp * 100)}% skill match — build missing skills` });

  const mc = gap.missing.filter(m => (gap.weights[m] ?? 0.5) > 0.7).length;
  if (mc > 0) botFactors.push({ feature: 'missing_critical', value: mc, impact: 'negative', label: `${mc} critical skill(s) missing` });

  return {
    p_interview: Math.round(pIv * 10000) / 10000,
    p_offer: Math.round(pOf * 10000) / 10000,
    interview_pct: Math.round(pIv * 100),
    offer_pct: Math.round(pOf * 100),
    confidence: 'low',
    top_factors: topFactors.slice(0, 3),
    bottom_factors: botFactors.slice(0, 3),
    source: 'fallback',
    cached: false,
    model_version: 'rule-based-v1',
  };
}

export async function GET() {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        email: user.email ?? '',
        name: user.user_metadata?.full_name ?? null,
        avatarUrl: user.user_metadata?.avatar_url ?? null,
      },
    });

    // ── Cache check (6h) ────────────────────────────────────────────────────
    const cutoff = new Date(Date.now() - CACHE_TTL_MS);
    const cached = await prisma.aIRecommendation.findFirst({
      where: { userId: user.id, type: 'placement_score', createdAt: { gte: cutoff } },
      orderBy: { createdAt: 'desc' },
    });

    if (cached) {
      const payload = cached.content as unknown as PlacementScorePayload;
      return NextResponse.json({ ok: true, score: { ...payload, cached: true } });
    }

    // ── Build features ──────────────────────────────────────────────────────
    const ctx = await getUserContext(user.id);

    if (ctx.profile.skills.length === 0 && !ctx.quizResult) {
      return NextResponse.json({
        ok: false,
        reason: 'no_profile',
        message: 'Upload a resume or take the quiz to see your placement score.',
      });
    }

    const gap = await analyzeGap(ctx);
    const featureVector = buildFeatureVector(ctx, gap);

    // ── Call prediction server ──────────────────────────────────────────────
    let payload: PlacementScorePayload;

    try {
      const res = await fetch(`${PREDICT_URL}/v1/placement-predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feature_vector: featureVector }),
        signal: AbortSignal.timeout(5000), // 5s timeout
      });

      if (!res.ok) throw new Error(`Predict server returned ${res.status}`);

      const data = await res.json();
      payload = {
        p_interview: data.p_interview,
        p_offer: data.p_offer,
        interview_pct: data.interview_pct,
        offer_pct: data.offer_pct,
        confidence: data.confidence,
        top_factors: data.top_factors ?? [],
        bottom_factors: data.bottom_factors ?? [],
        source: 'model',
        cached: false,
        model_version: data.model_version ?? '1.0.0',
      };
    } catch (err) {
      console.warn('[placement-score] prediction server unavailable, using fallback:', (err as Error).message);
      payload = ruleFallback(gap);
    }

    // ── Cache result ────────────────────────────────────────────────────────
    await prisma.aIRecommendation.create({
      data: {
        userId: user.id,
        type: 'placement_score',
        title: `Placement score: ${payload.interview_pct}% interview likelihood`,
        content: payload as unknown as object,
      },
    });

    return NextResponse.json({ ok: true, score: payload });
  } catch (err) {
    console.error('[placement-score] unhandled', err);
    return jsonError('Could not compute placement score. Please try again.', 500);
  }
}
