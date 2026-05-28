'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { motion } from 'framer-motion';
import {
  Upload, Briefcase, GraduationCap, Award,
  FolderOpen, Loader2, User, Target, Map,
} from 'lucide-react';
import AppShell from '@/components/layout/AppShell';

type ProfileData = {
  profile: {
    name: string | null;
    email: string;
    avatarUrl: string | null;
    skills: Array<{ name: string; category?: string; level?: string; confidence?: number }>;
    experience: Array<{ title: string; company: string; startDate?: string; endDate?: string; description?: string }>;
    education: Array<{ degree: string; institution: string; field?: string; year?: string; gpa?: string }>;
    certifications: Array<Record<string, any>>;
    projects: Array<Record<string, any>>;
    hasResume: boolean;
    resumeConfirmed: boolean;
  };
  careerMatch: { primaryCareer: string | null; topCareers: Array<{ path: string; score: number }> } | null;
  roadmap: { careerGoal: string | null; progressPct: number; completedMilestones: number; totalMilestones: number } | null;
  jobActivity: { savedCount: number; appliedCount: number };
};

export default function ProfilePage() {
  const { user } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/profile');
        const json = await res.json();
        if (!res.ok) { setError(json?.error ?? 'Could not load profile.'); return; }
        setData(json);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Network error.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const displayName = data?.profile.name ?? user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'You';

  return (
    <AppShell>
      <div className="min-h-full bg-[#F4F4F5]">
      <main className="max-w-5xl mx-auto px-6 py-8 md:py-12 space-y-8">

        {loading && (
          <div className="flex items-center gap-3 py-12">
            <Loader2 className="w-5 h-5 text-amber animate-spin" />
            <p className="text-ink-100">Loading your profile…</p>
          </div>
        )}

        {error && (
          <div className="card p-6 border-red-200 bg-red-50">
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        )}

        {data && (
          <motion.div
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="space-y-6"
          >
            {/* Identity card */}
            <div className="card p-6 flex items-start justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-ink flex items-center justify-center text-cream font-bold text-xl">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h1 className="font-display text-3xl italic text-ink">{displayName}</h1>
                  <p className="text-sm text-ink-100 mt-0.5">{data.profile.email}</p>
                  <div className="flex items-center gap-3 mt-2 text-xs">
                    <span className={`px-2 py-0.5 rounded-full ${data.profile.hasResume ? 'bg-green-100 text-green-700' : 'bg-[#F4F4F5]-200 text-ink-100'}`}>
                      {data.profile.hasResume ? 'Resume uploaded' : 'No resume'}
                    </span>
                    {data.careerMatch?.primaryCareer && (
                      <span className="px-2 py-0.5 rounded-full bg-amber/10 text-amber font-medium">
                        {data.careerMatch.primaryCareer}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <Link href="/onboarding" className="btn-amber text-sm shrink-0">
                <Upload className="w-4 h-4" />
                {data.profile.hasResume ? 'Re-upload resume' : 'Upload resume'}
              </Link>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { icon: <User className="w-4 h-4" />, label: 'Skills', value: data.profile.skills.length },
                { icon: <Briefcase className="w-4 h-4" />, label: 'Roles', value: data.profile.experience.length },
                { icon: <Target className="w-4 h-4" />, label: 'Jobs saved', value: data.jobActivity.savedCount },
                {
                  icon: <Map className="w-4 h-4" />,
                  label: 'Roadmap',
                  value: data.roadmap ? `${data.roadmap.completedMilestones}/${data.roadmap.totalMilestones}` : '–',
                },
              ].map((stat) => (
                <div key={stat.label} className="card p-4 text-center">
                  <div className="flex justify-center text-amber mb-1">{stat.icon}</div>
                  <p className="font-display text-2xl italic text-ink">{stat.value}</p>
                  <p className="text-xs text-ink-100 mt-0.5">{stat.label}</p>
                </div>
              ))}
            </div>

            {/* Skills */}
            {data.profile.skills.length > 0 && (
              <section className="card p-6 space-y-4">
                <h2 className="font-display text-xl italic text-ink flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber" /> Skills ({data.profile.skills.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {data.profile.skills.map((s) => (
                    <span
                      key={s.name}
                      className="px-3 py-1.5 bg-[#F4F4F5]-100 border border-cream-300 rounded-full text-sm text-ink"
                    >
                      {s.name}
                      {s.level && <span className="ml-1 text-xs text-ink-100">({s.level})</span>}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Experience */}
            {data.profile.experience.length > 0 && (
              <section className="card p-6 space-y-4">
                <h2 className="font-display text-xl italic text-ink flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-amber" /> Experience
                </h2>
                <div className="space-y-4">
                  {data.profile.experience.map((e, i) => (
                    <div key={i} className={i > 0 ? 'pt-4 border-t border-cream-200' : ''}>
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div>
                          <p className="font-semibold text-ink text-sm">{e.title}</p>
                          <p className="text-ink-100 text-sm">{e.company}</p>
                        </div>
                        {(e.startDate || e.endDate) && (
                          <p className="text-xs text-ink-100 shrink-0">
                            {[e.startDate, e.endDate].filter(Boolean).join(' — ')}
                          </p>
                        )}
                      </div>
                      {e.description && (
                        <p className="text-sm text-ink-100 mt-1.5 leading-relaxed">{e.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Education */}
            {data.profile.education.length > 0 && (
              <section className="card p-6 space-y-4">
                <h2 className="font-display text-xl italic text-ink flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-amber" /> Education
                </h2>
                <div className="space-y-3">
                  {data.profile.education.map((e, i) => (
                    <div key={i} className={i > 0 ? 'pt-3 border-t border-cream-200' : ''}>
                      <p className="font-semibold text-ink text-sm">
                        {[e.degree, e.field].filter(Boolean).join(', ')}
                      </p>
                      <p className="text-ink-100 text-sm">{e.institution}</p>
                      <div className="flex items-center gap-3 mt-0.5 text-xs text-ink-100">
                        {e.year && <span>{e.year}</span>}
                        {e.gpa && <span>GPA: {e.gpa}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Projects */}
            {data.profile.projects.length > 0 && (
              <section className="card p-6 space-y-4">
                <h2 className="font-display text-xl italic text-ink flex items-center gap-2">
                  <FolderOpen className="w-5 h-5 text-amber" /> Projects
                </h2>
                <div className="space-y-3">
                  {(data.profile.projects as any[]).map((p: any, i: number) => (
                    <div key={i} className={i > 0 ? 'pt-3 border-t border-cream-200' : ''}>
                      <p className="font-semibold text-ink text-sm">{p.name}</p>
                      {p.description && <p className="text-ink-100 text-sm mt-0.5">{p.description}</p>}
                      {Array.isArray(p.technologies) && p.technologies.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {p.technologies.map((t: string) => (
                            <span key={t} className="px-2 py-0.5 bg-[#F4F4F5]-100 border border-cream-300 rounded text-xs text-ink-100">{t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Certifications */}
            {data.profile.certifications.length > 0 && (
              <section className="card p-6 space-y-4">
                <h2 className="font-display text-xl italic text-ink flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber" /> Certifications
                </h2>
                <div className="space-y-2">
                  {(data.profile.certifications as any[]).map((c: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="text-ink font-medium">{c.name}</span>
                      <span className="text-ink-100 text-xs">{[c.issuer, c.year].filter(Boolean).join(' Â· ')}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Empty state */}
            {!data.profile.hasResume && data.profile.skills.length === 0 && (
              <div className="card p-8 text-center space-y-4">
                <p className="text-ink-100">Your profile is empty. Upload a resume to get started.</p>
                <Link href="/onboarding" className="btn-amber text-sm">
                  <Upload className="w-4 h-4" /> Upload resume
                </Link>
              </div>
            )}
          </motion.div>
        )}
      </main>
      </div>
    </AppShell>
  );
}



