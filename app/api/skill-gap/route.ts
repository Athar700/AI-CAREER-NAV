// app/api/skill-gap/route.ts
//
// GET /api/skill-gap?career=Optional
//
// Reads UserContext → runs analyzeGap() → returns the full XAI-shaped payload:
//   { target, readinessScore, breakdown, matched, missing, weights, explanation, ... }
//
// Consumed by:
//   - <ReadinessGauge /> on the dashboard (renders the 0-100 score)
//   - <SkillGapPanel /> on the dashboard + roadmap view
//
// Read-only: no DB writes, no events fired.

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { analyzeGap } from '@/lib/skill-matcher';

export const runtime = 'nodejs';

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

export async function GET(request: NextRequest) {
  try {
    // ── Auth ────────────────────────────────────────────────────────────
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    // User row guard — getUserContext would throw otherwise for brand-new users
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

    // ── Analyze ─────────────────────────────────────────────────────────
    const explicitCareer = request.nextUrl.searchParams.get('career');
    const ctx = await getUserContext(user.id);
    const analysis = await analyzeGap(ctx, { explicitCareer });

    return NextResponse.json({
      ok: true,
      ...analysis,
      meta: {
        hasResume: ctx.profile.hasResume,
        userSkillCount: ctx.profile.skills.length,
        hasCareerMatch: Boolean(ctx.careerMatch),
      },
    });
  } catch (err) {
    console.error('[skill-gap] unhandled', err);
    return jsonError('Could not analyze your skill gap. Try again in a moment.', 500);
  }
}
