import { z } from 'zod'

const envSchema = z.object({
  // Bot Configuration
  BOT_TOKEN: z.string().min(1),
  BOT_MODE: z.enum(['polling', 'webhook']).default('polling'),
  WEBHOOK_URL: z.string().url().optional(),
  WEBHOOK_SECRET: z.string().optional(),
  
  // API Configuration
  API_URL: z.string().url().default('http://localhost:3000'),
  API_KEY: z.string().optional(),
  
  // Redis Configuration
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  
  // Database Configuration
  DATABASE_URL: z.string().url(),
  
  // Environment
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  
  // Features
  ENABLE_ANALYTICS: z.coerce.boolean().default(false),
  ENABLE_RATE_LIMITING: z.coerce.boolean().default(true),
  MAX_REQUESTS_PER_MINUTE: z.coerce.number().default(30),
  
  // Telegram Settings
  DEFAULT_LANGUAGE: z.string().default('en'),
  SESSION_TTL_SECONDS: z.coerce.number().default(3600),
  APPROVAL_TIMEOUT_SECONDS: z.coerce.number().default(300)
})

export type Config = z.infer<typeof envSchema>

export function loadConfig(): Config {
  const parsed = envSchema.safeParse(process.env)
  
  if (!parsed.success) {
    console.error('Invalid configuration:', parsed.error.format())
    throw new Error('Invalid configuration')
  }
  
  return parsed.data
}

export const config = loadConfig()