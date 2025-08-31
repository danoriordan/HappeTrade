import * as cron from 'node-cron';
import { Redis } from 'ioredis';
import { PrismaClient } from '@prisma/client';
import { logger } from '@happetrade/shared-utils';
import { JobQueue, JobType } from './queue/jobs';
import { HealthServer } from './health';
import { config } from './config';

export class OpportunityWorker {
  private readonly redis: Redis;
  private readonly prisma: PrismaClient;
  private readonly jobQueue: JobQueue;
  private cronJobs: cron.ScheduledTask[] = [];
  private isRunning: boolean = false;
  private healthServer?: HealthServer;

  constructor() {
    // Initialize Redis
    this.redis = new Redis(config.redis.url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    // Initialize Prisma
    this.prisma = new PrismaClient();

    // Initialize job queue
    this.jobQueue = new JobQueue(this.redis);

    // Setup graceful shutdown
    this.setupShutdownHandlers();
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Worker already running');
      return;
    }

    logger.info('Starting opportunity worker...');
    this.isRunning = true;

    try {
      // Test database connection
      await this.prisma.$connect();
      logger.info('Database connected');

      // Test Redis connection
      await this.redis.ping();
      logger.info('Redis connected');

      // Schedule recurring queue jobs
      await this.jobQueue.scheduleRecurringJobs();

      // Setup cron jobs
      this.setupCronJobs();

      // Start monitoring
      this.startMonitoring();

      // Start health server
      this.healthServer = new HealthServer(3003, {
        redis: async () => {
          try {
            await this.redis.ping();
            return true;
          } catch {
            return false;
          }
        },
        database: async () => {
          try {
            await this.prisma.$queryRaw`SELECT 1`;
            return true;
          } catch {
            return false;
          }
        },
        queue: async () => {
          try {
            const stats = await this.jobQueue.getQueueStats();
            return stats.active >= 0;
          } catch {
            return false;
          }
        },
      });

      logger.info('Opportunity worker started successfully');
    } catch (error) {
      logger.error({ error }, 'Failed to start worker');
      throw error;
    }
  }

  private setupCronJobs(): void {
    // Scan for opportunities every N minutes
    const scanInterval = `*/${config.engine.scanIntervalMinutes} * * * *`;
    const scanJob = cron.schedule(scanInterval, async () => {
      await this.scanAllUsers();
    });
    this.cronJobs.push(scanJob);

    // Monitor active positions every minute
    const monitorJob = cron.schedule('* * * * *', async () => {
      await this.monitorActivePositions();
    });
    this.cronJobs.push(monitorJob);

    // Clean up old data daily at 2 AM
    const cleanupJob = cron.schedule('0 2 * * *', async () => {
      await this.cleanupOldData();
    });
    this.cronJobs.push(cleanupJob);

    // Start all cron jobs
    this.cronJobs.forEach(job => job.start());
    logger.info({ jobs: this.cronJobs.length }, 'Cron jobs scheduled');
  }

  private async scanAllUsers(): Promise<void> {
    try {
      logger.info('Starting opportunity scan for all users');

      // Get all active users with trading API keys
      const users = await this.prisma.user.findMany({
        where: {
          isActive: true,
          apiKeys: {
            some: {
              isActive: true,
              scope: 'TRADING',
            },
          },
          policies: {
            some: {
              isActive: true,
            },
          },
        },
        select: {
          id: true,
        },
      });

      logger.info({ userCount: users.length }, 'Found active users for scanning');

      // Queue scan job for each user
      for (const user of users) {
        await this.jobQueue.addJob({
          type: JobType.SCAN_OPPORTUNITIES,
          userId: user.id,
        });
      }
    } catch (error) {
      logger.error({ error }, 'Failed to scan users');
    }
  }

  private async monitorActivePositions(): Promise<void> {
    try {
      // Get users with active positions
      const users = await this.prisma.user.findMany({
        where: {
          tradeCards: {
            some: {
              state: {
                in: ['EXECUTING', 'APPROVED'],
              },
            },
          },
        },
        select: {
          id: true,
        },
      });

      if (users.length === 0) return;

      logger.debug({ userCount: users.length }, 'Monitoring positions');

      // Queue monitor job for each user
      for (const user of users) {
        await this.jobQueue.addJob(
          {
            type: JobType.MONITOR_POSITIONS,
            userId: user.id,
          },
          {
            // Lower priority than opportunity scans
            priority: 10,
          }
        );
      }
    } catch (error) {
      logger.error({ error }, 'Failed to monitor positions');
    }
  }

  private async cleanupOldData(): Promise<void> {
    try {
      logger.info('Starting data cleanup');

      // Delete expired trade cards older than 7 days
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const deletedCards = await this.prisma.tradeCard.deleteMany({
        where: {
          state: {
            in: ['EXPIRED', 'CANCELLED', 'REJECTED'],
          },
          updatedAt: {
            lt: sevenDaysAgo,
          },
        },
      });

      // Delete old audit logs (keep 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const deletedAudits = await this.prisma.audit.deleteMany({
        where: {
          createdAt: {
            lt: thirtyDaysAgo,
          },
        },
      });

      logger.info(
        {
          deletedCards: deletedCards.count,
          deletedAudits: deletedAudits.count,
        },
        'Data cleanup completed'
      );
    } catch (error) {
      logger.error({ error }, 'Failed to cleanup data');
    }
  }

  private startMonitoring(): void {
    // Log queue stats every minute
    setInterval(async () => {
      try {
        const stats = await this.jobQueue.getQueueStats();
        logger.info({ queueStats: stats }, 'Queue statistics');
      } catch (error) {
        logger.error({ error }, 'Failed to get queue stats');
      }
    }, 60000);

    // Health check
    setInterval(async () => {
      try {
        await this.redis.ping();
        await this.prisma.$queryRaw`SELECT 1`;
      } catch (error) {
        logger.error({ error }, 'Health check failed');
      }
    }, 30000);
  }

  private setupShutdownHandlers(): void {
    const shutdown = async (signal: string) => {
      logger.info({ signal }, 'Shutdown signal received');
      await this.stop();
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    process.on('uncaughtException', (error) => {
      logger.fatal({ error }, 'Uncaught exception');
      process.exit(1);
    });

    process.on('unhandledRejection', (reason, promise) => {
      logger.fatal({ reason, promise }, 'Unhandled rejection');
      process.exit(1);
    });
  }

  async stop(): Promise<void> {
    if (!this.isRunning) return;

    logger.info('Stopping opportunity worker...');
    this.isRunning = false;

    try {
      // Stop cron jobs
      this.cronJobs.forEach(job => job.stop());

      // Stop health server
      if (this.healthServer) {
        this.healthServer.stop();
      }

      // Cleanup resources
      await this.jobQueue.cleanup();
      await this.prisma.$disconnect();
      await this.redis.quit();

      logger.info('Opportunity worker stopped');
    } catch (error) {
      logger.error({ error }, 'Error during shutdown');
    }
  }
}