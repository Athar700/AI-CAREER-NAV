// app/page.tsx
// Landing page. GSAP-driven hero, marquee, feature section, closing CTA.
// Stays public; logged-in users are redirected to /dashboard by middleware
// only when they hit a protected route.

'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import gsap from 'gsap';

const LOOP_STEPS = [
  { num: '01', label: 'Know Yourself' },
  { num: '02', label: 'Discover Your Fit' },
  { num: '03', label: 'See Your Gaps' },
  { num: '04', label: 'Build Your Bridge' },
  { num: '05', label: 'Land Your Role' },
  { num: '06', label: 'Stay on Track' },
];

const MARQUEE_ITEMS = [
  'Resume parsing',
  'Adaptive quiz',
  'Skill-gap analysis',
  'AI roadmaps',
  'Job matching',
  'Resume generation',
  'Career chat',
  'Interview prep',
  'College discovery',
];

export default function LandingPage() {
  const heroRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Hero headline word-by-word reveal
    if (headlineRef.current) {
      const words = headlineRef.current.querySelectorAll('.word');
      gsap.fromTo(
        words,
        { y: 100, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.9, stagger: 0.07, ease: 'power4.out', delay: 0.1 },
      );
    }

    // Magnetic CTA effect
    if (ctaRef.current) {
      const magnetic = ctaRef.current.querySelectorAll('[data-magnetic]');
      magnetic.forEach((el) => {
        const element = el as HTMLElement;
        const move = (e: MouseEvent) => {
          const rect = element.getBoundingClientRect();
          const x = e.clientX - rect.left - rect.width / 2;
          const y = e.clientY - rect.top - rect.height / 2;
          gsap.to(element, { x: x * 0.25, y: y * 0.25, duration: 0.4, ease: 'power2.out' });
        };
        const reset = () => gsap.to(element, { x: 0, y: 0, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
        element.addEventListener('mousemove', move);
        element.addEventListener('mouseleave', reset);
      });
    }
  }, []);

  return (
    <div className="min-h-screen bg-cream overflow-x-hidden">
      {/* Nav */}
      <header className="sticky top-0 z-50 bg-cream/85 backdrop-blur-md border-b border-cream-300">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-ink flex items-center justify-center">
              <span className="text-amber font-black text-sm">S</span>
            </div>
            <span className="font-display text-xl italic tracking-tight">Sensei.AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm">
            <a href="#how-it-works" className="text-ink-100 hover:text-ink transition-colors">How it works</a>
            <a href="#features" className="text-ink-100 hover:text-ink transition-colors">Features</a>
            <Link href="/auth/signin" className="text-ink-100 hover:text-ink transition-colors">Sign in</Link>
          </nav>

          <Link href="/auth/signup" className="btn-amber text-sm px-5 py-2.5">
            Get started →
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section ref={heroRef} className="relative py-20 md:py-32 px-6">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            className="label-amber mb-8"
          >
            <span className="w-2 h-2 rounded-full bg-amber animate-pulse" />
            AI Career Companion · SIH Hackathon Build
          </motion.div>

          <h1
            ref={headlineRef}
            className="font-display text-display-xl italic text-ink leading-[0.9] tracking-tight text-balance mb-8 md:mb-10"
          >
            <span className="word inline-block mr-3 md:mr-5">From</span>
            <span className="word inline-block mr-3 md:mr-5 text-amber underline-amber">
              <span className="relative z-10">confusion</span>
            </span>
            <br />
            <span className="word inline-block mr-3 md:mr-5">to</span>
            <span className="word inline-block text-amber underline-amber">
              <span className="relative z-10">placement.</span>
            </span>
          </h1>

          <motion.p
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-xl md:text-2xl text-ink-100 max-w-3xl leading-relaxed mb-12"
          >
            Sensei.AI is the career mentor every student deserves but few can afford — an AI that
            doesn&apos;t just advise, but <em className="font-display italic text-ink">acts.</em>
          </motion.p>

          <motion.div
            ref={ctaRef}
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center gap-4"
          >
            <Link href="/auth/signup" data-magnetic className="btn-amber px-8 py-4 text-base">
              Start your plan
              <span>→</span>
            </Link>
            <a href="#how-it-works" className="btn-ghost px-8 py-4 text-base">
              See how it works
            </a>
          </motion.div>

          {/* Stat line */}
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            className="flex flex-wrap gap-8 md:gap-16 mt-20 pt-10 border-t border-cream-300"
          >
            {[
              { num: '9', label: 'Interconnected features' },
              { num: '90.87%', label: 'Resume parsing accuracy (F1)' },
              { num: '< 5 min', label: 'From upload to full career plan' },
            ].map((stat) => (
              <div key={stat.label}>
                <div className="font-display text-4xl md:text-5xl italic text-ink leading-none">
                  {stat.num}
                </div>
                <div className="text-xs uppercase tracking-widest text-ink-100 mt-2">{stat.label}</div>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Ambient amber orb */}
        <div className="absolute -top-32 -right-32 w-[500px] h-[500px] bg-amber/15 blur-[150px] rounded-full pointer-events-none" />
      </section>

      {/* Marquee */}
      <section className="border-y border-cream-300 py-6 bg-ink text-cream overflow-hidden">
        <div className="flex animate-marquee whitespace-nowrap">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, i) => (
            <span key={i} className="inline-flex items-center gap-4 mx-6 font-display text-2xl italic">
              {item}
              <span className="text-amber">✦</span>
            </span>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="py-24 md:py-32 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
            <div>
              <div className="label-tag mb-4">The Career Loop</div>
              <h2 className="font-display text-display-md italic text-ink leading-[1.05] text-balance">
                Six steps. <br />
                <span className="text-amber">Fully connected.</span>
              </h2>
            </div>
            <p className="text-ink-100 text-lg max-w-md leading-relaxed">
              Every step feeds the next. No re-entering your data. Ever. That&apos;s what makes this different.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-px bg-cream-300 border border-cream-300 rounded-card overflow-hidden">
            {LOOP_STEPS.map((step, i) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-50px' }}
                transition={{ duration: 0.5, delay: i * 0.05 }}
                className="bg-cream hover:bg-white transition-colors p-8 md:p-12 min-h-[220px] flex flex-col justify-between"
              >
                <span className="font-mono text-sm text-amber font-bold tracking-widest">{step.num}</span>
                <h3 className="font-display text-3xl md:text-4xl italic text-ink mt-8">{step.label}</h3>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Features strip */}
      <section id="features" className="py-24 md:py-32 px-6 bg-ink text-cream">
        <div className="max-w-7xl mx-auto">
          <div className="label-amber mb-8 bg-amber/10 text-amber">Under the hood</div>
          <h2 className="font-display text-display-md italic leading-[1.05] text-balance mb-16 max-w-4xl">
            Real AI. <br />
            <span className="text-amber">Not a thin wrapper.</span>
          </h2>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                title: 'Fine-tuned parsing',
                desc: 'BERT NER model with 90.87% F1 on resumes. Fine-tuned on Indian resume formats and regional institutions.',
              },
              {
                title: 'Semantic matching',
                desc: 'Sentence transformers understand that "built scalable APIs" means backend engineer — not just keywords.',
              },
              {
                title: 'Gap-aware generation',
                desc: 'Resume generator refuses to list skills you don\'t actually have. Honest by design.',
              },
            ].map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="border-t border-cream/20 pt-8"
              >
                <h3 className="font-display text-2xl italic mb-3 text-cream">{f.title}</h3>
                <p className="text-cream/60 leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="py-32 md:py-48 px-6 relative overflow-hidden">
        <div className="max-w-7xl mx-auto text-center relative z-10">
          <motion.h2
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-display text-display-xl italic text-ink leading-[0.9] text-balance mb-12"
          >
            Your career plan, <br />
            <span className="text-amber underline-amber"><span className="relative z-10">written tonight.</span></span>
          </motion.h2>

          <Link href="/auth/signup" data-magnetic className="btn-amber px-10 py-5 text-lg">
            Start now — it&apos;s free →
          </Link>
        </div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-amber/10 blur-[200px] rounded-full pointer-events-none" />
      </section>

      {/* Footer */}
      <footer className="border-t border-cream-300 py-12 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-ink flex items-center justify-center">
              <span className="text-amber font-black text-xs">S</span>
            </div>
            <span className="font-display text-lg italic">Sensei.AI</span>
          </div>
          <p className="text-xs text-ink-100 font-mono uppercase tracking-widest">
            SIH Hackathon Build · v0.1
          </p>
        </div>
      </footer>
    </div>
  );
}
