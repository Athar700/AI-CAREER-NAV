// lib/subscription-middleware.ts
//
// PRD §6.0.6 and §3.2.1.3 — Subscription tier enforcement wraps every AI endpoint.
// Fully wired from Day 1; the logic runs but quotas are intentionally permissive for
// hackathon. Market-ready build (§3.2.2) activates real enforcement by flipping
// HACKATHON_MODE to false and deploying with tier limits from §11.2.

import { getUserContext } from './user-context';
import { prisma } from './prisma';

// Default on (hackathon / dev) — set HACKATHON_MODE=false in .env to enforce real limits
const HACKATHON_MODE = process.env.HACKATHON_MODE !== 'false';

export type QuotaCheck = {
  allowed: boolean;
  remaining: number | 'unlimited';
  limit: number | 'unlimited';
  reason?: string;
};

export type QuotaMetric =
  | 'chat_messages'
  | 'roadmaps_generated'
  | 'resumes_generated'
  | 'resume_parses';

const TIER_LIMITS: Record<
  'free' | 'basic' | 'premium',
  Record<QuotaMetric, number | 'unlimited'>
> = {
  free: {
    chat_messages: 5,
    roadmaps_generated: 1,
    resumes_generated: 1,
    resume_parses: 1,
  },
  basic: {
    chat_messages: 50,
    roadmaps_generated: 5,
    resumes_generated: 5,
    resume_parses: 'unlimited',
  },
  premium: {
    chat_messages: 'unlimited',
    roadmaps_generated: 'unlimited',
    resumes_generated: 'unlimited',
    resume_parses: 'unlimited',
  },
};

const PERIOD_FOR_METRIC: Record<QuotaMetric, 'day' | 'month'> = {
  chat_messages: 'day',
  roadmaps_generated: 'month',
  resumes_generated: 'month',
  resume_parses: 'month',
};

function getPeriodStart(period: 'day' | 'month'): Date {
  const now = new Date();
  if (period === 'day') {
    now.setUTCHours(0, 0, 0, 0);
  } else {
    now.setUTCDate(1);
    now.setUTCHours(0, 0, 0, 0);
  }
  return now;
}

/**
 * Check whether the user can perform an action consuming a quota metric.
 * Does NOT consume the quota — call consumeQuota() after the action succeeds.
 */
export async function checkQuota(
  userId: string,
  metric: QuotaMetric,
): Promise<QuotaCheck> {
  if (HACKATHON_MODE) {
    // Hackathon: always allow, report unlimited. Middleware still RUNS so we
    // catch integration bugs, but it doesn't block.
    return { allowed: true, remaining: 'unlimited', limit: 'unlimited' };
  }

  const ctx = await getUserContext(userId);
  const limit = TIER_LIMITS[ctx.subscription.tier][metric];

  if (limit === 'unlimited') {
    return { allowed: true, remaining: 'unlimited', limit: 'unlimited' };
  }

  const period = PERIOD_FOR_METRIC[metric];
  const periodStart = getPeriodStart(period);

  const usage = await prisma.usageMetric.findUnique({
    where: {
      userId_metric_period_periodStart: {
        userId,
        metric,
        period,
        periodStart,
      },
    },
  });

  const used = usage?.value ?? 0;
  const remaining = Math.max(0, limit - used);

  return {
    allowed: remaining > 0,
    remaining,
    limit,
    reason:
      remaining === 0
        ? `You've hit your ${ctx.subscription.tier} tier limit for this ${period}. Upgrade to continue.`
        : undefined,
  };
}

/**
 * Increment the usage counter AFTER the action succeeds.
 */
export async function consumeQuota(userId: string, metric: QuotaMetric, amount = 1): Promise<void> {
  const period = PERIOD_FOR_METRIC[metric];
  const periodStart = getPeriodStart(period);

  await prisma.usageMetric.upsert({
    where: {
      userId_metric_period_periodStart: {
        userId,
        metric,
        period,
        periodStart,
      },
    },
    update: { value: { increment: amount } },
    create: {
      userId,
      metric,
      period,
      periodStart,
      value: amount,
    },
  });
}
