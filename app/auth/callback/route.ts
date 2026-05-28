// app/auth/callback/route.ts
// Handles OAuth callbacks and email confirmation redirects from Supabase.

import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/welcome';

  if (code) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      // Ensure a User row exists in our Prisma DB (mirrors Supabase auth.users.id)
      await prisma.user.upsert({
        where: { id: data.user.id },
        update: {
          email: data.user.email ?? '',
          name: data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? null,
          avatarUrl: data.user.user_metadata?.avatar_url ?? null,
        },
        create: {
          id: data.user.id,
          email: data.user.email ?? '',
          name: data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? null,
          avatarUrl: data.user.user_metadata?.avatar_url ?? null,
        },
      });

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // auth flow failed
  return NextResponse.redirect(`${origin}/auth/signin?error=callback_failed`);
}
