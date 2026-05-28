// components/features/QuizResult.tsx
//
// PRD §6.2 result view. Renders:
//   - Primary career match with score
//   - XAI reasoning block (matched / missing / weights / explanation) per
//     the shared contract in PRD §6.0.6
//   - Personality summary
//   - Related career alternates with fitScore

'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RotateCcw,
  BarChart3,
  Target,
} from 'lucide-react';
import type { Analysis } from '@/lib/quiz-engine';

type Props = {
  analysis: Analysis;
  onRetake: () => void;
};

export default function QuizResultView({ analysis, onRetake }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const sections = containerRef.current.querySelectorAll<HTMLElement>('[data-section]');
    gsap.fromTo(
      sections,
      { y: 14, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.5, ease: 'power2.out', stagger: 0.1 },
    );
  }, []);

  const scorePct = Math.max(0, Math.min(100, Math.round(analysis.score)));
  const matched = analysis.reasoning.matched ?? [];
  const missing = analysis.reasoning.missing ?? [];
  const weights = analysis.reasoning.weights ?? {};

  return (
    <section ref={containerRef} className="min-h-[calc(100vh-64px)] bg-cream">
      <div className="max-w-4xl mx-auto px-6 py-12 md:py-16">
        {/* Eyebrow */}
        <div data-section className="label-amber mb-6 inline-flex">
          <Sparkles className="w-3.5 h-3.5" />
          Your career match
        </div>

        {/* Primary career card */}
        <div data-section className="card p-8 md:p-10">
          <div className="flex items-start justify-between gap-6 flex-wrap">
            <div>
              <p className="text-sm text-ink-100 uppercase tracking-widest mb-2">Best fit</p>
              <h1 className="font-display italic text-display-md text-ink leading-[1] text-balance">
                {analysis.careerPath}
              </h1>
            </div>
            <div className="text-right">
              <p className="text-xs text-ink-100 uppercase tracking-widest mb-1">
                Compatibility
              </p>
              <p className="font-display italic text-6xl text-ink leading-none">{scorePct}</p>
              <p className="text-ink-100 text-sm">/ 100</p>
            </div>
          </div>

          {/* Score bar */}
          <div className="mt-6 h-1.5 bg-cream-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber transition-all duration-700"
              style={{ width: `${scorePct}%` }}
            />
          </div>
        </div>

        {/* XAI — Why this match */}
        <div data-section className="mt-6 card">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-amber" />
            <h2 className="font-display italic text-xl text-ink">Why this match</h2>
          </div>

          <p className="text-ink leading-relaxed mb-6">{analysis.reasoning.explanation}</p>

          <div className="grid md:grid-cols-2 gap-4">
            {/* Matched */}
            <div className="rounded-card border border-cream-300 p-4 bg-white/60">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="w-4 h-4 text-success" />
                <h3 className="text-sm font-semibold text-ink">Strengths matched</h3>
              </div>
              {matched.length > 0 ? (
                <ul className="space-y-2">
                  {matched.map((m, i) => (
                    <li key={i} className="flex items-center justify-between text-sm">
                      <span className="text-ink">{m}</span>
                      {typeof weights[m] === 'number' && (
                        <WeightBar weight={weights[m]} tone="success" />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-100 italic">
                  No direct strengths matched — take the quiz again after uploading your resume.
                </p>
              )}
            </div>

            {/* Missing */}
            <div className="rounded-card border border-cream-300 p-4 bg-white/60">
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle className="w-4 h-4 text-amber" />
                <h3 className="text-sm font-semibold text-ink">Gaps to close</h3>
              </div>
              {missing.length > 0 ? (
                <ul className="space-y-2">
                  {missing.map((m, i) => (
                    <li key={i} className="flex items-center justify-between text-sm">
                      <span className="text-ink">{m}</span>
                      {typeof weights[m] === 'number' && (
                        <WeightBar weight={weights[m]} tone="amber" />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-100 italic">No significant gaps detected.</p>
              )}
            </div>
          </div>
        </div>

        {/* Personality + interests */}
        <div data-section className="mt-6 grid md:grid-cols-2 gap-4">
          <div className="card">
            <h3 className="font-display italic text-xl text-ink mb-3">You work best when</h3>
            <ul className="space-y-2 text-sm text-ink">
              {analysis.personality.workStyle && (
                <li>
                  <span className="text-ink-100">Work style: </span>
                  {analysis.personality.workStyle}
                </li>
              )}
              {analysis.personality.values && analysis.personality.values.length > 0 && (
                <li>
                  <span className="text-ink-100">Values: </span>
                  {analysis.personality.values.join(', ')}
                </li>
              )}
              {analysis.personality.motivators &&
                analysis.personality.motivators.length > 0 && (
                  <li>
                    <span className="text-ink-100">Motivators: </span>
                    {analysis.personality.motivators.join(', ')}
                  </li>
                )}
              {analysis.personality.strengths &&
                analysis.personality.strengths.length > 0 && (
                  <li>
                    <span className="text-ink-100">Strengths: </span>
                    {analysis.personality.strengths.join(', ')}
                  </li>
                )}
            </ul>
          </div>

          <div className="card">
            <h3 className="font-display italic text-xl text-ink mb-3">Top interests</h3>
            {analysis.interests.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {analysis.interests.map((i) => (
                  <span
                    key={i}
                    className="px-3 py-1 bg-white border border-cream-300 rounded-full text-sm text-ink"
                  >
                    {i}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-100 italic">No standout interests detected.</p>
            )}
          </div>
        </div>

        {/* Related careers */}
        {analysis.relatedCareers.length > 0 && (
          <div data-section className="mt-6 card">
            <div className="flex items-center gap-2 mb-4">
              <Target className="w-4 h-4 text-amber" />
              <h2 className="font-display italic text-xl text-ink">Other strong matches</h2>
            </div>
            <ul className="divide-y divide-cream-300">
              {analysis.relatedCareers.map((c) => (
                <li key={c.path} className="py-3 flex items-center gap-4">
                  <div className="flex-1">
                    <p className="font-semibold text-ink">{c.path}</p>
                    <p className="text-sm text-ink-100">{c.whyItFits}</p>
                  </div>
                  <span className="text-sm font-mono text-ink-100">
                    {Math.round(c.fitScore)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* CTAs */}
        <div data-section className="mt-10 flex flex-wrap gap-3">
          <Link href="/roadmap" className="btn-amber text-sm">
            Generate roadmap
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link href="/chat" className="btn-primary text-sm">
            Ask Sensei about this
            <ArrowRight className="w-4 h-4" />
          </Link>
          <button onClick={onRetake} className="btn-ghost text-sm">
            <RotateCcw className="w-4 h-4" />
            Retake quiz
          </button>
        </div>
      </div>
    </section>
  );
}

function WeightBar({ weight, tone }: { weight: number; tone: 'success' | 'amber' }) {
  const pct = Math.round(Math.max(0, Math.min(1, weight)) * 100);
  const bg = tone === 'success' ? 'bg-success' : 'bg-amber';
  return (
    <span
      className="inline-block w-16 h-1.5 bg-cream-200 rounded-full overflow-hidden"
      title={`Weight: ${pct}%`}
    >
      <span className={`block h-full ${bg}`} style={{ width: `${pct}%` }} />
    </span>
  );
}
