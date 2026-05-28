// app/api/jobs/route.ts
//
// GET  /api/jobs          — returns cached AI job recommendations (regenerates if stale/empty)
// POST /api/jobs/feedback — record thumbs up/down on a recommendation
//
// Jobs are stored as AIRecommendation rows with type='job'.
// Each recommendation's content field holds a JobRecommendation object.
// Recommendations are regenerated when the user's profile or career goal changes
// (the events.ts handlers delete stale recs on profile.updated / roadmap.generated).

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { analyzeGap } from '@/lib/skill-matcher';
import { FreeAIService } from '@/lib/free-ai-services';
import { dispatch } from '@/lib/events';

export const runtime = 'nodejs';

const MAX_RECS = 8;
const STALE_HOURS = 24;

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

// ── Schema for AI output ────────────────────────────────────────────────────

const JobSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string(),
  salary: z.string().optional(),
  type: z.string().optional(), // "Full-time" | "Remote" | etc.
  matchScore: z.number().min(0).max(100),
  matched: z.array(z.string()),
  missing: z.array(z.string()),
  description: z.string(),
  responsibilities: z.array(z.string()).optional(),
  whyMatch: z.string(),
});

const JobsResponseSchema = z.object({
  jobs: z.array(JobSchema).min(1).max(MAX_RECS),
});

// ── Prompt builder ──────────────────────────────────────────────────────────

function buildJobsPrompt(
  targetCareer: string,
  skills: string[],
  missingSkills: string[],
  experience: string,
  readinessScore: number,
): string {
  return `You are a senior tech recruiter in India. Generate ${MAX_RECS} realistic job openings that match this candidate.

TARGET CAREER: ${targetCareer}
READINESS SCORE: ${readinessScore}/100
VERIFIED SKILLS: ${skills.join(', ') || 'not provided'}
SKILL GAPS: ${missingSkills.slice(0, 8).join(', ') || 'none identified'}
EXPERIENCE LEVEL: ${experience}

Generate ${MAX_RECS} job listings. Use realistic Indian companies (mix of startups, MNCs, product cos).
For each job, assign a matchScore based on how well the skills align.

Return ONLY valid JSON in this exact shape:
{
  "jobs": [
    {
      "title": "string",
      "company": "string",
      "location": "string (e.g. Bangalore / Remote)",
      "salary": "string (e.g. ₹12-18 LPA)",
      "type": "string (Full-time / Remote / Hybrid)",
      "matchScore": number,
      "matched": ["skill1", "skill2"],
      "missing": ["skill3"],
      "description": "2-3 sentence role description",
      "responsibilities": ["bullet 1", "bullet 2", "bullet 3"],
      "whyMatch": "1 sentence why this role suits this candidate"
    }
  ]
}`;
}

// ── GET ─────────────────────────────────────────────────────────────────────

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

    // Check cache — return if fresh (< STALE_HOURS old)
    const staleAt = new Date(Date.now() - STALE_HOURS * 3600 * 1000);
    const cached = await prisma.aIRecommendation.findMany({
      where: { userId: user.id, type: 'job', createdAt: { gte: staleAt } },
      orderBy: { createdAt: 'desc' },
      take: MAX_RECS,
    });

    if (cached.length > 0) {
      return NextResponse.json({
        ok: true,
        jobs: cached.map((r) => ({ id: r.id, feedback: r.feedback, ...r.content as object })),
        source: 'cache',
      });
    }

    // Generate fresh recommendations
    const ctx = await getUserContext(user.id);
    if (ctx.profile.skills.length === 0) {
      return NextResponse.json({
        ok: true,
        jobs: [],
        source: 'empty',
        hint: 'Upload a resume or complete the quiz to get job recommendations.',
      });
    }

    const gap = await analyzeGap(ctx, {});
    const targetCareer = ctx.careerMatch?.primaryCareer ?? gap.target ?? 'Software Developer';
    const skillNames = ctx.profile.skills.map((s) => s.name);
    const yearsExp = ctx.profile.experience.length;
    const expLabel = yearsExp === 0 ? 'fresher / entry-level' : yearsExp === 1 ? '1 year' : `${yearsExp}+ years`;

    const prompt = buildJobsPrompt(targetCareer, skillNames, gap.missing, expLabel, gap.readinessScore);

    const aiRes = await FreeAIService.generate({
      messages: [
        {
          role: 'system',
          content: 'You are a job-matching AI. Return ONLY valid JSON — no markdown, no code fences.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.6,
      maxTokens: 2500,
      hardcodedFallback: '{"jobs":[]}',
    });

    let parsed: z.infer<typeof JobsResponseSchema>;
    try {
      const raw = aiRes.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsed = JobsResponseSchema.parse(JSON.parse(raw));
    } catch {
      return NextResponse.json({ ok: true, jobs: [], source: 'parse_error' });
    }

    // Delete old stale recs, insert fresh ones
    await prisma.aIRecommendation.deleteMany({ where: { userId: user.id, type: 'job' } });

    const inserted = await Promise.all(
      parsed.jobs.map((job) =>
        prisma.aIRecommendation.create({
          data: {
            userId: user.id,
            type: 'job',
            title: job.title,
            content: job as unknown as object,
            relevanceScore: job.matchScore / 100,
          },
        }),
      ),
    );

    await dispatch('profile.updated', { userId: user.id, reason: 'jobs.generated' });

    return NextResponse.json({
      ok: true,
      jobs: inserted.map((r) => ({ id: r.id, feedback: r.feedback, ...r.content as object })),
      source: 'generated',
      target: targetCareer,
    });
  } catch (err) {
    console.error('[api/jobs] unhandled', err);
    return jsonError('Could not load job recommendations.', 500);
  }
}

// ── POST — record feedback (save/unsave) ────────────────────────────────────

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

    await prisma.aIRecommendation.update({
      where: { id: recommendationId },
      data: { feedback },
    });

    if (feedback === 'up') {
      await dispatch('job.saved', { userId: user.id, jobId: recommendationId });
    }

    return NextResponse.json({ ok: true, feedback });
  } catch (err) {
    console.error('[api/jobs POST] unhandled', err);
    return jsonError('Could not save feedback.', 500);
  }
}
