// lib/env-validation.ts
// Validates environment variables at startup. Fail fast with clear errors.
// Per PRD §5.2 and §14.2.

import { z } from 'zod';

const envSchema = z.object({
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL'),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  // Database
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid Postgres connection string'),

  // App
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  // AI providers — at least one required
  GROQ_API_KEY: z.string().min(1).optional(),
  COHERE_API_KEY: z.string().min(1).optional(),
  HUGGINGFACE_API_KEY: z.string().min(1).optional(),
  DEFAULT_AI_PROVIDER: z.enum(['groq', 'cohere', 'huggingface']).default('groq'),

  // Local fine-tuned model server (optional — enabled when running 4_serve.py)
  LOCAL_MODEL_URL: z.string().url().optional(),
});

// Don't throw in browser — only server-side
const isServer = typeof window === 'undefined';

function parseEnv() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error('❌ Invalid environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    if (isServer) {
      throw new Error('Invalid environment variables. See logs above.');
    }
  }

  const env = parsed.success ? parsed.data : ({} as z.infer<typeof envSchema>);

  // Warn if no AI providers
  if (isServer) {
    const aiKeys = [env.GROQ_API_KEY, env.COHERE_API_KEY, env.HUGGINGFACE_API_KEY].filter(Boolean);
    if (aiKeys.length === 0) {
      console.warn(
        '⚠️  No AI provider keys found. Generative features will use hardcoded fallbacks.',
      );
    }
  }

  return env;
}

export const env = parseEnv();

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function hasGroq(): boolean {
  return Boolean(process.env.GROQ_API_KEY);
}

export function hasCohere(): boolean {
  return Boolean(process.env.COHERE_API_KEY);
}

export function hasHuggingFace(): boolean {
  return Boolean(process.env.HUGGINGFACE_API_KEY);
}

export function hasLocalModel(): boolean {
  return Boolean(process.env.LOCAL_MODEL_URL);
}
