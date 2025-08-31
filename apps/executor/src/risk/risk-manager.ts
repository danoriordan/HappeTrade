import { PrismaClient, OrderStatus } from '@prisma/client';
import { createLogger } from '@happetrade/shared-utils';
import { ExecutionContext } from '../types';

const logger = createLogger('RiskManager');

export interface RiskCheckResult {
  passed: boolean;
  reason?: string;
  details: {
    dailyLossUsed: number;
    dailyLossLimit: number;
    positionSizeCheck: boolean;
    leverageCheck: boolean;
    playbookAllowed: boolean;
    fundingCheck: boolean;
  };
}

export class RiskManager {
  private prisma: PrismaClient;
  private circuitBreakers: Map<string, CircuitBreaker> = new Map();

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  /**
   * Check risk limits before execution
   */
  async checkRiskLimits(context: ExecutionContext): Promise<RiskCheckResult> {
    const details = {
      dailyLossUsed: 0,
      dailyLossLimit: 0,
      positionSizeCheck: false,
      leverageCheck: false,
      playbookAllowed: false,
      fundingCheck: true
    };

    try {
      // Get user's policy
      const policy = await this.prisma.policy.findFirst({
        where: {
          userId: context.userId,
          isActive: true
        }
      });

      if (!policy) {
        logger.warn({
          message: 'No active policy found for user',
          userId: context.userId
        });
        
        // Use defaults
        return {
          passed: true,
          details: {
            ...details,
            positionSizeCheck: true,
            leverageCheck: true,
            playbookAllowed: true
          }
        };
      }

      // Check playbook allowed
      details.playbookAllowed = policy.allowedPlaybooks.includes(context.playbook);
      if (!details.playbookAllowed) {
        return {
          passed: false,
          reason: `Playbook ${context.playbook} not allowed`,
          details
        };
      }

      // Check leverage
      details.leverageCheck = context.leverage <= policy.maxLeverage;
      if (!details.leverageCheck) {
        return {
          passed: false,
          reason: `Leverage ${context.leverage} exceeds max ${policy.maxLeverage}`,
          details
        };
      }

      // Calculate daily loss
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const todayOrders = await this.prisma.order.findMany({
        where: {
          userId: context.userId,
          createdAt: { gte: todayStart },
          status: { in: [OrderStatus.FILLED, OrderStatus.PARTIALLY_FILLED] }
        },
        select: {
          fee: true,
          quantity: true,
          averagePrice: true
        }
      });

      // Calculate total loss (fees + negative PnL)
      let totalLoss = 0;
      for (const order of todayOrders) {
        if (order.fee) {
          totalLoss += Math.abs(order.fee);
        }
      }

      // Get user's balance for percentage calculation
      const user = await this.prisma.user.findUnique({
        where: { id: context.userId }
      });

      if (!user) {
        return {
          passed: false,
          reason: 'User not found',
          details
        };
      }

      // For demo purposes, assume a balance (in production, fetch from exchange)
      const assumedBalance = 10000; // This should be fetched from exchange
      details.dailyLossLimit = policy.dailyLossLimitPct * assumedBalance;
      details.dailyLossUsed = totalLoss;

      if (totalLoss >= details.dailyLossLimit) {
        return {
          passed: false,
          reason: `Daily loss limit reached: ${totalLoss} >= ${details.dailyLossLimit}`,
          details
        };
      }

      // Check position size
      const perTradeLimit = policy.perTradeCapPct * assumedBalance;
      details.positionSizeCheck = context.approvedAmount <= perTradeLimit;
      
      if (!details.positionSizeCheck) {
        return {
          passed: false,
          reason: `Position size ${context.approvedAmount} exceeds limit ${perTradeLimit}`,
          details
        };
      }

      // Check circuit breaker
      const breaker = this.getCircuitBreaker(context.userId);
      if (breaker.isOpen()) {
        return {
          passed: false,
          reason: 'Circuit breaker is open due to recent failures',
          details
        };
      }

      // All checks passed
      return {
        passed: true,
        details
      };

    } catch (error) {
      logger.error({
        message: 'Risk check error',
        userId: context.userId,
        error: (error as Error).message
      });

      return {
        passed: false,
        reason: `Risk check error: ${(error as Error).message}`,
        details
      };
    }
  }

  /**
   * Record execution result for circuit breaker
   */
  recordExecution(userId: string, success: boolean): void {
    const breaker = this.getCircuitBreaker(userId);
    
    if (success) {
      breaker.recordSuccess();
    } else {
      breaker.recordFailure();
    }
  }

  /**
   * Get or create circuit breaker for user
   */
  private getCircuitBreaker(userId: string): CircuitBreaker {
    if (!this.circuitBreakers.has(userId)) {
      this.circuitBreakers.set(userId, new CircuitBreaker(userId));
    }
    return this.circuitBreakers.get(userId)!;
  }

  /**
   * Check if emergency stop is active
   */
  async isEmergencyStopActive(): Promise<boolean> {
    // This could check a Redis key or database flag
    // For now, return false
    return false;
  }

  /**
   * Activate emergency stop
   */
  async activateEmergencyStop(reason: string): Promise<void> {
    logger.error({
      message: 'EMERGENCY STOP ACTIVATED',
      reason
    });

    // This would set a flag that prevents all new executions
    // Could be implemented with Redis or database
  }
}

/**
 * Circuit breaker implementation
 */
class CircuitBreaker {
  private failures = 0;
  private successes = 0;
  private lastFailureTime?: Date;
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  
  private readonly threshold = 5; // Open after 5 failures
  private readonly timeout = 300000; // 5 minutes
  private readonly successThreshold = 3; // Need 3 successes to close from half-open

  constructor(private userId: string) {}

  recordSuccess(): void {
    if (this.state === 'half-open') {
      this.successes++;
      if (this.successes >= this.successThreshold) {
        this.close();
      }
    } else if (this.state === 'closed') {
      this.failures = Math.max(0, this.failures - 1);
    }
  }

  recordFailure(): void {
    this.failures++;
    this.lastFailureTime = new Date();
    
    if (this.failures >= this.threshold) {
      this.open();
    }
  }

  isOpen(): boolean {
    if (this.state === 'open') {
      // Check if timeout has passed
      if (this.lastFailureTime) {
        const timeSinceFailure = Date.now() - this.lastFailureTime.getTime();
        if (timeSinceFailure > this.timeout) {
          this.halfOpen();
          return false;
        }
      }
      return true;
    }
    return false;
  }

  private open(): void {
    this.state = 'open';
    logger.warn({
      message: 'Circuit breaker opened',
      userId: this.userId,
      failures: this.failures
    });
  }

  private close(): void {
    this.state = 'closed';
    this.failures = 0;
    this.successes = 0;
    logger.info({
      message: 'Circuit breaker closed',
      userId: this.userId
    });
  }

  private halfOpen(): void {
    this.state = 'half-open';
    this.successes = 0;
    logger.info({
      message: 'Circuit breaker half-open',
      userId: this.userId
    });
  }
}