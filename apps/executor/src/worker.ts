import { Worker, Queue, Job, QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { 
  JobName,
  JobData,
  JobResult,
  MarketOrderJobData,
  LimitOrderJobData,
  GridOrdersJobData,
  ExecuteTradeCardJobData,
  CancelOrderJobData,
  CancelAllOrdersJobData,
  ClosePositionJobData,
  PanicCloseAllJobData,
  isMarketOrderJob,
  isLimitOrderJob,
  isGridOrdersJob,
  isExecuteTradeCardJob,
  isPanicCloseAllJob
} from '../../api/src/queues/types';
import { MarketOrderHandler } from './handlers/market-order';
import { LimitOrderHandler } from './handlers/limit-order';
import { GridOrdersHandler } from './handlers/grid-orders';
import { TradeCardHandler } from './handlers/trade-card';
import { CancelOrderHandler } from './handlers/cancel-order';
import { PanicHandler } from './handlers/panic';
import { PositionHandler } from './handlers/position';
import { BlofinClientManager } from './clients/blofin-manager';
import { MetricsCollector } from './utils/metrics';
import { IdempotencyManager } from './utils/idempotency';

const logger = createLogger('executor:worker');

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
  private clientManager: BlofinClientManager;
  private idempotencyManager: IdempotencyManager;
  private redis: Redis;
  private config: WorkerConfig;
  
  // Handlers
  private marketOrderHandler: MarketOrderHandler;
  private limitOrderHandler: LimitOrderHandler;
  private gridOrdersHandler: GridOrdersHandler;
  private tradeCardHandler: TradeCardHandler;
  private cancelOrderHandler: CancelOrderHandler;
  private panicHandler: PanicHandler;
  private positionHandler: PositionHandler;

  constructor(config: WorkerConfig) {
    this.config = config;
    
    // Initialize Redis connection
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      retryStrategy: (times) => Math.min(times * 50, 2000)
    });

    // Initialize queue - MUST match the API queue name
    this.queue = new Queue('trade-execution', {
      connection: this.redis,
      defaultJobOptions: {
        attempts: config.maxRetries,
        backoff: {
          type: 'exponential',
          delay: 2000
        },
        removeOnComplete: {
          age: 3600, // Keep completed jobs for 1 hour
          count: 100 // Keep max 100 completed jobs
        },
        removeOnFail: {
          age: 86400, // Keep failed jobs for 24 hours
          count: 500 // Keep max 500 failed jobs
        }
      }
    });

    // Initialize queue events for monitoring
    this.queueEvents = new QueueEvents('trade-execution', {
      connection: this.redis.duplicate()
    });

    // Initialize Prisma
    this.prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      },
      log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error']
    });

    // Initialize managers
    this.clientManager = new BlofinClientManager(this.prisma);
    this.idempotencyManager = new IdempotencyManager(this.redis);

    // Initialize handlers
    this.marketOrderHandler = new MarketOrderHandler(
      this.prisma,
      this.clientManager,
      this.idempotencyManager
    );
    
    this.limitOrderHandler = new LimitOrderHandler(
      this.prisma,
      this.clientManager,
      this.idempotencyManager
    );
    
    this.gridOrdersHandler = new GridOrdersHandler(
      this.prisma,
      this.clientManager,
      this.idempotencyManager
    );
    
    this.tradeCardHandler = new TradeCardHandler(
      this.prisma,
      this.clientManager,
      this.idempotencyManager
    );
    
    this.cancelOrderHandler = new CancelOrderHandler(
      this.prisma,
      this.clientManager
    );
    
    this.panicHandler = new PanicHandler(
      this.prisma,
      this.clientManager
    );
    
    this.positionHandler = new PositionHandler(
      this.prisma,
      this.clientManager
    );
  }

  async start(): Promise<void> {
    // Test database connection
    await this.prisma.$connect();
    logger.info('Database connected');

    // Initialize client manager (load symbol filters)
    await this.clientManager.initialize();
    logger.info('Client manager initialized');

    // Create worker
    this.worker = new Worker(
      'trade-execution',
      async (job: Job<JobData>) => {
        return await this.processJob(job);
      },
      {
        connection: this.redis.duplicate(),
        concurrency: this.config.concurrency,
        lockDuration: this.config.jobTimeout,
        stalledInterval: 30000,
        maxStalledCount: 2,
        metrics: {
          maxDataPoints: 100
        }
      }
    );

    // Setup event handlers
    this.setupEventHandlers();

    // Setup monitoring
    this.setupMonitoring();

    logger.info({
      message: 'Worker started',
      queue: 'trade-execution',
      concurrency: this.config.concurrency,
      maxRetries: this.config.maxRetries,
      jobTimeout: this.config.jobTimeout
    });
  }

  private async processJob(job: Job<JobData>): Promise<JobResult> {
    const startTime = Date.now();
    
    logger.info({
      message: 'Processing job',
      jobId: job.id,
      name: job.name,
      userId: job.data.userId,
      tradeCardId: job.data.tradeCardId,
      idempotencyKey: job.data.idempotencyKey
    });

    try {
      // Update job progress
      await job.updateProgress(10);

      // Check idempotency
      if (job.data.idempotencyKey) {
        const isDuplicate = await this.idempotencyManager.checkAndSet(
          job.data.idempotencyKey,
          job.id!,
          86400 // 24 hour TTL
        );
        
        if (isDuplicate) {
          logger.warn({
            message: 'Duplicate job detected',
            jobId: job.id,
            idempotencyKey: job.data.idempotencyKey
          });
          
          return {
            success: true,
            message: 'Duplicate request - already processed',
            details: { duplicate: true }
          };
        }
      }

      let result: JobResult;

      // Process based on job name
      switch (job.name) {
        case JobName.EXECUTE_MARKET_ORDER:
          if (isMarketOrderJob(job)) {
            result = await this.marketOrderHandler.execute(job.data, job);
          } else {
            throw new Error('Invalid job data for market order');
          }
          break;

        case JobName.EXECUTE_LIMIT_ORDER:
          if (isLimitOrderJob(job)) {
            result = await this.limitOrderHandler.execute(job.data, job);
          } else {
            throw new Error('Invalid job data for limit order');
          }
          break;

        case JobName.EXECUTE_GRID_ORDERS:
          if (isGridOrdersJob(job)) {
            result = await this.gridOrdersHandler.execute(job.data, job);
          } else {
            throw new Error('Invalid job data for grid orders');
          }
          break;

        case JobName.EXECUTE_TRADE_CARD:
          if (isExecuteTradeCardJob(job)) {
            result = await this.tradeCardHandler.execute(job.data, job);
          } else {
            throw new Error('Invalid job data for trade card');
          }
          break;

        case JobName.CANCEL_ORDER:
          result = await this.cancelOrderHandler.cancelSingle(
            job.data as CancelOrderJobData,
            job
          );
          break;

        case JobName.CANCEL_ALL_ORDERS:
          result = await this.cancelOrderHandler.cancelAll(
            job.data as CancelAllOrdersJobData,
            job
          );
          break;

        case JobName.CLOSE_POSITION:
          result = await this.positionHandler.closePosition(
            job.data as ClosePositionJobData,
            job
          );
          break;

        case JobName.UPDATE_STOP_LOSS:
          result = await this.positionHandler.updateStopLoss(job.data, job);
          break;

        case JobName.UPDATE_TAKE_PROFIT:
          result = await this.positionHandler.updateTakeProfit(job.data, job);
          break;

        case JobName.CANCEL_TRADE_CARD:
          result = await this.tradeCardHandler.cancel(job.data, job);
          break;

        case JobName.PANIC_CLOSE_ALL:
          if (isPanicCloseAllJob(job)) {
            result = await this.panicHandler.execute(job.data, job);
          } else {
            throw new Error('Invalid job data for panic close');
          }
          break;

        default:
          throw new Error(`Unknown job name: ${job.name}`);
      }

      // Update progress to complete
      await job.updateProgress(100);

      const duration = Date.now() - startTime;
      
      logger.info({
        message: 'Job completed',
        jobId: job.id,
        name: job.name,
        duration,
        success: result.success
      });

      // Record metrics
      if (this.config.metrics) {
        this.config.metrics.recordJob(job.name, result.success, duration);
      }

      // Store result in database for audit
      await this.storeJobResult(job, result, duration);

      return result;
      
    } catch (error) {
      const duration = Date.now() - startTime;
      
      logger.error({
        message: 'Job failed',
        jobId: job.id,
        name: job.name,
        error: (error as Error).message,
        stack: (error as Error).stack,
        duration,
        attempt: job.attemptsMade
      });

      // Record failure metrics
      if (this.config.metrics) {
        this.config.metrics.recordJob(job.name, false, duration);
      }

      // Store error in database
      await this.storeJobError(job, error as Error, duration);

      // If idempotency key exists, remove it so retry can work
      if (job.data.idempotencyKey && job.attemptsMade < this.config.maxRetries) {
        await this.idempotencyManager.remove(job.data.idempotencyKey);
      }

      throw error;
    }
  }

  private async storeJobResult(
    job: Job<JobData>,
    result: JobResult,
    duration: number
  ): Promise<void> {
    try {
      await this.prisma.jobExecution.create({
        data: {
          jobId: job.id!,
          jobName: job.name,
          userId: job.data.userId,
          tradeCardId: job.data.tradeCardId,
          status: result.success ? 'COMPLETED' : 'FAILED',
          result: result as any,
          duration,
          attemptsMade: job.attemptsMade,
          completedAt: new Date()
        }
      });
    } catch (error) {
      logger.error({
        message: 'Failed to store job result',
        jobId: job.id,
        error: (error as Error).message
      });
    }
  }

  private async storeJobError(
    job: Job<JobData>,
    error: Error,
    duration: number
  ): Promise<void> {
    try {
      await this.prisma.jobExecution.create({
        data: {
          jobId: job.id!,
          jobName: job.name,
          userId: job.data.userId,
          tradeCardId: job.data.tradeCardId,
          status: 'FAILED',
          error: {
            message: error.message,
            stack: error.stack
          },
          duration,
          attemptsMade: job.attemptsMade,
          failedAt: new Date()
        }
      });
    } catch (dbError) {
      logger.error({
        message: 'Failed to store job error',
        jobId: job.id,
        error: (dbError as Error).message
      });
    }
  }

  private setupEventHandlers(): void {
    if (!this.worker) return;

    this.worker.on('completed', (job: Job) => {
      logger.debug({
        message: 'Job completed event',
        jobId: job.id,
        name: job.name,
        returnValue: job.returnvalue
      });
    });

    this.worker.on('failed', (job: Job | undefined, error: Error) => {
      logger.error({
        message: 'Job failed event',
        jobId: job?.id,
        name: job?.name,
        error: error.message,
        stack: error.stack
      });

      // Send alert for critical failures
      if (job?.name === JobName.PANIC_CLOSE_ALL) {
        this.sendCriticalAlert('Panic close failed', job, error);
      }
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

    this.queueEvents.on('waiting', ({ jobId }) => {
      logger.debug({ message: 'Job waiting', jobId });
    });

    this.queueEvents.on('active', ({ jobId, prev }) => {
      logger.debug({ message: 'Job active', jobId, previousState: prev });
    });

    this.queueEvents.on('progress', ({ jobId, data }) => {
      logger.debug({ message: 'Job progress', jobId, progress: data });
    });
  }

  private setupMonitoring(): void {
    // Monitor queue health every 30 seconds
    setInterval(async () => {
      try {
        const [waiting, active, completed, failed, delayed, paused] = await Promise.all([
          this.queue.getWaitingCount(),
          this.queue.getActiveCount(),
          this.queue.getCompletedCount(),
          this.queue.getFailedCount(),
          this.queue.getDelayedCount(),
          this.queue.getPausedCount()
        ]);

        const stats = {
          waiting,
          active,
          completed,
          failed,
          delayed,
          paused
        };

        logger.info({
          message: 'Queue stats',
          ...stats
        });

        if (this.config.metrics) {
          this.config.metrics.updateQueueStats(stats);
        }

        // Alert if too many failed jobs
        if (failed > 100) {
          logger.error({
            message: 'High number of failed jobs',
            failed
          });
        }

        // Alert if queue is backing up
        if (waiting > 500) {
          logger.warn({
            message: 'Queue backlog detected',
            waiting
          });
        }
      } catch (error) {
        logger.error({ 
          message: 'Failed to get queue stats', 
          error: (error as Error).message 
        });
      }
    }, 30000);

    // Monitor worker health every minute
    setInterval(async () => {
      if (this.worker) {
        const isRunning = await this.worker.isRunning();
        const isPaused = await this.worker.isPaused();
        
        logger.debug({
          message: 'Worker health',
          isRunning,
          isPaused
        });

        if (!isRunning) {
          logger.error('Worker is not running!');
        }
      }
    }, 60000);
  }

  private async sendCriticalAlert(message: string, job: Job | undefined, error: Error): Promise<void> {
    try {
      // Log critical alert
      logger.error({
        message: 'CRITICAL ALERT',
        alert: message,
        jobId: job?.id,
        jobName: job?.name,
        error: error.message,
        stack: error.stack
      });

      // TODO: Send to alerting service (PagerDuty, Telegram admin channel, etc.)
      
    } catch (alertError) {
      logger.error({
        message: 'Failed to send critical alert',
        error: (alertError as Error).message
      });
    }
  }

  async stop(): Promise<void> {
    logger.info('Stopping worker...');

    if (this.worker) {
      await this.worker.close();
    }

    await this.queueEvents.close();
    await this.queue.close();
    await this.clientManager.cleanup();
    await this.idempotencyManager.cleanup();
    await this.prisma.$disconnect();
    await this.redis.quit();

    logger.info('Worker stopped');
  }

  // Utility methods for queue management
  async pause(): Promise<void> {
    if (this.worker) {
      await this.worker.pause();
      logger.info('Worker paused');
    }
  }

  async resume(): Promise<void> {
    if (this.worker) {
      await this.worker.resume();
      logger.info('Worker resumed');
    }
  }

  async getQueueStats(): Promise<any> {
    const [waiting, active, completed, failed] = await Promise.all([
      this.queue.getWaitingCount(),
      this.queue.getActiveCount(),
      this.queue.getCompletedCount(),
      this.queue.getFailedCount()
    ]);

    return { waiting, active, completed, failed };
  }

  async retryFailedJobs(): Promise<number> {
    const failed = await this.queue.getFailed();
    let retried = 0;

    for (const job of failed) {
      await job.retry();
      retried++;
    }

    logger.info({ message: 'Retried failed jobs', count: retried });
    return retried;
  }

  async cleanupOldJobs(maxAge: number = 86400000): Promise<void> {
    const completed = await this.queue.clean(maxAge, 100, 'completed');
    const failed = await this.queue.clean(maxAge, 100, 'failed');
    
    logger.info({
      message: 'Cleaned up old jobs',
      completed,
      failed
    });
  }
}