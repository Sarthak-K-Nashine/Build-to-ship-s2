import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // OmniRoute: one OpenAI-compatible endpoint in front of many free LLM providers.
  LLM_BASE_URL: z.string().optional().default(''),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().default('auto'),
  LLM_MODEL_PLANNER: z.string().optional().default(''),
  LLM_MODEL_GUARD: z.string().optional().default(''),
  LLM_MODEL_REVIEWER: z.string().optional().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(2000).max(55000).default(20000),
  // Gemini direct: fallback when OmniRoute is unreachable.
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GITHUB_TOKEN: z.string().optional().default(''),
  GITHUB_DEMO_REPO: z.string().optional().default(''),
  DEMO_PASSWORD: z.string().min(8).default('ahoy-captain-2026'),
  CORS_ORIGIN: z.string().optional().default(''),
  DEMO_MODE: z
    .string()
    .optional()
    .transform((v) => v === '1' || v === 'true'),
  PORT: z.coerce.number().default(8787),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Validated env, read lazily so unit tests can import modules without a .env. */
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid environment. Copy .env.example to .env and fill it in:\n${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}
