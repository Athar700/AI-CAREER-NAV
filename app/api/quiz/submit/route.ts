// app/api/quiz/submit/route.ts
//
// POST /api/quiz/submit
// Body: { answers: Answer[] }
// Returns: { quizResultId, analysis }
//
// Flow:
//   1. Auth + ensure User row
//   2. Validate body
//   3. Load UserContext (resume skills fuel the analysis)
//   4. Call analyzeQuizWithContext -> Analysis with XAI reasoning
//   5. Write QuizResult (this ALSO upstages the careerMatch in UserContext)
//   6. Dispatch quiz.completed event -> cascade (gap + roadmap + jobs)

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { dispatch } from '@/lib/events';
import { AnswerSchema, analyzeQuizWithContext } from '@/lib/quiz-engine';

export const runtime = 'nodejs';

const BodySchema = z.object({
  answers: z.array(AnswerSchema).min(1, 'At least one answer is required'),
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

    // Ensure User row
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

    // Validate
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid body', 400, { issues: parsed.error.flatten() });
    }

    const { answers } = parsed.data;

    // UserContext (PRD §6.0.2)
    const ctx = await getUserContext(user.id);

    // AI analysis
    const analysis = await analyzeQuizWithContext(ctx, answers);

    // Build answers map keyed by questionId (schema stores Json)
    const answersMap: Record<string, unknown> = {};
    for (const a of answers) {
      answersMap[a.questionId] = {
        category: a.category,
        questionText: a.questionText,
        value: a.value,
      };
    }

    // Prisma's Json input is `InputJsonValue` — cast our typed objects explicitly
    // rather than let TS infer them as Record<string, unknown>.
    const personalityJson = {
      ...analysis.personality,
      // Fold the XAI reasoning into personality JSON so we can render it
      // from the QuizResult record without adding a new column.
      reasoning: analysis.reasoning,
      relatedCareers: analysis.relatedCareers,
    } as unknown as object;

    const saved = await prisma.quizResult.create({
      data: {
        userId: user.id,
        answers: answersMap as unknown as object,
        careerPath: analysis.careerPath,
        score: analysis.score,
        interests: analysis.interests,
        skills: analysis.skills,
        personality: personalityJson as never,
      },
      select: { id: true, completedAt: true },
    });

    // Cascade (PRD §6.0.4): quiz.completed -> careerMatch refresh, gap rerun, roadmap suggest
    await dispatch('quiz.completed', {
      userId: user.id,
      quizResultId: saved.id,
      careerPath: analysis.careerPath,
      score: analysis.score,
    });

    return NextResponse.json({
      ok: true,
      quizResultId: saved.id,
      completedAt: saved.completedAt,
      analysis,
    });
  } catch (err) {
    console.error('[quiz/submit] unhandled', err);
    return jsonError('Could not submit your quiz. Please try again.', 500);
  }
}
