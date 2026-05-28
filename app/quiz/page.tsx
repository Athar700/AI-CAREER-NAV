// app/quiz/page.tsx
//
// Adaptive Career Quiz host. Three stages:
//   intro  -> shows resume-aware hero + "Start quiz" CTA
//   run    -> one question at a time (fetch next → answer → repeat)
//   result -> career match + XAI reasoning
//
// The QuizRunner component owns the question/answer loop; this page wires
// stage transitions and the shell chrome.

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import QuizRunner from '@/components/features/QuizRunner';
import QuizResultView from '@/components/features/QuizResult';
import type { Analysis } from '@/lib/quiz-engine';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';
import AppShell from '@/components/layout/AppShell';

type Stage = 'intro' | 'run' | 'result';

type QuizMeta = {
  hasResume: boolean;
  resumeSkills: string[];
  loaded: boolean;
};

export default function QuizPage() {
  const { user } = useAuth();
  const [stage, setStage] = useState<Stage>('intro');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [meta, setMeta] = useState<QuizMeta>({
    hasResume: false,
    resumeSkills: [],
    loaded: false,
  });

  // Fetch "do I have a resume?" – drives the personalized badge + hero copy
  useEffect(() => {
    async function loadMeta() {
      try {
        const res = await fetch('/api/quiz/next', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: [] }),
        });
        if (!res.ok) {
          setMeta((m) => ({ ...m, loaded: true }));
          return;
        }
        const data = await res.json();
        setMeta({
          hasResume: Boolean(data.personalized),
          resumeSkills: [],
          loaded: true,
        });
      } catch {
        setMeta((m) => ({ ...m, loaded: true }));
      }
    }
    loadMeta();
  }, []);

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      {stage === 'intro' && (
        <IntroHero
          personalized={meta.hasResume}
          onStart={() => setStage('run')}
        />
      )}

      {stage === 'run' && (
        <QuizRunner
          personalized={meta.hasResume}
          onComplete={(a) => {
            setAnalysis(a);
            setStage('result');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {stage === 'result' && analysis && (
        <QuizResultView
          analysis={analysis}
          onRetake={() => {
            setAnalysis(null);
            setStage('run');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
      </div>
    </AppShell>
  );
}

function IntroHero({ personalized, onStart }: { personalized: boolean; onStart: () => void }) {
  return (
    <section className="relative min-h-full bg-[#F4F4F5] overflow-hidden">
      <div
        className="absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-amber/20 blur-[120px] pointer-events-none"
        aria-hidden
      />
      <div className="relative max-w-3xl mx-auto px-6 py-16 md:py-24">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-8 animate-fade-up"
        >
          <div className="label-amber">
            <Sparkles className="w-3.5 h-3.5" />
            {personalized ? 'Personalized for you' : 'Step 2 – Discover Your Fit'}
          </div>

          <h1 className="font-display text-display-lg italic text-ink leading-[0.98] text-balance">
            {personalized ? (
              <>
                A quiz that <span className="underline-amber">knows you.</span>
              </>
            ) : (
              <>
                Find your <span className="underline-amber">career fit.</span>
              </>
            )}
          </h1>

          <p className="text-ink-100 text-lg md:text-xl leading-relaxed max-w-2xl">
            {personalized
              ? 'Questions are picked live by the AI based on your resume. Each answer shapes the next question. Expect about 10 questions – 3 minutes tops.'
              : 'An adaptive quiz – questions change based on how you answer. Takes about 3 minutes and produces a career match with a transparent explanation.'}
          </p>

          <div className="flex items-center gap-3">
            <button onClick={onStart} className="btn-amber">
              Start quiz
              <ArrowRight className="w-4 h-4" />
            </button>
            {!personalized && (
              <Link href="/onboarding" className="btn-ghost text-sm">
                Upload resume first for better results →
              </Link>
            )}
          </div>

          <ul className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-ink-100">
            <li>âœ“ Adaptive – each question picked by AI</li>
            <li>âœ“ ~10 questions Â· 3 minutes</li>
            <li>âœ“ Explainable match (not a black box)</li>
          </ul>
        </motion.div>
      </div>
    </section>
  );
}

