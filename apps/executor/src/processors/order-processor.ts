import { PrismaClient, TradeCardState, OrderStatus, Playbook } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { BlofinClientManager } from '../clients/blofin-manager';
import { MetricsCollector } from '../utils/metrics';
import { PreFlightChecker } from './preflight-checker';
import { NeutralGridExecutor } from '../strategies/neutral-grid';
import { MomentumExecutor } from '../strategies/momentum';
import { RiskManager } from '../risk/risk-manager';
import { OrderReconciler } from './order-reconciler';
import {
  JobData,
  JobResult,
  ExecutionContext,
  OrderExecutionResult
} from '../types';

const logger = createLogger('OrderProcessor');

export class OrderProcessor {
  private prisma: PrismaClient;
  private clientManager: BlofinClientManager;
  private preflightChecker: PreFlightChecker;
  private neutralGridExecutor: NeutralGridExecutor;
  private momentumExecutor: MomentumExecutor;
  private riskManager: RiskManager;
  private reconciler: OrderReconciler;
  private metrics?: MetricsCollector;

  constructor(
    prisma: PrismaClient,
    clientManager: BlofinClientManager,
    metrics?: MetricsCollector
  ) {
    this.prisma = prisma;
    this.clientManager = clientManager;
    this.metrics = metrics;
    
    // Initialize components
    this.preflightChecker = new PreFlightChecker(prisma, clientManager);
    this.riskManager = new RiskManager(prisma);
    this.neutralGridExecutor = new NeutralGridExecutor(prisma, clientManager);
    this.momentumExecutor = new MomentumExecutor(prisma, clientManager);
    this.reconciler = new OrderReconciler(prisma, clientManager);
  }

  /**
   * Execute a trade card
   */
  async executeTradeCard(data: JobData): Promise<JobResult> {
    const { tradeCardId, userId } = data;
    
    if (!tradeCardId) {
      return {
        success: false,
        error: 'Trade card ID is required'
      };
    }

    try {
      // Fetch trade card
      const tradeCard = await this.prisma.tradeCard.findUnique({
        where: { id: tradeCardId },
        include: { user: true }
      });

      if (!tradeCard) {
        return {
          success: false,
          error: 'Trade card not found'
        };
      }

      // Verify ownership
      if (tradeCard.userId !== userId) {
        return {
          success: false,
          error: 'Unauthorized'
        };
      }

      // Check state
      if (tradeCard.state !== TradeCardState.APPROVED) {
        return {
          success: false,
          error: `Trade card is in ${tradeCard.state} state, expected APPROVED`
        };
      }

      // Update state to executing
      await this.prisma.tradeCard.update({
        where: { id: tradeCardId },
        data: { state: TradeCardState.EXECUTING }
      });

      // Create execution context
      const context: ExecutionContext = {
        userId,
        tradeCardId,
        symbol: tradeCard.symbol,
        playbook: tradeCard.playbook,
        params: tradeCard.params as any,
        approvedAmount: tradeCard.approvedAmount || 0,
        leverage: (tradeCard.params as any).leverage || 1,
        environment: tradeCard.user.defaultExchangeEnv.toLowerCase() as 'demo' | 'production'
      };

      // Run pre-flight checks
      const preflightResult = await this.preflightChecker.check(context);
      
      if (!preflightResult.passed) {
        await this.prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: {
            state: TradeCardState.REJECTED,
            rejectionReason: `Pre-flight checks failed: ${preflightResult.errors.join(', ')}`
          }
        });

        return {
          success: false,
          error: 'Pre-flight checks failed',
          details: preflightResult
        };
      }

      // Check risk limits
      const riskCheck = await this.riskManager.checkRiskLimits(context);
      
