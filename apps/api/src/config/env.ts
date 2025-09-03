import { z } from 'zod';

const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  
  // Database
  DATABASE_URL: z.string(),
  
  // Redis
  REDIS_URL: z.string(),
  
  // JWT
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  
  // API
  API_PREFIX: z.string().default('/api/v1'),
  RATE_LIMIT_MAX: z.coerce.number().default(100),
  RATE_LIMIT_TIMEWINDOW: z.coerce.number().default(60000),
  
  // CORS
  CORS_ORIGIN: z.string().transform(val => val.split(',')),
  CORS_CREDENTIALS: z.coerce.boolean().default(true),
  
  // Webhooks
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  BLOFIN_WEBHOOK_SECRET: z.string().optional(),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().default(30000),
  
  // External Services
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_URL: z.string().url().optional(),
  
  // Blofin
  BLOFIN_API_KEY: z.string().optional(),
  BLOFIN_SECRET_KEY: z.string().optional(),
  BLOFIN_PASSPHRASE: z.string().optional(),
  BLOFIN_DEMO_MODE: z.coerce.boolean().default(true),
  
  // Security
  BCRYPT_ROUNDS: z.coerce.number().default(10),
  API_KEY_PREFIX: z.string().default('hpt_'),
  SESSION_SECRET: z.string().min(32).optional(),
  
  // Monitoring
  METRICS_ENABLED: z.coerce.boolean().default(false),
  TRACING_ENABLED: z.coerce.boolean().default(false),
  SENTRY_DSN: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function validateEnv(): Env {
  if (cachedEnv) return cachedEnv;
  
  const parsed = envSchema.safeParse(process.env);
  
  if (!parsed.success) {
    console.error('Invalid environment variables:');
    console.error(parsed.error.flatten().fieldErrors);
    throw new Error('Invalid environment variables');
  }
  
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getEnv(): Env {
  if (!cachedEnv) {
    return validateEnv();
  }
  return cachedEnv;
}