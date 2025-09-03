import { Queue, QueueEvents, Worker, Job, ConnectionOptions } from 'bullmq';
import { nanoid } from 'nanoid';
import { logger } from '@happetrade/shared-utils';
import {
  JobName,
  JobData,
  JobResult,
  JobStatus,
  QueueMetrics,
  MarketOrderJobData,
  LimitOrderJobData,
  GridOrdersJobData,
  CancelOrderJobData,
  CancelAllOrdersJobData,
  ClosePositionJobData,
  ExecuteTradeCardJobData,
  PanicCloseAllJobData,
} from './types.js';

export class ExecutionQueue {
  private queue: Queue<JobData>;
  private queueEvents: QueueEvents;
  private connection: ConnectionOptions;
  
  // Queue configuration
  private readonly QUEUE_NAME = 'trade-execution';
  private readonly DEFAULT_JOB_OPTIONS = {
    attempts: 3,
    backoff: {
      type: 'exponential' as const,
      delay: 2000,
    },
    removeOnComplete: {
      age: 3600, // Keep completed jobs for 1 hour
      count: 100, // Keep last 100 completed jobs
    },
    removeOnFail: {
      age: 86400, // Keep failed jobs for 24 hours
      count: 50, // Keep last 50 failed jobs
    },
  };

