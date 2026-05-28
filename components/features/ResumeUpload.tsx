// components/features/ResumeUpload.tsx
//
// PRD §6.1 — Upload UI. GSAP-style full-bleed cream/amber hero, drag-drop zone,
// click-to-browse, and a magnetic CTA. Fires onUploaded() with the server response
// when parsing completes; parent renders <ResumePreview /> next.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Upload, FileText, AlertCircle, Loader2 } from 'lucide-react';
import type { ResumeExtraction } from '@/lib/resume-parser';

export type UploadResult = {
  ok: true;
  storagePath: string;
  extraction: ResumeExtraction;
  rawTextLength: number;
  provider: string;
  modelVersion: string;
};

type Props = {
  onUploaded: (result: UploadResult) => void;
  /** Shown above the headline — e.g. "Step 1 — Know Yourself" */
  eyebrow?: string;
  /** Headline override (for re-upload contexts vs. first-time onboarding) */
  headline?: string;
  subheadline?: string;
};

const ALLOWED_EXT = ['.pdf', '.docx'];
const ACCEPT = 'application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export default function ResumeUpload({
  onUploaded,
  eyebrow = 'Step 1 — Know Yourself',
  headline,
  subheadline,
}: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');

  const ctaRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);

  // ── Magnetic CTA — mouse follows the button ─────────────────────────
  useEffect(() => {
    const btn = ctaRef.current;
    if (!btn) return;

    let rect = btn.getBoundingClientRect();
    const handleMove = (e: MouseEvent) => {
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      gsap.to(btn, { x: x * 0.25, y: y * 0.25, duration: 0.3, ease: 'power2.out' });
    };
    const handleLeave = () => {
      gsap.to(btn, { x: 0, y: 0, duration: 0.5, ease: 'elastic.out(1, 0.4)' });
    };
    const handleResize = () => {
      rect = btn.getBoundingClientRect();
    };

    btn.addEventListener('mousemove', handleMove);
    btn.addEventListener('mouseleave', handleLeave);
    window.addEventListener('resize', handleResize);
    return () => {
      btn.removeEventListener('mousemove', handleMove);
      btn.removeEventListener('mouseleave', handleLeave);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // ── Entrance animation ─────────────────────────────────────────────
  useEffect(() => {
    const els = gsap.utils.toArray<HTMLElement>('[data-enter]');
    gsap.fromTo(
      els,
      { y: 24, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.9,
        ease: 'expo.out',
        stagger: 0.07,
      },
    );
  }, []);

  // ── Core upload handler ─────────────────────────────────────────────
  const doUpload = useCallback(
    async (file: File) => {
      setError(null);

      // Client-side validation mirrors server
      const ext = ('.' + (file.name.split('.').pop() ?? '')).toLowerCase();
      if (!ALLOWED_EXT.includes(ext)) {
        setError('Only PDF or DOCX files are supported.');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('File is too large. Maximum size is 5MB.');
        return;
      }
      if (file.size === 0) {
        setError('File is empty.');
        return;
      }

      setIsUploading(true);
      setProgressLabel('Uploading…');

      try {
        const form = new FormData();
        form.append('file', file);

        // Animated status messages to match the ~5–15s parse window
        const timers: Array<ReturnType<typeof setTimeout>> = [];
        timers.push(setTimeout(() => setProgressLabel('Reading your resume…'), 1500));
        timers.push(setTimeout(() => setProgressLabel('Extracting skills…'), 4500));
        timers.push(setTimeout(() => setProgressLabel('Structuring with AI…'), 8000));
        timers.push(setTimeout(() => setProgressLabel('Almost there…'), 12000));

        const res = await fetch('/api/resume/upload', {
          method: 'POST',
          body: form,
        });

        timers.forEach((t) => clearTimeout(t));

        const data = await res.json().catch(() => ({ error: 'Invalid server response' }));

        if (!res.ok) {
          setError(data?.error ?? 'Upload failed. Please try again.');
          setIsUploading(false);
          setProgressLabel('');
          return;
        }

        setProgressLabel('');
        setIsUploading(false);
        onUploaded(data as UploadResult);
      } catch (err) {
        setIsUploading(false);
        setProgressLabel('');
        setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      }
    },
    [onUploaded],
  );

  // ── File input + drag handlers ──────────────────────────────────────
  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) doUpload(file);
    // allow re-selecting the same file after a failed upload
    e.currentTarget.value = '';
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) doUpload(file);
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const onDragLeave = () => setIsDragging(false);

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <section className="relative min-h-[calc(100vh-64px)] bg-cream overflow-hidden">
      {/* Amber glow accent — GSAP feel */}
      <div
        className="absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-amber/20 blur-[120px] pointer-events-none"
        aria-hidden
      />
      <div
        className="absolute bottom-0 -left-40 w-[500px] h-[500px] rounded-full bg-amber/10 blur-[120px] pointer-events-none"
        aria-hidden
      />

      <div className="relative max-w-4xl mx-auto px-6 py-16 md:py-24">
        <div data-enter className="label-amber mb-6">
          {eyebrow}
        </div>

        <h1
          data-enter
          className="font-display text-display-lg italic text-ink leading-[0.98] text-balance"
        >
          {headline ?? (
            <>
              Upload your resume.{' '}
              <span className="underline-amber">Watch it come alive.</span>
            </>
          )}
        </h1>

        <p
          data-enter
          className="text-ink-100 text-lg md:text-xl leading-relaxed mt-6 max-w-2xl"
        >
          {subheadline ??
            'Drop your PDF or DOCX. In seconds the AI extracts every skill, project, and experience — then the entire platform personalizes around you.'}
        </p>

        {/* Dropzone */}
        <div
          ref={dropzoneRef}
          data-enter
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => !isUploading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`
            mt-12 relative rounded-card border-2 border-dashed transition-all cursor-pointer
            ${
              isDragging
                ? 'border-amber bg-amber/5 scale-[1.01]'
                : 'border-cream-300 bg-white/50 hover:bg-white hover:border-ink'
            }
            ${isUploading ? 'pointer-events-none opacity-90' : ''}
            p-10 md:p-16 text-center
          `}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT}
            onChange={onInputChange}
            className="hidden"
            aria-label="Upload resume file"
          />

          {!isUploading ? (
            <>
              <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-cream-200 flex items-center justify-center">
                <Upload className="w-6 h-6 text-ink" />
              </div>
              <p className="font-display text-2xl md:text-3xl italic text-ink mb-2">
                {isDragging ? 'Drop it here' : 'Drag and drop your resume'}
              </p>
              <p className="text-sm text-ink-100 mb-6">
                or click to browse — PDF or DOCX, up to 5MB
              </p>

              <button
                ref={ctaRef}
                type="button"
                data-magnetic
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="btn-amber text-base"
              >
                <FileText className="w-4 h-4" />
                Choose file
              </button>

              <p className="text-xs text-ink-100 mt-8 flex items-center justify-center gap-2">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                Encrypted at rest. DPDP Act + GDPR compliant. You can delete it anytime.
              </p>
            </>
          ) : (
            <div className="py-4">
              <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-amber/10 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-amber animate-spin" />
              </div>
              <p className="font-display text-2xl md:text-3xl italic text-ink mb-2">
                {progressLabel || 'Working…'}
              </p>
              <p className="text-sm text-ink-100">
                This usually takes 5–15 seconds. Don't close the tab.
              </p>
            </div>
          )}
        </div>

        {error && (
          <div
            data-enter
            role="alert"
            className="mt-5 flex items-start gap-3 p-4 rounded-card border border-danger/20 bg-danger/5 text-danger"
          >
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">Couldn't process that file</p>
              <p className="text-sm text-danger/90 mt-1">{error}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
