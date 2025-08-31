import { PrismaClient, OrderStatus } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { BlofinClientManager } from '../clients/blofin-manager';
import { ReconciliationResult } from '../types';

const logger = createLogger('OrderReconciler');

export class OrderReconciler {
  private prisma: PrismaClient;
  private clientManager: BlofinClientManager;

  constructor(prisma: PrismaClient, clientManager: BlofinClientManager) {
    this.prisma = prisma;
    this.clientManager = clientManager;
  }

  /**
   * Reconcile orders between database and exchange
   */
  async reconcile(userId: string, symbol?: string): Promise<ReconciliationResult> {
    const result: ReconciliationResult = {
      matched: 0,
      missing: 0,
      extra: 0,
      resubmitted: 0,
      cancelled: 0,
      errors: []
    };

    try {
      // Get client
      const client = await this.clientManager.getClient(userId);

      // Get orders from database
      const dbOrders = await this.prisma.order.findMany({
        where: {
          userId,
          symbol: symbol || undefined,
          status: {
            in: [OrderStatus.PENDING, OrderStatus.SUBMITTED, OrderStatus.PARTIALLY_FILLED]
          }
        }
      });

      // Get open orders from exchange
      const exchangeOrders = await (client as any).rest.getOpenOrders(symbol);

      // Create maps for comparison
      const dbOrderMap = new Map(
        dbOrders.map(o => [o.clientOrderId, o])
      );
      const exchangeOrderMap = new Map(
        exchangeOrders.map((o: any) => [o.clientOrderId, o])
      );

      // Find matched orders
      for (const [clientOrderId, dbOrder] of dbOrderMap) {
        const exchangeOrder = exchangeOrderMap.get(clientOrderId);
        
        if (exchangeOrder) {
          result.matched++;
          
          // Update database with exchange status
          await this.updateOrderStatus(dbOrder.id, exchangeOrder);
          
          // Remove from exchange map
          exchangeOrderMap.delete(clientOrderId);
        } else {
          // Order in DB but not on exchange
          result.missing++;
          
          // Check if order should be resubmitted
          if (await this.shouldResubmit(dbOrder)) {
            try {
              await this.resubmitOrder(client, dbOrder);
              result.resubmitted++;
            } catch (error) {
              result.errors.push(
                `Failed to resubmit order ${clientOrderId}: ${(error as Error).message}`
              );
            }
          } else {
            // Mark as failed in database
            await this.prisma.order.update({
              where: { id: dbOrder.id },
              data: {
                status: OrderStatus.FAILED,
                errorMessage: 'Order not found on exchange',
                updatedAt: new Date()
              }
            });
          }
        }
      }

      // Handle extra orders (on exchange but not in DB)
      for (const [clientOrderId, exchangeOrder] of exchangeOrderMap) {
        result.extra++;
        
        // Check if this is our order (based on clientOrderId pattern)
        if (this.isOurOrder(clientOrderId as string)) {
          // Add to database
          await this.addOrderToDatabase(userId, exchangeOrder);
        } else {
          // Cancel unknown order
          try {
            const order = exchangeOrder as any;
            await (client as any).rest.cancelOrder(order.symbol, order.orderId);
            result.cancelled++;
          } catch (error) {
            result.errors.push(
              `Failed to cancel extra order ${clientOrderId}: ${(error as Error).message}`
            );
          }
        }
      }

      // Log reconciliation results
      logger.info({
        message: 'Order reconciliation completed',
        userId,
        symbol,
        result
      });

      // Record audit log
      await this.prisma.audit.create({
        data: {
          userId,
          action: 'ORDER_RECONCILIATION',
          entity: 'Order',
          metadata: result as any
        }
      });

      return result;

    } catch (error) {
      logger.error({
        message: 'Order reconciliation failed',
        userId,
        symbol,
        error: (error as Error).message,
        stack: (error as Error).stack
      });

      result.errors.push(`Reconciliation error: ${(error as Error).message}`);
      return result;
    }
  }

