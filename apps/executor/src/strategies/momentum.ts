import { PrismaClient, OrderStatus } from '@prisma/client';
import { createLogger, generateClientOrderId } from '@happetrade/shared-utils';
import { BlofinClientManager } from '../clients/blofin-manager';
import {
  ExecutionContext,
  OrderExecutionResult,
  MomentumExecutionPlan,
  TakeProfitLevel
} from '../types';

const logger = createLogger('MomentumExecutor');

export class MomentumExecutor {
  private prisma: PrismaClient;
  private clientManager: BlofinClientManager;

  constructor(prisma: PrismaClient, clientManager: BlofinClientManager) {
    this.prisma = prisma;
    this.clientManager = clientManager;
  }

  /**
   * Execute momentum strategy
   */
  async execute(context: ExecutionContext): Promise<OrderExecutionResult[]> {
    logger.info({
      message: 'Executing momentum strategy',
      tradeCardId: context.tradeCardId,
      symbol: context.symbol,
      amount: context.approvedAmount
    });

    try {
      // Get client
      const client = await this.clientManager.getClient(context.userId);

      // Parse momentum parameters
      const params = context.params;
      const side = params.side || 'long';
      const entryPrice = params.entryPrice;
      const stopLoss = params.stopLoss;
      const takeProfitLevels = this.parseTakeProfitLevels(params.takeProfits);
      const slippageBps = params.slippageBps || 10;

      // Create execution plan
      const plan = this.createExecutionPlan(
        context.symbol,
        side,
        entryPrice,
        context.approvedAmount,
        context.leverage,
        stopLoss,
        takeProfitLevels,
        slippageBps
      );

      // Set leverage and margin mode
      await this.setupTradingParameters(client, context.symbol, context.leverage);

      // Execute entry order
      const entryResult = await this.executeEntry(
        client,
        plan,
        context.userId,
        context.tradeCardId
      );

      const results: OrderExecutionResult[] = [entryResult];

      // If entry successful, place TP/SL orders
      if (entryResult.status === 'submitted' || entryResult.status === 'filled') {
        // Place stop loss
        const slResult = await this.placeStopLoss(
          client,
          plan,
          entryResult.filledQuantity || plan.quantity,
          context.userId,
          context.tradeCardId
        );
        results.push(slResult);

        // Place take profit levels
        const tpResults = await this.placeTakeProfitLevels(
          client,
          plan,
          entryResult.filledQuantity || plan.quantity,
          context.userId,
          context.tradeCardId
        );
        results.push(...tpResults);
      }

      // Save orders to database
      await this.saveOrdersToDatabase(results, context.userId, context.tradeCardId, context.symbol);

      logger.info({
        message: 'Momentum execution completed',
        tradeCardId: context.tradeCardId,
        ordersPlaced: results.length,
        successful: results.filter(r => r.status !== 'failed').length
      });

      return results;

    } catch (error) {
      logger.error({
        message: 'Momentum execution failed',
        tradeCardId: context.tradeCardId,
        error: (error as Error).message,
        stack: (error as Error).stack
      });

      throw error;
    }
  }

  /**
   * Create momentum execution plan
   */
  private createExecutionPlan(
    symbol: string,
    side: 'long' | 'short',
    entryPrice: number,
    totalInvestment: number,
    leverage: number,
    stopLoss: number,
    takeProfitLevels: TakeProfitLevel[],
    slippageBps: number
  ): MomentumExecutionPlan {
    // Calculate position size
    const quantity = (totalInvestment * leverage) / entryPrice;

    // Adjust entry price for slippage
    const slippageMultiplier = 1 + (slippageBps / 10000);
    const adjustedEntryPrice = side === 'long' 
      ? entryPrice * slippageMultiplier
      : entryPrice / slippageMultiplier;

    return {
      symbol,
      entryPrice: adjustedEntryPrice,
      quantity,
      leverage,
      side,
      stopLoss,
      takeProfitLevels,
      marginMode: 'isolated'
    };
  }

