import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { createLogger } from '@happetrade/shared-utils';
import { GridOrdersJobData, JobResult } from '../../../api/src/queues/types';
import { BlofinClientManager } from '../clients/blofin-manager';
import { IdempotencyManager } from '../utils/idempotency';

const logger = createLogger('executor:grid-orders');

export class GridOrdersHandler {
  private readonly BATCH_SIZE = 20; // Blofin batch order limit

  constructor(
    private prisma: PrismaClient,
    private clientManager: BlofinClientManager,
    private idempotencyManager: IdempotencyManager
  ) {}

  async execute(data: GridOrdersJobData, job: Job): Promise<JobResult> {
    logger.info({
      message: 'Executing grid orders',
      userId: data.userId,
      tradeCardId: data.tradeCardId,
      symbol: data.symbol,
      gridCount: data.gridLevels.length,
      leverage: data.leverage
    });

    const successfulOrders: any[] = [];
    const failedOrders: any[] = [];

    try {
      // Update job progress
      await job.updateProgress(10);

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

      // Set leverage for the symbol
      if (data.leverage) {
        await client.setLeverage(data.symbol, data.leverage);
        logger.info({
          message: 'Leverage set',
          symbol: data.symbol,
          leverage: data.leverage
        });
      }

      // Set margin mode to isolated for grid trading
      await client.setMarginMode(data.symbol, 'isolated');
      logger.info({
        message: 'Margin mode set to isolated',
        symbol: data.symbol
      });

      await job.updateProgress(20);

      // Process grid levels in batches
      const totalBatches = Math.ceil(data.gridLevels.length / this.BATCH_SIZE);
      
      for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
        const start = batchIndex * this.BATCH_SIZE;
        const end = Math.min(start + this.BATCH_SIZE, data.gridLevels.length);
        const batch = data.gridLevels.slice(start, end);

        logger.info({
          message: 'Processing batch',
          batchIndex: batchIndex + 1,
          totalBatches,
          ordersInBatch: batch.length
        });

        // Prepare batch orders
        const batchOrders = [];
        
        for (let i = 0; i < batch.length; i++) {
          const gridLevel = batch[i];
          const orderIndex = start + i;

          // Validate and round parameters
          const validation = this.clientManager.validateOrderParams(
            data.symbol,
            gridLevel.price,
            gridLevel.quantity
          );

          if (!validation.valid) {
            logger.error({
              message: 'Invalid grid level',
              orderIndex,
              error: validation.error
            });
            
            failedOrders.push({
              index: orderIndex,
              ...gridLevel,
              error: validation.error
            });
            continue;
          }

          const roundedPrice = this.clientManager.roundPrice(data.symbol, gridLevel.price);
          const roundedQuantity = this.clientManager.roundQuantity(data.symbol, gridLevel.quantity);

          // Generate unique client order ID
          const clientOid = this.idempotencyManager.generateClientOid(
            data.tradeCardId || 'grid',
            'grid',
            orderIndex
          );

          // Check if order was already submitted
          if (await this.idempotencyManager.isOrderAlreadySubmitted(clientOid)) {
            logger.warn({
              message: 'Grid order already submitted',
              clientOid,
              orderIndex
            });
            continue;
          }

          batchOrders.push({
            symbol: data.symbol,
            side: gridLevel.side.toUpperCase() as 'BUY' | 'SELL',
            type: 'POST_ONLY' as const,
            price: roundedPrice,
            quantity: roundedQuantity,
            clientOrderId: clientOid,
            postOnly: true,
            metadata: {
              gridIndex: orderIndex,
              tradeCardId: data.tradeCardId
            }
          });
        }

        if (batchOrders.length === 0) {
          logger.warn('No valid orders in batch');
          continue;
        }

        // Submit batch orders
        try {
          const orders = await client.placeBatchOrders(batchOrders);

          // Record successful orders
          for (let i = 0; i < orders.length; i++) {
            const order = orders[i];
            const batchOrder = batchOrders[i];

            if (order.success) {
              // Record order submission for idempotency
              await this.idempotencyManager.recordOrderSubmission(
                batchOrder.clientOrderId,
                order.orderId,
                data.tradeCardId || '',
                data.userId,
                batchOrder
              );

              // Store order in database
              await this.prisma.order.create({
                data: {
                  orderId: order.orderId,
                  clientOrderId: batchOrder.clientOrderId,
                  userId: data.userId,
                  tradeCardId: data.tradeCardId,
                  exchange: 'BLOFIN',
                  symbol: data.symbol,
                  side: batchOrder.side,
                  type: 'LIMIT',
                  price: batchOrder.price,
                  quantity: batchOrder.quantity,
                  status: order.status || 'PENDING',
                  environment: user.preferDemo ? 'DEMO' : 'PRODUCTION',
                  metadata: batchOrder.metadata
                }
              });

              successfulOrders.push({
                orderId: order.orderId,
                clientOrderId: batchOrder.clientOrderId,
                price: batchOrder.price,
                quantity: batchOrder.quantity,
                side: batchOrder.side,
                gridIndex: batchOrder.metadata.gridIndex
              });
            } else {
              failedOrders.push({
                ...batchOrder,
                error: order.error || 'Unknown error'
              });
            }
          }
        } catch (error) {
          logger.error({
            message: 'Batch order submission failed',
            batchIndex,
            error: (error as Error).message
          });

          // Add all orders in this batch to failed
          for (const order of batchOrders) {
            failedOrders.push({
              ...order,
              error: (error as Error).message
            });
          }
        }

        // Update progress
        const progress = 20 + Math.floor((60 * (batchIndex + 1)) / totalBatches);
        await job.updateProgress(progress);
      }

      // Set stop loss if specified
      if (data.stopLoss) {
        try {
          const slClientOid = this.idempotencyManager.generateClientOid(
            data.tradeCardId || 'grid',
            'sl',
            0
          );

          await client.setStopLoss(data.symbol, data.stopLoss, slClientOid);
          
          logger.info({
            message: 'Grid stop loss set',
            symbol: data.symbol,
            stopLoss: data.stopLoss
          });
        } catch (error) {
          logger.error({
            message: 'Failed to set grid stop loss',
            error: (error as Error).message
          });
        }
      }

      // Set take profit if specified
      if (data.takeProfit) {
        try {
          const tpClientOid = this.idempotencyManager.generateClientOid(
            data.tradeCardId || 'grid',
            'tp',
            0
          );

          await client.setTakeProfit(data.symbol, data.takeProfit, tpClientOid);
          
          logger.info({
            message: 'Grid take profit set',
            symbol: data.symbol,
            takeProfit: data.takeProfit
          });
        } catch (error) {
          logger.error({
            message: 'Failed to set grid take profit',
            error: (error as Error).message
          });
        }
      }

      await job.updateProgress(90);

      // Update trade card status if applicable
      if (data.tradeCardId) {
        const state = failedOrders.length === 0 ? 'EXECUTING' : 
                     successfulOrders.length === 0 ? 'FAILED' : 'PARTIALLY_EXECUTED';

        await this.prisma.tradeCard.update({
          where: { id: data.tradeCardId },
          data: {
            state,
            executedAt: new Date(),
            executionDetails: {
              totalOrders: data.gridLevels.length,
              successfulOrders: successfulOrders.length,
              failedOrders: failedOrders.length,
              orders: successfulOrders,
              leverage: data.leverage,
              stopLoss: data.stopLoss,
              takeProfit: data.takeProfit
            }
          }
        });
      }

      await job.updateProgress(100);

      const success = successfulOrders.length > 0;
      const message = `Grid orders execution: ${successfulOrders.length} successful, ${failedOrders.length} failed`;

      logger.info({
        message,
        totalOrders: data.gridLevels.length,
        successfulOrders: successfulOrders.length,
        failedOrders: failedOrders.length
      });

      return {
        success,
        orderIds: successfulOrders.map(o => o.orderId),
        message,
        details: {
          successful: successfulOrders,
          failed: failedOrders,
          totalOrders: data.gridLevels.length,
          successRate: (successfulOrders.length / data.gridLevels.length) * 100
        }
      };

    } catch (error) {
      logger.error({
        message: 'Failed to execute grid orders',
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
          gridCount: data.gridLevels.length,
          successful: successfulOrders,
          failed: failedOrders
        }
      };
    }
  }
}