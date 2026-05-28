// app/api/resume/confirm/route.ts
//
// POST /api/resume/confirm
// Body: { storagePath, extraction, rawTextLength? }
//
// Flow:
//   1. Auth
//   2. Validate body with Zod
//   3. Promote pending storage blob to versioned path `{userId}/v{N}.{ext}`
//   4. TRANSACTION:
//        - deactivate previous active ResumeProfile for this user
//        - insert new ResumeProfile with version=prev+1, isActive=true, userConfirmed=true
//   5. Fire resume.confirmed + profile.updated events (resume.confirmed re-dispatches profile.updated
//      via the registered handler, so explicit dispatch happens just for resume.confirmed)
//   6. Set sensei_onboarding_complete=1 cookie (middleware unblocks protected routes)

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { dispatch } from '@/lib/events';
import { ResumeExtractionSchema } from '@/lib/resume-parser';

export const runtime = 'nodejs';

const STORAGE_BUCKET = 'resumes';

const ConfirmBodySchema = z.object({
  storagePath: z.string().min(1),
  extraction: ResumeExtractionSchema,
  rawTextLength: z.number().int().nonnegative().optional(),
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

    // ── 2. Validate body ────────────────────────────────────────────────
    const body = await request.json().catch(() => null);
    const parsed = ConfirmBodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid request body', 400, {
        issues: parsed.error.flatten(),
      });
    }

    const { storagePath, extraction } = parsed.data;

    // Storage path must belong to this user — prevents hijacking of another user's pending file
    if (!storagePath.startsWith(`${user.id}/`)) {
      return jsonError('Storage path does not belong to this user', 403);
    }

    // ── 3. Ensure the User row exists (race with OAuth callback) ────────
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

    // ── 4. Compute next version + promote blob to versioned path ────────
    const previousActive = await prisma.resumeProfile.findFirst({
      where: { userId: user.id, isActive: true, isDraft: false },
      orderBy: { version: 'desc' },
      select: { id: true, version: true },
    });

    const nextVersion = (previousActive?.version ?? 0) + 1;

    const ext = storagePath.split('.').pop() ?? 'pdf';
    const finalPath = `${user.id}/v${nextVersion}.${ext}`;

    // Storage move: best-effort. If it fails we keep the pending path — the file
    // is still owned by this user (RLS enforces) so functionality isn't blocked.
    let fileUrlToStore = storagePath;
    const { error: moveErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .move(storagePath, finalPath);

    if (moveErr) {
      console.warn('[resume/confirm] storage move failed; keeping pending path', moveErr);
    } else {
      fileUrlToStore = finalPath;
    }

    // ── 5. TRANSACTION: deactivate previous + insert new ────────────────
    const created = await prisma.$transaction(async (tx) => {
      if (previousActive) {
        await tx.resumeProfile.update({
          where: { id: previousActive.id },
          data: { isActive: false },
        });
      }

      return tx.resumeProfile.create({
        data: {
          userId: user.id,
          version: nextVersion,
          isActive: true,
          isDraft: false,
          userConfirmed: true,
          confirmedAt: new Date(),
          parsedAt: new Date(),
          modelVersion: 'groq-llama-3.1-8b-instant+zod-v1',
          fileUrl: fileUrlToStore,
          fullName: extraction.fullName ?? null,
          contactEmail: extraction.contactEmail ?? null,
          contactPhone: extraction.contactPhone ?? null,
          summary: extraction.summary ?? null,
          skills: extraction.skills,
          experience: extraction.experience,
          education: extraction.education,
          certifications: extraction.certifications,
          projects: extraction.projects,
          languages: extraction.languages,
          links: extraction.links,
        },
        select: { id: true, version: true, createdAt: true },
      });
    });

    // ── 6. Events ───────────────────────────────────────────────────────
    // resume.confirmed handler (lib/events.ts) re-dispatches profile.updated.
    // We also explicitly dispatch profile.updated so the cascade is observable
    // even if handler registration gets reshaped.
    await dispatch('resume.confirmed', {
      userId: user.id,
      resumeProfileId: created.id,
      version: created.version,
    });
    await dispatch('profile.updated', {
      userId: user.id,
      reason: 'resume.confirmed',
      resumeProfileId: created.id,
    });

    // ── 7. Response + onboarding cookie ─────────────────────────────────
    const response = NextResponse.json({
      ok: true,
      resumeProfileId: created.id,
      version: created.version,
      createdAt: created.createdAt,
    });

    response.cookies.set('sensei_onboarding_complete', '1', {
      path: '/',
      httpOnly: false, // middleware reads this — no sensitive data in it
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 365, // 1 year
      secure: process.env.NODE_ENV === 'production',
    });

    return response;
  } catch (err) {
    console.error('[resume/confirm] unhandled', err);
    return jsonError('Could not save your resume. Please try again.', 500);
  }
}
