# Sensei.AI — Project Context for Claude Code

This file is read automatically by Claude Code in every session. It tells Claude what this
project is, how it's structured, and the non-negotiable architectural rules.

---

## Product

Sensei.AI is an AI-powered career companion that takes users from "I don't know what to do"
to "I've been placed." Unlike every other career AI tool, features are not independent — they
form a single connected graph where every step feeds the next.

**Target user:** students and early-career professionals (16–24 primary, 22–30 secondary).

**Value prop:** the AI doesn't just advise, it acts.

---

## Current Status

Building to a 3-day SIH hackathon deadline (see PRD §3.2.1), then hardening to market-ready
post-hackathon (§3.2.2). The hackathon code IS the V1 code — no rewrites.

**Day 1 (complete):** Foundation — Next.js 14 project, Supabase auth (email + Google), full Prisma
schema (16 models + ResumeProfile versioning + ResumeOutcome), UserContext service, event
dispatcher, FreeAIService provider chain, subscription middleware, landing page with GSAP hero,
welcome/onboarding/dashboard shells.

**Day 2 (in progress):** Resume upload + parsing (§6.1), Adaptive Quiz (§6.2), Skill Gap Analysis
(§6.3), AI Roadmap (§6.4), AI Chat (§6.6).

**Day 3:** AI Resume Generation (§6.11), Job Recommendations (§6.5), minimal College Discovery
(§6.7), dashboard polish, end-to-end demo rehearsal.

---

## The Three Wow Factors (SIH — Non-Negotiable)

1. **Career Loop interconnection** — resume upload triggers the full cascade visibly in under 60
   seconds. No page reloads. No re-entering data.
2. **AI Resume Generation** trained on interview-getting patterns. Gap-aware: refuses to hallucinate
   skills the user doesn't have.
3. **Adaptive Quiz** that visibly changes based on the user's uploaded resume.

If time pressure forces cuts, these three get protected at the expense of everything else.

---

## Architecture — The Non-Negotiable Rules

### 1. UserContext is the single source of truth (PRD §6.0.2)

Every AI endpoint MUST start with:

```ts
import { getUserContext } from '@/lib/user-context';
const ctx = await getUserContext(userId);
```

NO feature queries raw database tables for user profile pieces. NO feature maintains its own
cached copy of skills, career match, gap analysis, or any shared state.

### 2. Every mutation fires an event (PRD §6.0.4)

Every endpoint that changes user state MUST end with:

```ts
import { dispatch } from '@/lib/events';
await dispatch('<event.name>', { userId, ...payload });
```

Events defined: `profile.updated`, `resume.uploaded`, `resume.confirmed`, `certificate.added`,
`milestone.completed`, `quiz.completed`, `job.applied`, `job.saved`, `chat.message.sent`,
`roadmap.generated`.

Events automatically invalidate the UserContext cache and log to `analytics_events`.

### 3. All AI calls go through `FreeAIService` (PRD §9)

Never call Groq/Cohere/HuggingFace APIs directly. Always use:

```ts
import { FreeAIService } from '@/lib/free-ai-services';
const response = await FreeAIService.generate({ messages, temperature, jsonMode });
// or
const { data } = await FreeAIService.generateJSON<T>({ messages });
```

Provider order: Groq (primary) → Cohere (fallback 1) → HuggingFace (fallback 2) → hardcoded fallback.

### 4. Quota checks wrap AI endpoints (PRD §6.0.6)

Every AI endpoint that consumes paid resources MUST wrap:

```ts
import { checkQuota, consumeQuota } from '@/lib/subscription-middleware';

const check = await checkQuota(userId, 'chat_messages');
if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 429 });

// ... do the work ...

await consumeQuota(userId, 'chat_messages');
```

During hackathon, `HACKATHON_MODE = true` makes quotas permissive but the middleware still runs,
so integration bugs surface.

### 5. No feature re-prompts for data that exists upstream

If a roadmap form shows an empty "current skills" field, the implementation is wrong. The form
must read `ctx.profile.skills` from UserContext and pre-populate.

### 6. XAI reasoning follows the shared contract (PRD §6.0.6)

Every AI-generating feature that produces a recommendation MUST output:

```ts
{ matched: string[], missing: string[], weights: Record<string, number>, explanation: string }
```

One `<XAIReasoning />` component renders this across dashboard, chat, jobs, colleges.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router, React Server Components) + TypeScript strict
- **Styling:** Tailwind CSS 3.3 — see design system below
- **DB:** Supabase Postgres + Prisma 5.7 ORM. Schema: `prisma/schema.prisma`
- **Auth:** Supabase Auth (email/password + Google OAuth). SSR-safe via `@supabase/ssr`
- **AI:** Groq (Llama 3.1 8B Instant) primary, Cohere + HuggingFace fallbacks
- **ML models (MVP):** `yashpwr/resume-ner-bert-v2` and `sentence-transformers/all-MiniLM-L6-v2`
  via HuggingFace Inference API
