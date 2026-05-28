// app/api/chat/new/route.ts
//
// POST /api/chat/new
// Deactivates any existing active conversation for the user and returns a
// fresh one. The client starts with a blank message list afterward.
//
// No AI call, no quota — deterministic bookkeeping.

import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    // Ensure User row first (FK guard)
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

    const fresh = await prisma.$transaction(async (tx) => {
      await tx.chatConversation.updateMany({
        where: { userId: user.id, isActive: true },
        data: { isActive: false },
      });
      return tx.chatConversation.create({
        data: {
          userId: user.id,
          sessionId: randomUUID(),
          title: null,
          isActive: true,
        },
        select: { id: true, createdAt: true },
      });
    });

    return NextResponse.json({
      ok: true,
      conversationId: fresh.id,
      createdAt: fresh.createdAt,
      messages: [],
    });
  } catch (err) {
    console.error('[chat/new] unhandled', err);
    return jsonError('Could not start a new conversation', 500);
  }
}
