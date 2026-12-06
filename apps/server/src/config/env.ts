import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  HOST: z.string().min(1).default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('*'),
  API_KEY: z.string().optional().default(''),
  PUBLIC_BASE_URL: z.string().optional().default(''),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(12000),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(86400).default(600),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(1000).default(30),
  XHS_COOKIE: z.string().optional().default(''),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

export function loadServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  return EnvSchema.parse(source);
}
