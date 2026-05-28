// lib/resume-parser.ts
//
// PRD §6.1 — Resume ingest + AI skill extraction.
// Raw text (pdf-parse / mammoth) -> Groq via FreeAIService -> structured JSON -> Zod validation.
//
// Consumed by:
//   - app/api/resume/upload/route.ts (parse after storage write)
// Feeds:
//   - app/api/resume/confirm/route.ts (writes ResumeProfile with this shape)
//
// Never denormalizes onto User. ResumeProfile is source of truth; UserContext reads it.

import { z } from 'zod';
import { FreeAIService } from './free-ai-services';

// ============================================================
// Zod schemas — shape mirrors ResumeProfile columns
// ============================================================

export const SkillSchema = z.object({
  name: z.string().min(1),
  category: z.enum(['technical', 'soft', 'language', 'tool', 'framework', 'domain']).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'expert']).default('intermediate'),
  confidence: z.number().min(0).max(1).default(0.75),
});

export const ExperienceSchema = z.object({
  title: z.string().default(''),
  company: z.string().default(''),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  duration: z.string().optional(),
  description: z.string().optional(),
});

export const EducationSchema = z.object({
  degree: z.string().default(''),
  institution: z.string().default(''),
  field: z.string().optional(),
  year: z.string().optional(),
  gpa: z.string().optional(),
});

export const ProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  technologies: z.array(z.string()).default([]),
  link: z.string().optional(),
});

export const CertificationSchema = z.object({
  name: z.string().min(1),
  issuer: z.string().optional(),
  year: z.string().optional(),
});

export const LanguageSchema = z.object({
  name: z.string().min(1),
  proficiency: z.string().optional(),
});

export const LinksSchema = z.object({
  linkedin: z.string().optional(),
  github: z.string().optional(),
  portfolio: z.string().optional(),
  other: z.string().optional(),
});

export const ResumeExtractionSchema = z.object({
  fullName: z.string().nullable().default(null),
  contactEmail: z.string().nullable().default(null),
  contactPhone: z.string().nullable().default(null),
  summary: z.string().nullable().default(null),
  skills: z.array(SkillSchema).default([]),
  experience: z.array(ExperienceSchema).default([]),
  education: z.array(EducationSchema).default([]),
  certifications: z.array(CertificationSchema).default([]),
  projects: z.array(ProjectSchema).default([]),
  languages: z.array(LanguageSchema).default([]),
  links: LinksSchema.default({}),
});

export type Skill = z.infer<typeof SkillSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;
export type Education = z.infer<typeof EducationSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type Certification = z.infer<typeof CertificationSchema>;
export type LanguageItem = z.infer<typeof LanguageSchema>;
export type Links = z.infer<typeof LinksSchema>;
export type ResumeExtraction = z.infer<typeof ResumeExtractionSchema>;

// ============================================================
// Raw text extraction (PDF + DOCX)
// ============================================================

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const ALLOWED_EXTS = ['pdf', 'docx'] as const;

export type ResumeFileExt = (typeof ALLOWED_EXTS)[number];

export function resolveExtension(filename: string, mimeType: string): ResumeFileExt {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  if (
    ext === 'docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  throw new Error(`Unsupported file type. Please upload a PDF or DOCX (got: ${mimeType || ext}).`);
}

export async function extractTextFromBuffer(buffer: Buffer, ext: ResumeFileExt): Promise<string> {
  if (ext === 'pdf') {
    // Use pdfjs-dist directly — pdf-parse@2.x exports table-layout utilities, not text extraction.
    // pdfjs-dist is already a transitive dep and supports Node.js via dynamic import.
    const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');

    // Configure the worker so pdfjs-dist doesn't try to spawn a browser worker thread.
    // We point at the bundled worker file; if not found we fall back to empty string
    // which makes pdfjs-dist use its built-in fake-worker path in Node.
    try {
      const path = await import('path');
      const fs = await import('fs');
      const { pathToFileURL } = await import('url');
      const workerPath = path.join(
        process.cwd(),
        'node_modules',
        'pdfjs-dist',
        'build',
        'pdf.worker.mjs',
      );
      GlobalWorkerOptions.workerSrc = fs.existsSync(workerPath)
        ? pathToFileURL(workerPath).href
        : '';
    } catch {
      GlobalWorkerOptions.workerSrc = '';
    }

    const loadingTask = getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
    });

    const doc = await loadingTask.promise;
    const textParts: string[] = [];

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? (item as { str: string }).str : ''))
        .join(' ');
      textParts.push(pageText);
      page.cleanup();
    }

    const text = textParts.join('\n').trim();
    if (text.length < 30) {
      throw new Error('PDF contains too little text — likely image-based or corrupted.');
    }
    return text;
  }

  // DOCX — mammoth is CJS and works correctly
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mammoth = require('mammoth') as {
    extractRawText: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
  };
  const { value } = await mammoth.extractRawText({ buffer });
  const text = (value ?? '').trim();
  if (text.length < 30) {
    throw new Error('DOCX contains too little text — file may be empty or corrupted.');
  }
  return text;
}

