import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { LimitOrderJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';
import { IdempotencyManager } from '../utils/idempotency';

const logger = createLogger('executor:limit-order');

export class LimitOrderHandler {
  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager,
    private idempotencyManager: IdempotencyManager
  ) {}

  async execute(data: LimitOrderJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Executing limit order',
      userId: data.userId,
      tradeCardId: data.tradeCardId,
      symbol: data.symbol,
      side: data.side,
      price: data.price,
      quantity: data.quantity
    });

    try {
      // Update job progress
      await job.updateProgress(20);

      // Get user's trading preferences
      const user = await this.prisma.user.findUnique({
        where: { id: data.userId },
        select: {
          preferDemo: true,
          policy: true
        }
      });

      if (!user) {
        throw new Error(`User ${data.userId} not found`);
      }

      // Get Blofin client
      const client = await this.clientManager.getClient(data.userId, user.preferDemo);

      // Validate order parameters
      const validation = this.clientManager.validateOrderParams(
        data.symbol,
        data.price,
        data.quantity
      );

      if (!validation.valid) {
        throw new Error(validation.error);
      }

      // Round price and quantity to exchange precision
      const roundedPrice = this.clientManager.roundPrice(data.symbol, data.price);
      const roundedQuantity = this.clientManager.roundQuantity(data.symbol, data.quantity);

      // Generate client order ID
      const clientOid = this.idempotencyManager.generateClientOid(
        data.tradeCardId || 'manual',
        'grid',
        0
      );

      // Check if order was already submitted
      if (await this.idempotencyManager.isOrderAlreadySubmitted(clientOid)) {
        logger.warn({
          message: 'Order already submitted',
          clientOid
        });
        
        return {
          success: true,
          message: 'Order already submitted',
          details: { clientOid, duplicate: true }
        };
      }

      await job.updateProgress(40);

      // Set leverage if specified
      if (data.leverage) {
        await client.setLeverage(data.symbol, data.leverage);
      }

      // Map time in force
      let orderType = 'LIMIT';
      if (data.timeInForce === 'POST_ONLY') {
        orderType = 'POST_ONLY';
      }

      // Prepare order parameters
      const orderParams = {
        symbol: data.symbol,
        side: data.side.toUpperCase() as 'BUY' | 'SELL',
        type: orderType as 'LIMIT' | 'POST_ONLY',
        price: roundedPrice,
        quantity: roundedQuantity,
        clientOrderId: clientOid,
        postOnly: data.postOnly || data.timeInForce === 'POST_ONLY',
        timeInForce: data.timeInForce === 'IOC' ? 'IOC' : 
                     data.timeInForce === 'FOK' ? 'FOK' : 'GTC'
      };

      logger.info({
        message: 'Submitting limit order',
        ...orderParams
      });

      await job.updateProgress(60);

      // Submit order to exchange
      const order = await client.placeOrder(orderParams);

      // Record order submission for idempotency
      await this.idempotencyManager.recordOrderSubmission(
        clientOid,
        order.orderId,
        data.tradeCardId || '',
        data.userId,
        orderParams
      );

      // Store order in database
      await this.prisma.order.create({
        data: {
          orderId: order.orderId,
          clientOrderId: clientOid,
          userId: data.userId,
          tradeCardId: data.tradeCardId,
          exchange: 'BLOFIN',
          symbol: data.symbol,
          side: data.side.toUpperCase() as 'BUY' | 'SELL',
          type: 'LIMIT',
          price: roundedPrice,
          quantity: roundedQuantity,
          status: order.status,
          filledQuantity: order.filledQuantity || 0,
          averagePrice: order.averagePrice,
          fee: order.fee,
          environment: user.preferDemo ? 'DEMO' : 'PRODUCTION',
          metadata: {
            ...data.metadata,
            timeInForce: data.timeInForce,
            postOnly: data.postOnly
          }
        }
      });

      await job.updateProgress(80);

      // Set stop loss if specified (for entry orders)
      if (data.stopLoss && !data.tradeCardId) {
        try {
          const slClientOid = this.idempotencyManager.generateClientOid(
            'manual',
            'sl',
            0
          );

          await client.setStopLoss(data.symbol, data.stopLoss, slClientOid);
          
          logger.info({
            message: 'Stop loss set',
            symbol: data.symbol,
            stopLoss: data.stopLoss,
            clientOid: slClientOid
          });
        } catch (error) {
          logger.error({
            message: 'Failed to set stop loss',
            error: (error as Error).message
          });
        }
      }

      // Set take profit if specified (for entry orders)
      if (data.takeProfit && !data.tradeCardId) {
        try {
          const tpClientOid = this.idempotencyManager.generateClientOid(
            'manual',
            'tp',
            0
          );

          await client.setTakeProfit(data.symbol, data.takeProfit, tpClientOid);
          
          logger.info({
            message: 'Take profit set',
            symbol: data.symbol,
            takeProfit: data.takeProfit,
            clientOid: tpClientOid
          });
        } catch (error) {
          logger.error({
            message: 'Failed to set take profit',
            error: (error as Error).message
          });
        }
      }

      // Update trade card status if applicable
      if (data.tradeCardId) {
        const tradeCard = await this.prisma.tradeCard.findUnique({
          where: { id: data.tradeCardId }
        });

        if (tradeCard) {
          const executionDetails = tradeCard.executionDetails as any || {};
          const orders = executionDetails.orders || [];
          
          orders.push({
            orderId: order.orderId,
            clientOrderId: clientOid,
            price: roundedPrice,
            quantity: roundedQuantity,
            status: order.status,
            createdAt: new Date()
          });

          await this.prisma.tradeCard.update({
            where: { id: data.tradeCardId },
            data: {
              state: 'EXECUTING',
              executionDetails: {
                ...executionDetails,
                orders
              }
            }
          });
        }
      }

      await job.updateProgress(100);

      logger.info({
        message: 'Limit order executed successfully',
        orderId: order.orderId,
        clientOid,
        status: order.status,
        price: roundedPrice,
        quantity: roundedQuantity
      });

      return {
        success: true,
        orderId: order.orderId,
        message: 'Limit order executed successfully',
        details: {
          clientOrderId: clientOid,
          status: order.status,
          price: roundedPrice,
          quantity: roundedQuantity,
          filledQuantity: order.filledQuantity,
          averagePrice: order.averagePrice,
          fee: order.fee
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to execute limit order',
        error: (error as Error).message,
        stack: (error as Error).stack,
        userId: data.userId,
        symbol: data.symbol
      });

      // Update trade card status on failure
      if (data.tradeCardId) {
        await this.prisma.tradeCard.update({
          where: { id: data.tradeCardId },
          data: {
            state: 'FAILED',
            failureReason: (error as Error).message
          }
        });
      }

      return {
        success: false,
        error: (error as Error).message,
        details: {
          userId: data.userId,
          symbol: data.symbol,
          side: data.side,
          price: data.price,
          quantity: data.quantity
        }
      };
    }
  }
}