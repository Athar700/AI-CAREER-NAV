// app/api/history/route.ts
//
// GET /api/history
// Returns a unified, time-sorted activity timeline for the authenticated user.
// Sources:
//   • analytics_events  (resume.uploaded, quiz.completed, milestone.completed, chat.message.sent, etc.)
//   • resume_profiles   (each upload / AI-generated variant)
//   • quiz_results      (score, careerPath)
//   • career_roadmaps   (creation + individual milestone completions)
//   • chat_conversations (session count + last message preview)

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

export type HistoryEventKind =
  | 'resume_upload'
  | 'resume_generated'
  | 'quiz_completed'
  | 'roadmap_created'
  | 'milestone_completed'
  | 'chat_session';

export type HistoryEvent = {
  id: string;
  kind: HistoryEventKind;
  title: string;
  subtitle?: string;
  meta?: Record<string, unknown>;
  timestamp: string; // ISO
};

function jsonError(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401);

    const userId = user.id;
    const events: HistoryEvent[] = [];

    // ── 1. Resume uploads & AI-generated variants ──────────────────────────
    const resumes = await prisma.resumeProfile.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        version: true,
        isDraft: true,
        targetRole: true,
        userConfirmed: true,
        createdAt: true,
        fullName: true,
      },
    });

    for (const r of resumes) {
      events.push({
        id: `resume-${r.id}`,
        kind: r.isDraft ? 'resume_generated' : 'resume_upload',
        title: r.isDraft
          ? `Resume generated${r.targetRole ? ` for ${r.targetRole}` : ''}`
          : `Resume uploaded (v${r.version})`,
        subtitle: r.userConfirmed ? 'Confirmed ✓' : 'Pending confirmation',
        meta: { version: r.version, targetRole: r.targetRole },
        timestamp: r.createdAt.toISOString(),
      });
    }

    // ── 2. Quiz attempts ───────────────────────────────────────────────────
    const quizzes = await prisma.quizResult.findMany({
      where: { userId },
      orderBy: { completedAt: 'desc' },
      select: {
        id: true,
        kind: true,
        score: true,
        careerPath: true,
        completedAt: true,
      },
    });

    for (const q of quizzes) {
      const scoreLabel = q.score != null ? `${Math.round(q.score)}% match` : null;
      events.push({
        id: `quiz-${q.id}`,
        kind: 'quiz_completed',
        title: q.kind === 'onboarding' ? 'Onboarding quiz completed' : 'Adaptive quiz completed',
        subtitle: [scoreLabel, q.careerPath ? `Career path: ${q.careerPath}` : null]
          .filter(Boolean)
          .join(' · ') || undefined,
        meta: { score: q.score, careerPath: q.careerPath, quizKind: q.kind },
        timestamp: q.completedAt.toISOString(),
      });
    }

    // ── 3. Roadmap creations + milestone completions ───────────────────────
    const roadmaps = await prisma.careerRoadmap.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        careerGoal: true,
        progress: true,
        milestones: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    for (const rm of roadmaps) {
      // Roadmap creation
      events.push({
        id: `roadmap-${rm.id}`,
        kind: 'roadmap_created',
        title: `Roadmap created: ${rm.careerGoal}`,
        subtitle: `${Math.round(rm.progress)}% complete`,
        meta: { roadmapId: rm.id, careerGoal: rm.careerGoal, progress: rm.progress },
        timestamp: rm.createdAt.toISOString(),
      });

      // Individual milestones from roadmapData JSON
      try {
        const data = rm.milestones as {
          phases?: Array<{
            milestones?: Array<{ title: string; completed?: boolean; completedAt?: string }>;
          }>;
        };
        if (data?.phases) {
          for (const phase of data.phases) {
            for (const ms of phase.milestones ?? []) {
              if (ms.completed && ms.completedAt) {
                events.push({
                  id: `ms-${rm.id}-${ms.title.slice(0, 20)}`,
                  kind: 'milestone_completed',
                  title: `Milestone completed: ${ms.title}`,
                  subtitle: `Roadmap: ${rm.careerGoal}`,
                  meta: { roadmapId: rm.id },
                  timestamp: ms.completedAt,
                });
              }
            }
          }
        }
      } catch {
        // milestones JSON format may vary — skip gracefully
      }
    }

    // ── 4. Chat sessions ───────────────────────────────────────────────────
    const chats = await prisma.chatConversation.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30, // cap for performance
      select: {
        id: true,
        title: true,
        createdAt: true,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true, role: true },
        },
      },
    });

    for (const chat of chats) {
      const lastMsg = chat.messages[0];
      const preview = lastMsg
        ? lastMsg.content.slice(0, 80) + (lastMsg.content.length > 80 ? '…' : '')
        : undefined;

      events.push({
        id: `chat-${chat.id}`,
        kind: 'chat_session',
        title: chat.title ?? 'Chat with Sensei',
        subtitle: preview,
        meta: { conversationId: chat.id },
        timestamp: chat.createdAt.toISOString(),
      });
    }

    // ── 5. Sort all events newest-first ───────────────────────────────────
    events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({ ok: true, events, total: events.length });
  } catch (err) {
    console.error('[history] unhandled', err);
    return jsonError('Could not load history. Please try again.', 500);
  }
}
