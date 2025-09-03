import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { ClosePositionJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';
import { IdempotencyManager } from '../utils/idempotency';

const logger = createLogger('executor:position');

export class PositionHandler {
  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager
  ) {}

  async closePosition(data: ClosePositionJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Closing position',
      userId: data.userId,
      symbol: data.symbol,
      side: data.side,
      quantity: data.quantity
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

      // Get current position
      const positions = await client.getPositions(data.symbol);
      
      if (!positions || positions.length === 0) {
        throw new Error(`No position found for ${data.symbol}`);
      }

      // Find the matching position
      let position = positions[0];
      if (data.side) {
        position = positions.find(p => 
          p.side.toLowerCase() === data.side.toLowerCase()
        ) || positions[0];
      }

      if (!position || position.size === 0) {
        return {
          success: true,
          message: 'No open position to close',
          details: { symbol: data.symbol, side: data.side }
        };
      }

      await job.updateProgress(60);

      // Determine close quantity
      const closeQuantity = data.quantity || Math.abs(position.size);
      const roundedQuantity = this.clientManager.roundQuantity(data.symbol, closeQuantity);

      // Determine close side (opposite of position side)
      const closeSide = position.side === 'long' ? 'SELL' : 'BUY';

      logger.info({
        message: 'Submitting close order',
        symbol: data.symbol,
        side: closeSide,
        quantity: roundedQuantity,
        positionSide: position.side,
        positionSize: position.size
      });

      // Submit market order to close position
      const order = await client.placeOrder({
        symbol: data.symbol,
        side: closeSide,
        type: 'MARKET',
        quantity: roundedQuantity,
        reduceOnly: true // Important: This ensures we're only closing, not opening opposite position
      });

      await job.updateProgress(80);

      // Store close order in database
      await this.prisma.order.create({
        data: {
          orderId: order.orderId,
          clientOrderId: order.clientOrderId || '',
          userId: data.userId,
          tradeCardId: data.tradeCardId,
          exchange: 'BLOFIN',
          symbol: data.symbol,
          side: closeSide,
          type: 'MARKET',
          quantity: roundedQuantity,
          status: order.status,
          filledQuantity: order.filledQuantity || 0,
          averagePrice: order.averagePrice,
          fee: order.fee,
          environment: user.preferDemo ? 'DEMO' : 'PRODUCTION',
          metadata: {
            ...data.metadata,
            action: 'CLOSE_POSITION',
            originalPositionSide: position.side,
            originalPositionSize: position.size
          }
        }
      });

      // Update trade card if applicable
      if (data.tradeCardId) {
        await this.prisma.tradeCard.update({
          where: { id: data.tradeCardId },
          data: {
            state: 'CLOSED',
            closedAt: new Date(),
            closureReason: 'Manual close',
            executionDetails: {
              closeOrderId: order.orderId,
              closePrice: order.averagePrice,
              closeQuantity: roundedQuantity
            }
          }
        });
      }

      await job.updateProgress(100);

      logger.info({
        message: 'Position closed successfully',
        orderId: order.orderId,
        symbol: data.symbol,
        quantity: roundedQuantity,
        averagePrice: order.averagePrice
      });

      return {
        success: true,
        orderId: order.orderId,
        message: 'Position closed successfully',
        details: {
          symbol: data.symbol,
          closedQuantity: roundedQuantity,
          averagePrice: order.averagePrice,
          fee: order.fee,
          originalPosition: {
            side: position.side,
            size: position.size,
            entryPrice: position.entryPrice
          }
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to close position',
        error: (error as Error).message,
        stack: (error as Error).stack,
        userId: data.userId,
        symbol: data.symbol
      });

      return {
        success: false,
        error: (error as Error).message,
        details: {
          userId: data.userId,
          symbol: data.symbol,
          side: data.side,
          quantity: data.quantity
        }
      };
    }
  }

  async updateStopLoss(data: any, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Updating stop loss',
      userId: data.userId,
      symbol: data.symbol,
      stopLoss: data.stopLoss
    });

    try {
      await job.updateProgress(30);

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

      await job.updateProgress(60);

      // Update stop loss on exchange
      await client.setStopLoss(data.symbol, data.stopLoss);

      await job.updateProgress(90);

      // Update trade card if applicable
      if (data.tradeCardId) {
        const tradeCard = await this.prisma.tradeCard.findUnique({
          where: { id: data.tradeCardId }
        });

        if (tradeCard) {
          const params = tradeCard.params as any || {};
          params.sl = data.stopLoss;

          await this.prisma.tradeCard.update({
            where: { id: data.tradeCardId },
            data: {
              params,
              updatedAt: new Date()
            }
          });
        }
      }

      await job.updateProgress(100);

      logger.info({
        message: 'Stop loss updated successfully',
        symbol: data.symbol,
        stopLoss: data.stopLoss
      });

      return {
        success: true,
        message: 'Stop loss updated successfully',
        details: {
          symbol: data.symbol,
          stopLoss: data.stopLoss
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to update stop loss',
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
          stopLoss: data.stopLoss
        }
      };
    }
  }

  async updateTakeProfit(data: any, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Updating take profit',
      userId: data.userId,
      symbol: data.symbol,
      takeProfit: data.takeProfit
    });

    try {
      await job.updateProgress(30);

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

      await job.updateProgress(60);

      // Update take profit on exchange
      await client.setTakeProfit(data.symbol, data.takeProfit);

      await job.updateProgress(90);

      // Update trade card if applicable
      if (data.tradeCardId) {
        const tradeCard = await this.prisma.tradeCard.findUnique({
          where: { id: data.tradeCardId }
        });

        if (tradeCard) {
          const params = tradeCard.params as any || {};
          params.tp = data.takeProfit;

          await this.prisma.tradeCard.update({
            where: { id: data.tradeCardId },
            data: {
              params,
              updatedAt: new Date()
            }
          });
        }
      }

      await job.updateProgress(100);

      logger.info({
        message: 'Take profit updated successfully',
        symbol: data.symbol,
        takeProfit: data.takeProfit
      });

      return {
        success: true,
        message: 'Take profit updated successfully',
        details: {
          symbol: data.symbol,
          takeProfit: data.takeProfit
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to update take profit',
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
          takeProfit: data.takeProfit
        }
      };
    }
  }
}