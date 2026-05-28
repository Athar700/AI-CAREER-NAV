// lib/free-ai-services.ts
//
// PRD §9 — Multi-provider AI with cascading fallback.
// Single entry point for all generative AI calls. Routes to:
//   Local (fine-tuned Qwen2.5-3B)  ->  Groq (Llama 3.1 8B)  ->  Cohere  ->  HuggingFace  ->  Hardcoded fallback
//
// ALL AI endpoints in the app go through this service. Never call provider APIs directly.

import { env, hasGroq, hasCohere, hasHuggingFace, hasLocalModel } from './env-validation';

// ============================================================
// Types
// ============================================================

export type AIMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export type AICallOptions = {
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  // If provided, use this as a safe fallback response when all providers fail
  hardcodedFallback?: string;
  // Set true ONLY for resume generation — routes the call to the fine-tuned local model first.
  // All other features (quiz, roadmap, chat, jobs) must NOT set this — they use Groq.
  useLocalModel?: boolean;
};

export type AIResponse = {
  text: string;
  provider: 'local' | 'groq' | 'cohere' | 'huggingface' | 'fallback';
  fromCache?: boolean;
};

// ============================================================
// Provider: Local fine-tuned model (top priority when running)
// Speaks the same OpenAI-compatible API as Groq — zero format differences.
// Start with: python C:/Users/INTEL/Downloads/AI/4_serve.py
// ============================================================

async function callLocal(opts: AICallOptions): Promise<string> {
  if (!hasLocalModel()) throw new Error('LOCAL_MODEL_URL not configured');
  const url = `${process.env.LOCAL_MODEL_URL}/v1/chat/completions`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: opts.messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 2000,
    }),
    // Generous timeout — model is running locally, first token can be slow
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Local model error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Local model returned empty response');
  return text;
}

// ============================================================
// Provider: Groq (primary cloud)
// ============================================================

async function callGroq(opts: AICallOptions): Promise<string> {
  if (!hasGroq()) throw new Error('GROQ_API_KEY not configured');

  const doCall = async () => {
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: opts.messages,
        temperature: opts.temperature ?? 0.7,
        max_tokens: opts.maxTokens ?? 1024,
        ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
  };

  let response = await doCall();

  // One-shot wait-and-retry on rate limit (TPM is the common case on free tier).
  // Parse the "try again in Xs" hint; cap at 10s.
  if (response.status === 429) {
    const text = await response.text().catch(() => '');
    const match = /try again in (\d+(?:\.\d+)?)s/i.exec(text);
    const waitSec = match ? Math.min(parseFloat(match[1]) + 0.5, 10) : 6;
    console.warn(
      `[ai] Groq 429 rate-limit; retrying once after ${waitSec.toFixed(1)}s`,
    );
    await new Promise((r) => setTimeout(r, waitSec * 1000));
    response = await doCall();
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Groq error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Groq returned empty response');
  return text;
}

// ============================================================
// Provider: Cohere (fallback 1)
// ============================================================

async function callCohere(opts: AICallOptions): Promise<string> {
  if (!hasCohere()) throw new Error('COHERE_API_KEY not configured');

  // Cohere uses a single prompt; flatten our messages
  const systemMsg = opts.messages.find((m) => m.role === 'system')?.content ?? '';
  const conversation = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.content}`)
    .join('\n\n');

  const prompt = [systemMsg, conversation].filter(Boolean).join('\n\n---\n\n');

  const response = await fetch('https://api.cohere.ai/v1/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.COHERE_API_KEY}`,
    },
    body: JSON.stringify({
      // command-r was deprecated Sept 2025; command-r-plus-08-2024 is still free on trial keys
      model: 'command-r-plus-08-2024',
      message: prompt,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 1024,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Cohere error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const text = data.text;
  if (!text) throw new Error('Cohere returned empty response');
  return text;
}

// ============================================================
// Provider: HuggingFace Inference (fallback 2)
// ============================================================

async function callHuggingFace(opts: AICallOptions): Promise<string> {
  if (!hasHuggingFace()) throw new Error('HUGGINGFACE_API_KEY not configured');

  // meta-llama/* is now gated/restricted behind provider routing.
  // Mistral v0.3 is open-weight and reliably served on HF Inference free tier.
  // Use Mistral [INST] chat template.
  const systemMsg = opts.messages.find((m) => m.role === 'system')?.content ?? '';
  const userMsgs = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => (m.role === 'user' ? `[INST] ${m.content} [/INST]` : m.content))
    .join('\n');
  const prompt = systemMsg ? `[INST] ${systemMsg}\n\n${userMsgs.replace(/^\[INST\] /, '')}` : userMsgs;

  const response = await fetch(
    'https://api-inference.huggingface.co/models/mistralai/Mistral-7B-Instruct-v0.3',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.HUGGINGFACE_API_KEY}`,
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          temperature: opts.temperature ?? 0.7,
          max_new_tokens: Math.min(opts.maxTokens ?? 1024, 2048), // HF caps lower than Groq
          return_full_text: false,
        },
      }),
    },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`HuggingFace error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const text = Array.isArray(data) ? data[0]?.generated_text : data.generated_text;
  if (!text) throw new Error('HuggingFace returned empty response');
  return text.trim();
}

