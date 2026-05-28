// lib/user-context.ts
//
// PRD §6.0.2 — UserContext is the SINGLE SOURCE OF TRUTH for user state.
// Every AI endpoint MUST call getUserContext(userId) instead of querying raw tables.
// No feature owns a private copy of skills, career match, or gap analysis.
//
// Shape mirrors the PRD's UserContext block exactly.

import { prisma } from '@/lib/prisma';

export type SkillEntry = {
  name: string;
  category?: string;
  level?: string;
  confidence?: number;
  source?: 'resume' | 'quiz' | 'certificate' | 'self';
};

export type ExperienceEntry = {
  title: string;
  company: string;
  startDate?: string;
  endDate?: string;
  duration?: string;
  description?: string;
};

export type EducationEntry = {
  degree: string;
  institution: string;
  field?: string;
  year?: string;
  gpa?: string;
};

export type UserContext = {
  userId: string;

  profile: {
    name: string | null;
    email: string;
    avatarUrl: string | null;
    skills: SkillEntry[];
    experience: ExperienceEntry[];
    education: EducationEntry[];
    certifications: Array<Record<string, any>>;
    projects: Array<Record<string, any>>;
    hasResume: boolean;
    resumeConfirmed: boolean;
    activeResumeId: string | null;
  };

  skillVector: number[] | null; // embedded representation (populated by skill-matcher)

  quizResult: {
    personality: Record<string, any> | null;
    interests: string[];
    skills: string[];
    completedAt: Date | null;
  } | null;

  careerMatch: {
    topCareers: Array<{ path: string; score: number; reasons?: string[] }>;
    primaryCareer: string | null;
  } | null;

  gapAnalysis: {
    missingSkills: Array<{ name: string; weight: number; importance: string }>;
    matchingSkills: string[];
    readinessScore: number; // 0-100
    lastComputed: Date | null;
  } | null;

  roadmap: {
    activeRoadmapId: string | null;
    careerGoal: string | null;
    progressPct: number;
    completedMilestones: number;
    totalMilestones: number;
  } | null;

  jobActivity: {
    savedCount: number;
    appliedCount: number;
    recentJobIds: string[];
  };

  chatContext: {
    recentTopics: string[];
    emotionalState: 'neutral' | 'motivated' | 'frustrated' | 'excited' | 'overwhelmed';
    lastInteractionAt: Date | null;
  };

  subscription: {
    tier: 'free' | 'basic' | 'premium';
    quotasRemaining: {
      chatMessagesToday: number | 'unlimited';
      roadmapsThisMonth: number | 'unlimited';
      resumesThisMonth: number | 'unlimited';
    };
  };

  certificates: {
    verified: Array<Record<string, any>>;
    skillsAdded: string[];
  };
};

// In-process cache — invalidated via events
const contextCache = new Map<string, { ctx: UserContext; expiresAt: number }>();
const CACHE_TTL_MS = 30_000; // 30 seconds — short, defensive

export function invalidateUserContext(userId: string): void {
  contextCache.delete(userId);
}

