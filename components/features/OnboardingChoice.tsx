// components/features/OnboardingChoice.tsx
//
// Two-card picker at the top of /onboarding. Pick path A (resume upload)
// or path B (15-question onboarding quiz). Parent flips the stage.

'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ArrowRight, FileText, Sparkles, HelpCircle } from 'lucide-react';

type Props = {
  onChooseResume: () => void;
  onChooseQuiz: () => void;
};

export default function OnboardingChoice({ onChooseResume, onChooseQuiz }: Props) {
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!heroRef.current) return;
    const els = heroRef.current.querySelectorAll<HTMLElement>('[data-enter]');
    gsap.fromTo(
      els,
      { y: 20, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.7, ease: 'expo.out', stagger: 0.08 },
    );
  }, []);

  return (
    <section ref={heroRef} className="relative min-h-[calc(100vh-64px)] bg-cream overflow-hidden">
      <div
        className="absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-amber/20 blur-[120px] pointer-events-none"
        aria-hidden
      />

      <div className="relative max-w-5xl mx-auto px-6 py-16 md:py-20">
        <div data-enter className="label-amber mb-6">
          <Sparkles className="w-3.5 h-3.5" />
          Pick your path
        </div>

        <h1
          data-enter
          className="font-display text-display-lg italic text-ink leading-[0.98] text-balance max-w-3xl"
        >
          Let&apos;s build your profile.
        </h1>

        <p
          data-enter
          className="text-ink-100 text-lg md:text-xl leading-relaxed mt-5 max-w-2xl"
        >
          Sensei personalizes every feature from this one moment. Choose the path that fits where
          you are.
        </p>

        {/* Two-card picker */}
        <div className="mt-12 grid md:grid-cols-2 gap-4">
          {/* Card A — Resume */}
          <button
            data-enter
            type="button"
            onClick={onChooseResume}
            className="group text-left bg-white border border-cream-300 rounded-card p-7 md:p-8 transition-all hover:-translate-y-1 hover:shadow-[0_12px_40px_rgba(0,0,0,0.06)] hover:border-ink"
          >
            <div className="flex items-start justify-between mb-6">
              <div className="w-12 h-12 rounded-xl bg-amber/10 flex items-center justify-center">
                <FileText className="w-6 h-6 text-amber" />
              </div>
              <span className="text-xs uppercase tracking-widest text-amber font-semibold">
                Recommended
              </span>
            </div>

            <h2 className="font-display italic text-3xl text-ink leading-[1.05] mb-2">
              I have a resume
            </h2>
            <p className="text-ink-100 text-sm leading-relaxed mb-6">
              Upload your PDF or DOCX. The AI extracts every skill, project, and role in ~10
              seconds. Most accurate path — unlocks the personalized adaptive quiz afterward.
            </p>

            <ul className="text-sm text-ink-100 space-y-1.5 mb-8">
              <li>• PDF or DOCX, up to 5MB</li>
              <li>• AI extraction with review + confirm</li>
              <li>• Unlocks the &quot;knows you&quot; adaptive quiz</li>
            </ul>

            <span className="inline-flex items-center gap-1.5 text-amber font-semibold text-sm group-hover:gap-2 transition-all">
              Upload resume <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          {/* Card B — Quiz */}
          <button
            data-enter
            type="button"
            onClick={onChooseQuiz}
            className="group text-left bg-white border border-cream-300 rounded-card p-7 md:p-8 transition-all hover:-translate-y-1 hover:shadow-[0_12px_40px_rgba(0,0,0,0.06)] hover:border-ink"
          >
            <div className="flex items-start justify-between mb-6">
              <div className="w-12 h-12 rounded-xl bg-cream-200 flex items-center justify-center">
                <HelpCircle className="w-6 h-6 text-ink" />
              </div>
              <span className="text-xs uppercase tracking-widest text-ink-100 font-semibold">
                No resume? No problem
              </span>
            </div>

            <h2 className="font-display italic text-3xl text-ink leading-[1.05] mb-2">
              I don&apos;t have one yet
            </h2>
            <p className="text-ink-100 text-sm leading-relaxed mb-6">
              Answer 15 quick questions — interests, values, how you work. The AI turns your
              answers into a starter profile so the rest of the platform works for you today.
            </p>

            <ul className="text-sm text-ink-100 space-y-1.5 mb-8">
              <li>• 15 questions · ~3 minutes</li>
              <li>• Same downstream features (roadmap, chat, gap)</li>
              <li>• Upload a resume later to upgrade to full personalization</li>
            </ul>

            <span className="inline-flex items-center gap-1.5 text-ink font-semibold text-sm group-hover:gap-2 transition-all">
              Start quiz <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>

        {/* Tiny help note */}
        <p data-enter className="mt-8 text-xs text-ink-100 max-w-2xl">
          <strong className="text-ink font-semibold">What&apos;s the difference?</strong> Resume
          gives the AI ground truth — it knows you shipped React, led a team, finished a degree.
          The quiz gives it well-structured signals about who you are. Both open every door on
          the platform; the resume path just gives the adaptive quiz extra ammo later.
        </p>
      </div>
    </section>
  );
}
