// app/api/roadmap/generate/route.ts
//
// POST /api/roadmap/generate
// Body: { careerGoal, timeframeMonths, learningStyle, budget }
//
// Flow:
//   1. Auth + User upsert
//   2. Quota check (roadmaps_generated)
//   3. Validate body (Zod)
//   4. getUserContext → generateRoadmap (includes gap analysis internally)
//   5. Transaction: deactivate any previous active roadmap, insert new one
//   6. Consume quota + dispatch roadmap.generated

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { checkQuota, consumeQuota } from '@/lib/subscription-middleware';
import { dispatch } from '@/lib/events';
import { Budget, LearningStyle, generateRoadmap, computeProgress } from '@/lib/roadmap-generator';

export const runtime = 'nodejs';

const BodySchema = z.object({
  careerGoal: z.string().min(1, 'careerGoal required'),
  timeframeMonths: z.number().int().min(1).max(36).default(6),
  learningStyle: LearningStyle.default('mixed'),
  budget: Budget.default('free'),
});

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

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

    // Quota
    const quota = await checkQuota(user.id, 'roadmaps_generated');
    if (!quota.allowed) {
      return jsonError(quota.reason ?? 'Roadmap limit reached for this period', 429, { quota });
    }

    // Validate
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }

    // Generate
    const ctx = await getUserContext(user.id);
    const roadmap = await generateRoadmap(ctx, parsed.data);
    const { totalMilestones, completedMilestones, progressPct } = computeProgress(roadmap);

    // Transaction: deactivate any previously-active roadmap, then insert
    const saved = await prisma.$transaction(async (tx) => {
      await tx.careerRoadmap.updateMany({
        where: { userId: user.id, isActive: true },
        data: { isActive: false },
      });

      return tx.careerRoadmap.create({
        data: {
          userId: user.id,
          title: roadmap.title,
          careerGoal: roadmap.careerGoal,
          timeframeMonths: roadmap.timeframeMonths,
          learningStyle: roadmap.learningStyle,
          budget: roadmap.budget,
          roadmapData: roadmap as unknown as object,
          milestones: {
            total: totalMilestones,
            completed: completedMilestones,
          } as unknown as object,
          progress: progressPct,
          isActive: true,
        },
        select: { id: true, createdAt: true, progress: true },
      });
    });

    // Usage + event
    await consumeQuota(user.id, 'roadmaps_generated');
    await dispatch('roadmap.generated', {
      userId: user.id,
      roadmapId: saved.id,
      careerGoal: roadmap.careerGoal,
    });

    return NextResponse.json({
      ok: true,
      roadmapId: saved.id,
      progress: saved.progress,
      createdAt: saved.createdAt,
      roadmap,
    });
  } catch (err) {
    console.error('[roadmap/generate] unhandled', err);
    return jsonError('Could not generate roadmap. Please try again.', 500);
  }
}
