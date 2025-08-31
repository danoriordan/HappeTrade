import { PrismaClient, OrderStatus } from '@prisma/client';
import { createLogger, generateClientOrderId } from '@happetrade/shared-utils';
import { BlofinClientManager } from '../clients/blofin-manager';
import {
  ExecutionContext,
  OrderExecutionResult,
  GridExecutionPlan,
  GridLevel
} from '../types';

const logger = createLogger('NeutralGridExecutor');

export class NeutralGridExecutor {
  private prisma: PrismaClient;
  private clientManager: BlofinClientManager;

  constructor(prisma: PrismaClient, clientManager: BlofinClientManager) {
    this.prisma = prisma;
    this.clientManager = clientManager;
  }

  /**
   * Execute neutral grid strategy
   */
  async execute(context: ExecutionContext): Promise<OrderExecutionResult[]> {
    logger.info({
      message: 'Executing neutral grid strategy',
      tradeCardId: context.tradeCardId,
      symbol: context.symbol,
      amount: context.approvedAmount
    });

    try {
      // Get client
      const client = await this.clientManager.getClient(context.userId);

      // Parse grid parameters
      const params = context.params;
      const lowerPrice = params.range[0];
      const upperPrice = params.range[1];
      const gridCount = params.grids || 60;
      const spacing = params.spacing || 'geometric';
      const stopLoss = params.sl;
      const takeProfit = params.tp;

      // Create execution plan
      const plan = this.createExecutionPlan(
        context.symbol,
        lowerPrice,
        upperPrice,
        gridCount,
        spacing,
        context.approvedAmount,
        context.leverage,
        stopLoss,
        takeProfit,
        context.tradeCardId
      );

      // Set leverage and margin mode
      await this.setupTradingParameters(client, context.symbol, context.leverage);

      // Place grid orders in batches
      const results = await this.placeGridOrders(
        client,
        plan,
        context.userId,
        context.tradeCardId
      );

      // Set stop loss and take profit if provided
      if (stopLoss || takeProfit) {
        await this.setProtection(client, context.symbol, stopLoss, takeProfit);
      }

      // Save orders to database
      await this.saveOrdersToDatabase(results, context.userId, context.tradeCardId);

      logger.info({
        message: 'Neutral grid execution completed',
        tradeCardId: context.tradeCardId,
        ordersPlaced: results.length,
        successful: results.filter(r => r.status !== 'failed').length
      });

      return results;

    } catch (error) {
      logger.error({
        message: 'Neutral grid execution failed',
        tradeCardId: context.tradeCardId,
        error: (error as Error).message,
        stack: (error as Error).stack
      });

      throw error;
    }
  }

  /**
   * Create grid execution plan
   */
  private createExecutionPlan(
    symbol: string,
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    spacing: 'linear' | 'geometric',
    totalInvestment: number,
    leverage: number,
    stopLoss?: number,
    takeProfit?: number,
    tradeCardId?: string
  ): GridExecutionPlan {
    const gridLevels: GridLevel[] = [];
    const investmentPerGrid = totalInvestment / gridCount;

    // Calculate grid prices
    const prices = this.calculateGridPrices(
      lowerPrice,
      upperPrice,
      gridCount,
      spacing
    );

    // Get current market price (we'll fetch this from exchange)
    const midPrice = (lowerPrice + upperPrice) / 2;

    // Create grid levels
    for (let i = 0; i < prices.length; i++) {
      const price = prices[i]!;
      const quantity = (investmentPerGrid * leverage) / price;
      
      // Determine side based on price relative to mid
      const side = price < midPrice ? 'buy' : 'sell';
      
      gridLevels.push({
        index: i,
        price,
        quantity,
        side,
        clientOrderId: generateClientOrderId(
          tradeCardId || 'grid',
          symbol,
          side,
          `grid_${i}`
        )
      });
    }

    return {
      symbol,
      gridLevels,
      totalInvestment,
      leverage,
      stopLoss,
      takeProfit,
      marginMode: 'isolated'
    };
  }

