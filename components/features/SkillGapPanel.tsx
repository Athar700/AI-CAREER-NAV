// components/features/SkillGapPanel.tsx
//
// Shared XAI panel for the Skill Gap analysis. Renders the matched/missing
// skill lists with per-skill weight bars and a plain-English explanation.
// Also used by the roadmap view and (eventually) job match cards since the
// XAI contract (matched/missing/weights/explanation) is shared per PRD §6.0.6.

'use client';

import { AlertCircle, BarChart3, CheckCircle2 } from 'lucide-react';

type Props = {
  target: string;
  matched: string[];
  missing: string[];
  weights: Record<string, number>;
  explanation: string;
  requirementsSummary?: string;
  /** compact mode — fewer items, smaller padding, for the dashboard */
  compact?: boolean;
};

export default function SkillGapPanel({
  target,
  matched,
  missing,
  weights,
  explanation,
  requirementsSummary,
  compact = false,
}: Props) {
  const maxMatched = compact ? 5 : 20;
  const maxMissing = compact ? 5 : 20;

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* Header + explanation */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <BarChart3 className="w-4 h-4 text-amber" />
          <h3 className="font-display text-xl text-ink">
            Skill gap — {target}
          </h3>
        </div>
        {requirementsSummary && !compact && (
          <p className="text-xs text-ink-100 mb-2">{requirementsSummary}</p>
        )}
        <p className="text-ink leading-relaxed text-sm">{explanation}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {/* Matched */}
        <div className="rounded-card border border-cream-300 p-4 bg-white/60">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle2 className="w-4 h-4 text-success" />
            <h4 className="text-sm font-semibold text-ink">
              Strengths matched ({matched.length})
            </h4>
          </div>
          {matched.length > 0 ? (
            <ul className="space-y-2">
              {matched.slice(0, maxMatched).map((name) => (
                <li key={name} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-ink truncate" title={name}>
                    {name}
                  </span>
                  <WeightBar weight={weights[name] ?? 0.5} tone="success" />
                </li>
              ))}
              {matched.length > maxMatched && (
                <li className="text-xs text-ink-100 pt-1">
                  + {matched.length - maxMatched} more
                </li>
              )}
            </ul>
          ) : (
            <p className="text-sm text-ink-100">
              No direct matches yet — start with the gaps on the right.
            </p>
          )}
        </div>

        {/* Missing */}
        <div className="rounded-card border border-cream-300 p-4 bg-white/60">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="w-4 h-4 text-amber" />
            <h4 className="text-sm font-semibold text-ink">
              Gaps to close ({missing.length})
            </h4>
          </div>
          {missing.length > 0 ? (
            <ul className="space-y-2">
              {missing.slice(0, maxMissing).map((name) => (
                <li key={name} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-ink truncate" title={name}>
                    {name}
                  </span>
                  <WeightBar weight={weights[name] ?? 0.5} tone="amber" />
                </li>
              ))}
              {missing.length > maxMissing && (
                <li className="text-xs text-ink-100 pt-1">
                  + {missing.length - maxMissing} more
                </li>
              )}
            </ul>
          ) : (
            <p className="text-sm text-ink-100">No significant gaps detected.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function WeightBar({ weight, tone }: { weight: number; tone: 'success' | 'amber' }) {
  const pct = Math.round(Math.max(0, Math.min(1, weight)) * 100);
  const bg = tone === 'success' ? 'bg-success' : 'bg-amber';
  return (
    <span
      className="inline-block w-16 h-1.5 bg-cream-200 rounded-full overflow-hidden"
      title={`Importance: ${pct}%`}
    >
      <span className={`block h-full ${bg}`} style={{ width: `${pct}%` }} />
    </span>
  );
}
