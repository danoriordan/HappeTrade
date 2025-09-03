import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { FastifyInstance } from 'fastify'
import { Queue, Worker } from 'bullmq'
import Redis from 'ioredis'
import { createServer } from '../../src/server'
import { TestFactory } from '../utils/factories'
import { getBlofinMock, resetBlofinMock } from '../fixtures/blofin-mock'
import jwt from 'jsonwebtoken'

describe('Error Scenarios Integration', () => {
  let server: FastifyInstance
  let queue: Queue
  let worker: Worker
  let authToken: string
  let userId: string
  let blofinMock: ReturnType<typeof getBlofinMock>
  let redis: Redis
  
  beforeAll(async () => {
    redis = global.testUtils.redis
    blofinMock = getBlofinMock()
    
    // Create test user
    const user = await global.testUtils.createUser()
    userId = user.id
    
    // Create API key and policy
    await global.testUtils.prisma.apiKey.create({
      data: TestFactory.createApiKey(userId)
    })
    await global.testUtils.createPolicy(userId)
    
    // Generate auth token
    authToken = jwt.sign(
      { userId, email: user.email },
      process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing-only'
    )
  })
  
  afterAll(async () => {
    await worker?.close()
    await queue?.close()
    await server?.close()
  })
  
  beforeEach(async () => {
    resetBlofinMock()
    
    // Reset server and queue for each test
    if (server) await server.close()
    if (queue) await queue.close()
    if (worker) await worker.close()
    
    server = await createServer()
    await server.ready()
    
    queue = new Queue('trade-execution-test', {
      connection: redis
    })
  })
  
  describe('API Server Errors', () => {
    it('should handle database connection failure', async () => {
      // Simulate database disconnection
      const originalPrisma = global.testUtils.prisma
      vi.spyOn(global.testUtils.prisma.tradeCard, 'findUnique').mockRejectedValue(
        new Error('Database connection lost')
      )
      
      const response = await server.inject({
        method: 'GET',
        url: '/trade-cards/tc_123',
        headers: {
          authorization: `Bearer ${authToken}`
        }
      })
      
      expect(response.statusCode).toBe(500)
      const body = JSON.parse(response.body)
      expect(body.error).toContain('Internal server error')
      
      // Restore
      vi.restoreAllMocks()
    })
    
    it('should handle invalid JWT token', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/trade-cards',
        headers: {
          authorization: 'Bearer invalid-token'
        }
      })
      
      expect(response.statusCode).toBe(401)
      const body = JSON.parse(response.body)
      expect(body.error).toContain('Unauthorized')
    })
    
    it('should handle missing authentication', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/trade-cards/tc_123/approve',
        payload: { amount: 1000 }
      })
      
      expect(response.statusCode).toBe(401)
      const body = JSON.parse(response.body)
      expect(body.error).toContain('Unauthorized')
    })
    
    it('should handle rate limiting', async () => {
      // Make multiple rapid requests
      const requests = []
      for (let i = 0; i < 15; i++) {
        requests.push(
          server.inject({
            method: 'GET',
            url: '/health',
            headers: {
              'x-forwarded-for': '1.2.3.4'
            }
          })
        )
      }
      
      const responses = await Promise.all(requests)
      
      // Some requests should be rate limited
      const rateLimited = responses.filter(r => r.statusCode === 429)
      if (process.env.RATE_LIMIT_ENABLED !== 'false') {
        expect(rateLimited.length).toBeGreaterThan(0)
      }
    })
    
    it('should handle request validation errors', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/trade-cards/tc_123/approve',
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: {
          amount: -100, // Invalid negative amount
          leverage: 200  // Invalid leverage
        }
      })
      
      expect(response.statusCode).toBe(400)
      const body = JSON.parse(response.body)
      expect(body.error).toBeDefined()
    })
  })
  
  describe('Redis Connection Errors', () => {
    it('should handle Redis disconnection', async () => {
      // Create worker
      worker = new Worker(
        'trade-execution-test',
        async (job) => ({ processed: true }),
        { connection: redis }
      )
      
      // Disconnect Redis temporarily
      const originalRedis = redis
      await redis.disconnect()
      
      // Try to add job - should fail
      await expect(
        queue.add('test-job', { test: true })
      ).rejects.toThrow()
      
      // Reconnect
      await originalRedis.connect()
    })
    
    it('should handle queue operation failures', async () => {
      // Mock queue failure
      vi.spyOn(queue, 'add').mockRejectedValue(
        new Error('Queue operation failed')
      )
      
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      const response = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: { amount: 1000 }
      })
      
      expect(response.statusCode).toBe(500)
      
      vi.restoreAllMocks()
    })
  })
  
  describe('Exchange API Errors', () => {
    it('should handle insufficient balance error', async () => {
      // Set low balance in mock
      blofinMock.reset()
      const restClient = blofinMock.createRestClient()
      
      // Mock insufficient balance
      vi.spyOn(restClient, 'placeOrder').mockRejectedValue(
        new Error('Insufficient balance')
      )
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          return await restClient.placeOrder(job.data)
        },
        { connection: redis }
      )
      
      const job = await queue.add('execute-market', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'MARKET',
        quantity: 1000 // Large quantity
      })
      
      // Wait for job to fail
      await expect(
        job.waitUntilFinished(queue.events)
      ).rejects.toThrow('Insufficient balance')
    })
    
    it('should handle exchange API timeout', async () => {
      const restClient = blofinMock.createRestClient()
      
      // Mock timeout
      vi.spyOn(restClient, 'placeOrder').mockImplementation(async () => {
        await new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Request timeout')), 100)
        })
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          return await restClient.placeOrder(job.data)
        },
        { connection: redis }
      )
      
      const job = await queue.add('execute-limit', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      await expect(
        job.waitUntilFinished(queue.events)
      ).rejects.toThrow('Request timeout')
    })
    
    it('should handle duplicate order rejection', async () => {
      const clientOid = 'happe_test_duplicate_123'
      const restClient = blofinMock.createRestClient()
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          return await restClient.placeOrder({
            ...job.data,
            clientOid
          })
        },
        { connection: redis }
      )
      
      // Place first order
      const job1 = await queue.add('execute-limit', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      await job1.waitUntilFinished(queue.events)
      
      // Try to place duplicate
      const job2 = await queue.add('execute-limit', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      await expect(
        job2.waitUntilFinished(queue.events)
      ).rejects.toThrow('Duplicate client order ID')
    })
    
    it('should handle symbol not found error', async () => {
      const restClient = blofinMock.createRestClient()
      
      vi.spyOn(restClient, 'placeOrder').mockRejectedValue(
        new Error('Symbol not found: INVALID')
      )
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          return await restClient.placeOrder(job.data)
        },
        { connection: redis }
      )
      
      const job = await queue.add('execute-market', {
        symbol: 'INVALID',
        side: 'BUY',
        type: 'MARKET',
        quantity: 0.01
      })
      
      await expect(
        job.waitUntilFinished(queue.events)
      ).rejects.toThrow('Symbol not found')
    })
  })
  
  describe('Database Transaction Errors', () => {
    it('should rollback on transaction failure', async () => {
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      // Mock transaction failure
      vi.spyOn(global.testUtils.prisma, '$transaction').mockRejectedValue(
        new Error('Transaction deadlock')
      )
      
      const response = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: { amount: 1000 }
      })
      
      expect(response.statusCode).toBe(500)
      
      // Verify trade card state unchanged
      const card = await global.testUtils.prisma.tradeCard.findUnique({
        where: { id: tradeCard.id }
      })
      expect(card?.state).toBe('AWAITING_APPROVAL')
      
      vi.restoreAllMocks()
    })
    
    it('should handle concurrent updates', async () => {
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      // Simulate concurrent approval attempts
      const requests = []
      for (let i = 0; i < 3; i++) {
        requests.push(
          server.inject({
            method: 'POST',
            url: `/trade-cards/${tradeCard.id}/approve`,
            headers: {
              authorization: `Bearer ${authToken}`
            },
            payload: { amount: 1000 }
          })
        )
      }
      
      const responses = await Promise.all(requests)
      
      // Only one should succeed
      const successful = responses.filter(r => r.statusCode === 200)
      const failed = responses.filter(r => r.statusCode !== 200)
      
      expect(successful).toHaveLength(1)
      expect(failed.length).toBeGreaterThan(0)
    })
  })
  
  describe('Recovery Mechanisms', () => {
    it('should recover from temporary failures with retry', async () => {
      let attemptCount = 0
      const restClient = blofinMock.createRestClient()
      
      // Mock temporary failure then success
      vi.spyOn(restClient, 'placeOrder').mockImplementation(async (params) => {
        attemptCount++
        if (attemptCount < 3) {
          throw new Error('Temporary network error')
        }
        return {
          code: '0',
          data: {
            orderId: 'recovered-order',
            clientOrderId: params.clientOid || 'recovered-client',
            status: 'OPEN'
          }
        }
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          return await restClient.placeOrder(job.data)
        },
        { connection: redis }
      )
      
      const job = await queue.add('execute-limit', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      }, {
        attempts: 3,
        backoff: {
          type: 'fixed',
          delay: 100
        }
      })
      
      const result = await job.waitUntilFinished(queue.events)
      
      expect(result.data.orderId).toBe('recovered-order')
      expect(attemptCount).toBe(3)
    })
    
    it('should handle partial grid execution failure', async () => {
      const restClient = blofinMock.createRestClient()
      let orderCount = 0
      
      // Fail on 3rd order
      vi.spyOn(restClient, 'placeOrder').mockImplementation(async (params) => {
        orderCount++
        if (orderCount === 3) {
          throw new Error('Order rejected')
        }
        return {
          code: '0',
          data: {
            orderId: `order-${orderCount}`,
            clientOrderId: params.clientOid || `client-${orderCount}`,
            status: 'OPEN'
          }
        }
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          const orders = []
          const failed = []
          
          for (let i = 0; i < job.data.grids; i++) {
            try {
              const order = await restClient.placeOrder({
                symbol: job.data.symbol,
                side: 'BUY',
                type: 'LIMIT',
                price: 30000 + i * 100,
                quantity: 0.01
              })
              orders.push(order)
            } catch (error: any) {
              failed.push({ index: i, error: error.message })
            }
          }
          
          return {
            success: orders,
            failed,
            partial: failed.length > 0
          }
        },
        { connection: redis }
      )
      
      const job = await queue.add('execute-grid', {
        symbol: 'BTCUSDT',
        grids: 5,
        amount: 100
      })
      
      const result = await job.waitUntilFinished(queue.events)
      
      expect(result.success).toHaveLength(4)
      expect(result.failed).toHaveLength(1)
      expect(result.partial).toBe(true)
    })
    
    it('should handle graceful degradation', async () => {
      // Simulate degraded service
      const restClient = blofinMock.createRestClient()
      
      vi.spyOn(restClient, 'getPositions').mockRejectedValue(
        new Error('Service temporarily unavailable')
      )
      
      // Should still be able to place orders
      const order = await restClient.placeOrder({
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      expect(order.data.orderId).toBeDefined()
      
      // Position check fails gracefully
      await expect(restClient.getPositions()).rejects.toThrow('Service temporarily unavailable')
    })
  })
  
  describe('Monitoring and Alerting', () => {
    it('should log critical errors', async () => {
      const logs: any[] = []
      
      // Mock logger
      vi.spyOn(console, 'error').mockImplementation((...args) => {
        logs.push(args)
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          throw new Error('CRITICAL: Exchange connection lost')
        },
        { connection: redis }
      )
      
      const job = await queue.add('test-critical', { test: true }, {
        attempts: 1
      })
      
      try {
        await job.waitUntilFinished(queue.events)
      } catch (error) {
        // Expected to fail
      }
      
      // Verify error was logged
      const criticalLogs = logs.filter(log => 
        log.some(arg => String(arg).includes('CRITICAL'))
      )
      expect(criticalLogs.length).toBeGreaterThan(0)
      
      vi.restoreAllMocks()
    })
    
    it('should track error metrics', async () => {
      const metrics = {
        errors: 0,
        retries: 0,
        failures: 0
      }
      
      worker = new Worker(
        'trade-execution-test',
        async (job) => {
          if (job.attemptsMade > 0) {
            metrics.retries++
          }
          metrics.errors++
          throw new Error('Test error')
        },
        { 
          connection: redis,
          
        }
      )
      
      // Add event listeners
      worker.on('failed', () => {
        metrics.failures++
      })
      
      const job = await queue.add('test-metrics', { test: true }, {
        attempts: 2
      })
      
      try {
        await job.waitUntilFinished(queue.events)
      } catch (error) {
        // Expected to fail
      }
      
      expect(metrics.errors).toBe(2) // Initial + retry
      expect(metrics.retries).toBe(1)
      expect(metrics.failures).toBe(1)
    })
  })
})