  /**
   * Calculate grid prices
   */
  private calculateGridPrices(
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    spacing: 'linear' | 'geometric'
  ): number[] {
    const prices: number[] = [];

    if (spacing === 'linear') {
      const step = (upperPrice - lowerPrice) / (gridCount - 1);
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerPrice + step * i);
      }
    } else {
      // Geometric spacing
      const ratio = Math.pow(upperPrice / lowerPrice, 1 / (gridCount - 1));
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerPrice * Math.pow(ratio, i));
      }
    }

    return prices;
  }

  /**
   * Setup trading parameters
   */
  private async setupTradingParameters(
    client: any,
    symbol: string,
    leverage: number
  ): Promise<void> {
    try {
      // Set leverage
      await client.rest.setLeverage(symbol, leverage);
      
      // Set margin mode to isolated for grid trading
      await client.rest.setMarginMode(symbol, 'isolated');
      
      logger.info({
        message: 'Trading parameters set',
        symbol,
        leverage,
        marginMode: 'isolated'
      });
    } catch (error) {
      // Some exchanges don't allow changing these if position exists
      logger.warn({
        message: 'Could not set trading parameters',
        symbol,
        error: (error as Error).message
      });
    }
  }

  /**
   * Place grid orders
   */
  private async placeGridOrders(
    client: any,
    plan: GridExecutionPlan,
    _userId: string,
    _tradeCardId: string
  ): Promise<OrderExecutionResult[]> {
    const results: OrderExecutionResult[] = [];
    const BATCH_SIZE = 20; // Blofin batch limit

    // Get symbol filter for precision
    const filter = client.getSymbolFilter(plan.symbol);
    if (!filter) {
      throw new Error(`Symbol ${plan.symbol} not found`);
    }

    // Process in batches
    for (let i = 0; i < plan.gridLevels.length; i += BATCH_SIZE) {
      const batch = plan.gridLevels.slice(i, i + BATCH_SIZE);
      
      const batchOrders = batch.map(level => ({
        symbol: plan.symbol,
        side: level.side,
        type: 'limit',
        price: this.adjustPrice(level.price, filter.tickSize),
        quantity: this.adjustQuantity(level.quantity, filter.stepSize),
        clientOrderId: level.clientOrderId,
        postOnly: true
      }));

      try {
        const batchResults = await client.rest.placeBatchOrders(batchOrders);
        
        for (const [index, result] of batchResults.entries()) {
          const level = batch[index]!;
          
          if (result.success) {
            results.push({
              orderId: result.order.orderId,
              clientOrderId: level.clientOrderId,
              status: 'submitted',
              filledQuantity: 0,
              averagePrice: level.price,
              fee: 0
            });
          } else {
            results.push({
              orderId: '',
              clientOrderId: level.clientOrderId,
              status: 'failed',
              error: result.error
            });
          }
        }
      } catch (error) {
        logger.error({
          message: 'Batch order placement failed',
          batchIndex: i / BATCH_SIZE,
          error: (error as Error).message
        });

        // Mark all orders in batch as failed
        for (const level of batch) {
          results.push({
            orderId: '',
            clientOrderId: level.clientOrderId,
            status: 'failed',
            error: (error as Error).message
          });
        }
      }

      // Add delay between batches to avoid rate limiting
      if (i + BATCH_SIZE < plan.gridLevels.length) {
        await this.sleep(1000);
      }
    }

    return results;
  }

  /**
   * Set stop loss and take profit
   */
  private async setProtection(
    client: any,
    symbol: string,
    stopLoss?: number,
    takeProfit?: number
  ): Promise<void> {
    if (!stopLoss && !takeProfit) return;

    try {
      await client.rest.setTPSL(
        symbol,
        takeProfit,
        stopLoss,
        undefined,
        undefined
      );

      logger.info({
        message: 'Protection levels set',
        symbol,
        stopLoss,
        takeProfit
      });
    } catch (error) {
      logger.error({
        message: 'Failed to set protection levels',
        symbol,
        error: (error as Error).message
      });
    }
  }

  /**
   * Save orders to database
   */
  private async saveOrdersToDatabase(
    results: OrderExecutionResult[],
    userId: string,
    tradeCardId: string
  ): Promise<void> {
    const orders = results.map(result => ({
      userId,
      tradeCardId,
      clientOrderId: result.clientOrderId,
      exchangeOrderId: result.orderId || undefined,
      symbol: tradeCardId, // We'll need to pass this properly
      side: 'BUY' as const, // We'll need to determine this
      type: 'LIMIT' as const,
      price: result.averagePrice,
      quantity: 0, // We'll need to pass this
      status: result.status === 'submitted' ? OrderStatus.SUBMITTED : OrderStatus.FAILED,
      errorMessage: result.error,
      submittedAt: new Date()
    }));

    try {
      await this.prisma.order.createMany({
        data: orders
      });
    } catch (error) {
      logger.error({
        message: 'Failed to save orders to database',
        error: (error as Error).message
      });
    }
  }

  /**
   * Adjust price to tick size
   */
  private adjustPrice(price: number, tickSize: number): number {
    return Math.round(price / tickSize) * tickSize;
  }

  /**
   * Adjust quantity to step size
   */
  private adjustQuantity(quantity: number, stepSize: number): number {
    return Math.floor(quantity / stepSize) * stepSize;
  }

  /**
   * Sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}