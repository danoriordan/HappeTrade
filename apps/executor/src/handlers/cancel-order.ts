import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { CancelOrderJobData, CancelAllOrdersJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';

const logger = createLogger('executor:cancel-order');

export class CancelOrderHandler {
  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager
  ) {}

  async cancelSingle(data: CancelOrderJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Cancelling single order',
      userId: data.userId,
      orderId: data.orderId,
      clientOrderId: data.clientOrderId,
      symbol: data.symbol
    });

    try {
      await job.updateProgress(20);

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

      await job.updateProgress(40);

      // Find the order in database if we have orderId or clientOrderId
      let order = null;
      if (data.orderId) {
        order = await this.prisma.order.findFirst({
          where: {
            orderId: data.orderId,
            userId: data.userId
          }
        });
      } else if (data.clientOrderId) {
        order = await this.prisma.order.findFirst({
          where: {
            clientOrderId: data.clientOrderId,
            userId: data.userId
          }
        });
      }

      if (!order && !data.symbol) {
        throw new Error('Symbol is required when order not found in database');
      }

      const symbol = data.symbol || order?.symbol;
      
      await job.updateProgress(60);

      // Cancel order on exchange
      await client.cancelOrder(
        symbol!,
        data.orderId,
        data.clientOrderId
      );

      await job.updateProgress(80);

      // Update order status in database if we found it
      if (order) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            status: 'CANCELLED',
            updatedAt: new Date()
          }
        });
      }

      await job.updateProgress(100);

      logger.info({
        message: 'Order cancelled successfully',
        orderId: data.orderId || order?.orderId,
        clientOrderId: data.clientOrderId || order?.clientOrderId
      });

      return {
        success: true,
        orderId: data.orderId || order?.orderId,
        message: 'Order cancelled successfully',
        details: {
          orderId: data.orderId || order?.orderId,
          clientOrderId: data.clientOrderId || order?.clientOrderId,
          symbol
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to cancel order',
        error: (error as Error).message,
        orderId: data.orderId,
        clientOrderId: data.clientOrderId
      });

      return {
        success: false,
        error: (error as Error).message,
        details: {
          orderId: data.orderId,
          clientOrderId: data.clientOrderId
        }
      };
    }
  }

  async cancelAll(data: CancelAllOrdersJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Cancelling all orders',
      userId: data.userId,
      symbol: data.symbol,
      side: data.side
    });

    try {
      await job.updateProgress(20);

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

      await job.updateProgress(40);

      // Cancel all orders on exchange
      if (data.symbol) {
        // Cancel for specific symbol
        await client.cancelAllOrders(data.symbol);
      } else {
        // Cancel all orders across all symbols
        await client.cancelAllOrders();
      }

      await job.updateProgress(60);

      // Update order statuses in database
      const whereClause: any = {
        userId: data.userId,
        status: {
          in: ['PENDING', 'OPEN', 'PARTIALLY_FILLED']
        }
      };

      if (data.symbol) {
        whereClause.symbol = data.symbol;
      }

      if (data.side) {
        whereClause.side = data.side.toUpperCase();
      }

      const updatedCount = await this.prisma.order.updateMany({
        where: whereClause,
        data: {
          status: 'CANCELLED',
          updatedAt: new Date()
        }
      });

      await job.updateProgress(100);

      logger.info({
        message: 'All orders cancelled successfully',
        cancelledCount: updatedCount.count,
        symbol: data.symbol,
        side: data.side
      });

      return {
        success: true,
        message: `${updatedCount.count} orders cancelled successfully`,
        details: {
          cancelledCount: updatedCount.count,
          symbol: data.symbol,
          side: data.side
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to cancel all orders',
        error: (error as Error).message,
        userId: data.userId,
        symbol: data.symbol
      });

      return {
        success: false,
        error: (error as Error).message,
        details: {
          userId: data.userId,
          symbol: data.symbol,
          side: data.side
        }
      };
    }
  }
}