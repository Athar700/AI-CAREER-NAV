// components/features/ResumePreview.tsx
//
// PRD §6.1 — Post-upload preview. Read-only view of parsed fields with a single Confirm button.
// Fields reveal one-by-one (GSAP-style typewriter) to match the "AI is done, here's what it found" moment.
//
// Escape hatches: Retry (re-upload) and "Skip — fill manually" (both surfaced via callbacks).

'use client';

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Check,
  ArrowRight,
  RefreshCw,
  Pencil,
  User2,
  Mail,
  Phone,
  Briefcase,
  GraduationCap,
  Award,
  FolderGit2,
  Languages,
  LinkIcon,
  Sparkles,
  Loader2,
} from 'lucide-react';
import type { UploadResult } from './ResumeUpload';
import type { ResumeExtraction } from '@/lib/resume-parser';

type Props = {
  result: UploadResult;
  onConfirmed: () => void;
  onRetry: () => void;
  onSkip: () => void;
};

export default function ResumePreview({ result, onConfirmed, onRetry, onSkip }: Props) {
  const { extraction, storagePath, rawTextLength } = result;
  const containerRef = useRef<HTMLDivElement>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // ── Typewriter-style stagger reveal ─────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;
    const sections = containerRef.current.querySelectorAll<HTMLElement>('[data-section]');
    gsap.fromTo(
      sections,
      { y: 12, opacity: 0, filter: 'blur(4px)' },
      {
        y: 0,
        opacity: 1,
        filter: 'blur(0px)',
        duration: 0.5,
        ease: 'power2.out',
        stagger: 0.12, // ← the "one-by-one" feel
      },
    );
  }, []);

  // ── Confirm handler ─────────────────────────────────────────────────
  async function handleConfirm() {
    setSaveError(null);
    setIsSaving(true);
    try {
      const res = await fetch('/api/resume/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storagePath,
          extraction,
          rawTextLength,
        }),
      });

      const data = await res.json().catch(() => ({ error: 'Invalid server response' }));
      if (!res.ok) {
        setSaveError(data?.error ?? 'Could not save your profile. Please try again.');
        setIsSaving(false);
        return;
      }
      onConfirmed();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Something went wrong.');
      setIsSaving(false);
    }
  }

  const skillCount = extraction.skills.length;
  const experienceCount = extraction.experience.length;
  const educationCount = extraction.education.length;

  return (
    <section ref={containerRef} className="relative min-h-[calc(100vh-64px)] bg-cream">
      <div className="max-w-4xl mx-auto px-6 py-16 md:py-20">
        {/* Header */}
        <div data-section className="label-amber mb-6 inline-flex">
          <Sparkles className="w-3.5 h-3.5" />
          AI extracted your profile
        </div>

        <h1
          data-section
          className="font-display text-display-md italic text-ink leading-[1.02] text-balance"
        >
          Here's what Sensei found.
        </h1>

        <p
          data-section
          className="text-ink-100 text-lg mt-4 max-w-2xl"
        >
          Looks right? Hit Confirm and the entire platform personalizes around this profile. Something
          off? Re-upload or fill in manually instead.
        </p>

        {/* Quick stats */}
        <div data-section className="grid grid-cols-3 gap-3 mt-10">
          <StatCard label="Skills found" value={skillCount} />
          <StatCard label="Experience" value={experienceCount} />
          <StatCard label="Education" value={educationCount} />
        </div>

        {/* Identity */}
        <ProfileSection
          icon={<User2 className="w-4 h-4" />}
          title="Identity"
          data-section
        >
          <IdentityRow extraction={extraction} />
        </ProfileSection>

        {/* Summary */}
        {extraction.summary && (
          <ProfileSection
            icon={<Sparkles className="w-4 h-4" />}
            title="Summary"
            data-section
          >
            <p className="text-ink leading-relaxed text-base">{extraction.summary}</p>
          </ProfileSection>
        )}

        {/* Skills */}
        <ProfileSection
          icon={<Award className="w-4 h-4" />}
          title={`Skills (${skillCount})`}
          data-section
        >
          {skillCount > 0 ? (
            <div className="flex flex-wrap gap-2">
              {extraction.skills.map((s, i) => (
                <span
                  key={`${s.name}-${i}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-cream-300 rounded-full text-sm text-ink"
                  title={`${s.level} · ${(s.confidence * 100).toFixed(0)}% confidence${s.category ? ` · ${s.category}` : ''}`}
                >
                  {s.name}
                  <span className="text-xs text-ink-100">{s.level}</span>
                </span>
              ))}
            </div>
          ) : (
            <EmptyHint>No skills detected. You can add them manually after confirming.</EmptyHint>
          )}
        </ProfileSection>

        {/* Experience */}
        <ProfileSection
          icon={<Briefcase className="w-4 h-4" />}
          title={`Experience (${experienceCount})`}
          data-section
        >
          {experienceCount > 0 ? (
            <ul className="space-y-4">
              {extraction.experience.map((e, i) => (
                <li key={i} className="border-l-2 border-amber pl-4">
                  <p className="font-semibold text-ink">{e.title || 'Untitled role'}</p>
                  <p className="text-sm text-ink-100">
                    {e.company || 'Unknown company'}
                    {e.duration ? ` · ${e.duration}` : ''}
                    {!e.duration && e.startDate
                      ? ` · ${e.startDate}${e.endDate ? ` – ${e.endDate}` : ''}`
                      : ''}
                  </p>
                  {e.description && (
                    <p className="text-sm text-ink mt-1.5 leading-relaxed">{e.description}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyHint>No work experience found.</EmptyHint>
          )}
        </ProfileSection>

        {/* Education */}
        <ProfileSection
          icon={<GraduationCap className="w-4 h-4" />}
          title={`Education (${educationCount})`}
          data-section
        >
          {educationCount > 0 ? (
            <ul className="space-y-3">
              {extraction.education.map((e, i) => (
                <li key={i}>
                  <p className="font-semibold text-ink">
                    {e.degree}
                    {e.field ? `, ${e.field}` : ''}
                  </p>
                  <p className="text-sm text-ink-100">
                    {e.institution}
                    {e.year ? ` · ${e.year}` : ''}
                    {e.gpa ? ` · GPA ${e.gpa}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyHint>No education entries found.</EmptyHint>
          )}
        </ProfileSection>

        {/* Projects */}
        {extraction.projects.length > 0 && (
          <ProfileSection
            icon={<FolderGit2 className="w-4 h-4" />}
            title={`Projects (${extraction.projects.length})`}
            data-section
          >
            <ul className="space-y-3">
              {extraction.projects.map((p, i) => (
                <li key={i}>
                  <p className="font-semibold text-ink">{p.name}</p>
                  {p.description && (
                    <p className="text-sm text-ink leading-relaxed mt-1">{p.description}</p>
                  )}
                  {p.technologies && p.technologies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {p.technologies.map((t, j) => (
                        <span
                          key={j}
                          className="px-2 py-0.5 bg-cream-200 text-ink-100 rounded text-xs font-medium"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </ProfileSection>
        )}

        {/* Certifications */}
        {extraction.certifications.length > 0 && (
          <ProfileSection
            icon={<Award className="w-4 h-4" />}
            title={`Certifications (${extraction.certifications.length})`}
            data-section
          >
            <ul className="space-y-2">
              {extraction.certifications.map((c, i) => (
                <li key={i} className="text-ink">
                  <span className="font-semibold">{c.name}</span>
                  {c.issuer ? ` · ${c.issuer}` : ''}
                  {c.year ? ` · ${c.year}` : ''}
                </li>
              ))}
            </ul>
          </ProfileSection>
        )}

        {/* Languages */}
        {extraction.languages.length > 0 && (
          <ProfileSection
            icon={<Languages className="w-4 h-4" />}
            title="Languages"
            data-section
          >
            <div className="flex flex-wrap gap-2">
              {extraction.languages.map((l, i) => (
                <span
                  key={i}
                  className="px-3 py-1 bg-white border border-cream-300 rounded-full text-sm text-ink"
                >
                  {l.name}
                  {l.proficiency ? ` · ${l.proficiency}` : ''}
                </span>
              ))}
            </div>
          </ProfileSection>
        )}

        {/* Links */}
        {(extraction.links.linkedin ||
          extraction.links.github ||
          extraction.links.portfolio ||
          extraction.links.other) && (
          <ProfileSection
            icon={<LinkIcon className="w-4 h-4" />}
            title="Links"
            data-section
          >
            <ul className="space-y-1 text-sm">
              {extraction.links.linkedin && (
                <li>
                  <span className="text-ink-100">LinkedIn:</span>{' '}
                  <span className="text-ink">{extraction.links.linkedin}</span>
                </li>
              )}
              {extraction.links.github && (
                <li>
                  <span className="text-ink-100">GitHub:</span>{' '}
                  <span className="text-ink">{extraction.links.github}</span>
                </li>
              )}
              {extraction.links.portfolio && (
                <li>
                  <span className="text-ink-100">Portfolio:</span>{' '}
                  <span className="text-ink">{extraction.links.portfolio}</span>
                </li>
              )}
              {extraction.links.other && (
                <li>
                  <span className="text-ink-100">Other:</span>{' '}
                  <span className="text-ink">{extraction.links.other}</span>
                </li>
              )}
            </ul>
          </ProfileSection>
        )}

        {/* Error banner */}
        {saveError && (
          <div
            role="alert"
            className="mt-8 p-4 rounded-card border border-danger/20 bg-danger/5 text-danger text-sm"
          >
            {saveError}
          </div>
        )}

        {/* Action bar */}
        <div
          data-section
          className="mt-12 sticky bottom-6 z-10 bg-cream/90 backdrop-blur rounded-card border border-cream-300 p-4 md:p-5 flex flex-col md:flex-row gap-3 md:gap-4 md:items-center md:justify-between shadow-[0_8px_30px_rgba(0,0,0,0.06)]"
        >
          <div>
            <p className="font-display italic text-lg text-ink">Looks right?</p>
            <p className="text-sm text-ink-100">Confirm and we'll personalize everything else.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRetry}
              disabled={isSaving}
              className="btn-ghost text-sm"
            >
              <RefreshCw className="w-4 h-4" />
              Re-upload
            </button>
            <button
              type="button"
              onClick={onSkip}
              disabled={isSaving}
              className="btn-ghost text-sm"
            >
              <Pencil className="w-4 h-4" />
              Skip — fill manually
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isSaving}
              className="btn-amber text-sm"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Confirm & continue
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================
// Subcomponents
// ============================================================

function ProfileSection({
  icon,
  title,
  children,
  ...rest
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className="mt-10">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-amber">{icon}</span>
        <h2 className="font-display italic text-xl text-ink">{title}</h2>
      </div>
      <div className="card card-hover">{children}</div>
    </section>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white border border-cream-300 rounded-card p-5 text-center">
      <p className="font-display text-4xl italic text-ink">{value}</p>
      <p className="text-xs text-ink-100 uppercase tracking-widest mt-1">{label}</p>
    </div>
  );
}

function IdentityRow({ extraction }: { extraction: ResumeExtraction }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex gap-3">
        <dt className="text-ink-100 w-24 flex items-center gap-1.5">
          <User2 className="w-3.5 h-3.5" />
          Name
        </dt>
        <dd className="text-ink font-medium">{extraction.fullName ?? '—'}</dd>
      </div>
      <div className="flex gap-3">
        <dt className="text-ink-100 w-24 flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5" />
          Email
        </dt>
        <dd className="text-ink">{extraction.contactEmail ?? '—'}</dd>
      </div>
      <div className="flex gap-3">
        <dt className="text-ink-100 w-24 flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5" />
          Phone
        </dt>
        <dd className="text-ink">{extraction.contactPhone ?? '—'}</dd>
      </div>
    </dl>
  );
}

function EmptyHint({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink-100 italic">{children}</p>;
}
