// components/features/RoadmapForm.tsx
//
// The generate-a-roadmap form. Pre-populates careerGoal from UserContext so
// the user never has to re-enter data we already know (PRD architectural rule).

'use client';

import { useEffect, useState } from 'react';
import { Loader2, Sparkles, Wand2 } from 'lucide-react';
import type { BudgetType, LearningStyleType, Roadmap } from '@/lib/roadmap-generator';

type Props = {
  /** Pre-filled career goal from UserContext.careerMatch or ctx hint */
  defaultCareerGoal?: string;
  onGenerated: (roadmap: Roadmap, meta: { roadmapId: string }) => void;
};

const LEARNING_STYLES: Array<{ value: LearningStyleType; label: string; desc: string }> = [
  { value: 'mixed', label: 'Mixed', desc: 'A bit of everything' },
  { value: 'video', label: 'Video', desc: 'YouTube, course videos' },
  { value: 'reading', label: 'Reading', desc: 'Books, docs, articles' },
  { value: 'hands-on', label: 'Hands-on', desc: 'Projects-first' },
  { value: 'visual', label: 'Visual', desc: 'Diagrams, visualizations' },
];

const BUDGETS: Array<{ value: BudgetType; label: string; desc: string }> = [
  { value: 'free', label: 'Free only', desc: 'Zero spend' },
  { value: 'low', label: '< $20 items', desc: 'Occasional Udemy course' },
  { value: 'medium', label: 'Subscriptions ok', desc: 'Coursera Plus, etc.' },
  { value: 'high', label: 'Bootcamps ok', desc: 'Paid cohorts, mentors' },
];

const TIMEFRAMES = [3, 6, 9, 12, 18, 24];

export default function RoadmapForm({ defaultCareerGoal, onGenerated }: Props) {
  const [careerGoal, setCareerGoal] = useState(defaultCareerGoal ?? '');
  const [timeframeMonths, setTimeframe] = useState(6);
  const [learningStyle, setStyle] = useState<LearningStyleType>('mixed');
  const [budget, setBudget] = useState<BudgetType>('free');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultCareerGoal) setCareerGoal(defaultCareerGoal);
  }, [defaultCareerGoal]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!careerGoal.trim()) {
      setError('Please enter a career goal.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/roadmap/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ careerGoal, timeframeMonths, learningStyle, budget }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'Generation failed');
        setSubmitting(false);
        return;
      }
      onGenerated(data.roadmap as Roadmap, { roadmapId: data.roadmapId });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
      setSubmitting(false);
    }
  }

  return (
    <section className="relative min-h-[calc(100vh-64px)] bg-cream overflow-hidden">
      <div
        className="absolute -top-40 -right-40 w-[560px] h-[560px] rounded-full bg-amber/20 blur-[120px] pointer-events-none"
        aria-hidden
      />
      <div className="relative max-w-3xl mx-auto px-6 py-14 md:py-20">
        <div className="label-amber mb-6">
          <Sparkles className="w-3.5 h-3.5" />
          Step 4 · Build Your Bridge
        </div>
        <h1 className="font-display text-display-lg italic text-ink leading-[0.98] text-balance">
          Your roadmap, <span className="underline-amber">tailored.</span>
        </h1>
        <p className="text-ink-100 text-lg mt-4 max-w-2xl">
          Four to six phases, milestone-checkable, priced to your budget, paced to your timeline.
          Based on the skills you already have — nothing re-taught that you already know.
        </p>

        <form onSubmit={submit} className="mt-10 card p-6 md:p-8 space-y-7">
          {/* Career goal */}
          <div>
            <label className="block text-sm font-semibold text-ink mb-2">
              Career goal
            </label>
            <input
              type="text"
              value={careerGoal}
              onChange={(e) => setCareerGoal(e.target.value)}
              placeholder="e.g. Full-Stack Developer, Data Scientist, Product Manager"
              className="input-field"
              disabled={submitting}
            />
            <p className="text-xs text-ink-100 mt-1.5">
              Pre-filled from your quiz result if you&apos;ve taken it — edit it here if your goal
              has changed.
            </p>
          </div>

          {/* Timeframe */}
          <div>
            <label className="block text-sm font-semibold text-ink mb-2">
              Timeframe
            </label>
            <div className="flex flex-wrap gap-2">
              {TIMEFRAMES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTimeframe(m)}
                  disabled={submitting}
                  className={`px-4 py-2 rounded-btn border text-sm transition-all
                    ${
                      timeframeMonths === m
                        ? 'bg-ink text-amber border-ink'
                        : 'bg-white border-cream-300 text-ink hover:bg-cream-100'
                    }
                  `}
                >
                  {m} months
                </button>
              ))}
            </div>
          </div>

          {/* Learning style */}
          <div>
            <label className="block text-sm font-semibold text-ink mb-2">
              Learning style
            </label>
            <div className="grid sm:grid-cols-5 grid-cols-2 gap-2">
              {LEARNING_STYLES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setStyle(s.value)}
                  disabled={submitting}
                  className={`p-3 rounded-btn border text-left transition-all
                    ${
                      learningStyle === s.value
                        ? 'border-ink bg-white'
                        : 'border-cream-300 bg-white/60 hover:bg-white'
                    }
                  `}
                >
                  <p className="text-sm font-semibold text-ink">{s.label}</p>
                  <p className="text-xs text-ink-100">{s.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Budget */}
          <div>
            <label className="block text-sm font-semibold text-ink mb-2">
              Budget
            </label>
            <div className="grid sm:grid-cols-4 grid-cols-2 gap-2">
              {BUDGETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setBudget(b.value)}
                  disabled={submitting}
                  className={`p-3 rounded-btn border text-left transition-all
                    ${
                      budget === b.value
                        ? 'border-ink bg-white'
                        : 'border-cream-300 bg-white/60 hover:bg-white'
                    }
                  `}
                >
                  <p className="text-sm font-semibold text-ink">{b.label}</p>
                  <p className="text-xs text-ink-100">{b.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-card border border-danger/20 bg-danger/5 text-danger text-sm"
            >
              {error}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="btn-amber disabled:opacity-60 disabled:pointer-events-none"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  Generate my roadmap
                </>
              )}
            </button>
            <p className="text-xs text-ink-100">
              Uses 1 roadmap credit · upgrade for more per month.
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