      if (!riskCheck.passed) {
        await this.prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: {
            state: TradeCardState.REJECTED,
            rejectionReason: `Risk checks failed: ${riskCheck.reason}`
          }
        });

        return {
          success: false,
          error: 'Risk checks failed',
          details: riskCheck
        };
      }

      // Execute based on playbook
      let executionResult: OrderExecutionResult[];

      switch (tradeCard.playbook) {
        case Playbook.NEUTRAL_GRID:
          executionResult = await this.neutralGridExecutor.execute(context);
          break;

        case Playbook.MOMENTUM:
          executionResult = await this.momentumExecutor.execute(context);
          break;

        default:
          throw new Error(`Unknown playbook: ${tradeCard.playbook}`);
      }

      // Update trade card state
      const hasFailures = executionResult.some(r => r.status === 'failed');
      
      await this.prisma.tradeCard.update({
        where: { id: tradeCardId },
        data: {
          state: hasFailures ? TradeCardState.CANCELLED : TradeCardState.COMPLETED
        }
      });

      // Record audit log
      await this.prisma.audit.create({
        data: {
          userId,
          action: 'TRADE_CARD_EXECUTED',
          entity: 'TradeCard',
          entityId: tradeCardId,
          metadata: {
            playbook: tradeCard.playbook,
            symbol: tradeCard.symbol,
            ordersPlaced: executionResult.length,
            hasFailures
          }
        }
      });

      // Record metrics
      if (this.metrics) {
        this.metrics.recordTradeCardExecution(
          tradeCard.playbook,
          !hasFailures,
          executionResult.length
        );
      }

      return {
        success: !hasFailures,
        data: {
          tradeCardId,
          ordersPlaced: executionResult.length,
          executionResults: executionResult
        }
      };

    } catch (error) {
      logger.error({
        message: 'Trade card execution failed',
        tradeCardId,
        error: (error as Error).message,
        stack: (error as Error).stack
      });

      // Update trade card state
      await this.prisma.tradeCard.update({
        where: { id: tradeCardId },
        data: {
          state: TradeCardState.CANCELLED,
          rejectionReason: (error as Error).message
        }
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Cancel orders
   */
  async cancelOrders(data: JobData): Promise<JobResult> {
    const { userId, symbol } = data;

    try {
      const client = await this.clientManager.getClient(userId);
      const cancelled = await client.cancelAllOrders(symbol);

      // Update database
      await this.prisma.order.updateMany({
        where: {
          userId,
          symbol: symbol || undefined,
          status: {
            in: [OrderStatus.PENDING, OrderStatus.SUBMITTED, OrderStatus.PARTIALLY_FILLED]
          }
        },
        data: {
          status: OrderStatus.CANCELLED,
          updatedAt: new Date()
        }
      });

      // Record audit log
      await this.prisma.audit.create({
        data: {
          userId,
          action: 'ORDERS_CANCELLED',
          entity: 'Order',
          metadata: {
            symbol,
            count: cancelled.length
          }
        }
      });

      return {
        success: true,
        data: {
          cancelledCount: cancelled.length,
          orders: cancelled
        }
      };

    } catch (error) {
      logger.error({
        message: 'Cancel orders failed',
        userId,
        symbol,
        error: (error as Error).message
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Close positions
   */
  async closePositions(data: JobData): Promise<JobResult> {
    const { userId, symbol } = data;

    try {
      const client = await this.clientManager.getClient(userId);
      const accountInfo = await client.getAccountInfo();
      
      // Filter positions to close
      const positionsToClose = symbol
        ? accountInfo.positions.filter(p => p.symbol === symbol)
        : accountInfo.positions;

      const closedOrders = [];

      for (const position of positionsToClose) {
        if (Math.abs(position.quantity) > 0) {
          try {
            const order = await client.placeOrder({
              symbol: position.symbol,
              side: position.side === 'long' ? 'sell' : 'buy',
              type: 'market',
              quantity: Math.abs(position.quantity),
              clientOrderId: `close_${position.symbol}_${Date.now()}`,
              reduceOnly: true
            });

            closedOrders.push(order);

            // Save order to database
            await this.prisma.order.create({
              data: {
                userId,
                clientOrderId: order.clientOrderId,
                exchangeOrderId: order.orderId,
                symbol: order.symbol,
                side: order.side === 'buy' ? 'BUY' : 'SELL',
                type: 'MARKET',
                quantity: order.quantity,
                status: OrderStatus.SUBMITTED,
                submittedAt: new Date()
              }
            });
          } catch (error) {
            logger.error({
              message: 'Failed to close position',
              position: position.symbol,
              error: (error as Error).message
            });
          }
        }
      }

      // Record audit log
      await this.prisma.audit.create({
        data: {
          userId,
          action: 'POSITIONS_CLOSED',
          entity: 'Position',
          metadata: {
            symbol,
            count: closedOrders.length
          }
        }
      });

      return {
        success: true,
        data: {
          closedCount: closedOrders.length,
          orders: closedOrders
        }
      };

    } catch (error) {
      logger.error({
        message: 'Close positions failed',
        userId,
        symbol,
        error: (error as Error).message
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Reconcile orders
   */
  async reconcileOrders(data: JobData): Promise<JobResult> {
    const { userId, symbol } = data;

    try {
      const result = await this.reconciler.reconcile(userId, symbol);

      return {
        success: true,
        data: result
      };

    } catch (error) {
      logger.error({
        message: 'Order reconciliation failed',
        userId,
        symbol,
        error: (error as Error).message
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Execute panic (cancel all orders and close all positions)
   */
  async executePanic(data: JobData): Promise<JobResult> {
    const { userId } = data;

    logger.warn({
      message: 'Executing panic',
      userId
    });

    try {
      const client = await this.clientManager.getClient(userId);

      // Cancel all orders first
      const cancelledOrders = await client.cancelAllOrders();

      // Close all positions
      const closedOrders = await client.closeAllPositions();

      // Update database
      await this.prisma.order.updateMany({
        where: {
          userId,
          status: {
            in: [OrderStatus.PENDING, OrderStatus.SUBMITTED, OrderStatus.PARTIALLY_FILLED]
          }
        },
        data: {
          status: OrderStatus.CANCELLED,
          errorMessage: 'Panic executed',
          updatedAt: new Date()
        }
      });

      // Record audit log
      await this.prisma.audit.create({
        data: {
          userId,
          action: 'PANIC_EXECUTED',
          entity: 'System',
          metadata: {
            cancelledCount: cancelledOrders.length,
            closedCount: closedOrders.length
          }
        }
      });

      // Record metrics
      if (this.metrics) {
        this.metrics.recordPanic(userId);
      }

      return {
        success: true,
        data: {
          cancelledCount: cancelledOrders.length,
          closedCount: closedOrders.length,
          cancelledOrders,
          closedOrders
        }
      };

    } catch (error) {
      logger.error({
        message: 'Panic execution failed',
        userId,
        error: (error as Error).message,
        stack: (error as Error).stack
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }
}