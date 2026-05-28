// app/welcome/page.tsx
// Intermediate welcome page per user's signup flow preference:
// signup -> /welcome (intro) -> /onboarding (resume upload)

'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import gsap from 'gsap';

const LOOP_STEPS = [
  { num: '01', title: 'Know Yourself', desc: 'Upload your resume. The AI extracts every skill, project, and experience – no typing.' },
  { num: '02', title: 'Discover Your Fit', desc: 'Take a quick adaptive quiz. Questions change based on what\'s in your resume.' },
  { num: '03', title: 'See Your Gaps', desc: 'A live readiness score shows exactly which skills stand between you and your dream role.' },
  { num: '04', title: 'Build Your Bridge', desc: 'A tailored roadmap with specific courses, timelines, and milestones. Not generic advice.' },
  { num: '05', title: 'Land Your Role', desc: 'AI-scored jobs that actually match your profile. V2 auto-applies on your behalf.' },
  { num: '06', title: 'Stay on Track', desc: 'Sensei Bot is your mentor. It knows everything about you. Ask anything.' },
];

export default function WelcomePage() {
  const router = useRouter();
  const headlineRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // GSAP text reveal on the headline
    if (!headlineRef.current) return;
    const words = headlineRef.current.querySelectorAll('.word');
    gsap.fromTo(
      words,
      { y: 60, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.8, stagger: 0.08, ease: 'power3.out' },
    );
  }, []);

  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-5xl mx-auto px-6 py-16 md:py-24">
        {/* Headline */}
        <div className="mb-16 md:mb-24">
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4 }}
            className="label-amber mb-6"
          >
            Welcome to Sensei.AI
          </motion.div>

          <h1
            ref={headlineRef}
            className="font-display text-display-lg italic text-ink leading-[0.95] text-balance mb-6"
          >
            <span className="word inline-block">Here&apos;s</span>{' '}
            <span className="word inline-block">how</span>{' '}
            <span className="word inline-block">it</span>{' '}
            <span className="word inline-block text-amber">works.</span>
          </h1>

          <motion.p
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="text-xl text-ink-100 max-w-2xl leading-relaxed"
          >
            Sensei.AI turns career confusion into a clear, executable plan – in six steps. Every step feeds
            the next. No re-typing. No forms to fill.
          </motion.p>
        </div>

        {/* The Career Loop */}
        <div className="mb-16 md:mb-20">
          <div className="label-tag mb-8">The Career Loop</div>
          <div className="grid md:grid-cols-2 gap-px bg-cream-300 border border-cream-300 rounded-card overflow-hidden">
            {LOOP_STEPS.map((step, i) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 1, y: 0 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 * i, ease: [0.16, 1, 0.3, 1] }}
                className="group bg-cream hover:bg-white transition-colors p-8 md:p-10"
              >
                <div className="flex items-start gap-5">
                  <span className="font-mono text-sm text-amber font-bold tracking-widest">{step.num}</span>
                  <div className="space-y-2 flex-1">
                    <h3 className="font-display text-2xl italic text-ink">{step.title}</h3>
                    <p className="text-ink-100 text-sm leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* CTA */}
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 1.2 }}
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 pt-8 border-t border-cream-300"
        >
          <div>
            <h2 className="font-display text-3xl italic text-ink mb-1">Ready?</h2>
            <p className="text-ink-100 text-sm">It all starts with your resume.</p>
          </div>

          <button
            onClick={() => router.push('/onboarding')}
            className="btn-amber px-8 py-4 text-base group"
          >
            Upload resume
            <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
          </button>
        </motion.div>
      </div>
    </div>
  );
}

