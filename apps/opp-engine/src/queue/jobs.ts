import { Queue, Worker, Job, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import { PrismaClient, TradeCardState } from '@prisma/client';
import { BlofinClient } from '@happetrade/adapters-blofin';
import { logger } from '@happetrade/shared-utils';
import { OpportunityGenerator } from '../generator/opportunity-generator';
import { config } from '../config';

// Job types
export enum JobType {
  SCAN_OPPORTUNITIES = 'SCAN_OPPORTUNITIES',
  UPDATE_TRADE_CARD = 'UPDATE_TRADE_CARD',
  EXPIRE_TRADE_CARDS = 'EXPIRE_TRADE_CARDS',
  MONITOR_POSITIONS = 'MONITOR_POSITIONS',
  ALERT_REGIME_CHANGE = 'ALERT_REGIME_CHANGE',
}

export interface ScanOpportunitiesJob {
  type: JobType.SCAN_OPPORTUNITIES;
  userId: string;
}

export interface UpdateTradeCardJob {
  type: JobType.UPDATE_TRADE_CARD;
  tradeCardId: string;
  action: 'cancel' | 'expire' | 'update';
}

export interface ExpireTradeCardsJob {
  type: JobType.EXPIRE_TRADE_CARDS;
}

export interface MonitorPositionsJob {
  type: JobType.MONITOR_POSITIONS;
  userId: string;
}

export interface AlertRegimeChangeJob {
  type: JobType.ALERT_REGIME_CHANGE;
  symbol: string;
  oldRegime: string;
  newRegime: string;
  userId: string;
}

export type JobData =
  | ScanOpportunitiesJob
  | UpdateTradeCardJob
  | ExpireTradeCardsJob
  | MonitorPositionsJob
  | AlertRegimeChangeJob;

export class JobQueue {
  private readonly queue: Queue<JobData>;
  private readonly worker: Worker<JobData>;
  private readonly events: QueueEvents;
  private readonly prisma: PrismaClient;
  private readonly blofinClient: BlofinClient;
  private readonly opportunityGenerator: OpportunityGenerator;

  constructor(redis: Redis) {
    // Create queue
    this.queue = new Queue<JobData>('opportunity-engine', {
      connection: redis.duplicate(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: {
          age: 3600, // Keep completed jobs for 1 hour
          count: 100, // Keep max 100 completed jobs
        },
        removeOnFail: {
          age: 86400, // Keep failed jobs for 24 hours
        },
      },
    });

    // Initialize services
    this.prisma = new PrismaClient();
    this.blofinClient = new BlofinClient({
      apiKey: config.blofin.apiKey,
      secretKey: config.blofin.secretKey,
      passphrase: config.blofin.passphrase || '',
      environment: config.blofin.env === 'demo' ? 'demo' : 'prod',
    });
    this.opportunityGenerator = new OpportunityGenerator(this.blofinClient, this.prisma);

    // Create worker
    this.worker = new Worker<JobData>(
      'opportunity-engine',
      async (job: Job<JobData>) => {
        return this.processJob(job);
      },
      {
        connection: redis.duplicate(),
        concurrency: config.engine.maxConcurrentScans,
      }
    );

    // Queue events for monitoring
    this.events = new QueueEvents('opportunity-engine', {
      connection: redis.duplicate(),
    });

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    this.worker.on('completed', (job: Job<JobData>) => {
      logger.info({ jobId: job.id, type: job.data.type }, 'Job completed');
    });

    this.worker.on('failed', (job: Job<JobData> | undefined, err: Error) => {
      logger.error({ jobId: job?.id, type: job?.data.type, error: err }, 'Job failed');
    });

    this.worker.on('error', (err: Error) => {
      logger.error({ error: err }, 'Worker error');
    });

    this.events.on('waiting', ({ jobId }) => {
      logger.debug({ jobId }, 'Job waiting');
    });

    this.events.on('stalled', ({ jobId }) => {
      logger.warn({ jobId }, 'Job stalled');
    });
  }

  async addJob(data: JobData, options?: any): Promise<Job<JobData>> {
    return this.queue.add(data.type, data, options);
  }

  async scheduleRecurringJobs(): Promise<void> {
    // Schedule expire job every 5 minutes
    await this.queue.add(
      JobType.EXPIRE_TRADE_CARDS,
      { type: JobType.EXPIRE_TRADE_CARDS },
      {
        repeat: {
          pattern: '*/5 * * * *', // Every 5 minutes
        },
        jobId: 'expire-trade-cards-recurring',
      }
    );

    logger.info('Recurring jobs scheduled');
  }

  private async processJob(job: Job<JobData>): Promise<any> {
    const startTime = Date.now();
    logger.info({ jobId: job.id, type: job.data.type }, 'Processing job');

    try {
      switch (job.data.type) {
        case JobType.SCAN_OPPORTUNITIES:
          return await this.processScanOpportunities(job.data);

        case JobType.UPDATE_TRADE_CARD:
          return await this.processUpdateTradeCard(job.data);

        case JobType.EXPIRE_TRADE_CARDS:
          return await this.processExpireTradeCards();

        case JobType.MONITOR_POSITIONS:
          return await this.processMonitorPositions(job.data);

        case JobType.ALERT_REGIME_CHANGE:
          return await this.processAlertRegimeChange(job.data);

        default:
          throw new Error(`Unknown job type: ${(job.data as any).type}`);
      }
    } finally {
      const duration = Date.now() - startTime;
      logger.info({ jobId: job.id, type: job.data.type, duration }, 'Job processed');
    }
  }

  private async processScanOpportunities(data: ScanOpportunitiesJob): Promise<any> {
    const { userId } = data;

    // Get user's policy
    const policy = await this.prisma.policy.findFirst({
      where: { userId, isActive: true },
    });

    if (!policy) {
      logger.warn({ userId }, 'No active policy found');
      return { success: false, reason: 'No active policy' };
    }

    // Get user's API keys for Blofin
    const apiKey = await this.prisma.apiKey.findFirst({
      where: {
        userId,
        exchange: 'BLOFIN',
        isActive: true,
        scope: 'TRADING',
      },
    });

    if (!apiKey) {
      logger.warn({ userId }, 'No active Blofin API key found');
      return { success: false, reason: 'No active API key' };
    }

    // Get user's actual balance from Blofin
    let balance;
    try {
      // Create a user-specific Blofin client
      const userBlofinClient = new BlofinClient({
        apiKey: apiKey.apiKey,
        secretKey: apiKey.secretKey,
        passphrase: apiKey.passphrase || '',
        environment: apiKey.environment === 'DEMO' ? 'demo' : 'prod',
      });

      // Fetch account info
      const accountInfo = await userBlofinClient.getAccountInfo();
      
      // Extract USDT balance from balances array
      const usdtBalance = accountInfo.balances.find((b: any) => b.currency === 'USDT');
      
      if (!usdtBalance) {
        logger.warn({ userId }, 'No USDT balance found');
        return { success: false, reason: 'No USDT balance' };
      }

      balance = {
        available: usdtBalance.available,
        total: usdtBalance.total,
        inOrders: usdtBalance.locked || 0,
      };

      logger.info({ userId, balance }, 'Fetched user balance from Blofin');
    } catch (error) {
      logger.error({ error, userId }, 'Failed to fetch balance from Blofin');
      // Fallback to a conservative estimate or skip
      return { success: false, reason: 'Failed to fetch balance' };
    }

    // Check minimum balance requirement
    if (balance.available < 100) {
      logger.info({ userId, available: balance.available }, 'Insufficient balance for trading');
      return { success: false, reason: 'Insufficient balance' };
    }

    // Create opportunity generator with user's Blofin client
    const userBlofinClient = new BlofinClient({
      apiKey: apiKey.apiKey,
      secretKey: apiKey.secretKey,
      passphrase: apiKey.passphrase || '',
      environment: apiKey.environment === 'DEMO' ? 'demo' : 'prod',
    });
    
    const opportunityGenerator = new OpportunityGenerator(userBlofinClient, this.prisma);

    // Generate opportunities
    const opportunities = await opportunityGenerator.scanForOpportunities(
      userId,
      policy as any, // Type conversion for RiskPolicy
      balance
    );

    // Save trade cards
    const savedCards = await Promise.all(
      opportunities.map(async (opp) => {
        return this.prisma.tradeCard.create({
          data: {
            ...opp,
            state: TradeCardState.AWAITING_APPROVAL,
          },
        });
      })
    );

    // Notify via Redis pub/sub
    if (savedCards.length > 0) {
      await this.publishNotification({
        type: 'NEW_OPPORTUNITIES',
        userId,
        count: savedCards.length,
        tradeCardIds: savedCards.map(c => c.id),
      });
    }

    // Clean up
    await opportunityGenerator.cleanup();

    return {
      success: true,
      opportunities: savedCards.length,
      balance: {
        available: balance.available,
        total: balance.total,
      },
    };
  }

  private async processUpdateTradeCard(data: UpdateTradeCardJob): Promise<any> {
    const { tradeCardId, action } = data;

    switch (action) {
      case 'cancel':
        await this.prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: { state: TradeCardState.CANCELLED },
        });
        break;

      case 'expire':
        await this.prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: { state: TradeCardState.EXPIRED },
        });
        break;

      case 'update':
        // Re-analyze and update parameters if needed
        // This would involve re-running the strategy analysis
        break;
    }

    return { success: true, action };
  }

  private async processExpireTradeCards(): Promise<any> {
    const now = new Date();

    // Find and expire old trade cards
    const expired = await this.prisma.tradeCard.updateMany({
      where: {
        state: TradeCardState.AWAITING_APPROVAL,
        expiresAt: { lte: now },
      },
      data: {
        state: TradeCardState.EXPIRED,
        updatedAt: now,
      },
    });

    if (expired.count > 0) {
      logger.info({ count: expired.count }, 'Trade cards expired');
    }

    return { success: true, expired: expired.count };
  }

  private async processMonitorPositions(data: MonitorPositionsJob): Promise<any> {
    const { userId } = data;

    // Get active trade cards
    const activeCards = await this.prisma.tradeCard.findMany({
      where: {
        userId,
        state: { in: [TradeCardState.EXECUTING, TradeCardState.APPROVED] },
      },
    });

    // Check each position
    for (const _card of activeCards) {
      // TODO: Check position status via Blofin
      // Update trade card state if needed
      // Send alerts if SL/TP hit
    }

    return { success: true, monitored: activeCards.length };
  }

  private async processAlertRegimeChange(data: AlertRegimeChangeJob): Promise<any> {
    const { symbol, oldRegime, newRegime, userId } = data;

    // Publish alert
    await this.publishNotification({
      type: 'REGIME_CHANGE',
      userId,
      symbol,
      oldRegime,
      newRegime,
      message: `Market regime changed from ${oldRegime} to ${newRegime} for ${symbol}`,
    });

    // Check if any active positions need attention
    const activeCards = await this.prisma.tradeCard.findMany({
      where: {
        userId,
        symbol,
        state: { in: [TradeCardState.EXECUTING, TradeCardState.APPROVED] },
      },
    });

    if (activeCards.length > 0) {
      await this.publishNotification({
        type: 'POSITION_ALERT',
        userId,
        symbol,
        message: `Active positions may be affected by regime change`,
        tradeCardIds: activeCards.map(c => c.id),
      });
    }

    return { success: true };
  }

  private async publishNotification(data: any): Promise<void> {
    // Publish to Redis pub/sub for other services to consume
    const redis = (this.queue as any).connection;
    await redis.publish('opportunity-notifications', JSON.stringify(data));
  }

  async getQueueStats(): Promise<any> {
    const [waiting, active, completed, failed] = await Promise.all([
      this.queue.getWaitingCount(),
      this.queue.getActiveCount(),
      this.queue.getCompletedCount(),
      this.queue.getFailedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
    };
  }

  async cleanup(): Promise<void> {
    await this.worker.close();
    await this.queue.close();
    await this.events.close();
    await this.opportunityGenerator.cleanup();
    await this.prisma.$disconnect();
  }
}