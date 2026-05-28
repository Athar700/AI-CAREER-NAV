// app/api/auth/ensure-profile/route.ts
// Ensures a User row exists in our Prisma DB after Supabase signin.
// Race-safe with the OAuth callback handler.

import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';

export async function POST() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  await prisma.user.upsert({
    where: { id: user.id },
    update: {
      email: user.email ?? '',
      name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? undefined,
      avatarUrl: user.user_metadata?.avatar_url ?? undefined,
    },
    create: {
      id: user.id,
      email: user.email ?? '',
      name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? null,
      avatarUrl: user.user_metadata?.avatar_url ?? null,
    },
  });

  return NextResponse.json({ ok: true });
}
