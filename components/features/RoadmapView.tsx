// components/features/RoadmapView.tsx
//
// Interactive tree roadmap — pure HTML/CSS/SVG, no external library.
// ReactFlow was replaced because it intercepts pointer events and blocks
// button clicks inside custom nodes.
//
// Layout: Left info panel | Right scrollable tree canvas
// Tree:   Goal (root) → Phase columns → Milestone cards

'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight, BookOpen, CheckCircle2, ChevronDown, ChevronUp,
  Circle, Clock, Loader2, RotateCcw, Sparkles, Target,
  Trophy, Wand2, Zap,
} from 'lucide-react';
import type { Roadmap, Milestone } from '@/lib/roadmap-generator';
import { computeProgress } from '@/lib/roadmap-generator';

type Props = {
  roadmap: Roadmap;
  roadmapId: string;
  onRegenerate: () => void;
};

// ── Phase colour palette ───────────────────────────────────────────────────────
const COLORS = [
  { bg: '#EDE9FE', border: '#7C3AED', text: '#5B21B6', line: '#A78BFA', dot: '#7C3AED' },
  { bg: '#FEF3C7', border: '#D97706', text: '#92400E', line: '#FCD34D', dot: '#F59E0B' },
  { bg: '#D1FAE5', border: '#059669', text: '#065F46', line: '#6EE7B7', dot: '#10B981' },
  { bg: '#DBEAFE', border: '#2563EB', text: '#1E40AF', line: '#93C5FD', dot: '#3B82F6' },
  { bg: '#FFE4E6', border: '#E11D48', text: '#9F1239', line: '#FDA4AF', dot: '#F43F5E' },
  { bg: '#CCFBF1', border: '#0D9488', text: '#134E4A', line: '#5EEAD4', dot: '#14B8A6' },
];
const col = (i: number) => COLORS[i % COLORS.length];

