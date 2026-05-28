'use client';

// components/features/HistoryTimeline.tsx
// Vertical timeline rendering the user's full activity history.
// Icons per event type, newest at top.

import { motion } from 'framer-motion';
import {
  FileText,
  Sparkles,
  Brain,
  Map as MapIcon,
  CheckCircle2,
  MessageCircle,
  Clock,
} from 'lucide-react';
import type { HistoryEvent, HistoryEventKind } from '@/app/api/history/route';

// ── Icon + colour config per event kind ─────────────────────────────────────

type EventStyle = {
  Icon: React.ElementType;
  bg: string;
  text: string;
  border: string;
  label: string;
};

const EVENT_STYLES: Record<HistoryEventKind, EventStyle> = {
  resume_upload: {
    Icon: FileText,
    bg: 'bg-blue-50',
    text: 'text-blue-600',
    border: 'border-blue-200',
    label: 'Resume',
  },
  resume_generated: {
    Icon: Sparkles,
    bg: 'bg-amber/10',
    text: 'text-amber',
    border: 'border-amber/30',
    label: 'AI Resume',
  },
  quiz_completed: {
    Icon: Brain,
    bg: 'bg-purple-50',
    text: 'text-purple-600',
    border: 'border-purple-200',
    label: 'Quiz',
  },
  roadmap_created: {
    Icon: MapIcon,
    bg: 'bg-green-50',
    text: 'text-green-600',
    border: 'border-green-200',
    label: 'Roadmap',
  },
  milestone_completed: {
    Icon: CheckCircle2,
    bg: 'bg-emerald-50',
    text: 'text-emerald-600',
    border: 'border-emerald-200',
    label: 'Milestone',
  },
  chat_session: {
    Icon: MessageCircle,
    bg: 'bg-slate-50',
    text: 'text-slate-500',
    border: 'border-slate-200',
    label: 'Chat',
  },
};

// ── Date grouping helpers ────────────────────────────────────────────────────

function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function groupByDate(events: HistoryEvent[]) {
  const groups: { label: string; events: HistoryEvent[] }[] = [];
  const seen = new Map<string, number>();

  for (const ev of events) {
    const label = formatDate(ev.timestamp);
    if (seen.has(label)) {
      groups[seen.get(label)!].events.push(ev);
    } else {
      seen.set(label, groups.length);
      groups.push({ label, events: [ev] });
    }
  }
  return groups;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

// ── Sub-components ───────────────────────────────────────────────────────────

function EventCard({ ev, index }: { ev: HistoryEvent; index: number }) {
  const style = EVENT_STYLES[ev.kind] ?? EVENT_STYLES.chat_session;
  const { Icon } = style;

  return (
    <motion.div
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3, delay: index * 0.04 }}
      className="relative flex gap-4 group"
    >
      {/* Connector line (rendered by parent ul) */}
      <div className="flex flex-col items-center">
        <div
          className={`w-9 h-9 rounded-full border flex-shrink-0 flex items-center justify-center ${style.bg} ${style.border} ${style.text}`}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>

      {/* Card body */}
      <div className="flex-1 card p-4 mb-1 group-hover:shadow-sm transition-shadow">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <span
              className={`label-tag text-[10px] mb-1 inline-block ${style.bg} ${style.text} border ${style.border}`}
            >
              {style.label}
            </span>
            <p className="font-semibold text-ink text-sm leading-snug">{ev.title}</p>
            {ev.subtitle && (
              <p className="text-xs text-ink-100 mt-0.5 leading-relaxed">{ev.subtitle}</p>
            )}
          </div>
          <span className="text-xs text-ink-100 flex-shrink-0 flex items-center gap-1 mt-0.5">
            <Clock className="w-3 h-3" />
            {formatTime(ev.timestamp)}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

interface Props {
  events: HistoryEvent[];
}

export default function HistoryTimeline({ events }: Props) {
  if (events.length === 0) {
    return (
      <div className="py-16 text-center">
        <div className="w-14 h-14 rounded-full bg-cream-300 flex items-center justify-center mx-auto mb-4">
          <Clock className="w-6 h-6 text-ink-100" />
        </div>
        <p className="font-display text-2xl italic text-ink mb-2">No history yet</p>
        <p className="text-sm text-ink-100 max-w-sm mx-auto">
          Your activity will appear here as you upload resumes, take quizzes, build roadmaps, and
          chat with Sensei.
        </p>
      </div>
    );
  }

  const groups = groupByDate(events);
  let globalIndex = 0;

  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <div key={group.label}>
          {/* Date header */}
          <div className="flex items-center gap-3 mb-4">
            <span className="text-xs font-semibold text-ink-100 uppercase tracking-widest whitespace-nowrap">
              {group.label}
            </span>
            <div className="flex-1 h-px bg-cream-300" />
          </div>

          {/* Events with connecting line */}
          <div className="relative">
            {/* Vertical connector line behind the icons */}
            <div className="absolute left-[17px] top-5 bottom-5 w-px bg-cream-300 -z-10" />

            <div className="space-y-3">
              {group.events.map((ev) => {
                const idx = globalIndex++;
                return <EventCard key={ev.id} ev={ev} index={idx} />;
              })}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
