import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { FastifyInstance } from 'fastify'
import { Queue, Worker } from 'bullmq'
import { createServer } from '../../src/server'
import { TestFactory, TestAssertions } from '../utils/factories'
import { getBlofinMock, resetBlofinMock } from '../fixtures/blofin-mock'
import jwt from 'jsonwebtoken'

describe('Execution Pipeline Integration', () => {
  let server: FastifyInstance
  let queue: Queue
  let worker: Worker
  let authToken: string
  let userId: string
  let blofinMock: ReturnType<typeof getBlofinMock>
  
  beforeAll(async () => {
    // Initialize server
    server = await createServer()
    await server.ready()
    
    // Initialize queue
    queue = new Queue('trade-execution-test', {
      connection: global.testUtils.redis
    })
    
    // Initialize Blofin mock
    blofinMock = getBlofinMock()
    
    // Mock the Blofin client in the server
    vi.mock('@happetrade/adapters-blofin', () => ({
      BlofinRestClient: vi.fn(() => blofinMock.createRestClient()),
      BlofinWsClient: vi.fn(() => blofinMock.createWsClient())
    }))
    
    // Create test user with API key
    const user = await global.testUtils.createUser()
    userId = user.id
    
    // Create API key for user
    await global.testUtils.prisma.apiKey.create({
      data: TestFactory.createApiKey(userId)
    })
    
    // Create policy for user
    await global.testUtils.createPolicy(userId)
    
    // Generate auth token
    authToken = jwt.sign(
      { userId, email: user.email },
      process.env.JWT_SECRET || 'test-jwt-secret-key-for-testing-only'
    )
    
    // Create worker to process jobs
    worker = new Worker(
      'trade-execution-test',
      async (job) => {
        // Simulate executor processing
        const { type, data } = job
        
        switch (type) {
          case 'execute-market':
          case 'execute-limit':
            // Simulate order placement
            const restClient = blofinMock.createRestClient()
            const orderResult = await restClient.placeOrder(data)
            
            // Update database
            await global.testUtils.prisma.order.create({
              data: {
                userId: data.userId,
                tradeCardId: data.tradeCardId,
                exchange: 'BLOFIN',
                exchangeOrderId: orderResult.data.orderId,
                clientOid: orderResult.data.clientOrderId,
                symbol: data.symbol,
                side: data.side,
                type: data.type,
                price: data.price,
                quantity: data.quantity,
                status: 'OPEN'
              }
            })
            
            // Simulate fill after delay
            setTimeout(async () => {
              await blofinMock.fillOrder(orderResult.data.clientOrderId)
            }, 100)
            
            return orderResult
            
          case 'execute-grid':
            // Simulate grid order placement
            const gridOrders = []
            for (let i = 0; i < data.grids; i++) {
              const price = data.range[0] + (data.range[1] - data.range[0]) * (i / data.grids)
              const order = await restClient.placeOrder({
                symbol: data.symbol,
                side: 'BUY',
                type: 'LIMIT',
                price,
                quantity: data.amount / data.grids / price,
                postOnly: true
              })
              gridOrders.push(order)
            }
            return { orders: gridOrders }
            
          case 'cancel-order':
            return await restClient.cancelOrder(data)
            
          case 'panic-close':
            // Cancel all open orders
            const openOrders = blofinMock.getState().orders.filter(o => o.status === 'OPEN')
            for (const order of openOrders) {
              await restClient.cancelOrder({ orderId: order.orderId })
            }
            // Close all positions
            const positions = blofinMock.getState().positions
            for (const position of positions) {
              await restClient.placeOrder({
                symbol: position.symbol,
                side: position.side === 'LONG' ? 'SELL' : 'BUY',
                type: 'MARKET',
                quantity: position.contracts
              })
            }
            return { cancelled: openOrders.length, closed: positions.length }
            
          default:
            throw new Error(`Unknown job type: ${type}`)
        }
      },
      { connection: global.testUtils.redis }
    )
  })
  
  afterAll(async () => {
    await worker?.close()
    await queue?.close()
    await server?.close()
  })
  
  beforeEach(async () => {
    resetBlofinMock()
    await queue.obliterate({ force: true })
  })
  
  describe('Trade Card Approval Flow', () => {
    it('should execute complete approval flow', async () => {
      // Create trade card
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      // Approve trade card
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
      
      // Verify trade card updated
      expect(body.tradeCard.state).toBe('EXECUTING')
      expect(body.tradeCard.executionParams).toEqual({
        amount: 1000,
        leverage: 2
      })
      
      // Verify job created in queue
      const jobs = await queue.getJobs(['waiting', 'active'])
      expect(jobs).toHaveLength(1)
      expect(jobs[0].name).toBe('execute-grid')
      expect(jobs[0].data.tradeCardId).toBe(tradeCard.id)
      
      // Process the job
      await worker.run()
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200))
      
      // Verify orders created in database
      const orders = await global.testUtils.prisma.order.findMany({
        where: { tradeCardId: tradeCard.id }
      })
      
      expect(orders.length).toBeGreaterThan(0)
      orders.forEach(order => {
        TestAssertions.assertOrderValid(order)
        expect(order.status).toMatch(/OPEN|FILLED/)
      })
      
      // Verify trade card state updated
      const updatedCard = await global.testUtils.prisma.tradeCard.findUnique({
        where: { id: tradeCard.id }
      })
      expect(updatedCard?.state).toBe('EXECUTING')
    })
    
    it('should handle grid strategy execution', async () => {
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL',
        playbook: 'NEUTRAL_GRID',
        params: {
          range: [30000, 35000],
          grids: 10,
          spacing: 'geometric',
          leverage: 2
        }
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
      
      // Wait for job processing
      const jobs = await queue.getJobs(['waiting'])
      expect(jobs[0].name).toBe('execute-grid')
      expect(jobs[0].data.grids).toBe(10)
      expect(jobs[0].data.range).toEqual([30000, 35000])
    })
    
    it('should handle momentum strategy execution', async () => {
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL',
        playbook: 'MOMENTUM',
        params: {
          entry: 32000,
          tp: [33000, 34000, 35000],
          sl: 30000,
          leverage: 3
        }
      })
      
      const response = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: {
          amount: 500,
          leverage: 3
        }
      })
      
      expect(response.statusCode).toBe(200)
      
      const jobs = await queue.getJobs(['waiting'])
      expect(jobs[0].name).toBe('execute-market')
      expect(jobs[0].data.type).toBe('MARKET')
    })
  })
  
  describe('Order Status Updates', () => {
    it('should track order fills and update status', async () => {
      // Create and approve trade card
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL',
        params: {
          range: [30000, 31000],
          grids: 2
        }
      })
      
      await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: { amount: 100 }
      })
      
      // Process jobs
      await worker.run()
      await new Promise(resolve => setTimeout(resolve, 100))
      
      // Simulate order fills
      const mockOrders = blofinMock.getState().orders
      for (const order of mockOrders) {
        await blofinMock.fillOrder(order.clientOrderId)
      }
      
      // Check order status via API
      const response = await server.inject({
        method: 'GET',
        url: `/orders?tradeCardId=${tradeCard.id}`,
        headers: {
          authorization: `Bearer ${authToken}`
        }
      })
      
      expect(response.statusCode).toBe(200)
      const orders = JSON.parse(response.body).orders
      
      expect(orders.length).toBeGreaterThan(0)
      orders.forEach((order: any) => {
        expect(order.status).toBe('FILLED')
      })
    })
  })
  
  describe('Panic Command', () => {
    it('should cancel all orders and close positions', async () => {
      // Setup: Create some open orders
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'EXECUTING'
      })
      
      // Add some test orders
      const restClient = blofinMock.createRestClient()
      await restClient.placeOrder({
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      await restClient.placeOrder({
        symbol: 'ETHUSDT',
        side: 'SELL',
        type: 'LIMIT',
        price: 2000,
        quantity: 0.1
      })
      
      // Execute panic
      const response = await server.inject({
        method: 'POST',
        url: '/orders/panic',
        headers: {
          authorization: `Bearer ${authToken}`
        },
        payload: {
          reason: 'Test panic'
        }
      })
      
      expect(response.statusCode).toBe(200)
      
      // Verify panic job created
      const jobs = await queue.getJobs(['waiting', 'active'])
      const panicJob = jobs.find(j => j.name === 'panic-close')
      expect(panicJob).toBeDefined()
      expect(panicJob?.opts.priority).toBe(1) // High priority
      
      // Process panic job
      await worker.run()
      await new Promise(resolve => setTimeout(resolve, 100))
      
      // Verify all orders cancelled
      const mockState = blofinMock.getState()
      const openOrders = mockState.orders.filter(o => o.status === 'OPEN')
      expect(openOrders).toHaveLength(0)
      
      // Verify audit log created
      const audit = await global.testUtils.prisma.audit.findFirst({
        where: {
          userId,
          action: 'PANIC_CLOSE'
        }
      })
      
      expect(audit).toBeDefined()
      expect(audit?.metadata).toMatchObject({
        reason: 'Test panic'
      })
    })
  })
  
  describe('Idempotency', () => {
    it('should prevent duplicate order submissions', async () => {
      const tradeCard = await global.testUtils.createTradeCard(userId, {
        state: 'AWAITING_APPROVAL'
      })
      
      // First approval
      const response1 = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`,
          'x-idempotency-key': 'test-key-123'
        },
        payload: {
          amount: 1000
        }
      })
      
      expect(response1.statusCode).toBe(200)
      
      // Duplicate approval with same idempotency key
      const response2 = await server.inject({
        method: 'POST',
        url: `/trade-cards/${tradeCard.id}/approve`,
        headers: {
          authorization: `Bearer ${authToken}`,
          'x-idempotency-key': 'test-key-123'
        },
        payload: {
          amount: 1000
        }
      })
      
      // Should return same response
      expect(response2.statusCode).toBe(200)
      expect(response2.body).toBe(response1.body)
      
      // Verify only one job created
      const jobs = await queue.getJobs(['waiting', 'active', 'completed'])
      expect(jobs).toHaveLength(1)
    })
    
    it('should use client OID for order idempotency', async () => {
      const clientOid = `happe_tc123_grid_1_${Date.now()}`
      
      // Place order with client OID
      const restClient = blofinMock.createRestClient()
      const order1 = await restClient.placeOrder({
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01,
        clientOid
      })
      
      // Try to place duplicate order
      await expect(
        restClient.placeOrder({
          symbol: 'BTCUSDT',
          side: 'BUY',
          type: 'LIMIT',
          price: 30000,
          quantity: 0.01,
          clientOid
        })
      ).rejects.toThrow('Duplicate client order ID')
      
      // Verify only one order exists
      const orders = blofinMock.getState().orders
      const matchingOrders = orders.filter(o => o.clientOrderId === clientOid)
      expect(matchingOrders).toHaveLength(1)
    })
  })
})