- **Animation:** GSAP (scroll + hero), Framer Motion (UI transitions)
- **Validation:** Zod everywhere
- **Icons:** Lucide React
- **Toast:** react-hot-toast

---

## Design System (confirmed with user — GSAP-inspired)

This REPLACES the original PRD §12.1 dark-neon spec. The new palette is editorial, confident,
warm — modeled on gsap.com.

**Palette:**
- Background: `#FAF7F2` (warm cream) — `bg-cream`
- Ink (primary text): `#0A0A0A` — `text-ink`
- Ink muted: `#6B6B6B` — `text-ink-100`
- Accent (CTAs, highlights): `#FF6B1A` (amber-orange) — `text-amber`, `bg-amber`
- Accent hover: `#E85D0E` — `bg-amber-600`
- Card surface: `#FFFFFF` + `border-cream-300` (#E5E0D8)

**Typography:**
- Display (hero, italic accents): Instrument Serif — `font-display`
- Body: Inter — `font-sans` (default)
- Mono: JetBrains Mono — `font-mono`

**Scale:**
- Display XL: clamp(3.5rem, 10vw, 8rem)
- Display LG: clamp(2.5rem, 7vw, 5.5rem)
- Display MD: clamp(2rem, 5vw, 3.5rem)

**Components (in `globals.css`):**
- `.btn-amber` — primary CTA (amber bg, ink text)
- `.btn-primary` — secondary CTA (ink bg, cream text)
- `.btn-ghost` — tertiary (transparent, hover cream-200)
- `.card` / `.card-hover` — white card with cream-300 border
- `.input-field` — form input
- `.label-tag` / `.label-amber` — small uppercase tags
- `.underline-amber` — amber underline accent on display text

**Motion principles:**
- GSAP handles hero text reveals, scroll-triggered animations, magnetic CTAs
- Framer Motion handles UI transitions (modals, form state, page fade-in)
- Marquee for horizontal-scroll text bands
- `[data-magnetic]` attribute on CTAs enables magnetic hover (wired in landing page)

---

## File Structure

```
sensei-ai/
├── app/
│   ├── (public)/           — landing page, auth pages (unprotected)
│   ├── api/
│   │   ├── auth/
│   │   ├── resume/         — Day 2: /upload, /confirm, /profile
│   │   ├── quiz/           — Day 2
│   │   ├── roadmap/        — Day 2
│   │   ├── chat/           — Day 2
│   │   ├── jobs/           — Day 3
│   │   ├── skill-gap/      — Day 2
│   │   └── career-readiness/
│   ├── auth/               — signin, signup, callback
│   ├── welcome/            — post-signup intro
│   ├── onboarding/         — resume upload (Day 2 full wiring)
│   ├── dashboard/
│   ├── quiz/
│   ├── roadmap/
│   ├── jobs/
│   ├── chat/
│   ├── colleges/
│   ├── layout.tsx
│   ├── globals.css
│   └── page.tsx            — landing
├── components/
│   ├── auth/               — AuthForm
│   ├── ui/                 — shared primitives
│   └── features/           — feature-specific components
├── contexts/
│   └── AuthContext.tsx
├── lib/
│   ├── supabase/           — client, server, middleware helpers
│   ├── prisma.ts
│   ├── env-validation.ts
│   ├── user-context.ts     — SINGLE SOURCE OF TRUTH
│   ├── events.ts           — event dispatcher
│   ├── free-ai-services.ts — AI provider chain
│   └── subscription-middleware.ts
├── prisma/
│   └── schema.prisma
└── middleware.ts
```

---

## Setup

1. `npm install`
2. Copy `.env.local.example` to `.env.local` and fill in keys
3. `npx prisma db push` to create the schema in Supabase
4. `npm run dev` → http://localhost:3000

---

## When you're asked to build a new feature

Before writing ANY code, follow this rule (set by user):

1. Ask 5–10 targeted questions covering UX, edge cases, data flow, visual choices, integration with
   upstream/downstream features.
2. Wait for answers.
3. Summarize your understanding briefly.
4. THEN write code.

Use `ask_user_input_v0` with tappable options when the answer has a clear set of choices (mobile
friendly). Text questions for open-ended answers.

---

## Demo Day Checklist (Day 3 EOD)

- [ ] App runs locally on laptop without internet dependency except AI APIs
- [ ] 2–3 pre-seeded demo accounts with pre-uploaded resumes (different profiles)
- [ ] Primary + backup Groq API keys
- [ ] Local fallback responses prepped for all AI endpoints
- [ ] Demo script rehearsed — known happy path, known talking points
- [ ] All 9 features reachable from dashboard
- [ ] Career Loop demo (wow #1): resume → quiz → gaps → roadmap → jobs flows in under 60s live
- [ ] Resume Generation demo (wow #2): generate tailored resume, show it refused to hallucinate
- [ ] Adaptive Quiz demo (wow #3): two different resumes → visibly different quiz questions
