'use client';

// components/features/PlacementScoreCard.tsx
// Dashboard card showing interview + offer probability from the XGBoost model.
// Falls back gracefully when the prediction server is offline.

import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import {
  TrendingUp, CheckCircle2, XCircle, Minus,
  Loader2, RefreshCw, Info, ArrowRight,
} from 'lucide-react';
import type { PlacementScorePayload, FactorDetail } from '@/app/api/placement-score/route';

// ── Colour helpers ────────────────────────────────────────────────────────────

function scoreColor(pct: number) {
  if (pct >= 65) return { text: 'text-emerald-600', bg: 'bg-emerald-50', ring: 'stroke-emerald-500' };
  if (pct >= 40) return { text: 'text-amber', bg: 'bg-amber/10', ring: 'stroke-amber' };
  return { text: 'text-rose-500', bg: 'bg-rose-50', ring: 'stroke-rose-400' };
}

// ── Circular gauge ────────────────────────────────────────────────────────────

function CircleGauge({ pct, label, size = 96 }: { pct: number; label: string; size?: number }) {
  const r = (size - 12) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  const col = scoreColor(pct);

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={8} className="stroke-cream-300" />
          <motion.circle
            cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={8}
            strokeLinecap="round"
            className={col.ring}
            strokeDasharray={`${circ}`}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ - dash }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`font-mono font-bold text-xl leading-none ${col.text}`}>{pct}%</span>
        </div>
      </div>
      <span className="text-xs text-ink-100 text-center leading-tight max-w-[90px]">{label}</span>
    </div>
  );
}

// ── Factor row ────────────────────────────────────────────────────────────────

function FactorRow({ factor }: { factor: FactorDetail }) {
  const Icon =
    factor.impact === 'positive' ? CheckCircle2 :
    factor.impact === 'negative' ? XCircle : Minus;
  const cls =
    factor.impact === 'positive' ? 'text-emerald-600' :
    factor.impact === 'negative' ? 'text-rose-500' : 'text-ink-100';

  return (
    <li className="flex items-start gap-2 text-xs leading-snug">
      <Icon className={`w-3.5 h-3.5 flex-shrink-0 mt-0.5 ${cls}`} />
      <span className="text-ink-100">{factor.label}</span>
    </li>
  );
}

// ── Confidence badge ──────────────────────────────────────────────────────────

const CONFIDENCE_STYLES: Record<string, string> = {
  high: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  medium: 'bg-amber/10 text-amber border-amber/30',
  low: 'bg-slate-50 text-slate-500 border-slate-200',
};
const CONFIDENCE_LABEL: Record<string, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Estimated (model training)',
};

// ── Main component ────────────────────────────────────────────────────────────

export default function PlacementScoreCard() {
  const [score, setScore] = useState<PlacementScorePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [noProfile, setNoProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (bust = false) => {
    setLoading(true);
    setError(null);
    setNoProfile(false);
    try {
      const res = await fetch(bust ? '/api/placement-score?refresh=1' : '/api/placement-score');
      const json = await res.json();

      if (json?.ok === false && json?.reason === 'no_profile') {
        setNoProfile(true);
        return;
      }
      if (!res.ok || !json?.score) {
        setError(json?.error ?? 'Could not load placement score.');
        return;
      }
      setScore(json.score as PlacementScorePayload);
    } catch {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Loading ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="card p-6 flex items-center gap-3">
        <Loader2 className="w-4 h-4 text-amber animate-spin flex-shrink-0" />
        <p className="text-sm text-ink-100">Computing your placement score…</p>
      </div>
    );
  }

  // ── No profile yet ───────────────────────────────────────────────────────
  if (noProfile) {
    return (
      <div className="card p-6">
        <div className="label-tag mb-3">Placement Score</div>
        <p className="text-sm text-ink-100 mb-4">
          Upload a resume or take the quiz to see your interview likelihood.
        </p>
        <Link href="/onboarding" className="btn-amber text-sm">
          Build profile <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────
  if (error || !score) {
    return (
      <div className="card p-6">
        <p className="text-sm text-ink-100 mb-3">{error ?? 'Score unavailable.'}</p>
        <button onClick={() => load(true)} className="btn-ghost text-xs">Retry</button>
      </div>
    );
  }

  const confStyle = CONFIDENCE_STYLES[score.confidence] ?? CONFIDENCE_STYLES.low;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45 }}
      className="card p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="label-tag mb-2">Placement Predictor</div>
          <h3 className="font-display text-2xl italic text-ink leading-tight">
            Interview Likelihood
          </h3>
        </div>
        <button
          onClick={() => load(true)}
          title="Refresh score"
          className="w-7 h-7 rounded-full border border-cream-300 flex items-center justify-center text-ink-100 hover:text-ink transition-colors flex-shrink-0"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      {/* Gauges */}
      <div className="flex items-center justify-around py-2">
        <CircleGauge pct={score.interview_pct} label="Interview likelihood" size={104} />
        <div className="w-px h-20 bg-cream-300" />
        <CircleGauge pct={score.offer_pct} label="Offer likelihood" size={104} />
      </div>

      {/* Confidence */}
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border ${confStyle}`}>
          {CONFIDENCE_LABEL[score.confidence]}
        </span>
        {score.source === 'fallback' && (
          <span className="text-[10px] text-ink-100 flex items-center gap-1">
            <Info className="w-3 h-3" />
            Prediction server offline — using estimate
          </span>
        )}
        {score.cached && (
          <span className="text-[10px] text-ink-100">· cached</span>
        )}
      </div>

      {/* Factors */}
      <div className="grid grid-cols-2 gap-4">
        {score.top_factors.length > 0 && (
          <div>
            <p className="text-[10px] font-semibold text-ink uppercase tracking-wide mb-2">
              What's working ✓
            </p>
            <ul className="space-y-1.5">
              {score.top_factors.map((f, i) => <FactorRow key={i} factor={f} />)}
            </ul>
          </div>
        )}
        {score.bottom_factors.length > 0 && (
          <div>
            <p className="text-[10px] font-semibold text-ink uppercase tracking-wide mb-2">
              What to fix ✗
            </p>
            <ul className="space-y-1.5">
              {score.bottom_factors.map((f, i) => <FactorRow key={i} factor={f} />)}
            </ul>
          </div>
        )}
      </div>

      {/* CTA */}
      <div className="flex flex-wrap gap-2 pt-1 border-t border-cream-300">
        <Link href="/roadmap" className="btn-amber text-xs">
          Close the gaps <TrendingUp className="w-3.5 h-3.5" />
        </Link>
        <Link href="/resume-generator" className="btn-ghost text-xs">
          Improve resume
        </Link>
      </div>
    </motion.div>
  );
}

// ── Inline badge for the Resume Generator page ────────────────────────────────

export function PlacementBadge({ interviewPct, confidence }: { interviewPct: number; confidence: string }) {
  const col = scoreColor(interviewPct);
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-semibold ${col.bg} ${col.text} border-current/20`}
      >
        <TrendingUp className="w-4 h-4" />
        {interviewPct}% interview likelihood
        {confidence === 'low' && (
          <span className="text-[10px] font-normal opacity-70">(estimated)</span>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
