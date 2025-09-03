import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { Queue, Worker, Job, QueueEvents } from 'bullmq'
import { TestFactory } from '../utils/factories'
import { getBlofinMock, resetBlofinMock } from '../fixtures/blofin-mock'

describe('Queue Processing Integration', () => {
  let queue: Queue
  let worker: Worker
  let queueEvents: QueueEvents
  let blofinMock: ReturnType<typeof getBlofinMock>
  
  beforeAll(async () => {
    // Initialize queue
    queue = new Queue('trade-execution-test', {
      connection: global.testUtils.redis,
      defaultJobOptions: {
        removeOnComplete: 10,
        removeOnFail: 10,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000
        }
      }
    })
    
    // Initialize queue events listener
    queueEvents = new QueueEvents('trade-execution-test', {
      connection: global.testUtils.redis
    })
    
    // Initialize Blofin mock
    blofinMock = getBlofinMock()
  })
  
  afterAll(async () => {
    await worker?.close()
    await queueEvents?.close()
    await queue?.close()
  })
  
  beforeEach(async () => {
    resetBlofinMock()
    await queue.obliterate({ force: true })
    
    // Reset worker for each test
    if (worker) {
      await worker.close()
    }
  })
  
  describe('Job Types', () => {
    it('should process MARKET order job', async () => {
      const jobData = TestFactory.createJobData('MARKET', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        quantity: 0.01,
        slippageBps: 10
      })
      
      // Create worker
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          expect(job.data.type).toBe('MARKET')
          const restClient = blofinMock.createRestClient()
          return await restClient.placeOrder({
            symbol: job.data.symbol,
            side: job.data.side,
            type: 'MARKET',
            quantity: job.data.quantity
          })
        },
        { connection: global.testUtils.redis }
      )
      
      // Add job
      const job = await queue.add('execute-market', jobData)
      
      // Wait for completion
      await job.waitUntilFinished(queueEvents)
      
      // Verify job completed
      const completedJob = await queue.getJob(job.id!)
      expect(completedJob?.finishedOn).toBeDefined()
      expect(completedJob?.returnvalue).toMatchObject({
        code: '0',
        data: expect.objectContaining({
          orderId: expect.any(String),
          clientOrderId: expect.any(String)
        })
      })
    })
    
    it('should process LIMIT order job', async () => {
      const jobData = TestFactory.createJobData('LIMIT', {
        symbol: 'BTCUSDT',
        side: 'BUY',
        price: 30000,
        quantity: 0.01,
        postOnly: true
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          expect(job.data.type).toBe('LIMIT')
          const restClient = blofinMock.createRestClient()
          return await restClient.placeOrder({
            symbol: job.data.symbol,
            side: job.data.side,
            type: 'LIMIT',
            price: job.data.price,
            quantity: job.data.quantity,
            postOnly: job.data.postOnly
          })
        },
        { connection: global.testUtils.redis }
      )
      
      const job = await queue.add('execute-limit', jobData)
      await job.waitUntilFinished(queueEvents)
      
      expect(job.returnvalue).toBeDefined()
    })
    
    it('should process GRID order jobs', async () => {
      const jobData = TestFactory.createJobData('GRID', {
        symbol: 'BTCUSDT',
        range: [30000, 35000],
        grids: 5,
        spacing: 'geometric',
        amount: 1000
      })
      
      const placedOrders: any[] = []
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          expect(job.data.type).toBe('GRID')
          const { range, grids, amount, symbol } = job.data
          const restClient = blofinMock.createRestClient()
          
          // Calculate grid levels
          const orders = []
          for (let i = 0; i < grids; i++) {
            const price = range[0] + (range[1] - range[0]) * (i / (grids - 1))
            const quantity = (amount / grids) / price
            
            const order = await restClient.placeOrder({
              symbol,
              side: 'BUY',
              type: 'LIMIT',
              price,
              quantity,
              postOnly: true,
              clientOid: `happe_grid_${job.data.tradeCardId}_${i}`
            })
            
            orders.push(order)
            placedOrders.push(order)
          }
          
          return { orders, count: orders.length }
        },
        { connection: global.testUtils.redis }
      )
      
      const job = await queue.add('execute-grid', jobData)
      const result = await job.waitUntilFinished(queueEvents)
      
      expect(result.count).toBe(5)
      expect(placedOrders).toHaveLength(5)
      
      // Verify orders are at correct price levels
      const mockOrders = blofinMock.getState().orders
      expect(mockOrders).toHaveLength(5)
      
      const prices = mockOrders.map(o => o.price).sort((a, b) => a - b)
      expect(prices[0]).toBeCloseTo(30000, 0)
      expect(prices[4]).toBeCloseTo(35000, 0)
    })
    
    it('should process CANCEL order job', async () => {
      // First place an order
      const restClient = blofinMock.createRestClient()
      const order = await restClient.placeOrder({
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        price: 30000,
        quantity: 0.01
      })
      
      const jobData = TestFactory.createJobData('CANCEL', {
        orderId: order.data.orderId,
        symbol: 'BTCUSDT'
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          expect(job.data.type).toBe('CANCEL')
          return await restClient.cancelOrder({
            orderId: job.data.orderId
          })
        },
        { connection: global.testUtils.redis }
      )
      
      const job = await queue.add('cancel-order', jobData)
      await job.waitUntilFinished(queueEvents)
      
      // Verify order cancelled
      const mockOrders = blofinMock.getState().orders
      const cancelledOrder = mockOrders.find(o => o.orderId === order.data.orderId)
      expect(cancelledOrder?.status).toBe('CANCELLED')
    })
    
    it('should process PANIC job with highest priority', async () => {
      // Place some orders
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
      
      const jobData = TestFactory.createJobData('PANIC', {
        reason: 'Test panic'
      })
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          expect(job.data.type).toBe('PANIC')
          
          // Cancel all open orders
          const openOrders = blofinMock.getState().orders.filter(o => o.status === 'OPEN')
          for (const order of openOrders) {
            await restClient.cancelOrder({ orderId: order.orderId })
          }
          
          return {
            cancelled: openOrders.length,
            reason: job.data.reason
          }
        },
        { connection: global.testUtils.redis }
      )
      
      // Add panic job with high priority
      const job = await queue.add('panic-close', jobData, {
        priority: 1
      })
      
      const result = await job.waitUntilFinished(queueEvents)
      
      expect(result.cancelled).toBe(2)
      expect(result.reason).toBe('Test panic')
      
      // Verify all orders cancelled
      const mockOrders = blofinMock.getState().orders
      mockOrders.forEach(order => {
        expect(order.status).toBe('CANCELLED')
      })
    })
  })
  
  describe('Retry Logic', () => {
    it('should retry failed jobs with exponential backoff', async () => {
      let attemptCount = 0
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          attemptCount++
          
          if (attemptCount < 3) {
            throw new Error('Temporary failure')
          }
          
          return { success: true, attempts: attemptCount }
        },
        { connection: global.testUtils.redis }
      )
      
      const job = await queue.add('test-retry', { test: true }, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 100
        }
      })
      
      const result = await job.waitUntilFinished(queueEvents)
      
      expect(result.success).toBe(true)
      expect(result.attempts).toBe(3)
    })
    
    it('should handle permanent failures', async () => {
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          throw new Error('Permanent failure')
        },
        { connection: global.testUtils.redis }
      )
      
      const job = await queue.add('test-fail', { test: true }, {
        attempts: 2,
        backoff: {
          type: 'fixed',
          delay: 100
        }
      })
      
      // Wait for job to fail
      await new Promise<void>((resolve) => {
        queueEvents.on('failed', (jobData) => {
          if (jobData.jobId === job.id) {
            resolve()
          }
        })
      })
      
      const failedJob = await queue.getJob(job.id!)
      expect(failedJob?.failedReason).toContain('Permanent failure')
      expect(failedJob?.attemptsMade).toBe(2)
    })
  })
  
  describe('Idempotency', () => {
    it('should prevent duplicate job execution', async () => {
      const executionCount = new Map<string, number>()
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          const key = `${job.data.type}_${job.data.tradeCardId}`
          const count = (executionCount.get(key) || 0) + 1
          executionCount.set(key, count)
          
          if (count > 1) {
            throw new Error('Duplicate execution detected')
          }
          
          return { executed: true, count }
        },
        { connection: global.testUtils.redis }
      )
      
      const jobData = TestFactory.createJobData('MARKET', {
        tradeCardId: 'tc_123'
      })
      
      // Add same job twice with same ID
      const job1 = await queue.add('execute-market', jobData, {
        jobId: 'unique-job-id-123'
      })
      
      // Should throw error for duplicate job ID
      await expect(
        queue.add('execute-market', jobData, {
          jobId: 'unique-job-id-123'
        })
      ).rejects.toThrow()
      
      // Process job
      const result = await job1.waitUntilFinished(queueEvents)
      expect(result.executed).toBe(true)
      expect(result.count).toBe(1)
    })
  })
  
  describe('Queue Management', () => {
    it('should pause and resume queue processing', async () => {
      let processedCount = 0
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          processedCount++
          return { processed: true }
        },
        { connection: global.testUtils.redis }
      )
      
      // Pause queue
      await queue.pause()
      
      // Add jobs while paused
      await queue.add('test-1', { test: 1 })
      await queue.add('test-2', { test: 2 })
      
      // Wait a bit - jobs should not be processed
      await new Promise(resolve => setTimeout(resolve, 100))
      expect(processedCount).toBe(0)
      
      // Resume queue
      await queue.resume()
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 200))
      expect(processedCount).toBe(2)
    })
    
    it('should respect job priority', async () => {
      const processOrder: string[] = []
      
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          processOrder.push(job.name)
          return { processed: true }
        },
        { connection: global.testUtils.redis }
      )
      
      // Add jobs with different priorities
      await queue.add('low-priority', { test: 1 }, { priority: 10 })
      await queue.add('high-priority', { test: 2 }, { priority: 1 })
      await queue.add('medium-priority', { test: 3 }, { priority: 5 })
      
      // Wait for all jobs to process
      await new Promise(resolve => setTimeout(resolve, 300))
      
      // Verify processing order (lower number = higher priority)
      expect(processOrder[0]).toBe('high-priority')
      expect(processOrder[1]).toBe('medium-priority')
      expect(processOrder[2]).toBe('low-priority')
    })
    
    it('should handle concurrent job processing', async () => {
      const processingTimes: number[] = []
      
      // Create worker with concurrency
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          const start = Date.now()
          await new Promise(resolve => setTimeout(resolve, 100))
          processingTimes.push(Date.now() - start)
          return { processed: true }
        },
        { 
          connection: global.testUtils.redis,
          concurrency: 3
        }
      )
      
      // Add multiple jobs
      const jobs = []
      for (let i = 0; i < 6; i++) {
        jobs.push(queue.add(`job-${i}`, { index: i }))
      }
      
      // Wait for all jobs
      await Promise.all(jobs.map(j => j.then(job => job.waitUntilFinished(queueEvents))))
      
      // With concurrency 3, 6 jobs should complete in ~200ms (2 batches)
      const totalTime = Math.max(...processingTimes)
      expect(totalTime).toBeLessThan(300)
      expect(processingTimes).toHaveLength(6)
    })
  })
  
  describe('Queue Monitoring', () => {
    it('should track job metrics', async () => {
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => {
          if (job.data.fail) {
            throw new Error('Intentional failure')
          }
          return { success: true }
        },
        { connection: global.testUtils.redis }
      )
      
      // Add various jobs
      await queue.add('success-1', { test: 1 })
      await queue.add('success-2', { test: 2 })
      await queue.add('fail-1', { fail: true }, { attempts: 1 })
      
      // Wait for processing
      await new Promise(resolve => setTimeout(resolve, 300))
      
      // Get queue metrics
      const counts = await queue.getJobCounts()
      
      expect(counts.completed).toBeGreaterThanOrEqual(2)
      expect(counts.failed).toBeGreaterThanOrEqual(1)
      expect(counts.waiting).toBe(0)
      expect(counts.active).toBe(0)
    })
    
    it('should clean old jobs', async () => {
      worker = new Worker(
        'trade-execution-test',
        async (job: Job) => ({ processed: true }),
        { connection: global.testUtils.redis }
      )
      
      // Add jobs with cleanup settings
      const jobs = []
      for (let i = 0; i < 5; i++) {
        jobs.push(queue.add(`job-${i}`, { index: i }, {
          removeOnComplete: {
            age: 100, // Remove after 100ms
            count: 2  // Keep only 2 most recent
          }
        }))
      }
      
      // Wait for processing
      await Promise.all(jobs.map(j => j.then(job => job.waitUntilFinished(queueEvents))))
      
      // Wait for cleanup
      await new Promise(resolve => setTimeout(resolve, 200))
      
      // Check remaining jobs
      const completedJobs = await queue.getJobs(['completed'])
      expect(completedJobs.length).toBeLessThanOrEqual(2)
    })
  })
})