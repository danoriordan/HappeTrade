import { z } from 'zod';
import * as dotenv from 'dotenv';

dotenv.config();

const ConfigSchema = z.object({
  redis: z.object({
    url: z.string().default('redis://localhost:6379'),
  }),
  database: z.object({
    url: z.string(),
  }),
  blofin: z.object({
    apiKey: z.string(),
    secretKey: z.string(),
    passphrase: z.string().optional(),
    env: z.enum(['demo', 'production']).default('demo'),
  }),
  engine: z.object({
    scanIntervalMinutes: z.number().default(5),
    symbols: z.array(z.string()).default(['BTCUSDT', 'ETHUSDT']),
    maxConcurrentScans: z.number().default(3),
    opportunityExpiryMinutes: z.number().default(30),
  }),
  strategy: z.object({
    minVolume24h: z.number().default(1000000),
    maxSpreadBps: z.number().default(10),
    minLiquidityUsd: z.number().default(100000),
    gridMinProfitBps: z.number().default(30),
    momentumMinRrRatio: z.number().default(2),
  }),
  monitoring: z.object({
    logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    metricsEnabled: z.boolean().default(true),
    alertWebhookUrl: z.string().optional(),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

export const config: Config = ConfigSchema.parse({
  redis: {
    url: process.env.REDIS_URL,
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  blofin: {
    apiKey: process.env.BLOFIN_API_KEY || '',
    secretKey: process.env.BLOFIN_SECRET_KEY || '',
    passphrase: process.env.BLOFIN_PASSPHRASE,
    env: (process.env.BLOFIN_ENV || 'demo') as 'demo' | 'production',
  },
  engine: {
    scanIntervalMinutes: parseInt(process.env.SCAN_INTERVAL_MINUTES || '5'),
    symbols: process.env.SYMBOLS?.split(',') || ['BTCUSDT', 'ETHUSDT'],
    maxConcurrentScans: parseInt(process.env.MAX_CONCURRENT_SCANS || '3'),
    opportunityExpiryMinutes: parseInt(process.env.OPPORTUNITY_EXPIRY_MINUTES || '30'),
  },
  strategy: {
    minVolume24h: parseFloat(process.env.MIN_VOLUME_24H || '1000000'),
    maxSpreadBps: parseFloat(process.env.MAX_SPREAD_BPS || '10'),
    minLiquidityUsd: parseFloat(process.env.MIN_LIQUIDITY_USD || '100000'),
    gridMinProfitBps: parseFloat(process.env.GRID_MIN_PROFIT_BPS || '30'),
    momentumMinRrRatio: parseFloat(process.env.MOMENTUM_MIN_RR_RATIO || '2'),
  },
  monitoring: {
    logLevel: (process.env.LOG_LEVEL || 'info') as 'debug' | 'info' | 'warn' | 'error',
    metricsEnabled: process.env.METRICS_ENABLED === 'true',
    alertWebhookUrl: process.env.ALERT_WEBHOOK_URL,
  },
});