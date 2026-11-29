import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SECRETS_ENCRYPTION_KEY: z.string().default(''),
  DATABASE_URL: z.string().default(''),
  IAPI_BASE_URL: z.string().url().default('https://route.ankitgupta.com.np/v1'),
  IAPI_DEFAULT_MODEL: z.string().min(1).default('Hermes'),
  IAPI_API_KEY: z.string().default(''),
  YOUTUBE_API_KEY: z.string().default(''),
  YOUTUBE_DAILY_QUOTA: z.coerce.number().int().positive().default(10000),
  STORAGE_DIR: z.string().default('./storage'),
  CORS_ORIGINS: csv,
  HEALTH_CHECK_INTERVAL_MIN: z.coerce.number().int().positive().default(15),
  // Open member self-signup. Members join SIGNUP_GYM_ID, or the oldest gym when it is empty.
  SIGNUP_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  SIGNUP_GYM_ID: z.string().default(''),
});

export type Env = z.infer<typeof envSchema>;

/** Parses env once. Secrets stay in this object and are never serialized to clients. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  if (parsed.data.NODE_ENV === 'production' && !parsed.data.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production');
  }
  return Object.freeze(parsed.data);
}
