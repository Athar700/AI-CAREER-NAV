// app/resume-generator/page.tsx
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import ResumeGenerator from '@/components/features/ResumeGenerator';
import { PlacementBadge } from '@/components/features/PlacementScoreCard';
import AppShell from '@/components/layout/AppShell';
import type { PlacementScorePayload } from '@/app/api/placement-score/route';

export default function ResumeGeneratorPage() {
  useAuth(); // keeps auth guard active
  const [placement, setPlacement] = useState<PlacementScorePayload | null>(null);

  const loadPlacement = useCallback(async () => {
    try {
      const res = await fetch('/api/placement-score');
      const json = await res.json();
      if (json?.ok && json?.score) setPlacement(json.score as PlacementScorePayload);
    } catch { /* non-critical */ }
  }, []);

  useEffect(() => { loadPlacement(); }, [loadPlacement]);

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
        <main className="max-w-3xl mx-auto px-6 py-8 md:py-12">
          {placement && (
            <div className="mb-6">
              <PlacementBadge
                interviewPct={placement.interview_pct}
                confidence={placement.confidence}
              />
            </div>
          )}
          <ResumeGenerator />
        </main>
      </div>
    </AppShell>
  );
}

