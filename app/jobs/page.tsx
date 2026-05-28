'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import AppShell from '@/components/layout/AppShell';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Briefcase, MapPin, DollarSign, ThumbsUp, ThumbsDown,
  RefreshCw, Loader2, ArrowRight, CheckCircle2, XCircle, Upload, ExternalLink,
} from 'lucide-react';

// â”€â”€ Apply link helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function buildApplyLinks(title: string, company: string, location: string) {
  const q = encodeURIComponent(`${title} ${company}`);
  const loc = encodeURIComponent(location.split('/')[0].trim()); // "Bangalore / Remote" → "Bangalore"
  return {
    linkedin: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(`${title} ${company}`)}&location=${loc}`,
    indeed: `https://in.indeed.com/jobs?q=${encodeURIComponent(title)}&l=${loc}`,
    naukri: `https://www.naukri.com/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-jobs-in-${loc.toLowerCase().replace(/[^a-z0-9]+/g, '-')}?title=${encodeURIComponent(title)}`,
    internshala: `https://internshala.com/jobs/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-jobs`,
  };
}
import toast from 'react-hot-toast';

type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  salary?: string;
  type?: string;
  matchScore: number;
  matched: string[];
  missing: string[];
  description: string;
  responsibilities?: string[];
  whyMatch: string;
  feedback: 'up' | 'down' | null;
};

