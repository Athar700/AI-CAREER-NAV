// app/api/roadmap/milestone/route.ts
//
// POST /api/roadmap/milestone
// Body: { roadmapId, milestoneId, isComplete?: boolean }  (if isComplete omitted, toggle)
//
// Flow:
//   1. Auth + ownership check on the roadmap
//   2. Load roadmap, validate schema
//   3. Toggle the milestone, recompute progress
//   4. Save back to DB
//   5. Dispatch milestone.completed event if the milestone is now complete

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { dispatch } from '@/lib/events';
import {
  RoadmapSchema,
  computeProgress,
  toggleMilestoneInRoadmap,
} from '@/lib/roadmap-generator';

export const runtime = 'nodejs';

const BodySchema = z.object({
  roadmapId: z.string().min(1),
  milestoneId: z.string().min(1),
  isComplete: z.boolean().optional(),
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

    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }

    const { roadmapId, milestoneId, isComplete } = parsed.data;

    const record = await prisma.careerRoadmap.findUnique({ where: { id: roadmapId } });
    if (!record || record.userId !== user.id) {
      return jsonError('Roadmap not found', 404);
    }

    const parsedRoadmap = RoadmapSchema.safeParse(record.roadmapData);
    if (!parsedRoadmap.success) {
      return jsonError('Stored roadmap is corrupted', 500);
    }

    const { roadmap: next, changed, isNowComplete } = toggleMilestoneInRoadmap(
      parsedRoadmap.data,
      milestoneId,
      isComplete,
    );
    if (!changed) {
      return NextResponse.json({
        ok: true,
        changed: false,
        progress: computeProgress(parsedRoadmap.data).progressPct,
      });
    }

    const progress = computeProgress(next);

    await prisma.careerRoadmap.update({
      where: { id: roadmapId },
      data: {
        roadmapData: next as unknown as object,
        milestones: {
          total: progress.totalMilestones,
          completed: progress.completedMilestones,
        } as unknown as object,
        progress: progress.progressPct,
      },
    });

    if (isNowComplete) {
      await dispatch('milestone.completed', {
        userId: user.id,
        roadmapId,
        milestoneId,
      });
    }

    return NextResponse.json({
      ok: true,
      changed: true,
      isNowComplete,
      progress: progress.progressPct,
      totalMilestones: progress.totalMilestones,
      completedMilestones: progress.completedMilestones,
    });
  } catch (err) {
    console.error('[roadmap/milestone] unhandled', err);
    return jsonError('Could not toggle milestone.', 500);
  }
}
