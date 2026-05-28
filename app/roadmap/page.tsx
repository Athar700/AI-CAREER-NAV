// app/roadmap/page.tsx
//
// Stage machine:
//   'loading' – fetching any existing roadmap on mount
//   'form'    – no active roadmap OR user clicked "regenerate"
//   'view'    – an active roadmap exists; render it

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';
import RoadmapForm from '@/components/features/RoadmapForm';
import RoadmapView from '@/components/features/RoadmapView';
import type { Roadmap } from '@/lib/roadmap-generator';
import AppShell from '@/components/layout/AppShell';

type Stage =
  | { name: 'loading' }
  | { name: 'form'; defaultCareerGoal?: string }
  | { name: 'view'; roadmap: Roadmap; roadmapId: string };

export default function RoadmapPage() {
  const { user } = useAuth();
  const [stage, setStage] = useState<Stage>({ name: 'loading' });
  const [defaultCareerGoal, setDefaultCareerGoal] = useState<string>('');

  // Fetch active roadmap + fall back to the skill-gap target for career-goal prefill.
  const bootstrap = useCallback(async () => {
    try {
      const [roadmapRes, gapRes] = await Promise.all([
        fetch('/api/roadmap/latest'),
        fetch('/api/skill-gap').catch(() => null),
      ]);

      // Prefill career goal from gap (so the form never asks for data we know)
      if (gapRes && gapRes.ok) {
        const g = await gapRes.json();
        if (g?.target && typeof g.target === 'string') {
          setDefaultCareerGoal(g.target);
        }
      }

      if (!roadmapRes.ok) {
        setStage({ name: 'form' });
        return;
      }
      const data = await roadmapRes.json();
      if (data.roadmap && data.id) {
        setStage({ name: 'view', roadmap: data.roadmap as Roadmap, roadmapId: data.id });
      } else {
        setStage({ name: 'form' });
      }
    } catch {
      setStage({ name: 'form' });
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  function handleGenerated(roadmap: Roadmap, meta: { roadmapId: string }) {
    toast.success('Roadmap ready. Let&apos;s close those gaps.');
    setStage({ name: 'view', roadmap, roadmapId: meta.roadmapId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleRegenerate() {
    setStage({ name: 'form' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      {stage.name === 'loading' && (
        <section className="min-h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="flex items-center gap-3 text-ink-100">
            <Loader2 className="w-5 h-5 text-amber animate-spin" />
            <span>Loading your roadmap…</span>
          </div>
        </section>
      )}

      {stage.name === 'form' && (
        <RoadmapForm
          defaultCareerGoal={defaultCareerGoal || undefined}
          onGenerated={handleGenerated}
        />
      )}

      {stage.name === 'view' && (
        <RoadmapView
          roadmap={stage.roadmap}
          roadmapId={stage.roadmapId}
          onRegenerate={handleRegenerate}
        />
      )}
      </div>
    </AppShell>
  );
}

