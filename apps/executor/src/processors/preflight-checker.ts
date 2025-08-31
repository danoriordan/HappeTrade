import { PrismaClient } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { BlofinClientManager } from '../clients/blofin-manager';
import { ExecutionContext, PreFlightCheckResult } from '../types';

const logger = createLogger('PreFlightChecker');

export class PreFlightChecker {
  private prisma: PrismaClient;
  private clientManager: BlofinClientManager;

  constructor(prisma: PrismaClient, clientManager: BlofinClientManager) {
    this.prisma = prisma;
    this.clientManager = clientManager;
  }

  /**
   * Run pre-flight checks
   */
  async check(context: ExecutionContext): Promise<PreFlightCheckResult> {
    const errors: string[] = [];
    const checks = {
      balance: false,
      margin: false,
      leverage: false,
      symbolValid: false,
      riskLimits: false
    };
    const details: any = {};

    try {
      // Get client
      const client = await this.clientManager.getClient(context.userId);

      // Check symbol validity
      const symbolFilter = client.getSymbolFilter(context.symbol);
      if (!symbolFilter) {
        errors.push(`Symbol ${context.symbol} not found or not tradeable`);
      } else {
        checks.symbolValid = true;
        details.symbolInfo = {
          minOrderSize: symbolFilter.minOrderSize,
          maxOrderSize: symbolFilter.maxOrderSize,
          tickSize: symbolFilter.tickSize,
          stepSize: symbolFilter.stepSize
        };
      }

      // Get account info
      const accountInfo = await client.getAccountInfo();
      details.availableBalance = accountInfo.availableBalance;
      details.currentEquity = accountInfo.liquidEquity;

      // Check balance
      if (accountInfo.availableBalance < context.approvedAmount) {
        errors.push(`Insufficient balance: ${accountInfo.availableBalance} < ${context.approvedAmount}`);
      } else {
        checks.balance = true;
      }

      // Calculate required margin
      const requiredMargin = context.approvedAmount / context.leverage;
      details.requiredMargin = requiredMargin;

      // Check margin
      if (accountInfo.availableBalance < requiredMargin) {
        errors.push(`Insufficient margin: ${accountInfo.availableBalance} < ${requiredMargin}`);
      } else {
        checks.margin = true;
      }

      // Check leverage limits
      const policy = await this.prisma.policy.findFirst({
        where: {
          userId: context.userId,
          isActive: true
        }
      });

      if (policy) {
        details.maxAllowedLeverage = policy.maxLeverage;
        
        if (context.leverage > policy.maxLeverage) {
          errors.push(`Leverage ${context.leverage} exceeds max allowed ${policy.maxLeverage}`);
        } else {
          checks.leverage = true;
        }

        // Check daily loss limit
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        const todayOrders = await this.prisma.order.findMany({
          where: {
            userId: context.userId,
            createdAt: { gte: todayStart },
            status: 'FILLED'
          }
        });

        const todayLoss = todayOrders
          .filter(o => o.fee && o.fee < 0)
          .reduce((sum, o) => sum + Math.abs(o.fee!), 0);

        const dailyLimit = policy.dailyLossLimitPct * accountInfo.liquidEquity;
        details.dailyLossRemaining = Math.max(0, dailyLimit - todayLoss);

        if (todayLoss >= dailyLimit) {
          errors.push(`Daily loss limit reached: ${todayLoss} >= ${dailyLimit}`);
        } else {
          checks.riskLimits = true;
        }

        // Check per-trade cap
        const perTradeCap = policy.perTradeCapPct * accountInfo.liquidEquity;
        if (context.approvedAmount > perTradeCap) {
          errors.push(`Trade amount ${context.approvedAmount} exceeds per-trade cap ${perTradeCap}`);
          checks.riskLimits = false;
        }
      } else {
        // No policy found, use defaults
        checks.leverage = context.leverage <= 5;
        checks.riskLimits = true;
        details.maxAllowedLeverage = 5;
      }

      // Check for existing positions
      const existingPosition = accountInfo.positions.find(
        p => p.symbol === context.symbol
      );

      if (existingPosition) {
        details.currentPositionSize = Math.abs(existingPosition.quantity);
        details.currentPositionValue = Math.abs(existingPosition.quantity * existingPosition.markPrice);
      }

    } catch (error) {
      logger.error({
        message: 'Pre-flight check error',
        context,
        error: (error as Error).message
      });
      errors.push(`System error: ${(error as Error).message}`);
    }

    const passed = Object.values(checks).every(c => c === true);

    const result: PreFlightCheckResult = {
      passed,
      checks,
      details,
      errors
    };

    logger.info({
      message: 'Pre-flight check completed',
      userId: context.userId,
      tradeCardId: context.tradeCardId,
      passed,
      errors
    });

    return result;
  }
}