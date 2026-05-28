'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GraduationCap, MapPin, Star, BookOpen, ThumbsUp,
  Loader2, RefreshCw, ExternalLink, Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import AppShell from '@/components/layout/AppShell';

type CollegeRec = {
  id: string;
  name: string;
  location: string;
  type: string;
  nirfRank?: number;
  courses: string[];
  fees?: string;
  cutoff?: string;
  highlights: string[];
  whyMatch: string;
  website?: string;
  matchScore: number;
  feedback: 'up' | 'down' | null;
};

export default function CollegesPage() {
  useAuth();
  const [colleges, setColleges] = useState<CollegeRec[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/colleges');
      const data = await res.json();
      if (!res.ok) { setError(data?.error ?? 'Could not load colleges.'); return; }
      setColleges(data.colleges ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleSave(collegeId: string) {
    const prev = colleges.find((c) => c.id === collegeId)?.feedback ?? null;
    const next = prev === 'up' ? null : 'up';
    setColleges((all) => all.map((c) => c.id === collegeId ? { ...c, feedback: next } : c));
    try {
      await fetch('/api/colleges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recommendationId: collegeId, feedback: next }),
      });
      if (next === 'up') toast.success('College saved');
    } catch {
      setColleges((all) => all.map((c) => c.id === collegeId ? { ...c, feedback: prev } : c));
    }
  }

  const savedCount = colleges.filter((c) => c.feedback === 'up').length;

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      <main className="max-w-5xl mx-auto px-6 py-8 md:py-12 space-y-8">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="label-amber mb-3 inline-flex"><GraduationCap className="w-3.5 h-3.5" /> College Recommendations</div>
            <h1 className="font-display text-display-md italic text-ink leading-none">
              Matched to your goals.
            </h1>
            <p className="text-ink-100 text-sm mt-2">
              Top Indian institutions ranked for your profile and career direction.
              {savedCount > 0 && <span className="ml-2 text-amber font-medium">{savedCount} saved</span>}
            </p>
          </div>
          <button onClick={() => load(true)} disabled={refreshing || loading} className="btn-ghost text-sm">
            {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Refresh
          </button>
        </div>

        {loading && (
          <div className="card p-12 flex flex-col items-center gap-4">
            <Loader2 className="w-8 h-8 text-amber animate-spin" />
            <p className="text-ink-100">Finding colleges matched to your profile…</p>
          </div>
        )}

        {error && (
          <div className="card p-6 border-red-200 bg-red-50">
            <p className="text-red-700 text-sm">{error}</p>
            <button onClick={() => load()} className="btn-ghost text-sm mt-3">Try again</button>
          </div>
        )}

        {!loading && !error && colleges.length === 0 && (
          <div className="card p-8 text-center space-y-4">
            <p className="text-ink-100">Complete the quiz to get personalized college recommendations.</p>
            <Link href="/quiz" className="btn-amber text-sm">Take the quiz</Link>
          </div>
        )}

        {!loading && !error && colleges.length > 0 && (
          <div className="grid md:grid-cols-2 gap-4">
            <AnimatePresence>
              {colleges.map((col, i) => (
                <motion.div
                  key={col.id}
                  initial={{ opacity: 1, y: 0 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className={`card flex flex-col overflow-hidden transition-all ${col.feedback === 'up' ? 'border-amber' : ''}`}
                >
                  <div className="p-5 flex-1 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber/10 text-amber">
                            {col.matchScore}% match
                          </span>
                          <span className="text-xs text-ink-100 border border-cream-300 px-2 py-0.5 rounded-full">
                            {col.type}
                          </span>
                          {col.nirfRank && (
                            <span className="text-xs text-ink-100 border border-cream-300 px-2 py-0.5 rounded-full">
                              NIRF #{col.nirfRank}
                            </span>
                          )}
                        </div>
                        <h2 className="font-display text-xl italic text-ink leading-tight">{col.name}</h2>
                        <p className="flex items-center gap-1 text-xs text-ink-100 mt-1">
                          <MapPin className="w-3 h-3" /> {col.location}
                        </p>
                      </div>
                      <button
                        onClick={() => handleSave(col.id)}
                        className={`p-2 rounded-full border shrink-0 transition-all ${
                          col.feedback === 'up'
                            ? 'bg-amber text-white border-amber'
                            : 'border-cream-300 text-ink-100 hover:border-amber hover:text-amber'
                        }`}
                        title="Save college"
                      >
                        <Star className={`w-4 h-4 ${col.feedback === 'up' ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    <p className="text-xs text-amber font-medium">{col.whyMatch}</p>

                    {/* Courses */}
                    {col.courses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {col.courses.slice(0, 4).map((c) => (
                          <span key={c} className="flex items-center gap-1 px-2 py-0.5 bg-[#F4F4F5]-100 border border-cream-300 rounded-full text-xs text-ink-100">
                            <BookOpen className="w-3 h-3" /> {c}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Highlights */}
                    {col.highlights.length > 0 && (
                      <ul className="space-y-1">
                        {col.highlights.slice(0, 3).map((h, idx) => (
                          <li key={idx} className="text-xs text-ink-100 flex items-start gap-1.5">
                            <span className="text-amber mt-0.5">•</span> {h}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex items-center justify-between text-xs text-ink-100 pt-1">
                      {col.fees && <span>{col.fees} / year</span>}
                      {col.cutoff && <span className="text-right">{col.cutoff}</span>}
                    </div>
                  </div>

                  {col.website && (
                    <a
                      href={col.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-ink-100 hover:text-ink border-t border-cream-300 hover:bg-[#F4F4F5]-50 transition-colors"
                    >
                      Visit website <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </main>
      </div>
    </AppShell>
  );
}



