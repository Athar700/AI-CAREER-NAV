// components/features/ChatView.tsx
//
// Full-page chat. Loads history on mount → append messages → persistent
// conversation. Context badges at the top remind the user what Sensei already
// knows, reinforcing the "it's personalized" moment.

'use client';

import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import {
  ArrowRight,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
} from 'lucide-react';

// ============================================================
// Types (mirror API shapes — no shared import to keep the client thin)
// ============================================================
export type ChatMsg = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string | Date;
  metadata?: Record<string, unknown> | null;
};

type ContextBadges = {
  careerMatch: string | null;
  readinessScore: number | null;
  hasResume: boolean;
  skillCount: number;
  roadmapProgress: number | null;
};

type HistoryPayload = {
  ok: true;
  conversationId: string | null;
  title?: string | null;
  messages: ChatMsg[];
};

// ============================================================
// Component
// ============================================================

export default function ChatView({ contextBadges }: { contextBadges: ContextBadges | null }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // ── Load history on mount ────────────────────────────────────────────
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch('/api/chat/history');
      const data: HistoryPayload = await res.json();
      if (res.ok) {
        setConversationId(data.conversationId);
        setMessages(data.messages ?? []);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // ── Scroll to latest on message change ───────────────────────────────
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  // ── Send handler ─────────────────────────────────────────────────────
  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setError(null);
    const now = new Date().toISOString();
    const optimisticUser: ChatMsg = {
      id: `optimistic-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: now,
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, conversationId: conversationId ?? undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'Sensei is briefly unavailable. Try again.');
        // Leave the optimistic message in place so the user can retry
        return;
      }

      // Replace optimistic user message with the server-persisted one + append reply
      setConversationId(data.conversationId);
      setMessages((prev) =>
        prev
          .filter((m) => m.id !== optimisticUser.id)
          .concat(data.userMessage as ChatMsg, data.reply as ChatMsg),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  // ── New conversation ─────────────────────────────────────────────────
  async function startNew() {
    if (sending) return;
    try {
      const res = await fetch('/api/chat/new', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setConversationId(data.conversationId);
        setMessages([]);
      }
    } catch {
      /* noop */
    }
  }

  // ── Enter to send, Shift+Enter for newline ──────────────────────────
  function handleKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  // ── Render ───────────────────────────────────────────────────────────
  return (
    <section className="relative h-[calc(100vh-64px)] bg-cream flex flex-col">
      {/* Context badges (what Sensei already knows) */}
      {contextBadges && (
        <ContextHeader badges={contextBadges} onNew={startNew} sending={sending} />
      )}

      {/* Messages list */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-5 py-6 md:py-10 space-y-5">
          {loadingHistory ? (
            <div className="flex items-center gap-3 text-ink-100 py-10">
              <Loader2 className="w-4 h-4 text-amber animate-spin" />
              Loading your conversation…
            </div>
          ) : messages.length === 0 ? (
            <WelcomeCard badges={contextBadges} onUse={(prompt) => setInput(prompt)} />
          ) : (
            messages.map((m, i) => (
              <MessageBubble key={m.id} msg={m} animate={i >= messages.length - 2} />
            ))
          )}

          {sending && <TypingBubble />}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-card border border-danger/20 bg-danger/5 text-danger text-sm"
            >
              {error}
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={send}
        className="border-t border-cream-300 bg-cream/95 backdrop-blur"
      >
        <div className="max-w-3xl mx-auto px-5 py-4 flex items-end gap-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={1}
            placeholder="Ask Sensei anything about your career…"
            disabled={sending}
            className="flex-1 bg-white border border-cream-300 rounded-btn px-4 py-3 text-ink placeholder:text-ink-100 focus:outline-none focus:border-ink focus:ring-2 focus:ring-amber/20 transition-all resize-none max-h-40"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="btn-amber shrink-0 h-[46px] disabled:opacity-50 disabled:pointer-events-none"
            aria-label="Send message"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
      </form>
    </section>
  );
}

// ============================================================
// Subcomponents
// ============================================================

function ContextHeader({
  badges,
  onNew,
  sending,
}: {
  badges: ContextBadges;
  onNew: () => void;
  sending: boolean;
}) {
  return (
    <div className="border-b border-cream-300 bg-cream/70 backdrop-blur">
      <div className="max-w-3xl mx-auto px-5 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="label-amber">
            <Sparkles className="w-3 h-3" />
            Sensei knows you
          </span>
          {badges.careerMatch && (
            <Badge>Target: {badges.careerMatch}</Badge>
          )}
          {badges.readinessScore !== null && (
            <Badge>Readiness {badges.readinessScore}/100</Badge>
          )}
          {badges.skillCount > 0 && <Badge>{badges.skillCount} skills</Badge>}
          {badges.roadmapProgress !== null && (
            <Badge>Roadmap {badges.roadmapProgress}%</Badge>
          )}
        </div>
        <button
          type="button"
          onClick={onNew}
          disabled={sending}
          className="inline-flex items-center gap-1.5 text-xs text-ink-100 hover:text-ink disabled:opacity-50"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          New chat
        </button>
      </div>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white border border-cream-300 text-ink-100">
      {children}
    </span>
  );
}

function WelcomeCard({
  badges,
  onUse,
}: {
  badges: ContextBadges | null;
  onUse: (prompt: string) => void;
}) {
  const suggestions: string[] = [];
  if (badges?.careerMatch) {
    suggestions.push(`What should I focus on this week to get closer to ${badges.careerMatch}?`);
  }
  if ((badges?.skillCount ?? 0) === 0) {
    suggestions.push('What careers might suit me based on my interests?');
  } else {
    suggestions.push('Which of my skills are most marketable right now?');
  }
  if (badges?.roadmapProgress !== null && badges?.roadmapProgress !== undefined) {
    suggestions.push('What is the next milestone I should tackle?');
  } else {
    suggestions.push('Help me figure out a plan for the next 6 months.');
  }
  suggestions.push('How should I prepare for an interview in this field?');

  return (
    <div className="rounded-card border border-cream-300 bg-white/60 p-6 md:p-8">
      <h2 className="font-display italic text-3xl text-ink leading-tight mb-2">
        Hi. I&apos;m Sensei.
      </h2>
      <p className="text-ink-100 leading-relaxed mb-5">
        I already know your resume, quiz result, and roadmap progress — you don&apos;t need to
        re-explain yourself. Ask me anything about your career, skills, or next steps.
      </p>
      <p className="text-xs uppercase tracking-widest text-ink-100 mb-2">Try one of these</p>
      <div className="grid gap-2">
        {suggestions.slice(0, 4).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onUse(s)}
            className="text-left text-sm p-3 rounded-btn border border-cream-300 bg-white hover:border-ink transition-colors"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink">{s}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ink-100 shrink-0" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ msg, animate }: { msg: ChatMsg; animate: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!animate || !ref.current) return;
    gsap.fromTo(
      ref.current,
      { y: 10, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' },
    );
  }, [animate]);

  const isUser = msg.role === 'user';
  return (
    <div ref={ref} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[80%] rounded-card px-4 py-3 leading-relaxed text-sm md:text-[15px]
          ${
            isUser
              ? 'bg-ink text-amber'
              : 'bg-white border border-cream-300 text-ink'
          }`}
      >
        {!isUser && (
          <p className="text-xs uppercase tracking-widest text-amber font-semibold mb-1">
            Sensei
          </p>
        )}
        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
      </div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div className="flex justify-start">
      <div className="bg-white border border-cream-300 rounded-card px-4 py-3">
        <p className="text-xs uppercase tracking-widest text-amber font-semibold mb-1">
          Sensei
        </p>
        <div className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-ink-100 animate-bounce" />
          <span
            className="w-1.5 h-1.5 rounded-full bg-ink-100 animate-bounce"
            style={{ animationDelay: '0.15s' }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full bg-ink-100 animate-bounce"
            style={{ animationDelay: '0.3s' }}
          />
        </div>
      </div>
    </div>
  );
}
