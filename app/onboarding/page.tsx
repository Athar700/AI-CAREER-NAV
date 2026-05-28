// app/onboarding/page.tsx
//
// Stage machine:
//   'choose'        → OnboardingChoice (pick resume OR quiz)
//   'upload'        → ResumeUpload
//   'preview'       → ResumePreview (confirm the parsed resume)
//   'quiz'          → OnboardingQuiz (15 fixed questions)
//
// Both resume-confirm and quiz-submit set sensei_onboarding_complete=1
// and redirect to /dashboard with a toast.

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import ResumeUpload, { type UploadResult } from '@/components/features/ResumeUpload';
import ResumePreview from '@/components/features/ResumePreview';
import OnboardingChoice from '@/components/features/OnboardingChoice';
import OnboardingQuiz from '@/components/features/OnboardingQuiz';

type Stage = 'choose' | 'upload' | 'preview' | 'quiz';

export default function OnboardingPage() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [stage, setStage] = useState<Stage>('choose');
  const [result, setResult] = useState<UploadResult | null>(null);

  // ── Resume path callbacks ────────────────────────────────────────────
  function handleUploaded(r: UploadResult) {
    setResult(r);
    setStage('preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleRetry() {
    setResult(null);
    setStage('upload');
  }

  function handleConfirmed() {
    toast.success('Profile saved. Personalizing your experience…');
    router.refresh();
    router.push('/dashboard?onboarding=complete');
  }

  // Was "Skip — fill manually". Now it routes to the quiz instead, which is a
  // real path (manual profile editor comes later in the sprint).
  function handleResumeSkip() {
    setStage('quiz');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Quiz path callbacks ──────────────────────────────────────────────
  function handleQuizComplete() {
    toast.success('Profile built from your answers. Welcome in.');
    router.refresh();
    router.push('/dashboard?onboarding=quiz');
  }

  function handleQuizCancel() {
    setStage('choose');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-cream">
      {/* Topbar */}
      <header className="border-b border-cream-300 bg-cream/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-ink flex items-center justify-center">
              <span className="text-amber font-black text-sm">S</span>
            </div>
            <span className="font-display text-xl italic">Sensei.AI</span>
          </Link>

          <div className="flex items-center gap-4">
            <StageIndicator stage={stage} />
            {user && (
              <button
                onClick={signOut}
                className="text-sm text-ink-100 hover:text-ink transition-colors"
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </header>

      {stage === 'choose' && (
        <OnboardingChoice
          onChooseResume={() => {
            setStage('upload');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onChooseQuiz={() => {
            setStage('quiz');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {stage === 'upload' && (
        <ResumeUpload
          onUploaded={handleUploaded}
          eyebrow="Path A · Know Yourself"
        />
      )}

      {stage === 'preview' && result && (
        <ResumePreview
          result={result}
          onConfirmed={handleConfirmed}
          onRetry={handleRetry}
          onSkip={handleResumeSkip}
        />
      )}

      {stage === 'quiz' && (
        <OnboardingQuiz onComplete={handleQuizComplete} onCancel={handleQuizCancel} />
      )}
    </div>
  );
}

// Compact stage indicator for the topbar
function StageIndicator({ stage }: { stage: Stage }) {
  if (stage === 'choose') {
    return <span className="hidden md:inline text-xs text-ink-100">Step 1 · Choose a path</span>;
  }
  if (stage === 'upload' || stage === 'preview') {
    return (
      <div className="hidden md:flex items-center gap-2 text-xs text-ink-100">
        <Dot active={stage === 'upload'} done={stage === 'preview'} />
        <span className={stage === 'upload' ? 'text-ink font-semibold' : 'text-ink'}>Upload</span>
        <div className="w-6 h-px bg-cream-300" />
        <Dot active={stage === 'preview'} done={false} />
        <span className={stage === 'preview' ? 'text-ink font-semibold' : 'text-ink-100'}>
          Confirm
        </span>
      </div>
    );
  }
  // quiz
  return (
    <span className="hidden md:inline text-xs text-ink-100">Step 2 · Quick questions</span>
  );
}

function Dot({ active, done }: { active: boolean; done: boolean }) {
  return (
    <span
      className={`w-1.5 h-1.5 rounded-full ${
        active ? 'bg-amber' : done ? 'bg-ink' : 'bg-cream-300'
      }`}
    />
  );
}
