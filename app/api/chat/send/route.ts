// app/api/chat/send/route.ts
//
// POST /api/chat/send
// Body: { message: string, conversationId?: string }
//
// Flow:
//   1. Auth + User upsert
//   2. Quota check (chat_messages)
//   3. Resolve active conversation (create if this is the first message)
//   4. Load last 10 turns for context
//   5. getUserContext → generateChatReply
//   6. Persist user message + assistant reply (single transaction)
//   7. Consume quota + dispatch chat.message.sent

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { checkQuota, consumeQuota } from '@/lib/subscription-middleware';
import { dispatch } from '@/lib/events';
import { generateChatReply, type ChatTurn } from '@/lib/chat-engine';

export const runtime = 'nodejs';

const BodySchema = z.object({
  message: z.string().min(1, 'Message is empty').max(4000, 'Message too long'),
  conversationId: z.string().uuid().optional(),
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

    const quota = await checkQuota(user.id, 'chat_messages');
    if (!quota.allowed) {
      return jsonError(quota.reason ?? 'Daily chat limit reached', 429, { quota });
    }

    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }
    const { message } = parsed.data;
    let { conversationId } = parsed.data;

    // ── Resolve conversation ─────────────────────────────────────────
    let conversation = conversationId
      ? await prisma.chatConversation.findUnique({ where: { id: conversationId } })
      : await prisma.chatConversation.findFirst({
          where: { userId: user.id, isActive: true },
          orderBy: { updatedAt: 'desc' },
        });

    if (conversation && conversation.userId !== user.id) {
      return jsonError('Conversation not found', 404);
    }

    if (!conversation) {
      conversation = await prisma.chatConversation.create({
        data: {
          userId: user.id,
          sessionId: randomUUID(),
          title: truncateTitle(message),
          isActive: true,
        },
      });
    }
    conversationId = conversation.id;

    // ── Load recent history ──────────────────────────────────────────
    const recentDb = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const history: ChatTurn[] = recentDb
      .reverse()
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

    // ── Generate ──────────────────────────────────────────────────────
    const ctx = await getUserContext(user.id);
    const { reply, meta } = await generateChatReply(ctx, history, message);

    // ── Persist both turns atomically ─────────────────────────────────
    const [userMsg, assistantMsg] = await prisma.$transaction([
      prisma.chatMessage.create({
        data: {
          conversationId,
          role: 'user',
          content: message,
          metadata: { emotion: meta.emotion } as unknown as object,
        },
        select: { id: true, createdAt: true },
      }),
      prisma.chatMessage.create({
        data: {
          conversationId,
          role: 'assistant',
          content: reply,
          metadata: {
            provider: meta.provider,
            toneAdjustment: meta.toneAdjustment ?? null,
          } as unknown as object,
        },
        select: { id: true, createdAt: true },
      }),
      prisma.chatConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);

    // ── Quota + event ─────────────────────────────────────────────────
    await consumeQuota(user.id, 'chat_messages');
    await dispatch('chat.message.sent', {
      userId: user.id,
      conversationId,
      emotion: meta.emotion,
      provider: meta.provider,
    });

    return NextResponse.json({
      ok: true,
      conversationId,
      userMessage: {
        id: userMsg.id,
        role: 'user',
        content: message,
        createdAt: userMsg.createdAt,
      },
      reply: {
        id: assistantMsg.id,
        role: 'assistant',
        content: reply,
        createdAt: assistantMsg.createdAt,
        meta,
      },
    });
  } catch (err) {
    console.error('[chat/send] unhandled', err);
    return jsonError('Could not send message. Try again in a moment.', 500);
  }
}

function truncateTitle(msg: string): string {
  const trimmed = msg.trim();
  return trimmed.length > 60 ? trimmed.slice(0, 57) + '…' : trimmed;
}