// ============================================================
// Main assembly function — the ONLY way to read user state
// ============================================================
export async function getUserContext(userId: string): Promise<UserContext> {
  const cached = contextCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.ctx;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      resumeProfiles: {
        where: { isActive: true, isDraft: false },
        orderBy: { version: 'desc' },
        take: 1,
      },
      // Latest adaptive quiz result (post-onboarding personalized quiz).
      // The separate onboarding-quiz query below powers skill fallback.
      quizResults: {
        orderBy: { completedAt: 'desc' },
        take: 1,
      },
      careerRoadmaps: {
        where: { isActive: true },
        orderBy: { updatedAt: 'desc' },
        take: 1,
      },
      savedColleges: { select: { id: true } },
      chatConversations: {
        where: { isActive: true },
        orderBy: { updatedAt: 'desc' },
        take: 1,
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
        },
      },
      subscriptions: {
        where: { status: 'active' },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      skillAssessments: true,
      achievements: true,
      aiRecommendations: {
        where: { type: 'job' },
        select: { id: true, feedback: true },
        orderBy: { createdAt: 'desc' as const },
        take: 30,
      },
    },
  });

  if (!user) {
    throw new Error(`User not found: ${userId}`);
  }

  const activeResume = user.resumeProfiles[0] ?? null;
  const latestQuiz = user.quizResults[0] ?? null;
  const activeRoadmap = user.careerRoadmaps[0] ?? null;
  const activeSub = user.subscriptions[0] ?? null;

  // ─── Onboarding-quiz skill fallback ──────────────────────────────────
  // The onboarding quiz is the "I don't have a resume yet" alternative path
  // during first-time onboarding. It writes QuizResult(kind='onboarding').
  // When the user has no active resume, we surface the onboarding quiz's
  // extracted skills as profile.skills so downstream features (gap, roadmap,
  // chat, dashboard) work identically.
  //
  // CRITICAL: profile.hasResume stays honest — only true for real file uploads.
  // This protects the adaptive-quiz "personalized" signal from being faked.
  let onboardingQuizSkills: SkillEntry[] = [];
  let onboardingQuizInterests: string[] = [];
  if (!activeResume) {
    const onb = await prisma.quizResult.findFirst({
      where: { userId, kind: 'onboarding' },
      orderBy: { completedAt: 'desc' },
    });
    if (onb) {
      onboardingQuizSkills = (onb.skills ?? []).map((name: string) => ({
        name,
        source: 'quiz',
        confidence: 0.6, // lower than resume-derived (~0.85) — it's self-reported
      }));
      onboardingQuizInterests = onb.interests ?? [];
    }
  }
  // Mark as used — downstream features will consume this when they need it.
  // For now it lives on the shell; add to UserContext shape in a follow-up.
  void onboardingQuizInterests;

  const activeTier = (activeSub?.tier ?? user.subscriptionTier ?? 'free') as
    | 'free'
    | 'basic'
    | 'premium';

  const ctx: UserContext = {
    userId,

    profile: {
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      // Resume skills first (each already stamped with source='resume' by the
      // parser). Fallback to onboarding-quiz-derived skills when no resume.
      skills:
        (activeResume?.skills as SkillEntry[] | null) ??
        (onboardingQuizSkills.length > 0 ? onboardingQuizSkills : []),
      experience: (activeResume?.experience as ExperienceEntry[] | null) ?? [],
      education: (activeResume?.education as EducationEntry[] | null) ?? [],
      certifications: (activeResume?.certifications as any[] | null) ?? [],
      projects: (activeResume?.projects as any[] | null) ?? [],
      // HONEST signal — only true for real uploaded resumes, never for the
      // onboarding-quiz fallback. Adaptive /quiz relies on this to gate the
      // "personalized for you" badge + "knows you" hero copy (WOW #3).
      hasResume: Boolean(activeResume),
      resumeConfirmed: Boolean(activeResume?.userConfirmed),
      activeResumeId: activeResume?.id ?? null,
    },

    skillVector: null, // populated by skill-matcher service on demand

    // quizResult here represents the ADAPTIVE quiz result only — the one
    // from /quiz. Onboarding quiz is NOT a "career match" signal; it's a
    // profile-population mechanism for skills/interests.
    quizResult:
      latestQuiz && latestQuiz.kind !== 'onboarding'
        ? {
            personality: (latestQuiz.personality as Record<string, any> | null) ?? null,
            interests: latestQuiz.interests,
            skills: latestQuiz.skills,
            completedAt: latestQuiz.completedAt,
          }
        : null,

    careerMatch:
      latestQuiz && latestQuiz.kind !== 'onboarding' && latestQuiz.careerPath
        ? {
            topCareers: [
              { path: latestQuiz.careerPath, score: latestQuiz.score ?? 0 },
            ],
            primaryCareer: latestQuiz.careerPath,
          }
        : null,

    // gapAnalysis and readinessScore are computed by dedicated services and cached
    // in UserProgress. For now, return shell — wired in Day 2.
    gapAnalysis: null,

    roadmap: activeRoadmap
      ? (() => {
          // milestones field is updated by the milestone-toggle route to { total, completed }
          const mData = activeRoadmap.milestones as Record<string, number> | unknown[];
          const completedMilestones = (!Array.isArray(mData) && typeof mData === 'object' && mData !== null)
            ? (mData as Record<string, number>).completed ?? 0
            : 0;
          const totalMilestones = (!Array.isArray(mData) && typeof mData === 'object' && mData !== null)
            ? (mData as Record<string, number>).total ?? 0
            : 0;
          return {
            activeRoadmapId: activeRoadmap.id,
            careerGoal: activeRoadmap.careerGoal,
            progressPct: activeRoadmap.progress,
            completedMilestones,
            totalMilestones,
          };
        })()
      : null,

    jobActivity: (() => {
      const jobRecs = (user as any).aiRecommendations ?? [];
      const savedCount = jobRecs.filter((r: any) => r.feedback === 'up').length;
      const recentJobIds = jobRecs.slice(0, 5).map((r: any) => r.id);
      return { savedCount, appliedCount: 0, recentJobIds };
    })(),

    chatContext: (() => {
      const recentMsgs = user.chatConversations[0]?.messages ?? [];
      const recentTopics = (recentMsgs as any[])
        .filter((m: any) => m.role === 'user')
        .slice(0, 5)
        .map((m: any) => (m.content as string).trim().split(/\s+/).slice(0, 4).join(' '))
        .filter(Boolean);
      return {
        recentTopics,
        emotionalState: 'neutral' as const,
        lastInteractionAt: user.chatConversations[0]?.updatedAt ?? null,
      };
    })(),

    subscription: {
      tier: activeTier,
      quotasRemaining: getTierQuotas(activeTier),
    },

    certificates: {
      verified: [],
      skillsAdded: user.skillAssessments
        .filter((s: { source: string | null }) => s.source === 'certificate')
        .map((s: { skillName: string }) => s.skillName),
    },
  };

  contextCache.set(userId, { ctx, expiresAt: Date.now() + CACHE_TTL_MS });
  return ctx;
}

// ============================================================
// Tier quota helper — single source for quota limits
// ============================================================
function getTierQuotas(tier: 'free' | 'basic' | 'premium'): UserContext['subscription']['quotasRemaining'] {
  // Quotas are ENFORCED by subscription-middleware, computed here for UI display
  switch (tier) {
    case 'free':
      return { chatMessagesToday: 5, roadmapsThisMonth: 1, resumesThisMonth: 1 };
    case 'basic':
      return { chatMessagesToday: 50, roadmapsThisMonth: 5, resumesThisMonth: 5 };
    case 'premium':
      return {
        chatMessagesToday: 'unlimited',
        roadmapsThisMonth: 'unlimited',
        resumesThisMonth: 'unlimited',
      };
  }
}
