// app/api/resume/upload/route.ts
//
// POST /api/resume/upload
// Body: multipart/form-data with field "file" (PDF or DOCX, <=5MB)
//
// Flow:
//   1. Auth + quota check (resume_parses)
//   2. Upload the raw file to Supabase Storage at `{userId}/pending-{timestamp}.{ext}`
//      This is a "pending" object — not persisted to ResumeProfile until the user confirms.
//   3. Extract raw text (pdf-parse / mammoth)
//   4. Structure with Groq via FreeAIService -> Zod-validated JSON
//   5. Fire resume.uploaded event (analytics only — ResumeProfile row isn't written yet)
//   6. Return { storagePath, extraction } to the client for preview + confirm step
//
// This route DOES NOT write to ResumeProfile. That happens in /api/resume/confirm.

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { checkQuota, consumeQuota } from '@/lib/subscription-middleware';
import { dispatch } from '@/lib/events';
import {
  extractStructured,
  extractTextFromBuffer,
  resolveExtension,
  MAX_FILE_BYTES,
  ResumeExtraction,
} from '@/lib/resume-parser';

export const runtime = 'nodejs'; // pdfjs-dist & mammoth need Node
export const maxDuration = 60;  // pdf parse + Groq AI can take up to ~20s

const STORAGE_BUCKET = 'resumes';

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

    if (!user) {
      return jsonError('Unauthorized', 401);
    }

    // ── 1b. Ensure the User row exists (race-safe with OAuth callback) ─
    // UsageMetric + ResumeProfile both have FK -> User, so a missing User
    // row crashes consumeQuota() and the confirm step. Upsert idempotently.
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

    // ── 2. Quota ────────────────────────────────────────────────────────
    const quota = await checkQuota(user.id, 'resume_parses');
    if (!quota.allowed) {
      return jsonError(quota.reason ?? 'Resume parse limit reached.', 429, { quota });
    }

    // ── 3. Parse the multipart body ─────────────────────────────────────
    const form = await request.formData();
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return jsonError('No file provided. Attach a PDF or DOCX in the "file" field.');
    }

    if (file.size === 0) {
      return jsonError('File is empty.');
    }

    if (file.size > MAX_FILE_BYTES) {
      return jsonError(
        `File is too large. Max size is ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`,
      );
    }

    const ext = resolveExtension(file.name || '', file.type || '');
    const buffer = Buffer.from(await file.arrayBuffer());

    // ── 4. Upload to Supabase Storage (pending slot) ────────────────────
    // Storage is best-effort: if the bucket doesn't exist or RLS blocks the
    // upload, we skip it and continue with in-memory processing. The extracted
    // data (not the raw file) is what matters for the hackathon demo.
    const timestamp = Date.now();
    const storagePath = `${user.id}/pending-${timestamp}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      // Non-fatal: log and continue without stored file
      console.warn('[resume/upload] storage upload skipped (bucket may not exist):', uploadErr.message);
    }

    // ── 5. Extract raw text ─────────────────────────────────────────────
    let rawText: string;
    try {
      rawText = await extractTextFromBuffer(buffer, ext);
    } catch (err) {
      // Best-effort cleanup of any stored blob
      if (!uploadErr) await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]).catch(() => {});
      return jsonError(
        err instanceof Error ? err.message : 'Failed to read the resume.',
        422,
      );
    }

    // ── 6. Structure via Groq + Zod ─────────────────────────────────────
    let extraction: ResumeExtraction;
    let provider = 'unknown';
    let modelVersion = '';
    try {
      const result = await extractStructured(rawText);
      extraction = result.data;
      provider = result.provider;
      modelVersion = result.modelVersion;
    } catch (err) {
      console.error('[resume/upload] AI extraction failed', err);
      if (!uploadErr) await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]).catch(() => {});
      return jsonError(
        err instanceof Error
          ? err.message
          : 'AI could not parse this resume. Please try again or fill manually.',
        502,
      );
    }

    // ── 7. Consume quota + fire event (analytics) ───────────────────────
    await consumeQuota(user.id, 'resume_parses');
    await dispatch('resume.uploaded', {
      userId: user.id,
      storagePath,
      fileSize: file.size,
      fileType: file.type,
      provider,
      modelVersion,
      skillCount: extraction.skills.length,
    });

    // ── 8. Respond ──────────────────────────────────────────────────────
    return NextResponse.json({
      ok: true,
      storagePath,
      rawTextPreview: rawText.slice(0, 500), // for debugging only; client may ignore
      rawTextLength: rawText.length,
      extraction,
      provider,
      modelVersion,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    console.error('[resume/upload] unhandled error:', msg, stack);
    return jsonError(`Something went wrong: ${msg}`, 500);
  }
}
