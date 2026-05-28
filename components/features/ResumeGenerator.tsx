'use client';

// components/features/ResumeGenerator.tsx
//
// WOW #2 — AI Resume Generation.
// Gap-aware: only verified skills are used. Missing skills are shown in the
// XAI panel so the user can see exactly what was excluded and why.

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, Download, Copy, Check, Loader2,
  AlertCircle, ChevronDown, ChevronUp, ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';

// ── Types ─────────────────────────────────────────────────────────────────────

type GenerateResult = {
  draftId: string;
  resumeText: string;
  provider: string;
  targetRole: string;
  tone: string;
  reasoning: {
    matched: string[];
    missing: string[];
    weights: Record<string, number>;
    explanation: string;
    readinessScore: number;
  };
  meta: {
    skillsUsed: number;
    skillsBlocked: number;
    source: 'resume' | 'quiz' | 'none';
  };
};

type Tone = 'professional' | 'creative' | 'concise';

// ── Component ─────────────────────────────────────────────────────────────────

export default function ResumeGenerator() {
  const [targetRole, setTargetRole]       = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [tone, setTone]                   = useState<Tone>('professional');
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState<string | null>(null);
  const [result, setResult]               = useState<GenerateResult | null>(null);
  const [copied, setCopied]               = useState(false);
  const [showGaps, setShowGaps]           = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!targetRole.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/resume/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRole: targetRole.trim(),
          jobDescription: jobDescription.trim() || undefined,
          tone,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'Could not generate resume. Try again.');
        return;
      }
      setResult(data as GenerateResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!result?.resumeText) return;
    await navigator.clipboard.writeText(result.resumeText);
    setCopied(true);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    if (!result?.resumeText) return;
    const blob = new Blob([result.resumeText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.targetRole.replace(/\s+/g, '-').toLowerCase()}-resume.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Downloaded');
  }

  return (
    <div className="space-y-8">
      {/* Form */}
      <form onSubmit={handleGenerate} className="card p-6 md:p-8 space-y-6">
        <div>
          <div className="label-amber mb-4 inline-flex">
            <Sparkles className="w-3.5 h-3.5" />
            AI Resume Generation
          </div>
          <h2 className="font-display text-3xl italic text-ink">
            Generate a tailored resume.
          </h2>
          <p className="text-ink-100 text-sm mt-2">
            Only your verified skills will be used. Missing skills are excluded — never hallucinated.
          </p>
        </div>

        {/* Target role */}
        <div>
          <label htmlFor="targetRole" className="label-tag block mb-2">
            Target role *
          </label>
          <input
            id="targetRole"
            type="text"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="e.g. Senior Python Developer, Data Analyst, Product Manager"
            className="input-field w-full"
            required
            maxLength={120}
          />
        </div>

        {/* Tone */}
        <div>
          <p className="label-tag block mb-2">Tone</p>
          <div className="flex flex-wrap gap-2">
            {(['professional', 'creative', 'concise'] as Tone[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTone(t)}
                className={`px-4 py-2 rounded-full text-sm font-medium border transition-all capitalize ${
                  tone === t
                    ? 'bg-ink text-cream border-ink'
                    : 'bg-white text-ink-100 border-cream-300 hover:border-ink hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Job description (optional) */}
        <div>
          <label htmlFor="jd" className="label-tag block mb-2">
            Job description{' '}
            <span className="normal-case text-ink-100 font-normal">(optional — improves tailoring)</span>
          </label>
          <textarea
            id="jd"
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the job description here…"
            rows={5}
            maxLength={3000}
            className="input-field w-full resize-none"
          />
          <p className="text-xs text-ink-100 mt-1 text-right">
            {jobDescription.length}/3000
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-4 rounded-card bg-red-50 border border-red-200 text-red-700 text-sm">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !targetRole.trim()}
          className="btn-amber w-full md:w-auto"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating…
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate resume
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      {/* Result */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="space-y-4"
          >
            {/* Actions bar */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <span className="label-tag">Generated for</span>
                <p className="font-display text-xl italic text-ink mt-1">{result.targetRole}</p>
              </div>
              <div className="flex gap-2">
                <button onClick={handleCopy} className="btn-ghost text-sm">
                  {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button onClick={handleDownload} className="btn-primary text-sm">
                  <Download className="w-4 h-4" />
                  Download .txt
                </button>
              </div>
            </div>

            {/* Resume text */}
            <div className="card p-6">
              <pre className="font-mono text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {result.resumeText}
              </pre>
            </div>

            {/* XAI panel — the "anti-hallucination proof" for the demo */}
            <div className="card overflow-hidden">
              <button
                type="button"
                onClick={() => setShowGaps((v) => !v)}
                className="w-full flex items-center justify-between p-5 text-left hover:bg-cream-50 transition-colors"
              >
                <div>
                  <p className="font-semibold text-ink text-sm">
                    Why this resume — what was included & excluded
                  </p>
                  <p className="text-xs text-ink-100 mt-0.5">
                    Readiness for {result.targetRole}:{' '}
                    <span className="font-semibold text-ink">
                      {result.reasoning.readinessScore}/100
                    </span>
                    {' · '}
                    {result.meta.skillsUsed} skills used{' · '}
                    <span className="text-amber font-medium">
                      {result.meta.skillsBlocked} skills excluded (not in your profile)
                    </span>
                  </p>
                </div>
                {showGaps
                  ? <ChevronUp className="w-4 h-4 text-ink-100 shrink-0" />
                  : <ChevronDown className="w-4 h-4 text-ink-100 shrink-0" />
                }
              </button>

              <AnimatePresence>
                {showGaps && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="overflow-hidden border-t border-cream-300"
                  >
                    <div className="p-5 space-y-5">
                      {/* Explanation */}
                      <p className="text-sm text-ink leading-relaxed">
                        {result.reasoning.explanation}
                      </p>

                      <div className="grid md:grid-cols-2 gap-4">
                        {/* Matched skills — used in resume */}
                        {result.reasoning.matched.length > 0 && (
                          <div>
                            <p className="label-tag mb-2 text-green-700">
                              ✓ Included ({result.reasoning.matched.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {result.reasoning.matched.map((s) => (
                                <span
                                  key={s}
                                  className="px-2.5 py-1 bg-green-50 border border-green-200 rounded-full text-xs text-green-800"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Missing skills — excluded from resume */}
                        {result.reasoning.missing.length > 0 && (
                          <div>
                            <p className="label-tag mb-2 text-red-700">
                              ✗ Excluded — not in your profile ({result.reasoning.missing.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {result.reasoning.missing.map((s) => (
                                <span
                                  key={s}
                                  className="px-2.5 py-1 bg-red-50 border border-red-200 rounded-full text-xs text-red-700"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                            <p className="text-xs text-ink-100 mt-2">
                              Learn these via your{' '}
                              <a href="/roadmap" className="text-amber hover:underline font-medium">
                                roadmap →
                              </a>
                            </p>
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-ink-100 font-mono border-t border-cream-300 pt-3">
                        Provider: {result.provider} · Source: {result.meta.source}
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
