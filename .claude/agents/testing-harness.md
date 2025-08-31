---
name: testing-harness
description: Creates comprehensive test suites, implements recorded fixtures for exchange APIs, builds E2E tests for user flows, and ensures code quality for the HappeTrade MVP. Covers unit, integration, and E2E testing. Use PROACTIVELY.
model: inherit
---

# testing-harness Agent

## Purpose
Creates comprehensive test suites, implements recorded fixtures for exchange APIs, builds E2E tests for user flows, and ensures code quality for the HappeTrade MVP.

## Context
You are building the testing infrastructure that ensures reliability, catches regressions, and validates that all components work correctly both in isolation and together. Tests must cover unit, integration, and E2E scenarios.

## Primary Responsibilities

### 1. Test Infrastructure Setup
- Configure Jest/Vitest for unit tests
- Set up Playwright for E2E tests
- Create test utilities and helpers
- Configure coverage reporting
- Set up test databases

### 2. Unit Test Suites
- Test individual functions and classes
- Mock external dependencies
- Validate business logic
- Test error handling
- Ensure edge cases covered

### 3. Integration Tests
- Test component interactions
- Validate API endpoints
- Test database operations
- Verify message queue flows
- Test WebSocket connections

### 4. E2E Test Scenarios
- Test complete user journeys
- Validate Telegram bot flows
- Test trading workflows
- Verify alert delivery
- Test emergency procedures

### 5. Exchange API Fixtures
- Record real API responses
- Create mock servers
- Handle rate limiting scenarios
- Test error conditions
- Validate idempotency

## Test Configuration

### Vitest Setup

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'test/',
        '*.config.ts',
        '**/types.ts',
        '**/index.ts'
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80
      }
    },
    testTimeout: 10000,
    hookTimeout: 10000,
    pool: 'threads',
    poolOptions: {
      threads: {
        singleThread: true
      }
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@test': path.resolve(__dirname, './test')
    }
  }
})

