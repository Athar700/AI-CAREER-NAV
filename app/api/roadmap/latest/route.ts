// app/api/roadmap/latest/route.ts
//
// GET /api/roadmap/latest
// Returns: { ok, roadmap, id, progress, updatedAt } OR { ok:true, roadmap: null }
//
// Used by the /roadmap page on mount. The full Roadmap JSON is stored in
// CareerRoadmap.roadmapData — we parse + validate before returning so the
// client can trust the shape.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { RoadmapSchema, computeProgress } from '@/lib/roadmap-generator';

export const runtime = 'nodejs';

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    const active = await prisma.careerRoadmap.findFirst({
      where: { userId: user.id, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (!active) {
      return NextResponse.json({ ok: true, roadmap: null });
    }

    const parsed = RoadmapSchema.safeParse(active.roadmapData);
    if (!parsed.success) {
      console.warn(
        '[roadmap/latest] stored roadmap failed schema validation',
        parsed.error.flatten(),
      );
      return NextResponse.json({
        ok: true,
        roadmap: null,
        stale: true,
      });
    }

    const progress = computeProgress(parsed.data);

    return NextResponse.json({
      ok: true,
      id: active.id,
      createdAt: active.createdAt,
      updatedAt: active.updatedAt,
      progress: progress.progressPct,
      totalMilestones: progress.totalMilestones,
      completedMilestones: progress.completedMilestones,
      roadmap: parsed.data,
    });
  } catch (err) {
    console.error('[roadmap/latest] unhandled', err);
    return jsonError('Could not load your roadmap.', 500);
  }
}