  /**
   * Parse take profit levels
   */
  private parseTakeProfitLevels(takeProfits: any): TakeProfitLevel[] {
    if (!takeProfits || !Array.isArray(takeProfits)) {
      return [];
    }

    return takeProfits.map((tp: any) => ({
      price: tp.price,
      quantity: tp.quantity || 0,
      percentage: tp.percentage || 0
    }));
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
      
      // Set margin mode to isolated for better risk control
      await client.rest.setMarginMode(symbol, 'isolated');
      
      logger.info({
        message: 'Trading parameters set',
        symbol,
        leverage,
        marginMode: 'isolated'
      });
    } catch (error) {
      logger.warn({
        message: 'Could not set trading parameters',
        symbol,
        error: (error as Error).message
      });
    }
  }

  /**
   * Execute entry order
   */
  private async executeEntry(
    client: any,
    plan: MomentumExecutionPlan,
    _userId: string,
    tradeCardId: string
  ): Promise<OrderExecutionResult> {
    // Get symbol filter for precision
    const filter = client.getSymbolFilter(plan.symbol);
    if (!filter) {
      throw new Error(`Symbol ${plan.symbol} not found`);
    }

    const clientOrderId = generateClientOrderId(
      tradeCardId,
      plan.symbol,
      plan.side === 'long' ? 'buy' : 'sell',
      'entry'
    );

    try {
      // Place limit order with immediate-or-cancel to act like market with price protection
      const order = await client.placeOrder({
        symbol: plan.symbol,
        side: plan.side === 'long' ? 'buy' : 'sell',
        type: 'limit',
        price: this.adjustPrice(plan.entryPrice, filter.tickSize),
        quantity: this.adjustQuantity(plan.quantity, filter.stepSize),
        clientOrderId,
        timeInForce: 'IOC' // Immediate or cancel
      });

      logger.info({
        message: 'Entry order placed',
        orderId: order.orderId,
        clientOrderId,
        symbol: plan.symbol,
        side: plan.side,
        quantity: plan.quantity,
        price: plan.entryPrice
      });

      return {
        orderId: order.orderId,
        clientOrderId,
        status: order.status === 'filled' ? 'filled' : 'submitted',
        filledQuantity: order.filledQuantity || 0,
        averagePrice: order.averagePrice || plan.entryPrice,
        fee: order.fee || 0
      };

    } catch (error) {
      logger.error({
        message: 'Entry order failed',
        clientOrderId,
        error: (error as Error).message
      });

      return {
        orderId: '',
        clientOrderId,
        status: 'failed',
        error: (error as Error).message
      };
    }
  }

  /**
   * Place stop loss order
   */
  private async placeStopLoss(
    client: any,
    plan: MomentumExecutionPlan,
    quantity: number,
    _userId: string,
    tradeCardId: string
  ): Promise<OrderExecutionResult> {
    const clientOrderId = generateClientOrderId(
      tradeCardId,
      plan.symbol,
      plan.side === 'long' ? 'sell' : 'buy',
      'sl'
    );

    try {
      // Place stop loss order
      const order = await client.placeOrder({
        symbol: plan.symbol,
        side: plan.side === 'long' ? 'sell' : 'buy',
        type: 'stop',
        stopPrice: plan.stopLoss,
        quantity,
        clientOrderId,
        reduceOnly: true
      });

      logger.info({
        message: 'Stop loss placed',
        orderId: order.orderId,
        clientOrderId,
        stopPrice: plan.stopLoss
      });

      return {
        orderId: order.orderId,
        clientOrderId,
        status: 'submitted',
        filledQuantity: 0,
        averagePrice: plan.stopLoss
      };

    } catch (error) {
      logger.error({
        message: 'Stop loss order failed',
        clientOrderId,
        error: (error as Error).message
      });

      // Try native TPSL if regular stop order fails
      try {
        await client.rest.setTPSL(
          plan.symbol,
          undefined,
          plan.stopLoss,
          undefined,
          quantity
        );

        return {
          orderId: 'native_sl',
          clientOrderId,
          status: 'submitted',
          filledQuantity: 0,
          averagePrice: plan.stopLoss
        };
      } catch (tpslError) {
        return {
          orderId: '',
          clientOrderId,
          status: 'failed',
          error: (tpslError as Error).message
        };
      }
    }
  }

  /**
   * Place take profit levels
   */
  private async placeTakeProfitLevels(
    client: any,
    plan: MomentumExecutionPlan,
    totalQuantity: number,
    _userId: string,
    tradeCardId: string
  ): Promise<OrderExecutionResult[]> {
    const results: OrderExecutionResult[] = [];

    // Get symbol filter for precision
    const filter = client.getSymbolFilter(plan.symbol);
    if (!filter) {
      return results;
    }

    for (let i = 0; i < plan.takeProfitLevels.length; i++) {
      const tp = plan.takeProfitLevels[i]!;
      const tpQuantity = (tp.percentage / 100) * totalQuantity;
      
      const clientOrderId = generateClientOrderId(
        tradeCardId,
        plan.symbol,
        plan.side === 'long' ? 'sell' : 'buy',
        `tp_${i}`
      );

      try {
        const order = await client.placeOrder({
          symbol: plan.symbol,
          side: plan.side === 'long' ? 'sell' : 'buy',
          type: 'limit',
          price: this.adjustPrice(tp.price, filter.tickSize),
          quantity: this.adjustQuantity(tpQuantity, filter.stepSize),
          clientOrderId,
          postOnly: true,
          reduceOnly: true
        });

        results.push({
          orderId: order.orderId,
          clientOrderId,
          status: 'submitted',
          filledQuantity: 0,
          averagePrice: tp.price
        });

      } catch (error) {
        logger.error({
          message: 'Take profit order failed',
          clientOrderId,
          level: i,
          error: (error as Error).message
        });

        results.push({
          orderId: '',
          clientOrderId,
          status: 'failed',
          error: (error as Error).message
        });
      }
    }

    return results;
  }

  /**
   * Save orders to database
   */
  private async saveOrdersToDatabase(
    results: OrderExecutionResult[],
    userId: string,
    tradeCardId: string,
    symbol: string
  ): Promise<void> {
    const orders = results.map(result => {
      // Parse client order ID to determine side and type
      const parts = result.clientOrderId.split('_');
      const orderType = parts[parts.length - 1];
      
      let type: 'LIMIT' | 'MARKET' | 'STOP_LOSS' | 'TAKE_PROFIT' = 'LIMIT';
      let side: 'BUY' | 'SELL' = 'BUY';

      if (orderType === 'entry') {
        type = 'MARKET';
      } else if (orderType === 'sl') {
        type = 'STOP_LOSS';
      } else if (orderType?.startsWith('tp')) {
        type = 'TAKE_PROFIT';
      }

      // Determine side from order type context
      if (parts.includes('sell')) {
        side = 'SELL';
      }

      return {
        userId,
        tradeCardId,
        clientOrderId: result.clientOrderId,
        exchangeOrderId: result.orderId || undefined,
        symbol,
        side,
        type,
        price: result.averagePrice,
        quantity: result.filledQuantity || 0,
        status: result.status === 'submitted' ? OrderStatus.SUBMITTED : 
                result.status === 'filled' ? OrderStatus.FILLED : OrderStatus.FAILED,
        filledQuantity: result.filledQuantity || 0,
        averagePrice: result.averagePrice,
        fee: result.fee,
        errorMessage: result.error,
        submittedAt: new Date()
      };
    });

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
}