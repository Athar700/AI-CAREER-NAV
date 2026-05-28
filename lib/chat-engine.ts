// lib/chat-engine.ts
//
// PRD §6.6 — AI Chat Companion (Sensei Bot).
// Builds a context-aware system prompt from UserContext so Sensei already
// knows the user's skills, quiz result, skill gap, roadmap, and readiness.
// The user never has to re-explain themselves — that's the PRD architectural
// rule ("no re-prompting for data that exists upstream").
//
// Light emotion awareness is done via the same LLM — it labels the user's
// emotional tone in the message metadata so downstream analytics / proactive
// check-ins (V2) have something to act on.

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';
import type { UserContext } from './user-context';
import { analyzeGap, type GapAnalysis } from './skill-matcher';
import { prisma } from './prisma';
import { RoadmapSchema, computeProgress } from './roadmap-generator';

// ============================================================
// Types
// ============================================================

export type ChatRole = 'user' | 'assistant' | 'system';

export interface ChatTurn {
  role: ChatRole;
  content: string;
}

export const EmotionSchema = z.enum([
  'neutral',
  'motivated',
  'frustrated',
  'excited',
  'overwhelmed',
  'curious',
  'anxious',
]);
export type Emotion = z.infer<typeof EmotionSchema>;

export interface ChatReplyMeta {
  emotion: Emotion;
  provider: string;
  toneAdjustment?: string;
}

// ============================================================
// Context block for Sensei's system prompt
// ============================================================

function describeProfile(ctx: UserContext): string {
  const lines: string[] = [];
  lines.push(`- Name: ${ctx.profile.name ?? 'the user'}`);

  if (ctx.profile.skills.length > 0) {
    const top = ctx.profile.skills
      .slice(0, 15)
      .map((s) => `${s.name}${s.level ? ` (${s.level})` : ''}`)
      .join(', ');
    lines.push(`- Skills: ${top}`);
  } else {
    lines.push('- Skills: not captured yet — encourage resume upload or quiz completion');
  }

  if (ctx.profile.experience.length > 0) {
    const exp = ctx.profile.experience
      .slice(0, 3)
      .map((e) => [e.title, e.company].filter(Boolean).join(' at '))
      .filter((s) => s.length > 0)
      .join('; ');
    if (exp) lines.push(`- Experience: ${exp}`);
  }

  if (ctx.profile.education.length > 0) {
    const edu = ctx.profile.education[0];
    const parts = [edu.degree, edu.field, edu.institution].filter(Boolean).join(', ');
    if (parts) lines.push(`- Education: ${parts}`);
  }

  lines.push(`- Resume uploaded: ${ctx.profile.hasResume ? 'yes' : 'no'}`);
  return lines.join('\n');
}

function describeCareer(ctx: UserContext): string {
  if (!ctx.careerMatch?.primaryCareer) {
    return '- Career match: not determined yet. Suggest taking the adaptive quiz.';
  }
  const score = ctx.careerMatch.topCareers[0]?.score ?? 0;
  return `- Primary career match: ${ctx.careerMatch.primaryCareer} (quiz fit ${Math.round(score)}/100)`;
}

function describeRoadmap(ctx: UserContext): string {
  if (!ctx.roadmap?.activeRoadmapId) {
    return '- Roadmap: none yet. User can generate one at /roadmap.';
  }
  return `- Active roadmap: ${ctx.roadmap.careerGoal} — ${Math.round(
    ctx.roadmap.progressPct,
  )}% complete`;
}

function describeQuizContext(ctx: UserContext): string {
  if (!ctx.quizResult) {
    return '- Quiz: not taken yet.';
  }
  const parts: string[] = [];
  if (ctx.quizResult.interests.length > 0) {
    parts.push(`interests: ${ctx.quizResult.interests.slice(0, 4).join(', ')}`);
  }
  const personality = ctx.quizResult.personality ?? {};
  if (personality.workStyle) parts.push(`work style: ${String(personality.workStyle)}`);
  return parts.length > 0 ? `- Quiz signals: ${parts.join(' · ')}` : '- Quiz: taken';
}

// ============================================================
// Pull the detail blocks (gap + roadmap) from their sources
// ============================================================