// ============================================================
// AI-powered structured extraction
// ============================================================

const SYSTEM_PROMPT = `You are an expert resume parser. You read unstructured resume text and output perfect structured JSON.

Rules:
- Extract EVERY skill mentioned. Include technical skills, frameworks, tools, languages, soft skills, and skills IMPLIED by responsibilities.
- For each skill, assign: category (technical|soft|language|tool|framework|domain), level (beginner|intermediate|advanced|expert), and confidence (0-1 — how strongly the resume supports it).
- Experience: all roles, most recent first. Leave fields empty string if not present — never guess.
- Education: all entries. Include field of study and year when stated.
- Projects: pull every project mentioned, even short ones. Extract technologies used.
- Certifications: include issuer and year when available.
- Languages: spoken/written languages ONLY (not programming languages — those belong in skills).
- Links: extract LinkedIn, GitHub, portfolio, or other URLs mentioned.
- Summary: write a concise 2-3 sentence professional summary. If the resume has one, use/refine it; otherwise infer from experience.
- Return ONLY valid JSON, no markdown fences, no commentary.`;

const SCHEMA_INSTRUCTION = `Return a JSON object with EXACTLY this shape. Use empty arrays or empty strings for missing fields. Never invent data.

{
  "fullName": string | null,
  "contactEmail": string | null,
  "contactPhone": string | null,
  "summary": string | null,
  "skills": [{ "name": string, "category": "technical"|"soft"|"language"|"tool"|"framework"|"domain", "level": "beginner"|"intermediate"|"advanced"|"expert", "confidence": number }],
  "experience": [{ "title": string, "company": string, "startDate": string, "endDate": string, "duration": string, "description": string }],
  "education": [{ "degree": string, "institution": string, "field": string, "year": string, "gpa": string }],
  "certifications": [{ "name": string, "issuer": string, "year": string }],
  "projects": [{ "name": string, "description": string, "technologies": [string], "link": string }],
  "languages": [{ "name": string, "proficiency": string }],
  "links": { "linkedin": string, "github": string, "portfolio": string, "other": string }
}`;

export async function extractStructured(
  rawText: string,
): Promise<{ data: ResumeExtraction; provider: string; modelVersion: string }> {
  // Groq 8B has an 8k context window — keep well under it.
  const truncated = rawText.length > 11000 ? rawText.slice(0, 11000) : rawText;

  const { data: raw, provider } = await FreeAIService.generateJSON<unknown>({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `${SCHEMA_INSTRUCTION}\n\n--- RESUME TEXT ---\n${truncated}`,
      },
    ],
    temperature: 0.2, // low: we want deterministic extraction
    maxTokens: 3500,
    jsonMode: true,
  });

  // Validate with Zod — safeParse so we can salvage partial successes
  const parsed = ResumeExtractionSchema.safeParse(raw);
  if (parsed.success) {
    return {
      data: parsed.data,
      provider,
      modelVersion: `groq-llama-3.1-8b-instant+zod-v1`,
    };
  }

  // Best-effort repair: coerce the object through the schema with defaults
  const repaired = coerceToExtraction(raw);
  const repairedParsed = ResumeExtractionSchema.safeParse(repaired);
  if (repairedParsed.success) {
    console.warn('[resume-parser] schema validation needed repair', parsed.error.flatten());
    return {
      data: repairedParsed.data,
      provider,
      modelVersion: `groq-llama-3.1-8b-instant+zod-repaired`,
    };
  }

  console.error('[resume-parser] extraction failed validation', parsed.error.flatten());
  throw new Error('AI returned malformed resume data. Please try uploading again.');
}

