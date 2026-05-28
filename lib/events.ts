// lib/events.ts
//
// PRD §6.0.4 — Event-driven cascade. Every state mutation fires an event.
// Handlers for each event trigger downstream recomputation.
//
// Events defined in the PRD:
//   - profile.updated     -> skillVector, gapAnalysis, readinessScore, jobs, achievements, chat
//   - certificate.added   -> patches profile.skills, triggers profile.updated cascade
//   - milestone.completed -> roadmap.progress, readinessScore, achievements, chat
//   - quiz.completed      -> careerMatch, gapAnalysis, roadmap option, jobs
//   - resume.uploaded     -> profile, skillVector, full cascade
//   - job.applied         -> jobActivity, outcome predictor, chat, follow-up schedule
//
// Day 1 scope: event infrastructure + handler registration. Actual recompute
// logic lands in Days 2-3 as each feature goes live.

import { invalidateUserContext } from './user-context';
import { prisma } from './prisma';

export type EventName =
  | 'profile.updated'
  | 'resume.uploaded'
  | 'resume.confirmed'
  | 'certificate.added'
  | 'milestone.completed'
  | 'quiz.completed'
  | 'job.applied'
  | 'job.saved'
  | 'chat.message.sent'
  | 'roadmap.generated';

export type EventPayload = {
  userId: string;
  [key: string]: any;
};

type Handler = (payload: EventPayload) => Promise<void> | void;

const handlers = new Map<EventName, Handler[]>();

export function on(event: EventName, handler: Handler): void {
  const list = handlers.get(event) ?? [];
  list.push(handler);
  handlers.set(event, list);
}

export async function dispatch(event: EventName, payload: EventPayload): Promise<void> {
  const log = `[event] ${event} userId=${payload.userId}`;
  console.log(log);

  // Always invalidate UserContext cache for this user on any state change
  invalidateUserContext(payload.userId);

  // Log to analytics table (fire-and-forget — don't block caller)
  prisma.analyticsEvent
    .create({
      data: {
        userId: payload.userId,
        eventType: event,
        data: payload,
      },
    })
    .catch((err: unknown) => console.error(`[event] analytics log failed:`, err));

  // Execute registered handlers in parallel
  const list = handlers.get(event) ?? [];
  await Promise.all(
    list.map((h) =>
      Promise.resolve(h(payload)).catch((err) =>
        console.error(`[event] handler for ${event} failed:`, err),
      ),
    ),
  );
}

// ============================================================
// Handler registration — features register on their module load
// Day 1: skeleton handlers that log + invalidate cache.
// Days 2-3: real recompute logic added as features ship.
// ============================================================

// profile.updated — sync User.skills quick-access array from active ResumeProfile
on('profile.updated', async ({ userId }) => {
  try {
    const active = await prisma.resumeProfile.findFirst({
      where: { userId, isActive: true, isDraft: false },
      select: { skills: true },
    });
    if (active) {
      const skillNames = ((active.skills as any[]) ?? [])
        .map((s: any) => s.name)
        .filter(Boolean) as string[];
      await prisma.user.update({ where: { id: userId }, data: { skills: skillNames } });
    }
  } catch (err) {
    console.error('[cascade] profile.updated skill sync failed:', err);
  }
});

// resume.uploaded -> triggers profile.updated after parse completes
on('resume.uploaded', async (payload) => {
  // The resume upload endpoint will dispatch 'profile.updated' itself after parse
  console.log(`[cascade] resume.uploaded: userId=${payload.userId}`);
});

// resume.confirmed -> user has verified parsed skills; now safe to propagate
on('resume.confirmed', async ({ userId }) => {
  await dispatch('profile.updated', { userId });
});

// certificate.added -> patches skills, cascades
on('certificate.added', async ({ userId }) => {
  await dispatch('profile.updated', { userId });
});

// quiz.completed -> careerMatch is already in QuizResult; cascade to profile.updated
on('quiz.completed', async ({ userId }) => {
  await dispatch('profile.updated', { userId });
});

// milestone.completed -> roadmap.progress is updated by the milestone route;
// invalidation (already done by dispatch) is sufficient here
on('milestone.completed', async ({ userId, roadmapId }) => {
  if (!roadmapId) return;
  try {
    // Stale job recommendations should be evicted so the next fetch regenerates
    await prisma.aIRecommendation.deleteMany({ where: { userId, type: 'job' } });
  } catch {
    // non-critical
  }
});

// job.applied -> log analytics (dispatch already does this)
on('job.applied', async (_payload) => {
  // Analytics already captured by dispatch(); no additional DB write needed here
});

// job.saved -> persisted by the jobs route itself; nothing extra needed
on('job.saved', async (_payload) => {});

// chat.message.sent -> cache already invalidated; topics extracted lazily in getUserContext
on('chat.message.sent', async (_payload) => {});

// roadmap.generated -> stale job recs may no longer match the new career goal
on('roadmap.generated', async ({ userId }) => {
  try {
    await prisma.aIRecommendation.deleteMany({ where: { userId, type: 'job' } });
  } catch {
    // non-critical
  }
});
