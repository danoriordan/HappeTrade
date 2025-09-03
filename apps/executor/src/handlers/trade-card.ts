import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { ExecuteTradeCardJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';
import { IdempotencyManager } from '../utils/idempotency';
import { GridOrdersHandler } from './grid-orders';
import { MarketOrderHandler } from './market-order';

const logger = createLogger('executor:trade-card');

export class TradeCardHandler {
  private gridOrdersHandler: GridOrdersHandler;
  private marketOrderHandler: MarketOrderHandler;

  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager,
    private idempotencyManager: IdempotencyManager
  ) {
    this.gridOrdersHandler = new GridOrdersHandler(prisma, clientManager, idempotencyManager);
    this.marketOrderHandler = new MarketOrderHandler(prisma, clientManager, idempotencyManager);
  }

  async execute(data: ExecuteTradeCardJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Executing trade card',
      tradeCardId: data.tradeCardId,
      userId: data.userId,
      playbook: data.playbook,
      approvedAmount: data.approvedAmount
    });

    try {
      // Update job progress
      await job.updateProgress(10);

      // Load trade card details
      const tradeCard = await this.prisma.tradeCard.findUnique({
        where: { id: data.tradeCardId },
        include: {
          user: {
            select: {
              preferDemo: true,
              policy: true
            }
          }
        }
      });

      if (!tradeCard) {
        throw new Error(`Trade card ${data.tradeCardId} not found`);
      }

      if (tradeCard.state !== 'APPROVED') {
        throw new Error(`Trade card is not in APPROVED state: ${tradeCard.state}`);
      }

      // Update trade card to executing
      await this.prisma.tradeCard.update({
        where: { id: data.tradeCardId },
        data: {
          state: 'EXECUTING',
          executedAt: new Date()
        }
      });

      await job.updateProgress(20);

      // Get Blofin client
      const client = await this.clientManager.getClient(
        data.userId,
        tradeCard.user.preferDemo
      );

      // Get account balance to validate approved amount
      const balance = await client.getAccountBalance();
      
      if (!balance || balance.availableBalance < data.approvedAmount) {
        throw new Error(
          `Insufficient balance. Available: ${balance?.availableBalance}, Required: ${data.approvedAmount}`
        );
      }

      await job.updateProgress(30);

      let result: JobResult;

      // Execute based on playbook type
      switch (data.playbook) {
        case 'neutral_grid':
          result = await this.executeNeutralGrid(tradeCard, data, client, job);
          break;

        case 'momentum':
          result = await this.executeMomentum(tradeCard, data, client, job);
          break;

        default:
          throw new Error(`Unknown playbook: ${data.playbook}`);
      }

      // Update trade card with final status
      if (result.success) {
        await this.prisma.tradeCard.update({
          where: { id: data.tradeCardId },
          data: {
            state: 'ACTIVE',
            executionDetails: result.details
          }
        });

        logger.info({
          message: 'Trade card executed successfully',
          tradeCardId: data.tradeCardId,
          playbook: data.playbook
        });
      } else {
        await this.prisma.tradeCard.update({
          where: { id: data.tradeCardId },
          data: {
            state: 'FAILED',
            failureReason: result.error
          }
        });

        logger.error({
          message: 'Trade card execution failed',
          tradeCardId: data.tradeCardId,
          error: result.error
        });
      }

      return result;

    } catch (error) {
      logger.error({
        message: 'Failed to execute trade card',
        error: (error as Error).message,
        stack: (error as Error).stack,
        tradeCardId: data.tradeCardId
      });

      // Update trade card status on failure
      await this.prisma.tradeCard.update({
        where: { id: data.tradeCardId },
        data: {
          state: 'FAILED',
          failureReason: (error as Error).message
        }
      });

      return {
        success: false,
        error: (error as Error).message,
        details: {
          tradeCardId: data.tradeCardId,
          playbook: data.playbook
        }
      };
    }
  }

  private async executeNeutralGrid(
    tradeCard: any,
    data: ExecuteTradeCardJobData,
    client: any,
    job: Job
  ): Promise<JobResult> {
    const params = data.params as any;
    const symbol = tradeCard.symbol;

    // Calculate grid levels
    const gridLevels = this.calculateGridLevels(
      params.range[0],
      params.range[1],
      params.grids,
      params.spacing || 'geometric',
      data.approvedAmount,
      params.leverage
    );

    // Execute grid orders
    const gridJobData = {
      userId: data.userId,
      tradeCardId: data.tradeCardId,
      idempotencyKey: data.idempotencyKey,
      timestamp: data.timestamp,
      symbol,
      gridLevels,
      leverage: params.leverage,
      stopLoss: params.sl,
      takeProfit: params.tp,
      metadata: {
        playbook: 'neutral_grid',
        params
      }
    };

    return await this.gridOrdersHandler.execute(gridJobData, job);
  }

  private async executeMomentum(
    tradeCard: any,
    data: ExecuteTradeCardJobData,
    client: any,
    job: Job
  ): Promise<JobResult> {
    const params = data.params as any;
    const symbol = tradeCard.symbol;

    // Calculate position size based on approved amount and leverage
    const positionSize = (data.approvedAmount * params.leverage) / params.entryPrice;
    const roundedSize = this.clientManager.roundQuantity(symbol, positionSize);

    // Execute market order for momentum strategy
    const marketJobData = {
      userId: data.userId,
      tradeCardId: data.tradeCardId,
      idempotencyKey: data.idempotencyKey,
      timestamp: data.timestamp,
      symbol,
      side: params.side === 'long' ? 'buy' : 'sell' as 'buy' | 'sell',
      quantity: roundedSize,
      leverage: params.leverage,
      stopLoss: params.sl,
      takeProfit: params.tp,
      metadata: {
        playbook: 'momentum',
        params
      }
    };

    return await this.marketOrderHandler.execute(marketJobData, job);
  }

  private calculateGridLevels(
    minPrice: number,
    maxPrice: number,
    gridCount: number,
    spacing: 'arithmetic' | 'geometric',
    totalInvestment: number,
    leverage: number
  ): Array<{ price: number; quantity: number; side: 'buy' | 'sell' }> {
    const levels = [];
    const midPrice = (minPrice + maxPrice) / 2;
    const investmentPerGrid = totalInvestment / gridCount;

    if (spacing === 'geometric') {
      const ratio = Math.pow(maxPrice / minPrice, 1 / (gridCount - 1));
      
      for (let i = 0; i < gridCount; i++) {
        const price = minPrice * Math.pow(ratio, i);
        const quantity = (investmentPerGrid * leverage) / price;
        const side = price < midPrice ? 'buy' : 'sell';
        
        levels.push({ price, quantity, side });
      }
    } else {
      // Arithmetic spacing
      const step = (maxPrice - minPrice) / (gridCount - 1);
      
      for (let i = 0; i < gridCount; i++) {
        const price = minPrice + (step * i);
        const quantity = (investmentPerGrid * leverage) / price;
        const side = price < midPrice ? 'buy' : 'sell';
        
        levels.push({ price, quantity, side });
      }
    }

    return levels;
  }

  async cancel(data: any, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Cancelling trade card',
      tradeCardId: data.tradeCardId,
      userId: data.userId
    });

    try {
      // Update trade card status
      await this.prisma.tradeCard.update({
        where: { id: data.tradeCardId },
        data: {
          state: 'CANCELLED',
          cancelledAt: new Date()
        }
      });

      // Get all orders for this trade card
      const orders = await this.prisma.order.findMany({
        where: {
          tradeCardId: data.tradeCardId,
          status: {
            in: ['PENDING', 'OPEN', 'PARTIALLY_FILLED']
          }
        }
      });

      // Get Blofin client
      const user = await this.prisma.user.findUnique({
        where: { id: data.userId },
        select: { preferDemo: true }
      });

      if (!user) {
        throw new Error(`User ${data.userId} not found`);
      }

      const client = await this.clientManager.getClient(data.userId, user.preferDemo);

      // Cancel each order
      const cancelledOrders = [];
      const failedCancellations = [];

      for (const order of orders) {
        try {
          await client.cancelOrder(order.symbol, order.orderId, order.clientOrderId);
          
          // Update order status in database
          await this.prisma.order.update({
            where: { id: order.id },
            data: { status: 'CANCELLED' }
          });

          cancelledOrders.push(order.orderId);
        } catch (error) {
          logger.error({
            message: 'Failed to cancel order',
            orderId: order.orderId,
            error: (error as Error).message
          });
          failedCancellations.push({
            orderId: order.orderId,
            error: (error as Error).message
          });
        }
      }

      logger.info({
        message: 'Trade card cancelled',
        tradeCardId: data.tradeCardId,
        cancelledOrders: cancelledOrders.length,
        failedCancellations: failedCancellations.length
      });

      return {
        success: true,
        message: `Trade card cancelled. ${cancelledOrders.length} orders cancelled.`,
        details: {
          cancelledOrders,
          failedCancellations
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to cancel trade card',
        error: (error as Error).message,
        tradeCardId: data.tradeCardId
      });

      return {
        success: false,
        error: (error as Error).message,
        details: {
          tradeCardId: data.tradeCardId
        }
      };
    }
  }
}