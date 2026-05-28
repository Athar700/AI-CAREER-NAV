// components/features/QuizRunner.tsx
//
// PRD §6.2 — The Adaptive Quiz.
// Fetches one question at a time from /api/quiz/next, records the answer
// locally, and submits the full set to /api/quiz/submit at the end.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import type { Answer, Analysis, Question } from '@/lib/quiz-engine';

type Props = {
  /** True when we know the user has an active resume — drives the "Personalized" badge */
  personalized: boolean;
  onComplete: (analysis: Analysis, quizResultId: string) => void;
};

type RunnerState =
  | { phase: 'loading' }
  | { phase: 'question'; question: Question; index: number }
  | { phase: 'submitting' }
  | { phase: 'error'; message: string };

export default function QuizRunner({ personalized, onComplete }: Props) {
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [state, setState] = useState<RunnerState>({ phase: 'loading' });
  const [draftValue, setDraftValue] = useState<string | number | string[] | null>(null);
  const questionCardRef = useRef<HTMLDivElement>(null);

  // ── Fetch the next question ─────────────────────────────────────────
  const fetchNext = useCallback(async (currentAnswers: Answer[]) => {
    setState({ phase: 'loading' });
    setDraftValue(null);

    try {
      const res = await fetch('/api/quiz/next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: currentAnswers }),
      });
      const data = await res.json();

      if (!res.ok) {
        setState({ phase: 'error', message: data?.error ?? 'Failed to load question' });
        return;
      }

      if (!data.question || data.done) {
        // No more questions — submit
        await submitAll(currentAnswers);
        return;
      }

      setState({
        phase: 'question',
        question: data.question as Question,
        index: (data.index as number) ?? currentAnswers.length,
      });
    } catch (err) {
      setState({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Network error. Try again.',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Submit full quiz ────────────────────────────────────────────────
  const submitAll = useCallback(
    async (finalAnswers: Answer[]) => {
      setState({ phase: 'submitting' });
      try {
        const res = await fetch('/api/quiz/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: finalAnswers }),
        });
        const data = await res.json();
        if (!res.ok) {
          setState({ phase: 'error', message: data?.error ?? 'Submission failed' });
          return;
        }
        onComplete(data.analysis as Analysis, data.quizResultId as string);
      } catch (err) {
        setState({
          phase: 'error',
          message: err instanceof Error ? err.message : 'Submission failed',
        });
      }
    },
    [onComplete],
  );

  // ── Bootstrap: fetch the first question ─────────────────────────────
  useEffect(() => {
    fetchNext([]);
  }, [fetchNext]);

  // ── Animate card on each question change ────────────────────────────
  useEffect(() => {
    if (state.phase !== 'question' || !questionCardRef.current) return;
    gsap.fromTo(
      questionCardRef.current,
      { y: 16, opacity: 0, filter: 'blur(4px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.5, ease: 'power2.out' },
    );
  }, [state]);

  // ── Submit handler for the current question ─────────────────────────
  const canSubmit =
    state.phase === 'question' &&
    draftValue !== null &&
    (Array.isArray(draftValue) ? draftValue.length > 0 : String(draftValue).length > 0);

  function submitCurrentAnswer() {
    if (state.phase !== 'question' || !canSubmit || draftValue === null) return;
    const answer: Answer = {
      questionId: state.question.id,
      category: state.question.category,
      questionText: state.question.question,
      value: draftValue,
    };
    const next = [...answers, answer];
    setAnswers(next);
    fetchNext(next);
  }

  // ══════════════════════════════════════════════════════════════════
  // Render
  // ══════════════════════════════════════════════════════════════════
  if (state.phase === 'loading') {
    return (
      <RunnerShell personalized={personalized} progress={progressOf(answers.length)}>
        <div className="py-20 text-center">
          <Loader2 className="w-6 h-6 mx-auto text-amber animate-spin mb-4" />
          <p className="text-ink-100">
            {answers.length === 0
              ? 'Choosing your first question…'
              : 'Reading your answer, choosing the next best question…'}
          </p>
        </div>
      </RunnerShell>
    );
  }

  if (state.phase === 'submitting') {
    return (
      <RunnerShell personalized={personalized} progress={100}>
        <div className="py-20 text-center">
          <Loader2 className="w-6 h-6 mx-auto text-amber animate-spin mb-4" />
          <p className="font-display italic text-2xl text-ink">Matching you to careers…</p>
          <p className="text-ink-100 mt-2">Analysing your answers with your resume context.</p>
        </div>
      </RunnerShell>
    );
  }

  if (state.phase === 'error') {
    return (
      <RunnerShell personalized={personalized} progress={progressOf(answers.length)}>
        <div className="py-12 text-center">
          <p className="text-danger font-semibold mb-2">Something went wrong</p>
          <p className="text-ink-100 text-sm mb-6">{state.message}</p>
          <button className="btn-primary" onClick={() => fetchNext(answers)}>
            Try again
          </button>
        </div>
      </RunnerShell>
    );
  }

  // ── Question render ────────────────────────────────────────────────
  const q = state.question;

  return (
    <RunnerShell personalized={personalized} progress={progressOf(answers.length)}>
      <div ref={questionCardRef} className="py-4">
        <div className="flex items-center gap-2 mb-5 text-xs uppercase tracking-widest text-ink-100">
          <span className="label-tag">Q{state.index + 1}</span>
          <span>{q.category}</span>
          {q.referencesResume && (
            <span className="label-amber ml-auto">
              <Sparkles className="w-3 h-3" />
              From your resume
            </span>
          )}
        </div>

        <h2 className="font-display italic text-3xl md:text-4xl text-ink leading-[1.1] text-balance mb-8">
          {q.question}
        </h2>

        {q.type === 'scale' ? (
          <ScaleInput
            low={q.options[0] ?? 'Low'}
            high={q.options[1] ?? 'High'}
            value={typeof draftValue === 'number' ? draftValue : null}
            onChange={(v) => setDraftValue(v)}
          />
        ) : q.type === 'multi' ? (
          <MultiInput
            options={q.options}
            value={Array.isArray(draftValue) ? draftValue : []}
            onChange={(v) => setDraftValue(v)}
          />
        ) : (
          <SingleInput
            options={q.options}
            value={typeof draftValue === 'string' ? draftValue : null}
            onChange={(v) => setDraftValue(v)}
          />
        )}

        <div className="mt-10 flex items-center justify-between gap-4">
          <p className="text-xs text-ink-100">
            Question {state.index + 1} of ~10 · Your answer shapes the next question.
          </p>
          <button
            type="button"
            onClick={submitCurrentAnswer}
            disabled={!canSubmit}
            className="btn-amber text-sm disabled:opacity-40 disabled:pointer-events-none"
          >
            Next
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </RunnerShell>
  );
}

function progressOf(answeredCount: number): number {
  // Progress is capped at 95% until we submit — never show 100 while still asking
  return Math.min(Math.round((answeredCount / 10) * 100), 95);
}

// ============================================================
// Shell — progress bar + personalized badge, shared across phases
// ============================================================
function RunnerShell({
  personalized,
  progress,
  children,
}: {
  personalized: boolean;
  progress: number;
  children: React.ReactNode;
}) {
  return (
    <section className="relative min-h-[calc(100vh-64px)] bg-cream">
      <div className="max-w-2xl mx-auto px-6 py-10 md:py-16">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="label-amber">
            <Sparkles className="w-3.5 h-3.5" />
            {personalized ? 'Personalized for you' : 'Adaptive Quiz'}
          </div>
          <p className="text-xs text-ink-100 font-mono">
            {progress}%
          </p>
        </div>

        {/* Progress bar */}
        <div className="h-1 bg-cream-300 rounded-full overflow-hidden mb-10">
          <div
            className="h-full bg-amber transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {children}
      </div>
    </section>
  );
}

// ============================================================
// Input widgets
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
            className={`w-full text-left p-4 rounded-card border transition-all group
              ${active ? 'border-ink bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)]' : 'border-cream-300 bg-white/60 hover:bg-white'}
            `}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all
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
  value,
  onChange,
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const toggle = (opt: string) => {
    if (value.includes(opt)) onChange(value.filter((v) => v !== opt));
    else onChange([...value, opt].slice(0, 3));
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-100 mb-3">Pick up to 3.</p>
      {options.map((opt) => {
        const active = value.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => toggle(opt)}
            className={`w-full text-left p-4 rounded-card border transition-all
              ${active ? 'border-ink bg-white shadow-[0_4px_20px_rgba(0,0,0,0.05)]' : 'border-cream-300 bg-white/60 hover:bg-white'}
            `}
          >
            <div className="flex items-center gap-3">
              <span
                className={`w-5 h-5 rounded flex items-center justify-center transition-all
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
