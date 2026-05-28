// app/dashboard/page.tsx
// Workspace dashboard — purple hero banner + white AI tool cards + activity table.
// Colour reference: AI Career Coach Agent UI (light sidebar, violet gradient hero, dark CTAs).

'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import toast from 'react-hot-toast';
import {
  Sparkles, Map, FileText, Briefcase, MessageCircle, GraduationCap,
  ArrowRight, Loader2, Upload, TrendingUp, RefreshCw,
} from 'lucide-react';
import AppShell from '@/components/layout/AppShell';
import ReadinessGauge from '@/components/features/ReadinessGauge';
import SkillGapPanel from '@/components/features/SkillGapPanel';
import InsightsCard from '@/components/features/InsightsCard';
import PlacementScoreCard from '@/components/features/PlacementScoreCard';

// ── Toasts ────────────────────────────────────────────────────────────────────

function DashboardToasts() {
  const params = useSearchParams();
  useEffect(() => {
    const flag = params.get('onboarding');
    if (flag === 'complete') toast.success('Profile confirmed. Sensei is personalising for you.');
    if (flag === 'quiz')    toast.success('Profile built from your answers. Welcome in.');
    if (flag === 'manual')  toast('Switched to manual entry.', { icon: '✏️' });
  }, [params]);
  return null;
}

// ── Types ─────────────────────────────────────────────────────────────────────

type GapPayload = {
  ok: true;
  target: string;
  readinessScore: number;
  breakdown: { skillMatch: number; breadth: number; experience: number; profileQuality: number };
  matched: string[];
  missing: string[];
  weights: Record<string, number>;
  explanation: string;
  requirementsSummary: string;
  source: 'resume' | 'quiz' | 'none';
  meta: { hasResume: boolean; userSkillCount: number; hasCareerMatch: boolean };
};

// ── AI tool cards ─────────────────────────────────────────────────────────────

