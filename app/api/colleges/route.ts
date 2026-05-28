// app/api/colleges/route.ts
//
// GET /api/colleges — AI-generated college recommendations based on user profile.
// Cached in AIRecommendation(type='college') for 48 hours.
// POST — record save/unsave feedback.

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { FreeAIService } from '@/lib/free-ai-services';

export const runtime = 'nodejs';

const MAX_RECS = 8;
const STALE_HOURS = 48;

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

const CollegeRecSchema = z.object({
  name: z.string(),
  location: z.string(),
  type: z.string(), // "IIT" | "NIT" | "Private" | "Deemed" etc.
  nirfRank: z.number().optional(),
  courses: z.array(z.string()),
  fees: z.string().optional(), // "₹2-5 LPA"
  cutoff: z.string().optional(),
  highlights: z.array(z.string()),
  whyMatch: z.string(),
  website: z.string().optional(),
  matchScore: z.number().min(0).max(100),
});

const CollegesResponseSchema = z.object({
  colleges: z.array(CollegeRecSchema).min(1).max(MAX_RECS),
});

function buildCollegesPrompt(
  interests: string[],
  skills: string[],
  careerGoal: string | null,
  quizPersonality: Record<string, any> | null,
): string {
  return `You are a college counsellor in India. Recommend ${MAX_RECS} colleges that best match this student's profile.

INTERESTS: ${interests.join(', ') || 'technology, engineering'}
SKILLS: ${skills.join(', ') || 'not provided'}
CAREER GOAL: ${careerGoal ?? 'software/technology career'}
PERSONALITY: ${quizPersonality ? JSON.stringify(quizPersonality) : 'not available'}

Recommend ${MAX_RECS} real Indian colleges (IITs, NITs, IIITs, top private like BITS Pilani, VIT, Manipal, SRM).
Focus on colleges with strong programs relevant to their career goal.

Return ONLY valid JSON:
{
  "colleges": [
    {
      "name": "string",
      "location": "string (City, State)",
      "type": "IIT/NIT/IIIT/Deemed/Private",
      "nirfRank": number (optional),
      "courses": ["B.Tech CSE", "B.Tech AI"],
      "fees": "₹X-Y LPA per year",
      "cutoff": "JEE Advanced rank < 5000 (optional)",
      "highlights": ["Research labs", "Top placement record"],
      "whyMatch": "1 sentence tailored to this student",
      "website": "https://...",
      "matchScore": number
    }
  ]
}`;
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

    const staleAt = new Date(Date.now() - STALE_HOURS * 3600 * 1000);
    const cached = await prisma.aIRecommendation.findMany({
      where: { userId: user.id, type: 'college', createdAt: { gte: staleAt } },
      orderBy: [{ feedback: 'desc' }, { createdAt: 'desc' }],
      take: MAX_RECS,
    });

    if (cached.length > 0) {
      return NextResponse.json({
        ok: true,
        colleges: cached.map((r) => ({ id: r.id, feedback: r.feedback, ...r.content as object })),
        source: 'cache',
      });
    }

    const ctx = await getUserContext(user.id);

    const interests = ctx.quizResult?.interests ?? [];
    const skills = ctx.profile.skills.map((s) => s.name);
    const careerGoal = ctx.careerMatch?.primaryCareer ?? ctx.roadmap?.careerGoal ?? null;
    const personality = ctx.quizResult?.personality ?? null;

    const prompt = buildCollegesPrompt(interests, skills, careerGoal, personality);

    const aiRes = await FreeAIService.generate({
      messages: [
        {
          role: 'system',
          content: 'You are a college counsellor AI. Return ONLY valid JSON — no markdown, no code fences.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.5,
      maxTokens: 2000,
      hardcodedFallback: '{"colleges":[]}',
    });

    let parsed: z.infer<typeof CollegesResponseSchema>;
    try {
      const raw = aiRes.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = CollegesResponseSchema.parse(JSON.parse(raw));
    } catch {
      return NextResponse.json({ ok: true, colleges: [], source: 'parse_error' });
    }

    await prisma.aIRecommendation.deleteMany({ where: { userId: user.id, type: 'college' } });

    const inserted = await Promise.all(
      parsed.colleges.map((col) =>
        prisma.aIRecommendation.create({
          data: {
            userId: user.id,
            type: 'college',
            title: col.name,
            content: col as unknown as object,
            relevanceScore: col.matchScore / 100,
          },
        }),
      ),
    );

    return NextResponse.json({
      ok: true,
      colleges: inserted.map((r) => ({ id: r.id, feedback: r.feedback, ...r.content as object })),
      source: 'generated',
    });
  } catch (err) {
    console.error('[api/colleges] unhandled', err);
    return jsonError('Could not load college recommendations.', 500);
  }
}

const FeedbackSchema = z.object({
  recommendationId: z.string().min(1),
  feedback: z.enum(['up', 'down']).nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    const body = await request.json().catch(() => null);
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) return jsonError('Invalid body', 400);

    const { recommendationId, feedback } = parsed.data;
    const rec = await prisma.aIRecommendation.findUnique({ where: { id: recommendationId } });
    if (!rec || rec.userId !== user.id) return jsonError('Not found', 404);

    await prisma.aIRecommendation.update({ where: { id: recommendationId }, data: { feedback } });
    return NextResponse.json({ ok: true, feedback });
  } catch (err) {
    console.error('[api/colleges POST] unhandled', err);
    return jsonError('Could not save feedback.', 500);
  }
}