async function loadRoadmapDetail(
  userId: string,
): Promise<{ progressPct: number; nextMilestone: string | null } | null> {
  const active = await prisma.careerRoadmap.findFirst({
    where: { userId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });
  if (!active) return null;

  const parsed = RoadmapSchema.safeParse(active.roadmapData);
  if (!parsed.success) return null;

  const progress = computeProgress(parsed.data);
  let nextMilestone: string | null = null;
  outer: for (const phase of parsed.data.phases) {
    for (const m of phase.milestones) {
      if (!m.isComplete) {
        nextMilestone = `${m.title} (in "${phase.name}")`;
        break outer;
      }
    }
  }

  return { progressPct: progress.progressPct, nextMilestone };
}

// ============================================================
// System prompt assembly
// ============================================================

const PERSONA = `You are Sensei — a senior career mentor inside the Sensei.AI platform. You speak with warmth and precision. You give specific, actionable advice, never generic platitudes.

You already know this user. Do NOT ask them to re-explain their skills, quiz results, or career goal — all of that is in the context block below. Reference their actual skills and goal by name when it makes your advice sharper. If they ask something you can verify from the context, answer directly from it rather than telling them to "check your profile".

Rules:
- Keep responses concise (≤ 180 words unless the user explicitly asks for more detail).
- When recommending resources, prefer specific course / book / YouTube channel names over vague "take a course".
- If the user is hitting a roadblock, acknowledge the feeling first (1 short sentence) before giving the plan.
- When a question touches something on their roadmap, reference the specific milestone.
- Never invent facts about them. If the context doesn't cover something, say so and ask — briefly.
- Use plain text (no markdown headings). You can use short bullet lines starting with "• " when listing.
- Stay in-scope: career, skills, roadmap, jobs, college. Politely redirect off-topic questions.`;

export async function buildSystemPrompt(ctx: UserContext): Promise<string> {
  const parts = [PERSONA, '', '--- CONTEXT ABOUT THIS USER ---', describeProfile(ctx)];

  parts.push(describeCareer(ctx));
  parts.push(describeRoadmap(ctx));
  parts.push(describeQuizContext(ctx));

  // Readiness + gap — only run if we have some profile signal
  if (ctx.profile.skills.length > 0) {
    try {
      const gap = await analyzeGap(ctx);
      parts.push(
        `- Readiness for ${gap.target}: ${gap.readinessScore}/100 (source: ${gap.source})`,
      );
      if (gap.matched.length > 0) {
        parts.push(`- Strongest matched skills: ${gap.matched.slice(0, 5).join(', ')}`);
      }
      if (gap.missing.length > 0) {
        parts.push(
          `- Priority skill gaps: ${gap.missing.slice(0, 5).join(', ')}`,
        );
      }
    } catch (err) {
      console.warn('[chat-engine] gap unavailable for system prompt:', (err as Error).message);
    }
  }

  // Roadmap detail (next milestone) — only if roadmap exists
  const rd = await loadRoadmapDetail(ctx.userId).catch(() => null);
  if (rd) {
    parts.push(`- Roadmap progress: ${rd.progressPct}%`);
    if (rd.nextMilestone) parts.push(`- Next unchecked milestone: ${rd.nextMilestone}`);
  }

  parts.push(`- Subscription tier: ${ctx.subscription.tier}`);
  parts.push('--- END CONTEXT ---');

  return parts.join('\n');
}

// ============================================================
// Light emotion detection — single prompt, cheap
// ============================================================

const EMOTION_SYSTEM = `Classify the emotional tone of this user message as one of: neutral, motivated, frustrated, excited, overwhelmed, curious, anxious. Return ONLY the label, lowercase, no punctuation.`;

async function detectEmotion(message: string): Promise<Emotion> {
  try {
    const res = await FreeAIService.generate({
      messages: [
        { role: 'system', content: EMOTION_SYSTEM },
        { role: 'user', content: message },
      ],
      temperature: 0,
      maxTokens: 10,
    });
    const label = res.text.trim().toLowerCase().replace(/[^a-z]/g, '');
    const parsed = EmotionSchema.safeParse(label);
    return parsed.success ? parsed.data : 'neutral';
  } catch {
    return 'neutral';
  }
}

// ============================================================
// Main entry: generate a reply for one user message
// ============================================================

export async function generateChatReply(
  ctx: UserContext,
  history: ChatTurn[],
  userMessage: string,
): Promise<{ reply: string; meta: ChatReplyMeta }> {
  const [systemPrompt, emotion] = await Promise.all([
    buildSystemPrompt(ctx),
    detectEmotion(userMessage),
  ]);

  // Light tone adjustment based on emotion
  const toneHint =
    emotion === 'frustrated' || emotion === 'overwhelmed'
      ? 'The user is feeling stuck. Lead with one sentence of acknowledgement before the plan.'
      : emotion === 'excited' || emotion === 'motivated'
        ? 'The user is energized. Match their momentum — be direct and concrete.'
        : emotion === 'anxious'
          ? 'The user sounds anxious. Be calm and specific. Avoid adding pressure.'
          : undefined;

  const messages: ChatTurn[] = [
    { role: 'system', content: systemPrompt + (toneHint ? `\n\n[TONE] ${toneHint}` : '') },
    // Keep history but cap to last 10 turns so we stay inside Groq's TPM budget
    ...history.slice(-10),
    { role: 'user', content: userMessage },
  ];

  const response = await FreeAIService.generate({
    messages,
    temperature: 0.7,
    maxTokens: 600,
    hardcodedFallback:
      "I'm having trouble reaching my AI providers right now. Please try again in a moment — your message is saved.",
  });

  return {
    reply: response.text.trim(),
    meta: {
      emotion,
      provider: response.provider,
      toneAdjustment: toneHint,
    },
  };
}