const AI_TOOLS = [
  {
    icon: Sparkles,
    label: 'Career Quiz',
    desc: 'Adaptive quiz personalised to your resume. Discover your best-fit career.',
    href: '/quiz',
    cta: 'Ask Now',
  },
  {
    icon: FileText,
    label: 'AI Resume Analyzer',
    desc: 'AI-tailored resume built on your verified skills — zero hallucination.',
    href: '/resume-generator',
    cta: 'Analyze Now',
  },
  {
    icon: Map,
    label: 'Career Roadmap Generator',
    desc: 'Tailored step-by-step learning path to your target role.',
    href: '/roadmap',
    cta: 'Generate Now',
  },
  {
    icon: MessageCircle,
    label: 'AI Career Chat',
    desc: 'Ask Sensei anything about your career plan, gaps, or next steps.',
    href: '/chat',
    cta: 'Chat Now',
  },
  {
    icon: Briefcase,
    label: 'Job Finder',
    desc: 'Roles matched to your skills, readiness score, and career target.',
    href: '/jobs',
    cta: 'Find Jobs',
  },
  {
    icon: GraduationCap,
    label: 'College Discovery',
    desc: 'Programs and institutions aligned with your career trajectory.',
    href: '/colleges',
    cta: 'Explore',
  },
] as const;

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user } = useAuth();
  const displayName =
    user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'there';

  const [gap, setGap] = useState<GapPayload | null>(null);
  const [gapError, setGapError] = useState<string | null>(null);
  const [loadingGap, setLoadingGap] = useState(true);

  const loadGap = useCallback(async () => {
    setLoadingGap(true);
    setGapError(null);
    try {
      const res = await fetch('/api/skill-gap');
      const data = await res.json();
      if (!res.ok) setGapError(data?.error ?? 'Could not load gap analysis.');
      else setGap(data as GapPayload);
    } catch (err) {
      setGapError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoadingGap(false);
    }
  }, []);

  useEffect(() => { loadGap(); }, [loadGap]);

  const hasProfile = gap?.source !== 'none';

  return (
    <AppShell>
      <Suspense fallback={null}><DashboardToasts /></Suspense>

      <div className="min-h-full bg-[#F4F4F5]">
        <div className="max-w-5xl mx-auto px-5 py-6 space-y-5">

          {/* ── Hero Banner ─────────────────────────────────────── */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#5B21B6] via-[#6D28D9] to-[#7C3AED] p-6 md:p-8 shadow-lg shadow-violet-200">
            {/* subtle pattern overlay */}
            <div
              className="absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)',
                backgroundSize: '60px 60px',
              }}
            />
            <div className="absolute -top-10 -right-10 w-64 h-64 rounded-full bg-white/10 blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div>
                <p className="text-violet-200 text-xs font-semibold uppercase tracking-widest mb-2">
                  AI Career Companion
                </p>
                <h2 className="text-white font-bold text-xl md:text-2xl leading-tight mb-1.5">
                  Sensei.AI Career Coach Agent
                </h2>
                <p className="text-violet-100 text-sm leading-relaxed max-w-md">
                  Smarter career decisions start here — tailored advice, real-time market
                  insights, and a roadmap built just for you with the power of AI.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                {!hasProfile && !loadingGap ? (
                  <Link
                    href="/onboarding"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-violet-700 text-sm font-semibold hover:bg-violet-50 transition-all shadow"
                  >
                    <Upload className="w-4 h-4" />
                    Build Profile
                  </Link>
                ) : (
                  <Link
                    href="/roadmap"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-violet-700 text-sm font-semibold hover:bg-violet-50 transition-all shadow"
                  >
                    Let&apos;s Get Started
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  href="/chat"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/15 border border-white/25 text-white text-sm font-medium hover:bg-white/20 transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  Ask Sensei
                </Link>
              </div>
            </div>
          </div>

          {/* ── Available AI Tools ───────────────────────────────── */}
          <section className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-base font-bold text-zinc-900">Available AI Tools</h2>
              <p className="text-sm text-zinc-500">Start building and shape your career with these exclusive AI tools</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {AI_TOOLS.map((tool) => {
                const Icon = tool.icon;
                return (
                  <div
                    key={tool.href}
                    className="flex flex-col justify-between p-4 rounded-xl border border-zinc-200 hover:border-zinc-300 hover:shadow-sm transition-all bg-white"
                  >
                    <div>
                      <div className="w-9 h-9 rounded-lg bg-zinc-100 flex items-center justify-center mb-3">
                        <Icon className="w-4.5 h-4.5 text-zinc-700" />
                      </div>
                      <h3 className="font-semibold text-zinc-900 text-sm mb-1">{tool.label}</h3>
                      <p className="text-xs text-zinc-500 leading-relaxed mb-3">{tool.desc}</p>
                    </div>
                    <Link
                      href={tool.href}
                      className="inline-flex items-center justify-center w-full py-2 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-black transition-all"
                    >
                      {tool.cta}
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── Career Readiness ─────────────────────────────────── */}
          <section className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-zinc-900">Career Readiness Score</h2>
                <p className="text-sm text-zinc-500">Your skill match against current market requirements</p>
              </div>
              <button
                onClick={loadGap}
                className="w-8 h-8 rounded-lg border border-zinc-200 flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:border-zinc-300 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingGap ? (
              <div className="flex items-center gap-3 py-6">
                <Loader2 className="w-4 h-4 text-violet-600 animate-spin" />
                <p className="text-zinc-500 text-sm">Analysing your skill gap against the market…</p>
              </div>
            ) : gapError ? (
              <div className="py-4">
                <p className="text-red-600 text-sm mb-2">{gapError}</p>
                <button onClick={loadGap} className="text-sm text-violet-600 hover:underline font-medium">Try again</button>
              </div>
            ) : gap && hasProfile ? (
              <ReadinessBlock gap={gap} />
            ) : (
              <EmptyReadiness />
            )}
          </section>

          {/* ── Market Intelligence ──────────────────────────────── */}
          <section>
            <div className="mb-3">
              <h2 className="text-base font-bold text-zinc-900">Market Intelligence</h2>
              <p className="text-sm text-zinc-500">Placement predictions and industry trends for your domain</p>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <PlacementScoreCard />
              <InsightsCard />
            </div>
          </section>

          {/* ── Previous History ─────────────────────────────────── */}
          <RecentActivity />

        </div>
      </div>
    </AppShell>
  );
}

// ── Readiness block ───────────────────────────────────────────────────────────

function ReadinessBlock({ gap }: { gap: GapPayload }) {
  return (
    <div className="grid md:grid-cols-[auto,1fr] gap-6 md:gap-8 items-start">
      <div className="flex flex-col items-center md:items-start">
        <ReadinessGauge
          score={gap.readinessScore}
          label={`for ${gap.target}`}
          hint={gap.source === 'resume' ? 'Based on your resume' : gap.source === 'quiz' ? 'Based on quiz profile' : undefined}
        />
        <details className="mt-3 text-xs text-zinc-500 max-w-[200px]">
          <summary className="cursor-pointer select-none hover:text-zinc-700 font-medium">Score breakdown</summary>
          <dl className="mt-2 space-y-1.5">
            {[
              { label: 'Skill match',     value: gap.breakdown.skillMatch,     max: 60 },
              { label: 'Skill breadth',   value: gap.breakdown.breadth,        max: 20 },
              { label: 'Experience',      value: gap.breakdown.experience,     max: 15 },
              { label: 'Profile quality', value: gap.breakdown.profileQuality, max: 5  },
            ].map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-3">
                <dt className="text-zinc-400">{r.label}</dt>
                <dd className="font-mono text-zinc-700 text-xs">{r.value}<span className="text-zinc-400">/{r.max}</span></dd>
              </div>
            ))}
          </dl>
        </details>
      </div>

      <div className="border-l-0 md:border-l border-zinc-200 md:pl-8">
        <SkillGapPanel
          target={gap.target}
          matched={gap.matched}
          missing={gap.missing}
          weights={gap.weights}
          explanation={gap.explanation}
          requirementsSummary={gap.requirementsSummary}
          compact
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/roadmap" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-black transition-all">
            Close the gaps — generate roadmap
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href="/chat" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-200 text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-all">
            Ask Sensei
          </Link>
        </div>
      </div>
    </div>
  );
}

