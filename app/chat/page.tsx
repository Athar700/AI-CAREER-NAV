// app/chat/page.tsx
//
// Thin shell around ChatView. On mount we fetch /api/skill-gap once to build
// the context badges – the chat engine reads the same data server-side for
// the system prompt, but the badges tell the user that Sensei already knows.

'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import ChatView from '@/components/features/ChatView';
import AppShell from '@/components/layout/AppShell';

type ContextBadges = {
  careerMatch: string | null;
  readinessScore: number | null;
  hasResume: boolean;
  skillCount: number;
  roadmapProgress: number | null;
};

export default function ChatPage() {
  const { user } = useAuth();
  const [badges, setBadges] = useState<ContextBadges | null>(null);

  useEffect(() => {
    // Fire these in parallel so the badges appear quickly
    (async () => {
      try {
        const [gapRes, roadmapRes] = await Promise.all([
          fetch('/api/skill-gap').catch(() => null),
          fetch('/api/roadmap/latest').catch(() => null),
        ]);

        let careerMatch: string | null = null;
        let readinessScore: number | null = null;
        let skillCount = 0;
        let hasResume = false;

        if (gapRes && gapRes.ok) {
          const g = await gapRes.json();
          careerMatch = g?.target ?? null;
          readinessScore = typeof g?.readinessScore === 'number' ? g.readinessScore : null;
          skillCount = g?.meta?.userSkillCount ?? 0;
          hasResume = Boolean(g?.meta?.hasResume);
        }

        let roadmapProgress: number | null = null;
        if (roadmapRes && roadmapRes.ok) {
          const r = await roadmapRes.json();
          if (typeof r?.progress === 'number') roadmapProgress = r.progress;
        }

        setBadges({
          careerMatch,
          readinessScore,
          hasResume,
          skillCount,
          roadmapProgress,
        });
      } catch {
        setBadges({
          careerMatch: null,
          readinessScore: null,
          hasResume: false,
          skillCount: 0,
          roadmapProgress: null,
        });
      }
    })();
  }, []);

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5] flex flex-col">
        <ChatView contextBadges={badges} />
      </div>
    </AppShell>
  );
}

