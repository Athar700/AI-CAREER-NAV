// app/api/profile/route.ts
//
// GET /api/profile — returns the user's full profile from UserContext.
// Used by the profile page to display real skills, experience, education.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';

export const runtime = 'nodejs';

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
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

    const ctx = await getUserContext(user.id);

    return NextResponse.json({
      ok: true,
      profile: ctx.profile,
      careerMatch: ctx.careerMatch,
      roadmap: ctx.roadmap,
      quizResult: ctx.quizResult,
      jobActivity: ctx.jobActivity,
    });
  } catch (err) {
    console.error('[api/profile] unhandled', err);
    return jsonError('Could not load profile.', 500);
  }
}