function EmptyReadiness() {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
      <div>
        <div className="flex items-baseline gap-2 mb-2">
          <span className="font-bold text-5xl text-zinc-300 leading-none">—</span>
          <span className="text-zinc-400 text-xl font-medium">/ 100</span>
        </div>
        <p className="text-sm text-zinc-500 max-w-sm">
          Build your profile first and your readiness score will appear here. Upload a resume or take the adaptive quiz.
        </p>
      </div>
      <Link href="/onboarding" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-black transition-all flex-shrink-0">
        Build Profile <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

// ── Recent activity ───────────────────────────────────────────────────────────

type HistoryEvent = {
  id: string;
  kind: string;
  title: string;
  subtitle?: string;
  createdAt: string;
};

const KIND_META: Record<string, { label: string; dot: string }> = {
  resume_upload:       { label: 'Resume Upload',  dot: 'bg-amber-400' },
  resume_generated:    { label: 'AI Resume',      dot: 'bg-violet-500' },
  quiz_completed:      { label: 'Quiz',           dot: 'bg-sky-500' },
  roadmap_created:     { label: 'Roadmap',        dot: 'bg-emerald-500' },
  milestone_completed: { label: 'Milestone',      dot: 'bg-orange-400' },
  chat_session:        { label: 'Chat Session',   dot: 'bg-rose-400' },
};

function RecentActivity() {
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/history')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.events) setEvents(d.events.slice(0, 6)); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="bg-white rounded-2xl border border-zinc-200 shadow-sm pb-2">
      <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-zinc-100">
        <div>
          <h2 className="text-base font-bold text-zinc-900">Previous History</h2>
          <p className="text-sm text-zinc-500">What you previously worked on, you can find here</p>
        </div>
        <Link href="/history" className="text-xs font-semibold text-violet-600 hover:text-violet-700 hover:underline">
          View all
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center gap-3 px-5 py-5">
          <Loader2 className="w-4 h-4 text-violet-500 animate-spin" />
          <p className="text-sm text-zinc-500">Loading…</p>
        </div>
      ) : events.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <TrendingUp className="w-7 h-7 text-zinc-200 mx-auto mb-2" />
          <p className="text-sm text-zinc-400">No activity yet — start with the Career Quiz or upload your resume.</p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-100">
          {events.map((ev) => {
            const meta = KIND_META[ev.kind] ?? { label: ev.kind, dot: 'bg-zinc-300' };
            const when = new Date(ev.createdAt);
            const isToday = new Date().toDateString() === when.toDateString();
            const timeStr = isToday
              ? when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
              : when.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) +
                ' ' +
                when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

            return (
              <div key={ev.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-zinc-50 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${meta.dot}`} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-800 truncate">{ev.title}</p>
                    {ev.subtitle && (
                      <p className="text-xs text-zinc-400 truncate">{ev.subtitle}</p>
                    )}
                  </div>
                </div>
                <p className="text-xs text-zinc-400 flex-shrink-0 ml-4">{timeStr}</p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