// ============================================================
// Main entry point — call this from every AI feature
// ============================================================

export class FreeAIService {
  /**
   * Generate a response using the cascading provider chain.
   * Order: Groq -> Cohere -> HuggingFace -> hardcoded fallback.
   */
  static async generate(opts: AICallOptions): Promise<AIResponse> {
    const providers: Array<['local' | 'groq' | 'cohere' | 'huggingface', () => Promise<string>]> = [];

    // Local fine-tuned model ONLY for resume generation (useLocalModel: true).
    // Quiz, roadmap, chat, jobs — all use Groq. The fine-tuned model was trained
    // on resume data only; using it for other tasks produces degraded results.
    if (opts.useLocalModel && hasLocalModel()) {
      providers.push(['local', () => callLocal(opts)]);
    }

    // Build cloud chain based on configured keys — preferred order
    if (hasGroq()) providers.push(['groq', () => callGroq(opts)]);
    if (hasCohere()) providers.push(['cohere', () => callCohere(opts)]);
    if (hasHuggingFace()) providers.push(['huggingface', () => callHuggingFace(opts)]);

    // If DEFAULT_AI_PROVIDER is set, reorder the cloud providers (local still stays first if present)
    if (env.DEFAULT_AI_PROVIDER && providers.length > 0) {
      const localEntry = providers.find(([name]) => name === 'local');
      const rest = providers.filter(([name]) => name !== 'local');
      rest.sort(([name]) => (name === env.DEFAULT_AI_PROVIDER ? -1 : 1));
      providers.length = 0;
      if (localEntry) providers.push(localEntry);
      providers.push(...rest);
    }

    for (const [name, fn] of providers) {
      try {
        const text = await fn();
        return { text, provider: name };
      } catch (err) {
        console.warn(`[ai] ${name} failed, trying next provider:`, (err as Error).message);
      }
    }

    // All providers failed — hardcoded fallback
    console.error('[ai] all providers failed; returning hardcoded fallback');
    return {
      text:
        opts.hardcodedFallback ??
        "I'm having trouble reaching my AI providers right now. Please try again in a moment.",
      provider: 'fallback',
    };
  }

  /**
   * Generate and parse as JSON. Retries once if first attempt isn't valid JSON.
   */
  static async generateJSON<T = any>(opts: AICallOptions): Promise<{ data: T; provider: AIResponse['provider'] }> {
    const response = await this.generate({ ...opts, jsonMode: true });

    // If every provider failed we got a plain-text hardcoded fallback, not JSON.
    // Signal this clearly so callers can switch to their own structured fallback.
    if (response.provider === 'fallback') {
      const err = new Error(
        'All AI providers are currently unavailable — switch to a local fallback.',
      );
      (err as Error & { code?: string }).code = 'AI_ALL_PROVIDERS_FAILED';
      throw err;
    }

    try {
      // Strip ```json code fences if present
      const clean = response.text.replace(/```json\s*|\s*```/g, '').trim();
      return { data: JSON.parse(clean) as T, provider: response.provider };
    } catch (err) {
      console.warn('[ai] JSON parse failed, attempting to extract JSON substring');
      const match = response.text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
      if (match) {
        try {
          return { data: JSON.parse(match[0]) as T, provider: response.provider };
        } catch {
          /* fall through */
        }
      }
      const parseErr = new Error(
        `AI response was not valid JSON: ${response.text.slice(0, 200)}`,
      );
      (parseErr as Error & { code?: string }).code = 'AI_JSON_PARSE_FAILED';
      throw parseErr;
    }
  }
}
