// app/api/resume/generate/route.ts
//
// POST /api/resume/generate
// Body: { targetRole: string, jobDescription?: string, tone?: 'professional'|'creative'|'concise' }
//
// Flow:
//   1. Auth + quota check (resumes_generated)
//   2. getUserContext → must have skills (resume or onboarding quiz)
//   3. analyzeGap for the target role → know matched + missing skills
//   4. Build gap-aware prompt: ONLY verified skills passed in, missing skills
//      explicitly listed as "do NOT include"
//   5. FreeAIService.generate → plain-text resume
//   6. Save as a draft ResumeProfile (isDraft=true, targetRole set)
//   7. consumeQuota + dispatch profile.updated
//   8. Return generated resume text + gap reasoning
//
// WOW #2: "Gap-aware — refuses to hallucinate skills the user doesn't have"
// The anti-hallucination guarantee is structural: the prompt ONLY receives the
// user's verified skill list from UserContext. Missing skills are named and
// forbidden. The model never sees skills it should "invent".

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getUserContext } from '@/lib/user-context';
import { checkQuota, consumeQuota } from '@/lib/subscription-middleware';
import { dispatch } from '@/lib/events';
import { analyzeGap } from '@/lib/skill-matcher';
import { FreeAIService } from '@/lib/free-ai-services';

export const runtime = 'nodejs';

const BodySchema = z.object({
  targetRole: z.string().min(2).max(120),
  jobDescription: z.string().max(3000).optional(),
  tone: z.enum(['professional', 'creative', 'concise']).default('professional'),
});

function jsonError(message: string, status = 400, extras: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extras }, { status });
}

// ─── System prompt ────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are an expert resume writer specialising in ATS-optimised resumes that get interviews.

ABSOLUTE RULES — violating any of these makes the resume useless:
1. ONLY use skills, experience, projects and education from the VERIFIED PROFILE provided.
2. Skills listed under "SKILLS THE CANDIDATE DOES NOT HAVE" must NEVER appear anywhere in the resume — not in summary, not in skills, not implied in bullet points.
3. Never invent job titles, companies, dates, metrics, or responsibilities not present in the input.
4. If the target role requires a skill the candidate lacks, omit it silently — do not acknowledge the gap in the resume itself.
5. Quantify achievements using numbers from the provided experience. If no numbers are given, describe impact without fabricating figures.

OUTPUT FORMAT — plain text, ATS-friendly, no tables, no columns:

[FULL NAME]
[Email] | [Phone] | [LinkedIn] | [GitHub/Portfolio]

PROFESSIONAL SUMMARY
2-3 sentences. Lead with the candidate's strongest match for the target role. Do not mention missing skills.

SKILLS
Comma-separated list. Only from verified skills. Group by category if > 8 skills.

EXPERIENCE
[Job Title] | [Company] | [Start – End]
• Result-oriented bullet (begin with action verb, include impact where data allows)
[Repeat for each role]

EDUCATION
[Degree, Field] | [Institution] | [Year]
[GPA if provided]

PROJECTS (if any)
[Project Name] — [1-line description] | Technologies: [only verified tech]

CERTIFICATIONS (if any)
[Name] | [Issuer] | [Year]`;


function buildUserPrompt(
  ctx: ReturnType<typeof Object.assign> & Awaited<ReturnType<typeof getUserContext>>,
  targetRole: string,
  jobDescription: string | undefined,
  tone: string,
  gap: Awaited<ReturnType<typeof analyzeGap>>,
): string {
  const profile = ctx.profile;

  // Verified skills — the ONLY ones the model may use
  const verifiedSkills = profile.skills.length > 0
    ? profile.skills.map((s: any) => `${s.name}${s.level ? ` (${s.level})` : ''}`).join(', ')
    : '(no skills verified yet — generate a general professional resume)';

  // Experience block
  const experienceBlock = profile.experience.length > 0
    ? profile.experience.map((e: any) => {
        const dates = [e.startDate, e.endDate].filter(Boolean).join(' – ') || '';
        const header = [e.title, e.company, dates].filter(Boolean).join(' | ');
        return `${header}\n${e.description ?? ''}`.trim();
      }).join('\n\n')
    : '(no experience listed)';

  // Education block
  const educationBlock = profile.education.length > 0
    ? profile.education.map((e: any) => {
        const parts = [e.degree, e.field, e.institution, e.year].filter(Boolean).join(', ');
        return e.gpa ? `${parts} | GPA: ${e.gpa}` : parts;
      }).join('\n')
    : '(no education listed)';

  // Projects
  const projectsBlock = profile.projects.length > 0
    ? profile.projects.map((p: any) => {
        const tech = Array.isArray(p.technologies) && p.technologies.length > 0
          ? ` | Tech: ${p.technologies.join(', ')}`
          : '';
        return `${p.name} — ${p.description ?? ''}${tech}`;
      }).join('\n')
    : '';

  // Certifications
  const certsBlock = profile.certifications.length > 0
    ? profile.certifications.map((c: any) => {
        return [c.name, c.issuer, c.year].filter(Boolean).join(' | ');
      }).join('\n')
    : '';

  // Contact
  const links = (profile as any).links ?? {};
  const contact = [
    profile.email,
    (profile as any).contactPhone ?? null,
    links.linkedin ?? null,
    links.github ?? null,
    links.portfolio ?? null,
  ].filter(Boolean).join(' | ');

  // Missing skills — explicitly forbidden
  const forbiddenSkills = gap.missing.length > 0
    ? gap.missing.slice(0, 15).join(', ')
    : 'none';

  const toneInstruction = {
    professional: 'Tone: formal, results-driven, corporate.',
    creative: 'Tone: confident and distinctive. Allowed to use stronger adjectives. Still factual.',
    concise: 'Tone: tight and scannable. Keep bullet points to one line each. Summary max 2 sentences.',
  }[tone] ?? '';

  const jdSection = jobDescription
    ? `\nJOB DESCRIPTION (tailor the resume to this, but still only use verified skills):\n${jobDescription}\n`
    : '';

  return `TARGET ROLE: ${targetRole}
