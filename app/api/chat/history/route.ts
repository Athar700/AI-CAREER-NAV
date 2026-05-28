// app/api/chat/history/route.ts
//
// GET /api/chat/history
// Returns: { conversationId | null, messages: [{id, role, content, createdAt, metadata}] }

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    const active = await prisma.chatConversation.findFirst({
      where: { userId: user.id, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (!active) {
      return NextResponse.json({ ok: true, conversationId: null, messages: [] });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId: active.id },
      orderBy: { createdAt: 'asc' },
      take: 60,
    });

    return NextResponse.json({
      ok: true,
      conversationId: active.id,
      title: active.title,
      updatedAt: active.updatedAt,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
        metadata: m.metadata ?? null,
      })),
    });
  } catch (err) {
    console.error('[chat/history] unhandled', err);
    return jsonError('Could not load history', 500);
  }
}
