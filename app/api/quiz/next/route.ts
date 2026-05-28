// app/api/quiz/next/route.ts
//
// POST /api/quiz/next
// Body: { answers: Answer[] }
// Returns: { question: Question | null, done: boolean, index: number, target: number }
//
// The client holds quiz state client-side (it's a throwaway session until
// /submit). This endpoint simply asks the LLM for the next best question
// given (a) UserContext and (b) answers-so-far.

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import {
  AnswerSchema,
  pickNextQuestion,
  QUIZ_TARGET_LENGTH,
  QUIZ_MAX_LENGTH,
} from '@/lib/quiz-engine';

export const runtime = 'nodejs';

const BodySchema = z.object({
  answers: z.array(AnswerSchema).default([]),
});

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

export async function POST(request: NextRequest) {
  try {
    // Auth
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    // Ensure User row (same race-safe guard as resume routes)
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

    // Validate body
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }

    const { answers } = parsed.data;

    // Early termination: we've hit the cap
    if (answers.length >= QUIZ_MAX_LENGTH) {
      return NextResponse.json({
        question: null,
        done: true,
        index: answers.length,
        target: QUIZ_TARGET_LENGTH,
      });
    }

    // UserContext via the single-source-of-truth service (PRD §6.0.2)
    const ctx = await getUserContext(user.id);

    const question = await pickNextQuestion(ctx, answers);

    return NextResponse.json({
      question,
      done: question === null || answers.length + 1 >= QUIZ_TARGET_LENGTH,
      index: answers.length,
      target: QUIZ_TARGET_LENGTH,
      personalized: ctx.profile.hasResume,
    });
  } catch (err) {
    console.error('[quiz/next] unhandled', err);
    return jsonError('Could not generate the next question. Try again in a moment.', 500);
  }
}
