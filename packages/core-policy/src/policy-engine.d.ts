import { Policy, TradeCard } from '@happetrade/shared-schemas';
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
export declare class PolicyEngine {
    private readonly policy;
    constructor(policy: Policy);
    /**
     * Validate a trade card against the policy
     */
    validateTradeCard(tradeCard: TradeCard, conditions: MarketConditions): Promise<PolicyCheckResult>;
    /**
     * Check if an action would violate the policy and throw if so
     */
    enforcePolicy(tradeCard: TradeCard, conditions: MarketConditions): Promise<void>;
    private extractLeverage;
    private calculatePotentialLoss;
    private validateGridStrategy;
    private validateMomentumStrategy;
    /**
     * Update policy (for runtime changes)
     */
    updatePolicy(updates: Partial<Policy>): void;
    /**
     * Get current policy
     */
    getPolicy(): Policy;
}
//# sourceMappingURL=policy-engine.d.ts.map