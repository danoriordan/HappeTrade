import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { PanicCloseAllJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';

const logger = createLogger('executor:panic');

export class PanicHandler {
  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager
  ) {}

  async execute(data: PanicCloseAllJobData, job: Job): Promise<JobResult> {
    logger.error({
      message: 'PANIC MODE ACTIVATED',
      userId: data.userId,
      reason: data.reason,
      closePositions: data.closePositions,
      cancelOrders: data.cancelOrders
    });

    const results = {
      ordersCancelled: 0,
      positionsClosed: 0,
      errors: [] as string[]
    };

    try {
      await job.updateProgress(10);

      // Get user preferences
      const user = await this.prisma.user.findUnique({
        where: { id: data.userId },
        select: { preferDemo: true }
      });

      if (!user) {
        throw new Error(`User ${data.userId} not found`);
      }

      // Get Blofin client
      const client = await this.clientManager.getClient(data.userId, user.preferDemo);

      // Step 1: Cancel all open orders
      if (data.cancelOrders) {
        try {
          logger.info('Cancelling all open orders...');
          await client.cancelAllOrders();
          
          // Update database
          const cancelled = await this.prisma.order.updateMany({
            where: {
              userId: data.userId,
              status: {
                in: ['PENDING', 'OPEN', 'PARTIALLY_FILLED']
              }
            },
            data: {
              status: 'CANCELLED',
              updatedAt: new Date(),
              metadata: {
                cancelReason: 'PANIC',
                panicReason: data.reason
              }
            }
          });
          
          results.ordersCancelled = cancelled.count;
          logger.info(`Cancelled ${cancelled.count} orders`);
        } catch (error) {
          const errorMsg = `Failed to cancel orders: ${(error as Error).message}`;
          logger.error(errorMsg);
          results.errors.push(errorMsg);
        }
      }

      await job.updateProgress(40);

      // Step 2: Close all positions
      if (data.closePositions) {
        try {
          logger.info('Closing all positions...');
          
          // Get all open positions
          const positions = await client.getPositions();
          
          for (const position of positions) {
            if (position.size > 0) {
              try {
                logger.info({
                  message: 'Closing position',
                  symbol: position.symbol,
                  side: position.side,
                  size: position.size
                });

                // Market close the position
                const closeSide = position.side === 'long' ? 'SELL' : 'BUY';
                await client.placeOrder({
                  symbol: position.symbol,
                  side: closeSide,
                  type: 'MARKET',
                  quantity: Math.abs(position.size),
                  reduceOnly: true
                });

                results.positionsClosed++;
              } catch (error) {
                const errorMsg = `Failed to close position ${position.symbol}: ${(error as Error).message}`;
                logger.error(errorMsg);
                results.errors.push(errorMsg);
              }
            }
          }
          
          logger.info(`Closed ${results.positionsClosed} positions`);
        } catch (error) {
          const errorMsg = `Failed to get/close positions: ${(error as Error).message}`;
          logger.error(errorMsg);
          results.errors.push(errorMsg);
        }
      }

      await job.updateProgress(70);

      // Step 3: Update all active trade cards to PANIC_CLOSED
      const tradeCards = await this.prisma.tradeCard.updateMany({
        where: {
          userId: data.userId,
          state: {
            in: ['APPROVED', 'EXECUTING', 'ACTIVE', 'PARTIALLY_EXECUTED']
          }
        },
        data: {
          state: 'PANIC_CLOSED',
          closedAt: new Date(),
          closureReason: `PANIC: ${data.reason}`
        }
      });

      logger.info(`Updated ${tradeCards.count} trade cards to PANIC_CLOSED`);

      await job.updateProgress(90);

      // Step 4: Create audit log
      await this.prisma.auditLog.create({
        data: {
          userId: data.userId,
          action: 'PANIC_CLOSE_ALL',
          entityType: 'PANIC',
          entityId: job.id!,
          metadata: {
            reason: data.reason,
            ordersCancelled: results.ordersCancelled,
            positionsClosed: results.positionsClosed,
            errors: results.errors,
            timestamp: new Date()
          }
        }
      });

      // Step 5: Send alert notification (TODO: Implement Telegram notification)
      // await this.sendPanicAlert(data.userId, data.reason, results);

      await job.updateProgress(100);

      const success = results.errors.length === 0;
      const message = success 
        ? `Panic close executed: ${results.ordersCancelled} orders cancelled, ${results.positionsClosed} positions closed`
        : `Panic close partially executed with ${results.errors.length} errors`;

      logger.info({
        message: 'Panic close completed',
        success,
        results
      });

      return {
        success,
        message,
        details: results
      };

    } catch (error) {
      logger.error({
        message: 'CRITICAL: Panic close failed',
        error: (error as Error).message,
        stack: (error as Error).stack,
        userId: data.userId
      });

      // Try to create audit log even on failure
      try {
        await this.prisma.auditLog.create({
          data: {
            userId: data.userId,
            action: 'PANIC_CLOSE_FAILED',
            entityType: 'PANIC',
            entityId: job.id!,
            metadata: {
              reason: data.reason,
              error: (error as Error).message,
              results,
              timestamp: new Date()
            }
          }
        });
      } catch (auditError) {
        logger.error('Failed to create audit log for panic failure');
      }

      return {
        success: false,
        error: (error as Error).message,
        details: {
          ...results,
          criticalError: (error as Error).message
        }
      };
    }
  }
}