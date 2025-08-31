import {
  Policy,
  TradeCard,
  GridParamsSchema,
  MomentumParamsSchema
} from '@happetrade/shared-schemas';
import {
  PolicyViolationError,
  createLogger
} from '@happetrade/shared-utils';

const logger = createLogger('PolicyEngine');

export interface PolicyCheckResult {
  isValid: boolean;
  violations: string[];
  warnings: string[];
  requiresDoubleConfirm: boolean;
}

export interface MarketConditions {
  liquidEquity: number;
  dailyPnL: number;
  openPositionValue: number;
  currentFundingRate: number;
  currentSpread: number;
  volatility24h: number;
}

export class PolicyEngine {
  constructor(private readonly policy: Policy) {}

  /**
   * Validate a trade card against the policy
   */
  async validateTradeCard(
    tradeCard: TradeCard,
    conditions: MarketConditions
  ): Promise<PolicyCheckResult> {
    const violations: string[] = [];
    const warnings: string[] = [];

    // Check playbook is allowed
    if (!this.policy.allowedPlaybooks.includes(tradeCard.playbook)) {
      violations.push(
        `Playbook ${tradeCard.playbook} not in allowed list: ${this.policy.allowedPlaybooks.join(', ')}`
      );
    }

    // Extract leverage from params
    const leverage = this.extractLeverage(tradeCard.params);
    
    // Check leverage limit
    if (leverage > this.policy.maxLeverage) {
      violations.push(
        `Leverage ${leverage}x exceeds maximum ${this.policy.maxLeverage}x`
      );
    }

    // Check trade size against per-trade cap
    const tradeSize = tradeCard.estimates.marginNeeded;
    const maxTradeSize = conditions.liquidEquity * this.policy.perTradeCapPct;
    
    if (tradeSize > maxTradeSize) {
      violations.push(
        `Trade size $${tradeSize.toFixed(2)} exceeds ${this.policy.perTradeCapPct * 100}% of equity ($${maxTradeSize.toFixed(2)})`
      );
    }

    // Check daily loss limit
    const potentialLoss = this.calculatePotentialLoss(tradeCard);
    const dailyLossLimit = conditions.liquidEquity * this.policy.dailyLossLimitPct;
    const remainingDailyLimit = dailyLossLimit + conditions.dailyPnL;
    
    if (potentialLoss > remainingDailyLimit) {
      violations.push(
        `Potential loss $${potentialLoss.toFixed(2)} would exceed daily limit (remaining: $${remainingDailyLimit.toFixed(2)})`
      );
    }

    // Check funding rate ceiling
    const fundingBps = Math.abs(conditions.currentFundingRate) * 10000;
    if (fundingBps > this.policy.fundingCeilingBp) {
      warnings.push(
        `Funding rate ${fundingBps.toFixed(1)} bps exceeds ceiling ${this.policy.fundingCeilingBp} bps`
      );
    }

    // Check if double confirmation required
    const tradeSizePct = tradeSize / conditions.liquidEquity;
    const requiresDoubleConfirm = tradeSizePct > this.policy.requireDoubleConfirmAbovePct;

    // Check market conditions
    if (conditions.volatility24h > 0.1) {
      warnings.push('High volatility detected (>10% 24h)');
    }

    // Validate grid-specific rules
    if (tradeCard.playbook === 'NEUTRAL_GRID') {
      this.validateGridStrategy(tradeCard, conditions, violations, warnings);
    }

    // Validate momentum-specific rules
    if (tradeCard.playbook === 'MOMENTUM') {
      this.validateMomentumStrategy(tradeCard, conditions, violations, warnings);
    }

    logger.info({
      action: 'policy_check',
      tradeCardId: tradeCard.id,
      violations: violations.length,
      warnings: warnings.length,
      requiresDoubleConfirm
    });

    return {
      isValid: violations.length === 0,
      violations,
      warnings,
      requiresDoubleConfirm
    };
  }

  /**
   * Check if an action would violate the policy and throw if so
   */
  async enforcePolicy(
    tradeCard: TradeCard,
    conditions: MarketConditions
  ): Promise<void> {
    const result = await this.validateTradeCard(tradeCard, conditions);
    
    if (!result.isValid) {
      throw new PolicyViolationError(result.violations, {
        tradeCardId: tradeCard.id,
        conditions
      });
    }
  }

  private extractLeverage(params: any): number {
    if (GridParamsSchema.safeParse(params).success) {
      return params.leverage;
    }
    if (MomentumParamsSchema.safeParse(params).success) {
      return params.leverage;
    }
    return 1;
  }

  private calculatePotentialLoss(tradeCard: TradeCard): number {
    // Calculate worst-case loss based on stop loss or max drawdown
    const marginNeeded = tradeCard.estimates.marginNeeded;
    
    if (tradeCard.playbook === 'NEUTRAL_GRID') {
      const params = tradeCard.params as any;
      if (params.sl) {
        // Estimate loss if SL is hit
        const range = params.range;
        const midPrice = (range[0] + range[1]) / 2;
        const slDistance = Math.abs(midPrice - params.sl) / midPrice;
        return marginNeeded * slDistance * params.leverage;
      }
    }

    if (tradeCard.playbook === 'MOMENTUM') {
      const params = tradeCard.params as any;
      const entryPrice = params.entryPrice;
      const slDistance = Math.abs(entryPrice - params.sl) / entryPrice;
      return marginNeeded * slDistance * params.leverage;
    }

    // Default: assume total margin loss
    return marginNeeded;
  }

  private validateGridStrategy(
    tradeCard: TradeCard,
    conditions: MarketConditions,
    _violations: string[],
    warnings: string[]
  ): void {
    const params = tradeCard.params as any;
    
    // Check if maker bias is respected
    if (this.policy.makerBias && !tradeCard.estimates.perGridNetPct) {
      warnings.push('Grid profitability not calculated - ensure maker fees');
    }

    // Check grid count limits
    if (params.grids > 100) {
      warnings.push(`High grid count (${params.grids}) may impact performance`);
    }

    // Check spread vs slippage
    const spreadBps = conditions.currentSpread * 10000;
    if (spreadBps > this.policy.slippageBps) {
      warnings.push(
        `Current spread ${spreadBps.toFixed(1)} bps exceeds slippage tolerance ${this.policy.slippageBps} bps`
      );
    }
  }

  private validateMomentumStrategy(
    tradeCard: TradeCard,
    conditions: MarketConditions,
    _violations: string[],
    warnings: string[]
  ): void {
    const params = tradeCard.params as any;
    
    // Check if position already exists in same direction
    if (conditions.openPositionValue > 0) {
      warnings.push('Adding to existing position - check total exposure');
    }

    // Validate stop loss distance
    const slDistance = Math.abs(params.entryPrice - params.sl) / params.entryPrice;
    if (slDistance > 0.1) {
      warnings.push(`Wide stop loss (${(slDistance * 100).toFixed(1)}%) increases risk`);
    }

    // Check take profit ladder
    if (!params.tp || params.tp.length === 0) {
      warnings.push('No take profit levels defined');
    }
  }

  /**
   * Update policy (for runtime changes)
   */
  updatePolicy(updates: Partial<Policy>): void {
    Object.assign(this.policy, updates);
    logger.info({
      action: 'policy_updated',
      updates: Object.keys(updates)
    });
  }

  /**
   * Get current policy
   */
  getPolicy(): Policy {
    return { ...this.policy };
  }
}