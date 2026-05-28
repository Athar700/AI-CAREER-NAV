// components/auth/AuthForm.tsx

'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { createClient } from '@/lib/supabase/client';
import { motion } from 'framer-motion';

type Mode = 'signin' | 'signup';

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const nextPath = searchParams.get('next') ?? (mode === 'signup' ? '/welcome' : '/dashboard');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === 'signup') {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${nextPath}`,
          },
        });
        if (signUpError) throw signUpError;

        // If email confirmation is disabled in Supabase, the session is returned
        // immediately — auto sign in and redirect. Otherwise fall back to email flow.
        if (signUpData.session) {
          await fetch('/api/auth/ensure-profile', { method: 'POST' });
          toast.success('Account created! Welcome to Sensei.AI 🎉');
          router.push(nextPath);
          router.refresh();
          return;
        }

        toast.success('Account created! Check your email to confirm, then sign in.');
        router.push('/auth/signin');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        // Ensure User row exists (race-safe with callback)
        await fetch('/api/auth/ensure-profile', { method: 'POST' });

        toast.success('Welcome back!');
        router.push(nextPath);
        router.refresh();
      }
    } catch (err: any) {
      toast.error(err?.message ?? 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${nextPath}` },
      });
      if (error) throw error;
    } catch (err: any) {
      toast.error(err?.message ?? 'Google sign-in failed');
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      <div className="space-y-2">
        <Link href="/" className="md:hidden inline-flex items-center gap-2 mb-4">
          <div className="w-7 h-7 rounded-md bg-ink flex items-center justify-center">
            <span className="text-amber font-black text-sm">S</span>
          </div>
          <span className="font-display text-xl italic tracking-tight text-ink">Sensei.AI</span>
        </Link>

        <h2 className="font-display text-4xl md:text-5xl italic text-ink leading-none">
          {mode === 'signup' ? 'Get started.' : 'Welcome back.'}
        </h2>
        <p className="text-ink-100 text-sm">
          {mode === 'signup'
            ? 'Create an account to start your career plan.'
            : 'Sign in to continue your career journey.'}
        </p>
      </div>

      {/* Google OAuth */}
      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading}
        className="w-full flex items-center justify-center gap-3 bg-white border border-cream-300 rounded-btn px-4 py-3 text-sm font-medium text-ink hover:border-ink transition-all active:scale-[0.99] disabled:opacity-50"
      >
        <svg width="18" height="18" viewBox="0 0 18 18">
          <path
            fill="#4285F4"
            d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
          />
          <path
            fill="#34A853"
            d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
          />
          <path
            fill="#FBBC05"
            d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
          />
          <path
            fill="#EA4335"
            d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
          />
        </svg>
        Continue with Google
      </button>

      <div className="flex items-center gap-4">
        <div className="flex-1 h-px bg-cream-300" />
        <span className="text-xs text-ink-100 uppercase tracking-widest">or</span>
        <div className="flex-1 h-px bg-cream-300" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'signup' && (
          <div className="space-y-1.5">
            <label htmlFor="name" className="text-xs font-semibold uppercase tracking-wider text-ink-200">
              Full name
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="input-field"
              placeholder="Your name"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="email" className="text-xs font-semibold uppercase tracking-wider text-ink-200">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="input-field"
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="text-xs font-semibold uppercase tracking-wider text-ink-200">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            className="input-field"
            placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
          />
        </div>

        <button type="submit" disabled={loading} className="btn-amber w-full py-3.5 text-base">
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-ink border-t-transparent rounded-full animate-spin" />
              {mode === 'signup' ? 'Creating account…' : 'Signing in…'}
            </span>
          ) : mode === 'signup' ? (
            'Create account →'
          ) : (
            'Sign in →'
          )}
        </button>
      </form>

      <div className="text-center text-sm text-ink-100">
        {mode === 'signup' ? (
          <>
            Already have an account?{' '}
            <Link href="/auth/signin" className="text-ink font-semibold hover:text-amber underline underline-offset-4">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New here?{' '}
            <Link href="/auth/signup" className="text-ink font-semibold hover:text-amber underline underline-offset-4">
              Create an account
            </Link>
          </>
        )}
      </div>
    </motion.div>
  );
}
