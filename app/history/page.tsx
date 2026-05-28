// app/history/page.tsx
// Full-page activity history – vertical timeline, newest first.
// All event types: resume uploads, quiz attempts, roadmap creation, milestones, chat sessions.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { motion } from 'framer-motion';
import { Loader2, RefreshCw } from 'lucide-react';
import HistoryTimeline from '@/components/features/HistoryTimeline';
import type { HistoryEvent } from '@/app/api/history/route';
import AppShell from '@/components/layout/AppShell';

type HistoryResponse = {
  ok: boolean;
  events: HistoryEvent[];
  total: number;
};

// â”€â”€ Filter chip labels â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const FILTER_OPTIONS = [
  { label: 'All', value: '' },
  { label: 'Resume', value: 'resume_upload' },
  { label: 'AI Resume', value: 'resume_generated' },
  { label: 'Quiz', value: 'quiz_completed' },
  { label: 'Roadmap', value: 'roadmap_created' },
  { label: 'Milestone', value: 'milestone_completed' },
  { label: 'Chat', value: 'chat_session' },
] as const;

export default function HistoryPage() {
  const { user } = useAuth();
  const displayName = user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'there';

  const [data, setData] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/history');
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error ?? 'Could not load history.');
      } else {
        setData(json as HistoryResponse);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered =
    data?.events.filter((ev) => (activeFilter ? ev.kind === activeFilter : true)) ?? [];

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      <main className="max-w-4xl mx-auto px-6 py-8 md:py-12">
        {/* Refresh button */}
        <div className="flex justify-end mb-2">
          <button onClick={load} title="Refresh" className="w-8 h-8 rounded-full border border-cream-300 flex items-center justify-center text-ink-100 hover:text-ink transition-colors">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          {/* Page header */}
          <div className="mb-8">
            <p className="label-tag mb-3">Activity History</p>
            <h1 className="font-display text-display-md italic text-ink leading-none mb-3">
              Your journey,{' '}
              <span className="underline-amber">{displayName}.</span>
            </h1>
            <p className="text-ink-100 text-sm max-w-lg">
              Everything you've done – every resume, quiz, milestone, and conversation – in one
              place. Pick up exactly where you left off.
            </p>
          </div>

          {/* Filter chips */}
          <div className="flex flex-wrap gap-2 mb-8">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => setActiveFilter(opt.value)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  activeFilter === opt.value
                    ? 'bg-ink text-cream border-ink'
                    : 'bg-white text-ink-100 border-cream-300 hover:border-ink-100 hover:text-ink'
                }`}
              >
                {opt.label}
                {opt.value === '' && data ? (
                  <span className="ml-1.5 text-ink-100">({data.total})</span>
                ) : null}
              </button>
            ))}
          </div>

          {/* Content */}
          {loading ? (
            <div className="flex items-center gap-3 py-16">
              <Loader2 className="w-5 h-5 text-amber animate-spin" />
              <p className="text-ink-100 text-sm">Loading your history…</p>
            </div>
          ) : error ? (
            <div className="card p-8 text-center">
              <p className="text-sm text-red-500 mb-4">{error}</p>
              <button onClick={load} className="btn-ghost text-sm">
                Try again
              </button>
            </div>
          ) : (
            <HistoryTimeline events={filtered} />
          )}

          {/* Footer hint */}
          {!loading && !error && filtered.length > 0 && (
            <p className="text-center text-xs text-ink-100 mt-12">
              Showing {filtered.length} event{filtered.length !== 1 ? 's' : ''}{' '}
              {activeFilter ? `Â· filtered by ${activeFilter.replace(/_/g, ' ')}` : ''}
            </p>
          )}
        </motion.div>
      </main>
      </div>
    </AppShell>
  );
}