// ── Milestone card ─────────────────────────────────────────────────────────────
function MilestoneCard({
  milestone: m,
  colorIdx,
  isToggling,
  onToggle,
}: {
  milestone: Milestone;
  colorIdx: number;
  isToggling: boolean;
  onToggle: (id: string, next: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = col(colorIdx);
  const hasDetail =
    !!m.description ||
    m.skills.length > 0 ||
    m.resources.length > 0 ||
    (m.projects?.length ?? 0) > 0;

  return (
    <div
      style={{
        borderColor: m.isComplete ? '#10B981' : '#E4E4E7',
        background: m.isComplete ? '#F0FDF4' : '#FFFFFF',
      }}
      className="rounded-xl border-2 shadow-sm overflow-hidden w-full"
    >
      <div className="px-3 py-3">
        {/* ── Header row ── */}
        <div className="flex items-start gap-2.5">

          {/* Checkbox — plain button, no library wrapping it */}
          <button
            type="button"
            disabled={isToggling}
            onClick={() => onToggle(m.id, !m.isComplete)}
            className="mt-0.5 shrink-0 transition-transform hover:scale-110 active:scale-95"
            aria-label={m.isComplete ? 'Mark incomplete' : 'Mark complete'}
          >
            {isToggling
              ? <Loader2 className="w-4 h-4 text-violet-500 animate-spin" />
              : m.isComplete
                ? <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                : <Circle className="w-4 h-4 text-zinc-300 hover:text-zinc-500 transition-colors" />
            }
          </button>

          {/* Title + skills */}
          <div className="flex-1 min-w-0">
            <p className={`text-xs font-semibold leading-snug ${m.isComplete ? 'line-through text-zinc-400' : 'text-zinc-900'}`}>
              {m.title}
            </p>
            {m.skills.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {m.skills.slice(0, 3).map((s) => (
                  <span
                    key={s}
                    style={{ background: color.bg, color: color.text, borderColor: color.border }}
                    className="text-[9px] px-1.5 py-0.5 rounded-full border font-medium"
                  >
                    {s}
                  </span>
                ))}
                {m.skills.length > 3 && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full border border-zinc-200 text-zinc-400 bg-zinc-50">
                    +{m.skills.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Week badge + expand arrow */}
          <div className="flex items-center gap-1 shrink-0 mt-0.5">
            <span className="text-[9px] text-zinc-400 font-mono">{m.estimatedWeeks}w</span>
            {hasDetail && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="text-zinc-400 hover:text-zinc-700 transition-colors"
              >
                {expanded
                  ? <ChevronUp className="w-3.5 h-3.5" />
                  : <ChevronDown className="w-3.5 h-3.5" />
                }
              </button>
            )}
          </div>
        </div>

        {/* ── Expanded detail ── */}
        {expanded && hasDetail && (
          <div className="mt-2.5 pt-2.5 border-t border-zinc-100 space-y-2">
            {m.description && (
              <p className="text-[10px] text-zinc-500 leading-relaxed">{m.description}</p>
            )}
            {m.resources.length > 0 && (
              <div>
                <p className="text-[9px] uppercase tracking-widest text-zinc-400 font-semibold mb-1">Resources</p>
                <ul className="space-y-0.5">
                  {m.resources.map((r, i) => (
                    <li key={i} className="text-[10px] text-zinc-600 flex gap-1">
                      <span style={{ color: color.dot }} className="shrink-0">→</span>{r}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {m.projects && m.projects.length > 0 && (
              <div>
                <p className="text-[9px] uppercase tracking-widest text-zinc-400 font-semibold mb-1">Build</p>
                <ul className="space-y-0.5">
                  {m.projects.map((p, i) => (
                    <li key={i} className="text-[10px] text-zinc-700 font-medium flex gap-1">
                      <span className="text-amber-500 shrink-0">◆</span>{p}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tree canvas ────────────────────────────────────────────────────────────────
const COL_W = 268; // width of each phase column

function RoadmapTree({
  roadmap,
  togglingId,
  onToggle,
}: {
  roadmap: Roadmap;
  togglingId: string | null;
  onToggle: (id: string, next: boolean) => void;
}) {
  const N = roadmap.phases.length;
  const pct50N = `${(50 / N).toFixed(2)}%`;

  return (
    <div className="overflow-auto flex-1 p-6 select-none" style={{ minHeight: 0 }}>
      <div style={{ minWidth: N * COL_W + 48 }}>

        {/* ── ROOT NODE ──────────────────────────────────────────────── */}
        <div className="flex justify-center mb-0">
          <div className="bg-zinc-900 text-white rounded-2xl px-6 py-4 shadow-xl flex items-center gap-3"
            style={{ minWidth: 260, maxWidth: 340 }}>
            <div className="w-8 h-8 rounded-full bg-violet-600 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-widest text-zinc-400 font-semibold mb-0.5">Career Goal</p>
              <p className="font-bold text-sm leading-snug">{roadmap.careerGoal}</p>
            </div>
          </div>
        </div>

        {/* ── Vertical line: root → horizontal bar ───────────────────── */}
        <div className="flex justify-center">
          <div className="w-0.5 h-8 bg-zinc-300" />
        </div>

        {/* ── Horizontal bar across all phase tops ───────────────────── */}
        <div className="relative" style={{ height: 2 }}>
          {N > 1 && (
            <div
              className="absolute top-0 bg-zinc-300"
              style={{ left: pct50N, right: pct50N, height: 2 }}
            />
          )}
        </div>

        {/* ── Phase columns ──────────────────────────────────────────── */}
        <div className="flex">
          {roadmap.phases.map((phase, pi) => {
            const color = col(pi);
            const done = phase.milestones.filter((m) => m.isComplete).length;
            const total = phase.milestones.length;
            const pct = Math.round((done / Math.max(total, 1)) * 100);

            return (
              <div
                key={phase.id}
                className="flex flex-col items-center"
                style={{ width: COL_W, flexShrink: 0 }}
              >
                {/* Drop line from horizontal bar to phase card */}
                <div style={{ width: 2, height: 28, background: color.line }} />

                {/* ── Phase card ── */}
                <div
                  style={{
                    width: COL_W - 28,
                    background: color.bg,
                    borderColor: color.border,
                  }}
                  className="rounded-xl border-2 px-4 py-3 shadow-md w-full"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      style={{ color: color.text }}
                      className="text-[9px] font-bold uppercase tracking-widest"
                    >
                      Phase {pi + 1}
                    </span>
                    <span style={{ color: color.text }} className="text-[9px] font-mono">
                      {phase.estimatedWeeks}w
                    </span>
                  </div>
                  <p style={{ color: color.text }} className="font-bold text-sm leading-snug mb-2">
                    {phase.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-white/60 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%`, background: color.dot }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                    </div>
                    <span style={{ color: color.text }} className="text-[9px] font-mono">
                      {done}/{total}
                    </span>
                  </div>
                </div>

                {/* ── Milestone stack ── */}
                <div className="flex flex-col items-center w-full" style={{ width: COL_W - 28 }}>
                  {phase.milestones.map((m, mi) => (
                    <div key={m.id} className="flex flex-col items-center w-full">
                      {/* Connector line between phase/milestone and next milestone */}
                      <div
                        style={{
                          width: 2,
                          height: 12,
                          background: m.isComplete ? '#10B981' : color.line,
                          opacity: 0.7,
                        }}
                      />
                      <MilestoneCard
                        milestone={m}
                        colorIdx={pi}
                        isToggling={togglingId === m.id}
                        onToggle={onToggle}
                      />
                    </div>
                  ))}
                </div>

                {/* ── Phase complete / finish cap ── */}
                <div style={{ width: 2, height: 12, background: color.line, opacity: 0.4 }} />
                <div
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: done === total ? color.dot : '#E4E4E7',
                    border: `2px solid ${done === total ? color.dot : '#D4D4D8'}`,
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* ── Finish line ─────────────────────────────────────────────── */}
        <div className="flex justify-center mt-4">
          <div className="flex items-center gap-3 px-5 py-3 rounded-xl border-2 border-dashed border-zinc-300 bg-white/60">
            <Trophy className={`w-5 h-5 ${roadmap.phases.every(p => p.milestones.every(m => m.isComplete)) ? 'text-emerald-500' : 'text-zinc-400'}`} />
            <div>
              <p className="text-[9px] uppercase tracking-widest text-zinc-400 font-semibold">Finish line</p>
              <p className="text-xs font-semibold text-zinc-700">{roadmap.careerGoal}</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}

// ── Main page component ────────────────────────────────────────────────────────
export default function RoadmapView({ roadmap: initial, roadmapId, onRegenerate }: Props) {
  const [roadmap, setRoadmap] = useState<Roadmap>(initial);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const progress = computeProgress(roadmap);

  async function handleToggle(milestoneId: string, nextValue: boolean) {
    const before = roadmap;
    setTogglingId(milestoneId);
    setRoadmap((r) => ({
      ...r,
      phases: r.phases.map((p) => ({
        ...p,
        milestones: p.milestones.map((m) =>
          m.id === milestoneId ? { ...m, isComplete: nextValue } : m,
        ),
      })),
    }));
    try {
      const res = await fetch('/api/roadmap/milestone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roadmapId, milestoneId, isComplete: nextValue }),
      });
      if (!res.ok) setRoadmap(before);
    } catch {
      setRoadmap(before);
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="flex flex-col md:flex-row min-h-full bg-[#F4F4F5]">

      {/* ── Left info panel ─────────────────────────────────────────── */}
      <aside className="w-full md:w-72 lg:w-80 shrink-0 bg-white border-b md:border-b-0 md:border-r border-zinc-200 flex flex-col">
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5">

          <div className="label-amber">
            <Sparkles className="w-3.5 h-3.5" />
            Career Roadmap
          </div>

          <div>
            <h1 className="font-bold text-xl text-zinc-900 leading-tight">{roadmap.title}</h1>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{roadmap.totalWeeks}w · {roadmap.timeframeMonths}mo</span>
              <span className="flex items-center gap-1"><BookOpen className="w-3 h-3" />{roadmap.phases.length} phases</span>
              <span className="flex items-center gap-1"><Zap className="w-3 h-3" />{roadmap.experienceLevel}</span>
            </div>
          </div>

          {/* Progress */}
          <div className="bg-zinc-50 rounded-xl p-4 border border-zinc-200">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-zinc-500 font-medium">Overall progress</span>
              <span className="text-sm font-bold text-violet-700">{progress.progressPct}%</span>
            </div>
            <div className="h-2 bg-zinc-200 rounded-full overflow-hidden mb-2">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-violet-400 rounded-full transition-all duration-700"
                style={{ width: `${progress.progressPct}%` }}
              />
            </div>
            <p className="text-xs text-zinc-400">{progress.completedMilestones} / {progress.totalMilestones} milestones</p>
          </div>

          {/* Phase legend */}
          <div>
            <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-semibold mb-2">Phases</p>
            <div className="space-y-1.5">
              {roadmap.phases.map((ph, i) => {
                const color = col(i);
                const done = ph.milestones.filter((m) => m.isComplete).length;
                return (
                  <div key={ph.id} className="flex items-center gap-2">
                    <div style={{ background: color.dot }} className="w-2.5 h-2.5 rounded-full shrink-0" />
                    <span className="text-xs text-zinc-700 flex-1 truncate">{ph.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400">{done}/{ph.milestones.length}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Skipped skills */}
          {roadmap.skippedSkills.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-semibold mb-2">Already know</p>
              <div className="flex flex-wrap gap-1">
                {roadmap.skippedSkills.map((s) => (
                  <span key={s} className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-500">
                    ✓ {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Explanation */}
          {roadmap.reasoning?.explanation && (
            <div>
              <p className="text-[10px] uppercase tracking-widest text-zinc-400 font-semibold mb-1.5">Why this plan</p>
              <p className="text-xs text-zinc-600 leading-relaxed">{roadmap.reasoning.explanation}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-zinc-200 space-y-2">
          <Link href="/chat" className="w-full btn-amber text-xs justify-center">
            Ask Sensei about this <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <button onClick={onRegenerate} className="w-full btn-ghost text-xs justify-center">
            <Wand2 className="w-3.5 h-3.5" /> Regenerate roadmap
          </button>
          <Link href="/dashboard" className="btn-ghost text-xs w-full justify-center">
            <RotateCcw className="w-3.5 h-3.5" /> Back to dashboard
          </Link>
        </div>
      </aside>

      {/* ── Right: tree canvas ───────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden" style={{ minHeight: '600px' }}>
        <RoadmapTree roadmap={roadmap} togglingId={togglingId} onToggle={handleToggle} />
      </div>

    </div>
  );
}
