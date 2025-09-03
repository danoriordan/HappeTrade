import { beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import Redis from 'ioredis'
import { Queue } from 'bullmq'
import path from 'path'
import dotenv from 'dotenv'

// Load test environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env.test') })

// Global test utilities
declare global {
  var testUtils: {
    prisma: PrismaClient
    redis: Redis
    queue: Queue
    createUser: (overrides?: any) => Promise<any>
    createTradeCard: (userId: string, overrides?: any) => Promise<any>
    createPolicy: (userId: string, overrides?: any) => Promise<any>
    cleanDatabase: () => Promise<void>
    mockBlofin: any
  }
}

let prisma: PrismaClient
let redis: Redis
let queue: Queue

beforeAll(async () => {
  // Setup test database
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://test:test@localhost:5432/happe_test'
  prisma = new PrismaClient({
    log: process.env.DEBUG === 'true' ? ['query', 'error', 'warn'] : ['error']
  })
  
  // Setup test Redis
  redis = new Redis({
    host: process.env.TEST_REDIS_HOST || 'localhost',
    port: parseInt(process.env.TEST_REDIS_PORT || '6379'),
    db: 1, // Use different DB for tests
    maxRetriesPerRequest: 1
  })
  
  // Setup test queue
  queue = new Queue('trade-execution-test', {
    connection: redis,
    defaultJobOptions: {
      removeOnComplete: true,
      removeOnFail: false,
      attempts: 1
    }
  })
  
  // Clear test database
  await cleanTestDatabase()
  
  // Setup global test utilities
  global.testUtils = {
    prisma,
    redis,
    queue,
    createUser,
    createTradeCard,
    createPolicy,
    cleanDatabase: cleanTestDatabase,
    mockBlofin: null // Will be initialized in tests that need it
  }
})

afterAll(async () => {
  await queue.close()
  await redis.quit()
  await prisma.$disconnect()
})

beforeEach(async () => {
  // Clear Redis data
  await redis.flushdb()
  
  // Clear queue
  await queue.obliterate({ force: true })
  
  // Start database transaction for isolation
  if (process.env.USE_TRANSACTIONS === 'true') {
    await prisma.$executeRaw`BEGIN`
  }
})

afterEach(async () => {
  // Rollback transaction
  if (process.env.USE_TRANSACTIONS === 'true') {
    await prisma.$executeRaw`ROLLBACK`
  }
  
  // Clear any remaining jobs
  await queue.obliterate({ force: true })
})

// Test utility functions
async function createUser(overrides: any = {}) {
  return prisma.user.create({
    data: {
      email: `test-${Date.now()}@example.com`,
      telegramId: `${Date.now()}`,
      telegramUsername: `testuser_${Date.now()}`,
      ...overrides
    }
  })
}

async function createTradeCard(userId: string, overrides: any = {}) {
  return prisma.tradeCard.create({
    data: {
      userId,
      symbol: 'BTCUSDT',
      playbook: 'NEUTRAL_GRID',
      params: {
        range: [30000, 35000],
        grids: 50,
        spacing: 'geometric',
        leverage: 2,
        sl: 29000,
        tp: 36000
      },
      rationale: {
        regime: 'sideways',
        atr: 500,
        funding: 0.0001,
        confidence: 0.75
      },
      estimates: {
        per_grid_net_pct: 0.2,
        margin_needed: 1000,
        estimated_apr: 36,
        break_even_grids: 10
      },
      state: 'DRAFT',
      ...overrides
    }
  })
}

async function createPolicy(userId: string, overrides: any = {}) {
  return prisma.policy.create({
    data: {
      userId,
      riskLevel: 'MEDIUM',
      dailyLossLimitPct: 0.02,
      perTradeCapPct: 0.02,
      maxLeverage: 3,
      allowedPlaybooks: ['NEUTRAL_GRID', 'MOMENTUM'],
      makerBias: true,
      fundingCeilingBp: 10,
      slippageBps: 10,
      doubleConfirmPct: 0.05,
      ...overrides
    }
  })
}

async function cleanTestDatabase() {
  // Clean in correct order to respect foreign key constraints
  await prisma.order.deleteMany()
  await prisma.execution.deleteMany()
  await prisma.audit.deleteMany()
  await prisma.tradeCard.deleteMany()
  await prisma.policy.deleteMany()
  await prisma.apiKey.deleteMany()
  await prisma.user.deleteMany()
}