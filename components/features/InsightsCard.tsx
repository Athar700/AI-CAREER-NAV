'use client';

// components/features/InsightsCard.tsx
// Compact dashboard card showing AI-generated industry insights for the user's target domain.
// Shows: domain growth trend, top in-demand skills, salary range.

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Zap,
  IndianRupee,
  Loader2,
  RefreshCw,
  ChevronRight,
} from 'lucide-react';
import type { InsightsPayload } from '@/app/api/insights/route';

// ── Trend config ─────────────────────────────────────────────────────────────

const TREND = {
  growing: {
    Icon: TrendingUp,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    badge: 'Growing',
  },
  stable: {
    Icon: Minus,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
    badge: 'Stable',
  },
  declining: {
    Icon: TrendingDown,
    color: 'text-rose-500',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    badge: 'Declining',
  },
};

// ── Component ────────────────────────────────────────────────────────────────

export default function InsightsCard() {
  const [insights, setInsights] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (bust = false) => {
    setLoading(true);
    setError(null);
    try {
      const url = bust ? '/api/insights?refresh=1' : '/api/insights';
      const res = await fetch(url);
      const json = await res.json();
      if (json?.insights) {
        setInsights(json.insights as InsightsPayload);
      } else {
        setError('Could not load insights.');
      }
    } catch {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ── Loading state ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="card p-6 flex items-center gap-3">
        <Loader2 className="w-4 h-4 text-amber animate-spin flex-shrink-0" />
        <p className="text-sm text-ink-100">Loading industry insights…</p>
      </div>
    );
  }

  // ── Error state ───────────────────────────────────────────────────────────
  if (error || !insights) {
    return (
      <div className="card p-6">
        <p className="text-sm text-ink-100 mb-3">{error ?? 'Insights unavailable.'}</p>
        <button onClick={() => load(true)} className="btn-ghost text-xs">
          Retry
        </button>
      </div>
    );
  }

  const trend = TREND[insights.growthTrend] ?? TREND.stable;
  const { Icon: TrendIcon } = trend;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="card p-6 space-y-5"
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="label-tag mb-2">Industry Insights</div>
          <h3 className="font-display text-2xl italic text-ink leading-tight">
            {insights.domain}
          </h3>
        </div>
        <button
          onClick={() => load(true)}
          title="Refresh insights"
          className="w-7 h-7 rounded-full border border-cream-300 flex items-center justify-center text-ink-100 hover:text-ink transition-colors flex-shrink-0"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      {/* Growth trend badge */}
      <div
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-semibold ${trend.bg} ${trend.border} ${trend.color}`}
      >
        <TrendIcon className="w-4 h-4" />
        {trend.badge} — {insights.growthLabel}
      </div>

      {/* Summary */}
      <p className="text-sm text-ink-100 leading-relaxed">{insights.summary}</p>

      {/* Top skills */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Zap className="w-3.5 h-3.5 text-amber" />
          <span className="text-xs font-semibold text-ink uppercase tracking-wide">
            Top skills in demand
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {insights.topSkills.map((skill) => (
            <span
              key={skill}
              className="px-2.5 py-1 rounded-full bg-cream border border-cream-300 text-xs font-medium text-ink-100"
            >
              {skill}
            </span>
          ))}
        </div>
      </div>

      {/* Salary range */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <IndianRupee className="w-3.5 h-3.5 text-amber" />
          <span className="text-xs font-semibold text-ink uppercase tracking-wide">
            Salary range ({insights.salaryRange.currency})
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { label: 'Entry', value: insights.salaryRange.entry },
              { label: 'Mid', value: insights.salaryRange.mid },
              { label: 'Senior', value: insights.salaryRange.senior },
            ] as const
          ).map((tier) => (
            <div key={tier.label} className="bg-cream rounded-lg p-2.5 text-center">
              <p className="text-[10px] text-ink-100 uppercase tracking-wide mb-0.5">
                {tier.label}
              </p>
              <p className="text-xs font-semibold text-ink leading-tight">{tier.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1 border-t border-cream-300">
        <p className="text-[10px] text-ink-100">
          {insights.cached ? 'Cached' : 'AI-generated'} ·{' '}
          {new Date(insights.generatedAt).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
          })}
        </p>
        <a
          href="/history"
          className="text-xs text-amber font-semibold inline-flex items-center gap-0.5 hover:gap-1.5 transition-all"
        >
          View your history <ChevronRight className="w-3 h-3" />
        </a>
      </div>
    </motion.div>
  );
}
