// app/api/insights/route.ts
//
// GET /api/insights
// Returns AI-generated industry insights for the user's target career domain.
//
// Flow:
//   1. Auth
//   2. getUserContext → read target domain from careerMatch or roadmap
//   3. Check ai_recommendations cache (type: "industry_insights", < 24 h old)
//   4. On cache miss → FreeAIService.generateJSON for insights
//   5. Store result in ai_recommendations for future calls
//   6. Return structured insights payload

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { FreeAIService } from '@/lib/free-ai-services';

export const runtime = 'nodejs';

export type InsightsPayload = {
  domain: string;
  growthTrend: 'growing' | 'stable' | 'declining';
  growthLabel: string;       // e.g. "28% YoY growth"
  topSkills: string[];       // 5-6 most in-demand skills right now
  salaryRange: {
    entry: string;
    mid: string;
    senior: string;
    currency: string;
  };
  summary: string;           // 1-2 sentence human-readable summary
  generatedAt: string;       // ISO timestamp
  cached: boolean;
};

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const FALLBACK_INSIGHTS: Omit<InsightsPayload, 'domain' | 'generatedAt' | 'cached'> = {
  growthTrend: 'growing',
  growthLabel: '~20% YoY growth (estimate)',
  topSkills: ['Problem Solving', 'Communication', 'Data Analysis', 'Project Management', 'Python'],
  salaryRange: { entry: '₹3–6 LPA', mid: '₹8–15 LPA', senior: '₹20–40 LPA', currency: 'INR' },
  summary:
    'This field is seeing steady demand across industries. Building strong fundamentals and staying current with emerging tools will keep you competitive.',
};

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    // Ensure user exists in DB
    await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        email: user.email ?? '',
        name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? null,
        avatarUrl: user.user_metadata?.avatar_url ?? null,
      },
    });

    const ctx = await getUserContext(user.id);

    // Derive domain from context — prefer careerMatch, fall back to latest roadmap goal
    const domain: string =
      ctx.careerMatch?.primaryCareer ??
      ctx.roadmap?.careerGoal ??
      'Technology & Software Development';

    // ── Cache check ────────────────────────────────────────────────────────
    const cutoff = new Date(Date.now() - CACHE_TTL_MS);
    const cached = await prisma.aIRecommendation.findFirst({
      where: {
        userId: user.id,
        type: 'industry_insights',
        createdAt: { gte: cutoff },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (cached) {
      const payload = cached.content as unknown as InsightsPayload;
      return NextResponse.json({
        ok: true,
        insights: { ...payload, cached: true },
      });
    }

    // ── Generate fresh insights ────────────────────────────────────────────
    const userSkills: string[] = ctx.profile.skills.map((s) =>
      typeof s === 'string' ? s : s.name ?? '',
    );

    const { data } = await FreeAIService.generateJSON<{
      growthTrend: string;
      growthLabel: string;
      topSkills: string[];
      salaryRange: { entry: string; mid: string; senior: string; currency: string };
      summary: string;
    }>({
      messages: [
        {
          role: 'system',
          content: `You are a career data analyst. Always respond with valid JSON only — no markdown, no explanation outside JSON.`,
        },
        {
          role: 'user',
          content: `Generate industry insights for the domain: "${domain}".
The user currently has these skills: ${userSkills.slice(0, 10).join(', ') || 'not specified'}.

Return ONLY a JSON object with this exact shape:
{
  "growthTrend": "growing" | "stable" | "declining",
  "growthLabel": "short string like '28% YoY growth'",
  "topSkills": ["skill1", "skill2", "skill3", "skill4", "skill5"],
  "salaryRange": {
    "entry": "₹X–Y LPA",
    "mid": "₹X–Y LPA",
    "senior": "₹X–Y LPA",
    "currency": "INR"
  },
  "summary": "1–2 sentence market summary for this domain in India"
}`,
        },
      ],
      temperature: 0.4,
      maxTokens: 512,
      hardcodedFallback: JSON.stringify({ ...FALLBACK_INSIGHTS }),
    });

    const insights: InsightsPayload = {
      domain,
      growthTrend: (['growing', 'stable', 'declining'].includes(data.growthTrend)
        ? data.growthTrend
        : 'growing') as InsightsPayload['growthTrend'],
      growthLabel: data.growthLabel ?? FALLBACK_INSIGHTS.growthLabel,
      topSkills: Array.isArray(data.topSkills) ? data.topSkills.slice(0, 6) : FALLBACK_INSIGHTS.topSkills,
      salaryRange: data.salaryRange ?? FALLBACK_INSIGHTS.salaryRange,
      summary: data.summary ?? FALLBACK_INSIGHTS.summary,
      generatedAt: new Date().toISOString(),
      cached: false,
    };

    // ── Persist to cache ───────────────────────────────────────────────────
    await prisma.aIRecommendation.create({
      data: {
        userId: user.id,
        type: 'industry_insights',
        title: `Industry insights: ${domain}`,
        content: insights as unknown as object,
      },
    });

    return NextResponse.json({ ok: true, insights });
  } catch (err) {
    console.error('[insights] unhandled', err);
    // Return graceful fallback rather than 500 — the card will still render
    const fallback: InsightsPayload = {
      domain: 'Technology',
      ...FALLBACK_INSIGHTS,
      generatedAt: new Date().toISOString(),
      cached: false,
    };
    return NextResponse.json({ ok: true, insights: fallback });
  }
}