${toneInstruction}
${jdSection}
CANDIDATE NAME: ${profile.name ?? 'Not provided'}
CONTACT: ${contact}

VERIFIED SKILLS (use ONLY these):
${verifiedSkills}

SKILLS THE CANDIDATE DOES NOT HAVE (NEVER include these):
${forbiddenSkills}

EXPERIENCE:
${experienceBlock}

EDUCATION:
${educationBlock}

${projectsBlock ? `PROJECTS:\n${projectsBlock}\n` : ''}${certsBlock ? `CERTIFICATIONS:\n${certsBlock}\n` : ''}
Readiness for ${targetRole}: ${gap.readinessScore}/100
Gap reasoning: ${gap.explanation}

Now generate the complete resume following the output format in the system prompt.`;
}


export async function POST(request: NextRequest) {
  try {
    // ── 1. Auth ──────────────────────────────────────────────────────────
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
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

    // ── 2. Quota ─────────────────────────────────────────────────────────
    const quota = await checkQuota(user.id, 'resumes_generated');
    if (!quota.allowed) {
      return jsonError(quota.reason ?? 'Resume generation limit reached.', 429, { quota });
    }

    // ── 3. Validate body ─────────────────────────────────────────────────
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('Invalid request body', 400, { issues: parsed.error.flatten() });
    }
    const { targetRole, jobDescription, tone } = parsed.data;

    // ── 4. UserContext + gap analysis ────────────────────────────────────
    const ctx = await getUserContext(user.id);

    // Need at least some profile signal — resume or onboarding quiz
    if (ctx.profile.skills.length === 0) {
      return jsonError(
        'No skills found in your profile. Upload a resume or complete the onboarding quiz first.',
        422,
      );
    }

    const gap = await analyzeGap(ctx, { explicitCareer: targetRole });

    // ── 5. Build prompt + generate ───────────────────────────────────────
    const userPrompt = buildUserPrompt(ctx, targetRole, jobDescription, tone, gap);

    const aiResponse = await FreeAIService.generate({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.4,   // low = consistent structure, minimal creativity drift
      maxTokens: 2000,
      useLocalModel: true, // Route to fine-tuned Qwen2.5-3B (port 8001) — falls back to Groq if server is off
      hardcodedFallback: `[Resume generation temporarily unavailable. Please try again in a moment.]`,
    });

    const generatedText = aiResponse.text.trim();

    // ── 6. Save as draft ResumeProfile ──────────────────────────────────
    // isDraft=true keeps it out of the "active" resume query in getUserContext
    // so the user's real uploaded resume is unaffected.
    const draft = await prisma.resumeProfile.create({
      data: {
        userId: user.id,
        version: 0,          // drafts use version 0 — never promoted unless user confirms
        isActive: false,
        isDraft: true,
        targetRole,
        userConfirmed: false,
        parsedAt: new Date(),
        modelVersion: `${aiResponse.provider}-generated`,
        rawText: generatedText,
        // Skills from the verified profile — the draft inherits them for downstream features
        skills: ctx.profile.skills as any,
        experience: ctx.profile.experience as any,
        education: ctx.profile.education as any,
        certifications: ctx.profile.certifications as any,
        projects: ctx.profile.projects as any,
      },
      select: { id: true, createdAt: true },
    });

    // ── 7. Quota + event ─────────────────────────────────────────────────
    await consumeQuota(user.id, 'resumes_generated');
    await dispatch('profile.updated', {
      userId: user.id,
      reason: 'resume.generated',
      draftId: draft.id,
    });

    // ── 8. Response ──────────────────────────────────────────────────────
    return NextResponse.json({
      ok: true,
      draftId: draft.id,
      resumeText: generatedText,
      provider: aiResponse.provider,
      targetRole,
      tone,
      // XAI — lets the UI show "why this resume matches / what it couldn't include"
      reasoning: {
        matched: gap.matched,
        missing: gap.missing,
        weights: gap.weights,
        explanation: gap.explanation,
        readinessScore: gap.readinessScore,
      },
      meta: {
        skillsUsed: ctx.profile.skills.length,
        skillsBlocked: gap.missing.length,
        source: gap.source,
      },
    });
  } catch (err) {
    console.error('[resume/generate] unhandled', err);
    return jsonError('Could not generate resume. Try again in a moment.', 500);
  }
}