  /**
   * Update order status from exchange data
   */
  private async updateOrderStatus(orderId: string, exchangeOrder: any): Promise<void> {
    let status: OrderStatus;
    
    switch (exchangeOrder.status) {
      case 'open':
      case 'new':
        status = OrderStatus.SUBMITTED;
        break;
      case 'partially_filled':
        status = OrderStatus.PARTIALLY_FILLED;
        break;
      case 'filled':
        status = OrderStatus.FILLED;
        break;
      case 'cancelled':
      case 'canceled':
        status = OrderStatus.CANCELLED;
        break;
      case 'rejected':
        status = OrderStatus.REJECTED;
        break;
      default:
        status = OrderStatus.PENDING;
    }

    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        status,
        exchangeOrderId: exchangeOrder.orderId,
        filledQuantity: exchangeOrder.filledQuantity || 0,
        averagePrice: exchangeOrder.averagePrice,
        fee: exchangeOrder.fee,
        filledAt: exchangeOrder.filledAt ? new Date(exchangeOrder.filledAt) : undefined,
        updatedAt: new Date()
      }
    });
  }

  /**
   * Check if order should be resubmitted
   */
  private async shouldResubmit(order: any): Promise<boolean> {
    // Don't resubmit if:
    // - Order is older than 5 minutes (might be stale)
    // - Order has been rejected before
    // - Order is a stop loss or take profit (these are managed differently)
    
    const ageMs = Date.now() - order.createdAt.getTime();
    const maxAge = 5 * 60 * 1000; // 5 minutes
    
    if (ageMs > maxAge) {
      return false;
    }
    
    if (order.status === OrderStatus.REJECTED || order.status === OrderStatus.FAILED) {
      return false;
    }
    
    if (order.type === 'STOP_LOSS' || order.type === 'TAKE_PROFIT') {
      return false;
    }
    
    return true;
  }

  /**
   * Resubmit order to exchange
   */
  private async resubmitOrder(client: any, order: any): Promise<void> {
    const orderRequest = {
      symbol: order.symbol,
      side: order.side.toLowerCase(),
      type: order.type.toLowerCase(),
      price: order.price,
      quantity: order.quantity,
      clientOrderId: order.clientOrderId,
      postOnly: order.isPostOnly
    };

    const result = await client.placeOrder(orderRequest);
    
    // Update database with new exchange order ID
    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        exchangeOrderId: result.orderId,
        status: OrderStatus.SUBMITTED,
        submittedAt: new Date(),
        updatedAt: new Date()
      }
    });

    logger.info({
      message: 'Order resubmitted',
      clientOrderId: order.clientOrderId,
      newOrderId: result.orderId
    });
  }

  /**
   * Check if client order ID is from our system
   */
  private isOurOrder(clientOrderId: string): boolean {
    // Check if it matches our pattern
    // Our pattern: happe_<tradeCardId>_<type>_<index>_<timestamp>
    // Or: <userId>_<symbol>_<side>_<suffix>
    
    return clientOrderId.startsWith('happe_') || 
           clientOrderId.includes('_grid_') ||
           clientOrderId.includes('_momentum_');
  }

  /**
   * Add exchange order to database
   */
  private async addOrderToDatabase(userId: string, exchangeOrder: any): Promise<void> {
    try {
      await this.prisma.order.create({
        data: {
          userId,
          clientOrderId: exchangeOrder.clientOrderId,
          exchangeOrderId: exchangeOrder.orderId,
          symbol: exchangeOrder.symbol,
          side: exchangeOrder.side.toUpperCase(),
          type: exchangeOrder.type.toUpperCase(),
          price: exchangeOrder.price,
          quantity: exchangeOrder.quantity,
          status: this.mapExchangeStatus(exchangeOrder.status),
          filledQuantity: exchangeOrder.filledQuantity || 0,
          averagePrice: exchangeOrder.averagePrice,
          fee: exchangeOrder.fee,
          submittedAt: new Date(exchangeOrder.createdAt),
          filledAt: exchangeOrder.filledAt ? new Date(exchangeOrder.filledAt) : undefined
        }
      });

      logger.info({
        message: 'Added exchange order to database',
        orderId: exchangeOrder.orderId,
        clientOrderId: exchangeOrder.clientOrderId
      });
    } catch (error) {
      logger.error({
        message: 'Failed to add order to database',
        orderId: exchangeOrder.orderId,
        error: (error as Error).message
      });
    }
  }

  /**
   * Map exchange status to our OrderStatus enum
   */
  private mapExchangeStatus(status: string): OrderStatus {
    switch (status.toLowerCase()) {
      case 'open':
      case 'new':
        return OrderStatus.SUBMITTED;
      case 'partially_filled':
        return OrderStatus.PARTIALLY_FILLED;
      case 'filled':
        return OrderStatus.FILLED;
      case 'cancelled':
      case 'canceled':
        return OrderStatus.CANCELLED;
      case 'rejected':
        return OrderStatus.REJECTED;
      default:
        return OrderStatus.PENDING;
    }
  }
}