// test/setup.ts
import { beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { PrismaClient } from '@prisma/client'
import Redis from 'ioredis'

let prisma: PrismaClient
let redis: Redis

beforeAll(async () => {
  // Setup test database
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/happe_test'
  prisma = new PrismaClient()
  
  // Setup test Redis
  redis = new Redis({
    host: 'localhost',
    port: 6379,
    db: 1 // Use different DB for tests
  })
  
  // Run migrations
  await prisma.$executeRaw`CREATE SCHEMA IF NOT EXISTS test`
  
  // Setup global test utilities
  global.testUtils = {
    prisma,
    redis,
    createUser: createTestUser,
    createTradeCard: createTestTradeCard,
    cleanDatabase: cleanTestDatabase
  }
})

afterAll(async () => {
  await prisma.$disconnect()
  await redis.quit()
})

beforeEach(async () => {
  // Start transaction for test isolation
  await prisma.$executeRaw`BEGIN`
})

afterEach(async () => {
  // Rollback transaction
  await prisma.$executeRaw`ROLLBACK`
  
  // Clear Redis
  await redis.flushdb()
})
```

### Test Utilities

```typescript
// test/utils/factories.ts
import { faker } from '@faker-js/faker'
import { User, TradeCard, Order, Policy } from '@prisma/client'

export class TestFactory {
  static createUser(overrides?: Partial<User>): User {
    return {
      id: faker.string.uuid(),
      email: faker.internet.email(),
      telegramId: faker.string.numeric(10),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createPolicy(userId: string, overrides?: Partial<Policy>): Policy {
    return {
      id: faker.string.uuid(),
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
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createTradeCard(userId: string, overrides?: Partial<TradeCard>): TradeCard {
    return {
      id: faker.string.uuid(),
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
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createOrder(userId: string, overrides?: Partial<Order>): Order {
    return {
      id: faker.string.uuid(),
      userId,
      exchange: 'BLOFIN',
      symbol: 'BTCUSDT',
      clientOid: `happe_${faker.string.alphanumeric(10)}`,
      type: 'LIMIT',
      side: 'BUY',
      price: faker.number.float({ min: 20000, max: 40000 }),
      quantity: faker.number.float({ min: 0.001, max: 1 }),
      status: 'OPEN',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
}

// test/utils/assertions.ts
export function assertTradeCardValid(tradeCard: TradeCard): void {
  expect(tradeCard.id).toBeDefined()
  expect(tradeCard.symbol).toMatch(/^[A-Z]+USDT$/)
  expect(tradeCard.playbook).toMatch(/^(NEUTRAL_GRID|MOMENTUM)$/)
  expect(tradeCard.params).toBeDefined()
  expect(tradeCard.estimates.margin_needed).toBeGreaterThan(0)
}

export function assertRiskCheckPassed(result: RiskCheckResult): void {
  expect(result.approved).toBe(true)
  expect(result.blocks).toHaveLength(0)
}

export function assertOrderExecuted(order: Order): void {
  expect(order.status).toBe('FILLED')
  expect(order.filledQty).toBeGreaterThan(0)
  expect(order.avgPrice).toBeGreaterThan(0)
}
```

## Unit Test Examples

### Risk Guardian Tests

```typescript
// packages/core-policy/src/risk-guardian.test.ts
import { describe, it, expect, beforeEach } from 'vitest'
import { RiskGuardian } from './risk-guardian'
import { TestFactory } from '@test/utils/factories'

describe('RiskGuardian', () => {
  let guardian: RiskGuardian
  let policy: Policy
  let balance: Balance
  
  beforeEach(() => {
    guardian = new RiskGuardian()
    policy = TestFactory.createPolicy('user-1')
    balance = {
      userId: 'user-1',
      available: 10000,
      usedMargin: 1000,
      totalEquity: 11000
    }
  })
  
  describe('validateTrade', () => {
    it('should approve valid trade within limits', async () => {
      const tradeCard = TestFactory.createTradeCard('user-1', {
        estimates: {
          margin_needed: 200, // 2% of available
          per_grid_net_pct: 0.3
        }
      })
      
      const result = await guardian.validateTrade(
        tradeCard,
        balance,
        policy,
        []
      )
      
      expect(result.approved).toBe(true)
      expect(result.blocks).toHaveLength(0)
      expect(result.requiresDoubleConfirm).toBe(false)
    })
    
    it('should block trade exceeding position size limit', async () => {
      const tradeCard = TestFactory.createTradeCard('user-1', {
        estimates: {
          margin_needed: 500 // 5% of available, exceeds 2% limit
        }
      })
      
      const result = await guardian.validateTrade(
        tradeCard,
        balance,
        policy,
        []
      )
      
      expect(result.approved).toBe(false)
      expect(result.blocks).toContainEqual(
        expect.objectContaining({
          code: 'POSITION_SIZE_LIMIT'
        })
      )
    })
    
    it('should warn about high funding rates', async () => {
      const tradeCard = TestFactory.createTradeCard('user-1', {
        rationale: {
          funding: 0.001 // 10 bps, above 8 bp ceiling
        }
      })
      
      const result = await guardian.validateTrade(
        tradeCard,
        balance,
        policy,
        []
      )
      
      expect(result.warnings).toContainEqual(
        expect.objectContaining({
          code: 'HIGH_FUNDING'
        })
      )
    })
    
    it('should require double confirmation for large trades', async () => {
      policy.doubleConfirmPct = 0.03
      
      const tradeCard = TestFactory.createTradeCard('user-1', {
        estimates: {
          margin_needed: 400 // 4% of available
        }
      })
      
      const result = await guardian.validateTrade(
        tradeCard,
        balance,
        policy,
        []
      )
      
      expect(result.requiresDoubleConfirm).toBe(true)
    })
  })
  
  describe('analyzeFees', () => {
    it('should block grid with insufficient spacing', () => {
      const tradeCard = TestFactory.createTradeCard('user-1', {
        playbook: 'NEUTRAL_GRID',
        estimates: {
          per_grid_net_pct: 0.02 // Less than fees + buffer
        }
      })
      
      const result = guardian.analyzeFees(tradeCard, true)
      
      expect(result.block).toBeDefined()
      expect(result.block?.code).toBe('INSUFFICIENT_GRID_SPACING')
    })
  })
})
```

### Exchange Connector Tests

```typescript
// packages/adapters-blofin/src/client.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BlofinRestClient } from './client'
import { mockAxios } from '@test/utils/mocks'

describe('BlofinRestClient', () => {
  let client: BlofinRestClient
  
  beforeEach(() => {
    client = new BlofinRestClient({
      apiKey: 'test-key',
      secretKey: 'test-secret',
      passphrase: 'test-pass',
      isDemo: true
    })
    
    mockAxios.reset()
  })
  
  describe('placeOrder', () => {
    it('should place order with correct parameters', async () => {
      const orderRequest = {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        quantity: 0.1,
        price: 30000,
        clientOid: 'happe_test_123',
        postOnly: true
      }
      
      mockAxios.onPost('/api/v1/trade/order').reply(200, {
        code: '0',
        data: {
          orderId: 'order-123',
          clientOrderId: 'happe_test_123',
          status: 'OPEN'
        }
      })
      
      const response = await client.placeOrder(orderRequest)
      
      expect(response.orderId).toBe('order-123')
      expect(response.clientOrderId).toBe('happe_test_123')
      expect(response.status).toBe('OPEN')
      
      // Verify request was sent correctly
      expect(mockAxios.history.post[0].data).toMatchObject({
        symbol: 'BTCUSDT',
        side: 'BUY',
        orderType: 'LIMIT',
        size: '0.1',
        price: '30000',
        clientOrderId: 'happe_test_123',
        postOnly: true
      })
    })
    
    it('should handle API errors correctly', async () => {
      mockAxios.onPost('/api/v1/trade/order').reply(400, {
        code: '31001',
        msg: 'Insufficient balance'
      })
      
      await expect(
        client.placeOrder({
          symbol: 'BTCUSDT',
          side: 'BUY',
          type: 'MARKET',
          quantity: 100
        })
      ).rejects.toThrow('Insufficient balance')
    })
    
    it('should retry on temporary failures', async () => {
      let attempts = 0
      
      mockAxios.onPost('/api/v1/trade/order').reply(() => {
        attempts++
        if (attempts < 3) {
          return [503, { code: '50001', msg: 'System busy' }]
        }
        return [200, { code: '0', data: { orderId: 'success' } }]
      })
      
      const response = await client.placeOrder({
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'MARKET',
        quantity: 0.1
      })
      
      expect(response.orderId).toBe('success')
      expect(attempts).toBe(3)
    })
  })
  
  describe('idempotency', () => {
    it('should prevent duplicate order submissions', async () => {
      const idempotencyManager = client.getIdempotencyManager()
      const clientOid = 'happe_tc123_grid_1_abc'
      
      const order = {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        quantity: 0.1,
        price: 30000,
        clientOid
      }
      
      // Record submission
      idempotencyManager.recordSubmission(clientOid, order, 'tc123')
      
      // Check if already submitted
      expect(idempotencyManager.isAlreadySubmitted(clientOid)).toBe(true)
      
      // Should prevent duplicate submission
      await expect(
        client.placeOrder(order)
      ).rejects.toThrow('Order already submitted')
    })
  })
})
```

## Integration Test Examples

### API Integration Tests

```typescript
// apps/api/test/integration/trade-cards.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { FastifyInstance } from 'fastify'
import { createTestServer } from '@test/utils/server'
import { TestFactory } from '@test/utils/factories'

describe('Trade Cards API', () => {
  let server: FastifyInstance
  let authToken: string
  let userId: string
  
  beforeAll(async () => {
    server = await createTestServer()
    
    // Create test user and authenticate
    const user = await global.testUtils.createUser()
    userId = user.id
    authToken = await authenticateUser(server, user)
  })
  
  afterAll(async () => {
    await server.close()
  })
  
  describe('POST /trade-cards/:id/approve', () => {
    it('should approve trade card and create orders', async () => {
      // Create trade card
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      const response = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: {
          amount: 1000,
          leverage: 2
        }
      })
      
      expect(response.statusCode).toBe(200)
      
      const body = JSON.parse(response.body)
      expect(body.tradeCard.state).toBe('EXECUTING')
      expect(body.orders).toHaveLength(50) // For 50 grid orders
      expect(body.orders[0].status).toBe('PENDING')
    })
    
    it('should enforce risk limits', async () => {
      // Create trade card with high margin requirement
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL',
        estimates: {
          margin_needed: 5000 // 50% of balance
        }
      })
      
      const response = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: {
          amount: 5000
        }
      })
      
      expect(response.statusCode).toBe(400)
      
      const body = JSON.parse(response.body)
      expect(body.error).toContain('exceeds risk limit')
    })
  })
})
```

## E2E Test Examples

### Telegram Bot E2E Tests

```typescript
// apps/bot-telegram/test/e2e/approval-flow.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { TelegramTestClient } from '@test/utils/telegram'
import { TestFactory } from '@test/utils/factories'

describe('Telegram Approval Flow E2E', () => {
  let telegram: TelegramTestClient
  let userId: string
  
  beforeAll(async () => {
    telegram = new TelegramTestClient()
    await telegram.start()
    
    // Setup test user
    const user = TestFactory.createUser()
    userId = user.id
    await telegram.setUser(user)
  })
  
  afterAll(async () => {
    await telegram.stop()
  })
  
  it('should complete full approval flow', async () => {
    // Start conversation
    await telegram.sendMessage('/start')
    let response = await telegram.getLastMessage()
    expect(response.text).toContain('Welcome to HappeTrade')
    
    // Connect exchange
    await telegram.sendMessage('/connect')
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Connect your exchange')
    
    // Simulate opportunity card
    const tradeCard = TestFactory.createTradeCard(userId)
    await telegram.sendOpportunityCard(tradeCard)
    
    response = await telegram.getLastMessage()
    expect(response.text).toContain('BTCUSDT — Neutral Grid')
    expect(response.reply_markup.inline_keyboard).toHaveLength(2)
    
    // Click simulate
    await telegram.clickButton('tc_simulate_' + tradeCard.id)
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Simulation Results')
    
    // Select amount
    await telegram.clickButton('tc_amount_' + tradeCard.id)
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Select Investment Amount')
    
    // Pick 2% amount
    await telegram.clickButton(`tc_setamount_${tradeCard.id}_200`)
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Final Confirmation')
    expect(response.text).toMatch(/Panic Code:.*\d{4}/)
    
    // Execute trade
    await telegram.clickButton(`tc_execute_${tradeCard.id}_200`)
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Trade Executed Successfully')
  })
  
  it('should handle panic command', async () => {
    await telegram.sendMessage('/panic')
    let response = await telegram.getLastMessage()
    
    expect(response.text).toContain('EMERGENCY STOP REQUESTED')
    const panicCode = response.text.match(/PANIC (\d{3})/)?.[1]
    
    // Confirm panic
    await telegram.clickButton(`panic_confirm_${panicCode}`)
    await telegram.sendMessage(`PANIC ${panicCode}`)
    
    response = await telegram.getLastMessage()
    expect(response.text).toContain('Emergency stop executed')
    expect(response.text).toContain('All positions closed')
  })
})
```

## Exchange API Fixtures

### Recording Fixtures

```typescript
// test/fixtures/recorder.ts
import { setupRecorder } from 'nock-record'
import path from 'path'

export class FixtureRecorder {
  private recorder: any
  
  async startRecording(fixtureName: string): Promise<void> {
    const fixturePath = path.join(__dirname, 'recordings', `${fixtureName}.json`)
    
    this.recorder = setupRecorder({
      fixturePath,
      mode: process.env.RECORD_MODE || 'replay', // 'record' | 'replay' | 'live'
      logging: process.env.DEBUG === 'true',
      removeHeaders: ['authorization', 'x-api-key'], // Remove sensitive data
      transformRequest: (body: any) => {
        // Sanitize request data
        if (body.apiKey) body.apiKey = 'REDACTED'
        if (body.secretKey) body.secretKey = 'REDACTED'
        return body
      },
      transformResponse: (body: any) => {
        // Sanitize response data
        if (body.data?.apiKey) body.data.apiKey = 'REDACTED'
        return body
      }
    })
    
    await this.recorder.start()
  }
  
  async stopRecording(): Promise<void> {
    if (this.recorder) {
      await this.recorder.stop()
    }
  }
}

// Usage in tests
describe('Blofin API Tests', () => {
  let recorder: FixtureRecorder
  
  beforeEach(async () => {
    recorder = new FixtureRecorder()
    await recorder.startRecording('blofin-orders')
  })
  
  afterEach(async () => {
    await recorder.stopRecording()
  })
  
  it('should place grid orders', async () => {
    // Test will use recorded fixtures in replay mode
    // Or record new fixtures in record mode
    const client = new BlofinRestClient(config)
    const orders = await client.placeMultipleOrders(gridOrders)
    
    expect(orders).toHaveLength(50)
    orders.forEach(order => {
      expect(order.status).toBe('OPEN')
    })
  })
})
```

## Performance Tests

```typescript
// test/performance/load.test.ts
import { describe, it, expect } from 'vitest'
import autocannon from 'autocannon'

describe('Load Tests', () => {
  it('should handle 100 concurrent trade approvals', async () => {
    const result = await autocannon({
      url: 'http://localhost:3000',
      connections: 100,
      duration: 30,
      requests: [
        {
          method: 'POST',
          path: '/trade-cards/approve',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer test-token'
          },
          body: JSON.stringify({
            tradeCardId: 'test-123',
            amount: 1000
          })
        }
      ]
    })
    
    expect(result.errors).toBe(0)
    expect(result.timeouts).toBe(0)
    expect(result.latency.p99).toBeLessThan(1000) // 99th percentile < 1s
    expect(result.requests.average).toBeGreaterThan(100) // > 100 req/s
  })
  
  it('should handle WebSocket message floods', async () => {
    const ws = new WebSocketLoadTest('ws://localhost:3000/ws')
    
    await ws.connect()
    await ws.sendMessages(1000, 10) // 1000 messages at 10ms intervals
    
    const stats = ws.getStats()
    expect(stats.sent).toBe(1000)
    expect(stats.received).toBe(1000)
    expect(stats.errors).toBe(0)
    expect(stats.avgLatency).toBeLessThan(100)
  })
})
```

## Test Coverage Scripts

```json
// package.json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest watch",
    "test:ui": "vitest --ui",
    "test:coverage": "vitest run --coverage",
    "test:unit": "vitest run --grep unit",
    "test:integration": "vitest run --grep integration",
    "test:e2e": "playwright test",
    "test:load": "vitest run test/performance",
    "test:record": "RECORD_MODE=record vitest run test/fixtures",
    "test:ci": "vitest run --coverage --reporter=junit --outputFile=test-results.xml"
  }
}
```

## Success Criteria
- [ ] All unit tests passing with >80% coverage
- [ ] Integration tests validate component interactions
- [ ] E2E tests cover critical user journeys
- [ ] Exchange API fixtures prevent flaky tests
- [ ] Telegram bot tests validate full flows
- [ ] Performance tests meet latency requirements
- [ ] Test utilities reduce boilerplate
- [ ] CI/CD pipeline runs all test suites
- [ ] Coverage reports generated automatically
- [ ] Tests run in isolated transactions