  constructor(redisUrl: string) {
    // Parse Redis URL to get connection options
    const url = new URL(redisUrl);
    this.connection = {
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      password: url.password || undefined,
      db: parseInt(url.pathname.slice(1) || '0', 10),
    };

    // Initialize queue
    this.queue = new Queue(this.QUEUE_NAME, {
      connection: this.connection,
      defaultJobOptions: this.DEFAULT_JOB_OPTIONS,
    });

    // Initialize queue events for monitoring
    this.queueEvents = new QueueEvents(this.QUEUE_NAME, {
      connection: this.connection,
    });

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    // Log queue events
    this.queueEvents.on('completed', ({ jobId, returnvalue }) => {
      logger.info({ jobId, result: returnvalue }, 'Job completed');
    });

    this.queueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error({ jobId, reason: failedReason }, 'Job failed');
    });

    this.queueEvents.on('progress', ({ jobId, data }) => {
      logger.debug({ jobId, progress: data }, 'Job progress');
    });

    this.queue.on('error', (error) => {
      logger.error({ error }, 'Queue error');
    });
  }

  // Market order execution
  async addMarketOrder(data: Omit<MarketOrderJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: MarketOrderJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.EXECUTE_MARKET_ORDER, jobData, {
      jobId: jobData.idempotencyKey, // Use idempotency key as job ID
      priority: 1, // Higher priority for market orders
    });

    logger.info({ jobId: job.id, data: jobData }, 'Market order job added');
    return job.id!;
  }

  // Limit order execution
  async addLimitOrder(data: Omit<LimitOrderJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: LimitOrderJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.EXECUTE_LIMIT_ORDER, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 2,
    });

    logger.info({ jobId: job.id, data: jobData }, 'Limit order job added');
    return job.id!;
  }

  // Grid orders execution (for neutral grid strategy)
  async addGridOrders(data: Omit<GridOrdersJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: GridOrdersJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.EXECUTE_GRID_ORDERS, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 3,
    });

    logger.info({ jobId: job.id, gridCount: jobData.gridLevels.length }, 'Grid orders job added');
    return job.id!;
  }

  // Cancel order
  async addCancelOrder(data: Omit<CancelOrderJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: CancelOrderJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.CANCEL_ORDER, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 1, // High priority for cancellations
    });

    logger.info({ jobId: job.id, data: jobData }, 'Cancel order job added');
    return job.id!;
  }

  // Cancel all orders
  async addCancelAllOrders(data: Omit<CancelAllOrdersJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: CancelAllOrdersJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.CANCEL_ALL_ORDERS, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 0, // Highest priority
    });

    logger.info({ jobId: job.id, data: jobData }, 'Cancel all orders job added');
    return job.id!;
  }

  // Close position
  async addClosePosition(data: Omit<ClosePositionJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: ClosePositionJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.CLOSE_POSITION, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 1,
    });

    logger.info({ jobId: job.id, data: jobData }, 'Close position job added');
    return job.id!;
  }

  // Execute trade card
  async addExecuteTradeCard(data: Omit<ExecuteTradeCardJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: ExecuteTradeCardJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.EXECUTE_TRADE_CARD, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 2,
    });

    logger.info({ jobId: job.id, tradeCardId: jobData.tradeCardId }, 'Execute trade card job added');
    return job.id!;
  }

  // Panic close all positions
  async addPanicCloseAll(data: Omit<PanicCloseAllJobData, 'idempotencyKey' | 'timestamp'>): Promise<string> {
    const jobData: PanicCloseAllJobData = {
      ...data,
      idempotencyKey: data.metadata?.idempotencyKey || nanoid(),
      timestamp: new Date().toISOString(),
    };

    const job = await this.queue.add(JobName.PANIC_CLOSE_ALL, jobData, {
      jobId: jobData.idempotencyKey,
      priority: 0, // Highest priority for panic actions
      attempts: 5, // More attempts for critical operations
    });

    logger.info({ jobId: job.id, reason: jobData.reason }, 'Panic close all job added');
    return job.id!;
  }

  // Get job status
  async getJobStatus(jobId: string): Promise<JobStatus | null> {
    const job = await this.queue.getJob(jobId);
    if (!job) {
      return null;
    }

    const state = await job.getState();
    const result = job.returnvalue as JobResult | undefined;

    return {
      jobId: job.id!,
      name: job.name,
      status: state as JobStatus['status'],
      progress: job.progress as number | undefined,
      result,
      error: job.failedReason,
      createdAt: new Date(job.timestamp),
      updatedAt: new Date(job.processedOn || job.timestamp),
      attemptsMade: job.attemptsMade,
      finishedAt: job.finishedOn ? new Date(job.finishedOn) : undefined,
    };
  }

  // Get multiple job statuses
  async getJobStatuses(jobIds: string[]): Promise<(JobStatus | null)[]> {
    const jobs = await Promise.all(jobIds.map(id => this.getJobStatus(id)));
    return jobs;
  }

  // Get queue metrics
  async getMetrics(): Promise<QueueMetrics> {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.queue.getWaitingCount(),
      this.queue.getActiveCount(),
      this.queue.getCompletedCount(),
      this.queue.getFailedCount(),
      this.queue.getDelayedCount(),
    ]);
    
    // Check if queue is paused
    const isPaused = await this.queue.isPaused();
    const paused = isPaused ? 1 : 0;

    // Calculate average processing time from recent completed jobs
    const completedJobs = await this.queue.getCompleted(0, 100);
    let totalProcessingTime = 0;
    let processedJobCount = 0;

    for (const job of completedJobs) {
      if (job.processedOn && job.timestamp) {
        totalProcessingTime += job.processedOn - job.timestamp;
        processedJobCount++;
      }
    }

    const averageProcessingTime = processedJobCount > 0 
      ? totalProcessingTime / processedJobCount 
      : undefined;

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
      paused,
      averageProcessingTime,
      throughput: processedJobCount, // Jobs processed in the sample
    };
  }

  // Pause the queue
  async pause(): Promise<void> {
    await this.queue.pause();
    logger.info('Execution queue paused');
  }

  // Resume the queue
  async resume(): Promise<void> {
    await this.queue.resume();
    logger.info('Execution queue resumed');
  }

  // Clean old jobs
  async clean(grace: number = 3600000): Promise<void> {
    const cleaned = await this.queue.clean(grace, 100);
    logger.info({ cleanedJobs: cleaned.length }, 'Queue cleaned');
  }

  // Drain the queue (remove all jobs)
  async drain(): Promise<void> {
    await this.queue.drain();
    logger.warn('Execution queue drained - all jobs removed');
  }

  // Close connections
  async close(): Promise<void> {
    await this.queueEvents.close();
    await this.queue.close();
    logger.info('Execution queue closed');
  }

  // Get the queue instance (for advanced operations)
  getQueue(): Queue<JobData> {
    return this.queue;
  }

  // Check if a job exists (for idempotency)
  async jobExists(jobId: string): Promise<boolean> {
    const job = await this.queue.getJob(jobId);
    return job !== undefined;
  }

  // Retry a failed job
  async retryJob(jobId: string): Promise<void> {
    const job = await this.queue.getJob(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    const state = await job.getState();
    if (state !== 'failed') {
      throw new Error(`Job ${jobId} is not in failed state`);
    }

    await job.retry();
    logger.info({ jobId }, 'Job retried');
  }

  // Remove a job
  async removeJob(jobId: string): Promise<void> {
    const job = await this.queue.getJob(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    await job.remove();
    logger.info({ jobId }, 'Job removed');
  }
}