// ============================================================
// Defensive coercion — normalizes common AI-output drift
// ============================================================

function coerceToExtraction(raw: unknown): unknown {
  const r = (raw ?? {}) as Record<string, unknown>;
  const asString = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const asStringOrNull = (v: unknown): string | null => {
    const s = asString(v);
    return s.length > 0 ? s : null;
  };
  const asArray = <T>(v: unknown, map: (x: unknown) => T | null): T[] =>
    Array.isArray(v)
      ? v
          .map(map)
          .filter((x): x is T => x !== null)
      : [];

  return {
    fullName: asStringOrNull(r.fullName),
    contactEmail: asStringOrNull(r.contactEmail),
    contactPhone: asStringOrNull(r.contactPhone),
    summary: asStringOrNull(r.summary),

    skills: asArray(r.skills, (s) => {
      const obj = (s ?? {}) as Record<string, unknown>;
      const name = asString(obj.name);
      if (!name) return null;
      const rawLevel = asString(obj.level).toLowerCase();
      const level =
        (['beginner', 'intermediate', 'advanced', 'expert'] as const).find((l) => l === rawLevel) ??
        'intermediate';
      const rawCat = asString(obj.category).toLowerCase();
      const category =
        (['technical', 'soft', 'language', 'tool', 'framework', 'domain'] as const).find(
          (c) => c === rawCat,
        ) ?? undefined;
      const confidence =
        typeof obj.confidence === 'number' ? Math.max(0, Math.min(1, obj.confidence)) : 0.75;
      return { name, category, level, confidence };
    }),

    experience: asArray(r.experience, (e) => {
      const obj = (e ?? {}) as Record<string, unknown>;
      const title = asString(obj.title);
      const company = asString(obj.company);
      if (!title && !company) return null;
      return {
        title,
        company,
        startDate: asString(obj.startDate) || undefined,
        endDate: asString(obj.endDate) || undefined,
        duration: asString(obj.duration) || undefined,
        description: asString(obj.description) || undefined,
      };
    }),

    education: asArray(r.education, (e) => {
      const obj = (e ?? {}) as Record<string, unknown>;
      const degree = asString(obj.degree);
      const institution = asString(obj.institution);
      if (!degree && !institution) return null;
      return {
        degree,
        institution,
        field: asString(obj.field) || undefined,
        year: asString(obj.year) || undefined,
        gpa: asString(obj.gpa) || undefined,
      };
    }),

    certifications: asArray(r.certifications, (c) => {
      const obj = (c ?? {}) as Record<string, unknown>;
      const name = asString(obj.name);
      if (!name) return null;
      return {
        name,
        issuer: asString(obj.issuer) || undefined,
        year: asString(obj.year) || undefined,
      };
    }),

    projects: asArray(r.projects, (p) => {
      const obj = (p ?? {}) as Record<string, unknown>;
      const name = asString(obj.name);
      if (!name) return null;
      const tech = Array.isArray(obj.technologies)
        ? obj.technologies.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [];
      return {
        name,
        description: asString(obj.description) || undefined,
        technologies: tech,
        link: asString(obj.link) || undefined,
      };
    }),

    languages: asArray(r.languages, (l) => {
      const obj = (l ?? {}) as Record<string, unknown>;
      const name = asString(obj.name);
      if (!name) return null;
      return { name, proficiency: asString(obj.proficiency) || undefined };
    }),

    links: {
      linkedin: asString((r.links as Record<string, unknown>)?.linkedin) || undefined,
      github: asString((r.links as Record<string, unknown>)?.github) || undefined,
      portfolio: asString((r.links as Record<string, unknown>)?.portfolio) || undefined,
      other: asString((r.links as Record<string, unknown>)?.other) || undefined,
    },
  };
}
