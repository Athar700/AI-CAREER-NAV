// components/features/OnboardingQuiz.tsx
//
// The 15-question fixed onboarding quiz. One-at-a-time view (same interaction
// model as the adaptive QuizRunner). Submits all answers at the end to
// /api/onboarding-quiz/submit.
//
// NOT to be confused with QuizRunner.tsx (adaptive quiz, post-onboarding).

'use client';

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, ArrowLeft, Check, Loader2, Sparkles } from 'lucide-react';
import {
  ONBOARDING_QUESTIONS,
  type OnbAnswer,
  type OnbQuestion,
} from '@/lib/onboarding-quiz';

type Props = {
  onComplete: (result: { quizResultId: string; extracted: unknown }) => void;
  onCancel: () => void;
};

export default function OnboardingQuiz({ onComplete, onCancel }: Props) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, OnbAnswer['value']>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const current: OnbQuestion = ONBOARDING_QUESTIONS[index];
  const total = ONBOARDING_QUESTIONS.length;
  const progress = Math.round(((index + 1) / total) * 100);
  const currentValue = answers[current.id];

  const canAdvance =
    currentValue !== undefined &&
    currentValue !== null &&
    (Array.isArray(currentValue) ? currentValue.length > 0 : String(currentValue).length > 0);

  // Animate on question change
  useEffect(() => {
    if (!cardRef.current) return;
    gsap.fromTo(
      cardRef.current,
      { y: 16, opacity: 0, filter: 'blur(4px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.4, ease: 'power2.out' },
    );
  }, [index]);

  function setValue(v: OnbAnswer['value']) {
    setAnswers((prev) => ({ ...prev, [current.id]: v }));
  }

  function next() {
    if (index < total - 1) {
      setIndex((i) => i + 1);
    }
  }

  function prev() {
    if (index > 0) setIndex((i) => i - 1);
  }

  async function submit() {
    setSubmitting(true);
    setError(null);

    const payload: OnbAnswer[] = ONBOARDING_QUESTIONS.map((q) => ({
      questionId: q.id,
      value: answers[q.id]!,
    })).filter((a) => a.value !== undefined && a.value !== null);

    try {
      const res = await fetch('/api/onboarding-quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'Submission failed');
        setSubmitting(false);
        return;
      }
      onComplete({ quizResultId: data.quizResultId, extracted: data.extracted });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
      setSubmitting(false);
    }
  }

  const isLast = index === total - 1;

  return (
    <section className="relative min-h-[calc(100vh-64px)] bg-cream">
      <div className="max-w-2xl mx-auto px-6 py-10 md:py-14">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="label-amber">
            <Sparkles className="w-3.5 h-3.5" />
            Onboarding quiz · {index + 1} of {total}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-ink-100 hover:text-ink"
            disabled={submitting}
          >
            ← Back to choice
          </button>
        </div>

        {/* Progress */}
        <div className="h-1 bg-cream-300 rounded-full overflow-hidden mb-10">
          <div
            className="h-full bg-amber transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Question card */}
        {submitting ? (
          <div className="py-24 text-center">
            <Loader2 className="w-6 h-6 mx-auto text-amber animate-spin mb-4" />
            <p className="font-display italic text-2xl text-ink">Building your profile…</p>
            <p className="text-ink-100 mt-2">
              The AI is extracting skills, interests, and a tentative career direction from your
              answers.
            </p>
          </div>
        ) : (
          <div ref={cardRef}>
            <p className="text-xs uppercase tracking-widest text-ink-100 mb-3">
              {current.category}
            </p>
            <h2 className="font-display italic text-3xl md:text-4xl text-ink leading-[1.1] text-balance mb-8">
              {current.question}
            </h2>

            {current.type === 'scale' ? (
              <ScaleInput
                low={current.options[0] ?? 'Low'}
                high={current.options[1] ?? 'High'}
                value={typeof currentValue === 'number' ? currentValue : null}
                onChange={setValue}
              />
            ) : current.type === 'multi' ? (
              <MultiInput
                options={current.options}
                max={current.maxSelect ?? 3}
                value={Array.isArray(currentValue) ? currentValue : []}
                onChange={setValue}
              />
            ) : (
              <SingleInput
                options={current.options}
                value={typeof currentValue === 'string' ? currentValue : null}
                onChange={setValue}
              />
            )}

            {error && (
              <div
                role="alert"
                className="mt-6 p-3 rounded-card border border-danger/20 bg-danger/5 text-danger text-sm"
              >
                {error}
              </div>
            )}

            <div className="mt-10 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={prev}
                disabled={index === 0}
                className="btn-ghost text-sm disabled:opacity-40 disabled:pointer-events-none"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              {isLast ? (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canAdvance}
                  className="btn-amber text-sm disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Check className="w-4 h-4" />
                  Finish & build profile
                </button>
              ) : (
                <button
                  type="button"
                  onClick={next}
                  disabled={!canAdvance}
                  className="btn-amber text-sm disabled:opacity-40 disabled:pointer-events-none"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================
// Input widgets (kept local — same visual language as QuizRunner
// but standalone so they can evolve independently)
// ============================================================

function SingleInput({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string | null;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`w-full text-left p-4 rounded-card border transition-all
              ${active ? 'border-ink bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)]' : 'border-cream-300 bg-white/60 hover:bg-white'}
            `}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center
                  ${active ? 'border-ink bg-ink' : 'border-cream-300'}
                `}
              >
                {active && <Check className="w-3 h-3 text-amber" />}
              </span>
              <span className={active ? 'text-ink font-semibold' : 'text-ink'}>{opt}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function MultiInput({
  options,
  max,
  value,
  onChange,
}: {
  options: string[];
  max: number;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const toggle = (opt: string) => {
    if (value.includes(opt)) onChange(value.filter((v) => v !== opt));
    else if (value.length < max) onChange([...value, opt]);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-100 mb-3">
        Pick up to {max}. Selected: {value.length}
      </p>
      {options.map((opt) => {
        const active = value.includes(opt);
        const atCap = !active && value.length >= max;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => toggle(opt)}
            disabled={atCap}
            className={`w-full text-left p-4 rounded-card border transition-all
              ${active ? 'border-ink bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)]' : 'border-cream-300 bg-white/60 hover:bg-white'}
              ${atCap ? 'opacity-40 pointer-events-none' : ''}
            `}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-5 h-5 rounded flex items-center justify-center
                  ${active ? 'bg-amber' : 'border-2 border-cream-300'}
                `}
              >
                {active && <Check className="w-3 h-3 text-ink" />}
              </span>
              <span className={active ? 'text-ink font-semibold' : 'text-ink'}>{opt}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function ScaleInput({
  low,
  high,
  value,
  onChange,
}: {
  low: string;
  high: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between text-xs text-ink-100 mb-3">
        <span>{low}</span>
        <span>{high}</span>
      </div>
      <div className="flex items-center gap-2">
        {[1, 2, 3, 4, 5].map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              className={`flex-1 h-14 rounded-card border transition-all font-semibold
                ${active ? 'border-ink bg-ink text-amber text-xl' : 'border-cream-300 bg-white/60 text-ink-100 hover:bg-white hover:text-ink'}
              `}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