export default function JobsPage() {
  useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<string>('');
  const [hint, setHint] = useState<string>('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/jobs');
      const data = await res.json();
      if (!res.ok) { setError(data?.error ?? 'Could not load jobs.'); return; }
      setJobs(data.jobs ?? []);
      setSource(data.source ?? '');
      setHint(data.hint ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleFeedback(jobId: string, feedback: 'up' | 'down' | null) {
    const prev = jobs.find((j) => j.id === jobId)?.feedback ?? null;
    const next = prev === feedback ? null : feedback;
    setJobs((all) => all.map((j) => j.id === jobId ? { ...j, feedback: next } : j));
    try {
      await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recommendationId: jobId, feedback: next }),
      });
      if (next === 'up') toast.success('Saved to your list');
    } catch {
      setJobs((all) => all.map((j) => j.id === jobId ? { ...j, feedback: prev } : j));
    }
  }

  const savedCount = jobs.filter((j) => j.feedback === 'up').length;

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      <main className="max-w-5xl mx-auto px-6 py-8 md:py-12 space-y-8">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="label-amber mb-3 inline-flex"><Briefcase className="w-3.5 h-3.5" /> Job Recommendations</div>
            <h1 className="font-display text-display-md italic text-ink leading-none">
              Matched to your skills.
            </h1>
            <p className="text-ink-100 text-sm mt-2">
              AI-ranked opportunities based on your verified profile.
              {savedCount > 0 && <span className="ml-2 text-amber font-medium">{savedCount} saved</span>}
            </p>
          </div>
          <button
            onClick={() => load(true)}
            disabled={refreshing || loading}
            className="btn-ghost text-sm"
          >
            {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Refresh
          </button>
        </div>

        {/* States */}
        {loading && (
          <div className="card p-12 flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 text-amber animate-spin" />
            <p className="text-ink-100">Matching jobs to your profile…</p>
          </div>
        )}

        {error && (
          <div className="card p-6 border-red-200 bg-red-50">
            <p className="text-red-700 text-sm">{error}</p>
            <button onClick={() => load()} className="btn-ghost text-sm mt-3">Try again</button>
          </div>
        )}

        {!loading && !error && hint && (
          <div className="card p-8 text-center space-y-4">
            <p className="text-ink-100">{hint}</p>
            <Link href="/onboarding" className="btn-amber text-sm">
              <Upload className="w-4 h-4" /> Upload resume
            </Link>
          </div>
        )}

        {/* Job cards */}
        {!loading && !error && jobs.length > 0 && (
          <div className="space-y-4">
            <AnimatePresence>
              {jobs.map((job, i) => (
                <motion.div
                  key={job.id}
                  initial={{ opacity: 1, y: 0 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className={`card overflow-hidden transition-all ${job.feedback === 'up' ? 'border-amber' : ''}`}
                >
                  <div className="p-5 md:p-6">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span
                            className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                              job.matchScore >= 75
                                ? 'bg-green-100 text-green-700'
                                : job.matchScore >= 50
                                  ? 'bg-amber/10 text-amber'
                                  : 'bg-[#F4F4F5]-200 text-ink-100'
                            }`}
                          >
                            {job.matchScore}% match
                          </span>
                          {job.type && (
                            <span className="text-xs text-ink-100 border border-cream-300 px-2 py-0.5 rounded-full">
                              {job.type}
                            </span>
                          )}
                        </div>
                        <h2 className="font-display text-2xl italic text-ink">{job.title}</h2>
                        <p className="text-ink-100 font-medium text-sm mt-0.5">{job.company}</p>
                        <div className="flex items-center gap-4 mt-1 text-xs text-ink-100 flex-wrap">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {job.location}
                          </span>
                          {job.salary && (
                            <span className="flex items-center gap-1">
                              <DollarSign className="w-3 h-3" /> {job.salary}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleFeedback(job.id, 'up')}
                          className={`p-2 rounded-full border transition-all ${
                            job.feedback === 'up'
                              ? 'bg-amber text-white border-amber'
                              : 'border-cream-300 text-ink-100 hover:border-amber hover:text-amber'
                          }`}
                          title="Save this job"
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleFeedback(job.id, 'down')}
                          className={`p-2 rounded-full border transition-all ${
                            job.feedback === 'down'
                              ? 'bg-red-100 text-red-600 border-red-300'
                              : 'border-cream-300 text-ink-100 hover:border-red-300 hover:text-red-500'
                          }`}
                          title="Not relevant"
                        >
                          <ThumbsDown className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-ink-100 mt-3 leading-relaxed">{job.description}</p>
                    <p className="text-xs text-amber font-medium mt-2">{job.whyMatch}</p>

                    {/* Apply buttons */}
                    <div className="mt-4 flex flex-wrap gap-2">
                      {(() => {
                        const links = buildApplyLinks(job.title, job.company, job.location);
                        return (
                          <>
                            <a
                              href={links.linkedin}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn text-xs font-semibold bg-[#0A66C2] text-white hover:bg-[#004182] transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" /> LinkedIn
                            </a>
                            <a
                              href={links.naukri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn text-xs font-semibold bg-[#FF7555] text-white hover:bg-[#e05e3f] transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" /> Naukri
                            </a>
                            <a
                              href={links.indeed}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn text-xs font-semibold bg-[#2164f3] text-white hover:bg-[#1a4fc7] transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" /> Indeed
                            </a>
                            <a
                              href={links.internshala}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn text-xs font-semibold bg-[#00aeef] text-white hover:bg-[#0092cc] transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" /> Internshala
                            </a>
                          </>
                        );
                      })()}
                    </div>

                    {/* Skills */}
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {job.matched.map((s) => (
                        <span key={s} className="flex items-center gap-1 px-2.5 py-1 bg-green-50 border border-green-200 rounded-full text-xs text-green-800">
                          <CheckCircle2 className="w-3 h-3" /> {s}
                        </span>
                      ))}
                      {job.missing.slice(0, 3).map((s) => (
                        <span key={s} className="flex items-center gap-1 px-2.5 py-1 bg-red-50 border border-red-200 rounded-full text-xs text-red-700">
                          <XCircle className="w-3 h-3" /> {s}
                        </span>
                      ))}
                    </div>

                    {/* Expand / collapse responsibilities */}
                    {job.responsibilities && job.responsibilities.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpanded(expanded === job.id ? null : job.id)}
                        className="text-xs text-ink-100 hover:text-ink mt-3 flex items-center gap-1"
                      >
                        {expanded === job.id ? 'Hide details' : 'View responsibilities'}
                        <ArrowRight className={`w-3 h-3 transition-transform ${expanded === job.id ? 'rotate-90' : ''}`} />
                      </button>
                    )}

                    <AnimatePresence>
                      {expanded === job.id && job.responsibilities && (
                        <motion.ul
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden mt-3 space-y-1.5"
                        >
                          {job.responsibilities.map((r, idx) => (
                            <li key={idx} className="text-sm text-ink-100 flex items-start gap-2">
                              <span className="text-amber mt-1">•</span> {r}
                            </li>
                          ))}
                        </motion.ul>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Close gaps CTA */}
        {!loading && jobs.some((j) => j.missing.length > 0) && (
          <div className="card p-5 flex items-center justify-between flex-wrap gap-3 bg-ink text-cream">
            <div>
              <p className="font-semibold text-sm">Missing some required skills?</p>
              <p className="text-cream/70 text-xs mt-0.5">Generate a roadmap to close the gaps fast.</p>
            </div>
            <Link href="/roadmap" className="btn-amber text-sm shrink-0">
              Build roadmap <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </main>
      </div>
    </AppShell>
  );
}



