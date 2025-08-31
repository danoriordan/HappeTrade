import { Worker, Queue, Job, QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { OrderProcessor } from './processors/order-processor';
import { BlofinClientManager } from './clients/blofin-manager';
import { MetricsCollector } from './utils/metrics';
import { JobData, JobResult, JobType } from './types';

const logger = createLogger('OrderExecutorWorker');

export interface WorkerConfig {
  concurrency: number;
  maxRetries: number;
  jobTimeout: number;
  metrics?: MetricsCollector;
}

export class OrderExecutorWorker {
  private worker?: Worker;
  private queue: Queue;
  private queueEvents: QueueEvents;
  private prisma: PrismaClient;
  private processor: OrderProcessor;
  private clientManager: BlofinClientManager;
  private redis: Redis;
  private config: WorkerConfig;

  constructor(config: WorkerConfig) {
    this.config = config;
    
    // Initialize Redis connection
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: null,
      enableReadyCheck: false
    });

    // Initialize queue
    this.queue = new Queue('order-execution', {
      connection: this.redis,
      defaultJobOptions: {
        attempts: config.maxRetries,
        backoff: {
          type: 'exponential',
          delay: 2000
        },
        removeOnComplete: 100,
        removeOnFail: 1000
      }
    });

    // Initialize queue events for monitoring
    this.queueEvents = new QueueEvents('order-execution', {
      connection: this.redis.duplicate()
    });

    // Initialize Prisma
    this.prisma = new PrismaClient();

    // Initialize client manager
    this.clientManager = new BlofinClientManager(this.prisma);

    // Initialize processor
    this.processor = new OrderProcessor(
      this.prisma,
      this.clientManager,
      config.metrics
    );
  }

  async start(): Promise<void> {
    // Create worker
    this.worker = new Worker(
      'order-execution',
      async (job: Job<JobData>) => {
        return await this.processJob(job);
      },
      {
        connection: this.redis.duplicate(),
        concurrency: this.config.concurrency,
        lockDuration: this.config.jobTimeout,
        stalledInterval: 30000,
        maxStalledCount: 2
      }
    );

    // Setup event handlers
    this.setupEventHandlers();

    // Setup monitoring
    this.setupMonitoring();

    logger.info({
      message: 'Worker started',
      concurrency: this.config.concurrency,
      maxRetries: this.config.maxRetries
    });
  }

  private async processJob(job: Job<JobData>): Promise<JobResult> {
    const startTime = Date.now();
    
    logger.info({
      message: 'Processing job',
      jobId: job.id,
      type: job.data.type,
      tradeCardId: job.data.tradeCardId
    });

    try {
      let result: JobResult;

      switch (job.data.type) {
        case JobType.EXECUTE_TRADE_CARD:
          result = await this.processor.executeTradeCard(job.data);
          break;

        case JobType.CANCEL_ORDERS:
          result = await this.processor.cancelOrders(job.data);
          break;

        case JobType.CLOSE_POSITIONS:
          result = await this.processor.closePositions(job.data);
          break;

        case JobType.RECONCILE_ORDERS:
          result = await this.processor.reconcileOrders(job.data);
          break;

        case JobType.PANIC:
          result = await this.processor.executePanic(job.data);
          break;

        default:
          throw new Error(`Unknown job type: ${job.data.type}`);
      }

      const duration = Date.now() - startTime;
      
      logger.info({
        message: 'Job completed',
        jobId: job.id,
        type: job.data.type,
        duration,
        success: result.success
      });

      // Record metrics
      if (this.config.metrics) {
        this.config.metrics.recordJob(job.data.type, result.success, duration);
      }

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      logger.error({
        message: 'Job failed',
        jobId: job.id,
        type: job.data.type,
        error: (error as Error).message,
        stack: (error as Error).stack,
        duration
      });

      // Record failure metrics
      if (this.config.metrics) {
        this.config.metrics.recordJob(job.data.type, false, duration);
      }

      throw error;
    }
  }

  private setupEventHandlers(): void {
    if (!this.worker) return;

    this.worker.on('completed', (job: Job) => {
      logger.debug({
        message: 'Job completed event',
        jobId: job.id,
        returnValue: job.returnvalue
      });
    });

    this.worker.on('failed', (job: Job | undefined, error: Error) => {
      logger.error({
        message: 'Job failed event',
        jobId: job?.id,
        error: error.message,
        stack: error.stack
      });
    });

    this.worker.on('stalled', (jobId: string) => {
      logger.warn({
        message: 'Job stalled',
        jobId
      });
    });

    this.worker.on('error', (error: Error) => {
      logger.error({
        message: 'Worker error',
        error: error.message,
        stack: error.stack
      });
    });
  }

  private setupMonitoring(): void {
    // Monitor queue health
    setInterval(async () => {
      try {
        const [waiting, active, completed, failed] = await Promise.all([
          this.queue.getWaitingCount(),
          this.queue.getActiveCount(),
          this.queue.getCompletedCount(),
          this.queue.getFailedCount()
        ]);

        logger.debug({
          message: 'Queue stats',
          waiting,
          active,
          completed,
          failed
        });

        if (this.config.metrics) {
          this.config.metrics.updateQueueStats({
            waiting,
            active,
            completed,
            failed
          });
        }
      } catch (error) {
        logger.error({ message: 'Failed to get queue stats', error: (error as Error).message });
      }
    }, 30000); // Every 30 seconds
  }

  async stop(): Promise<void> {
    logger.info('Stopping worker...');

    if (this.worker) {
      await this.worker.close();
    }

    await this.queueEvents.close();
    await this.queue.close();
    await this.clientManager.cleanup();
    await this.prisma.$disconnect();
    await this.redis.quit();

    logger.info('Worker stopped');
  }

  // Public methods for adding jobs
  async addTradeCardExecution(tradeCardId: string, userId: string): Promise<string> {
    const job = await this.queue.add('execute-trade-card', {
      type: JobType.EXECUTE_TRADE_CARD,
      tradeCardId,
      userId,
      timestamp: new Date()
    });

    logger.info({
      message: 'Trade card execution job added',
      jobId: job.id,
      tradeCardId
    });

    return job.id!;
  }

  async addCancelOrders(userId: string, symbol?: string): Promise<string> {
    const job = await this.queue.add('cancel-orders', {
      type: JobType.CANCEL_ORDERS,
      userId,
      symbol,
      timestamp: new Date()
    });

    logger.info({
      message: 'Cancel orders job added',
      jobId: job.id,
      userId,
      symbol
    });

    return job.id!;
  }

  async addPanic(userId: string): Promise<string> {
    const job = await this.queue.add('panic', {
      type: JobType.PANIC,
      userId,
      timestamp: new Date()
    }, {
      priority: 1 // High priority
    });

    logger.info({
      message: 'Panic job added',
      jobId: job.id,
      userId
    });

    return job.id!;
  }
}