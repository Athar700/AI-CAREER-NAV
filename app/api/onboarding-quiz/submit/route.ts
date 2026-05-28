// app/api/onboarding-quiz/submit/route.ts
//
// POST /api/onboarding-quiz/submit
// Body: { answers: OnbAnswer[] }
// Returns: { ok, quizResultId, extracted }
//
// Flow:
//   1. Auth + User upsert
//   2. Validate body (must have answers for all 15 questions)
//   3. LLM extraction -> skills/interests/personality/careerHint
//   4. Write QuizResult with kind='onboarding' (NOT 'adaptive')
//   5. Dispatch profile.updated so the cascade runs
//   6. Set sensei_onboarding_complete=1 cookie so middleware unblocks
//      /dashboard, /quiz, etc.
//
// IMPORTANT: Never writes a ResumeProfile. UserContext.profile.hasResume
// stays false for these users — the adaptive /quiz's "personalized" signal
// (WOW #3) is only triggered by real resume uploads.

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { dispatch } from '@/lib/events';
import {
  OnbAnswerSchema,
  ONBOARDING_QUESTIONS,
  extractProfileFromOnboardingQuiz,
} from '@/lib/onboarding-quiz';

export const runtime = 'nodejs';

const BodySchema = z.object({
  answers: z
    .array(OnbAnswerSchema)
    .min(1, 'At least one answer required')
    .max(20, 'Too many answers'),
});

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

export async function POST(request: NextRequest) {
  try {
    // ── 1. Auth ─────────────────────────────────────────────────────────
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    // Ensure User row (same guard as resume + adaptive-quiz routes)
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

    // ── 2. Validate ────────────────────────────────────────────────────
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }
    const { answers } = parsed.data;

    // Reject unknown question IDs — this endpoint is ONLY for the fixed 15
    const validIds = new Set(ONBOARDING_QUESTIONS.map((q) => q.id));
    const unknown = answers.filter((a) => !validIds.has(a.questionId));
    if (unknown.length > 0) {
      return jsonError(`Unknown question IDs: ${unknown.map((a) => a.questionId).join(', ')}`);
    }

    // ── 3. LLM extraction ──────────────────────────────────────────────
    const extracted = await extractProfileFromOnboardingQuiz(answers);

    // Build answers map (questionId -> { category, questionText, value })
    const answersMap: Record<string, unknown> = {};
    for (const a of answers) {
      const q = ONBOARDING_QUESTIONS.find((qq) => qq.id === a.questionId);
      answersMap[a.questionId] = {
        category: q?.category ?? 'Unknown',
        questionText: q?.question ?? '',
        value: a.value,
      };
    }

    // ── 4. Write QuizResult ────────────────────────────────────────────
    const personalityJson = {
      ...extracted.personality,
      careerHint: extracted.careerHint,
      careerHintScore: extracted.careerHintScore,
      explanation: extracted.explanation,
      source: 'onboarding-quiz',
    } as unknown as object;

    const saved = await prisma.quizResult.create({
      data: {
        userId: user.id,
        kind: 'onboarding',
        answers: answersMap as unknown as object,
        careerPath: extracted.careerHint ?? null,
        score: extracted.careerHintScore,
        interests: extracted.interests,
        skills: extracted.skills,
        personality: personalityJson as never,
      },
      select: { id: true, completedAt: true },
    });

    // ── 5. Dispatch cascade ────────────────────────────────────────────
    // profile.updated is the canonical "something changed in the user profile"
    // trigger. UserContext will now see the onboarding-quiz skills on next read
    // (the event handler invalidates the cache).
    await dispatch('profile.updated', {
      userId: user.id,
      source: 'onboarding-quiz',
      quizResultId: saved.id,
    });

    // ── 6. Response + cookie ───────────────────────────────────────────
    const response = NextResponse.json({
      ok: true,
      quizResultId: saved.id,
      completedAt: saved.completedAt,
      extracted,
    });

    response.cookies.set('sensei_onboarding_complete', '1', {
      path: '/',
      httpOnly: false,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 365,
      secure: process.env.NODE_ENV === 'production',
    });

    return response;
  } catch (err) {
    console.error('[onboarding-quiz/submit] unhandled', err);
    return jsonError('Could not save your answers. Please try again.', 500);
  }
}
