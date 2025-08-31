export interface FeeStructure {
    makerFee: number;
    takerFee: number;
    settlementFee?: number;
}
export interface TradeFees {
    makerFee: number;
    takerFee: number;
    totalFee: number;
    netAmount: number;
}
export interface GridFeeAnalysis {
    feePerGrid: number;
    totalFees: number;
    breakEvenPriceMove: number;
    netProfitPerGrid: number;
    isProfitable: boolean;
}
export declare class FeeCalculator {
    private readonly feeStructure;
    constructor(feeStructure: FeeStructure);
    /**
     * Calculate fees for a single trade
     */
    calculateTradeFees(notionalValue: number, isMaker: boolean): TradeFees;
    /**
     * Calculate fees for a grid strategy
     */
    calculateGridFees(lowerPrice: number, upperPrice: number, gridCount: number, investmentPerGrid: number, leverage?: number): GridFeeAnalysis;
    /**
     * Calculate funding fees
     */
    calculateFundingFee(notionalValue: number, fundingRate: number, hoursHeld?: number): number;
    /**
     * Calculate slippage cost
     */
    calculateSlippage(expectedPrice: number, executedPrice: number, quantity: number): number;
    /**
     * Estimate total trading costs
     */
    estimateTotalCosts(notionalValue: number, isMaker: boolean, fundingRate?: number, hoursHeld?: number, expectedSlippageBps?: number): {
        tradingFee: number;
        fundingFee: number;
        slippageCost: number;
        totalCost: number;
        totalCostPct: number;
    };
    /**
     * Calculate optimal grid spacing to ensure profitability
     */
    calculateOptimalGridSpacing(midPrice: number, leverage?: number): {
        minSpacingPct: number;
        minSpacingPrice: number;
        recommendedSpacingPct: number;
        recommendedSpacingPrice: number;
    };
    /**
     * Update fee structure
     */
    updateFeeStructure(newFees: Partial<FeeStructure>): void;
    /**
     * Get current fee structure
     */
    getFeeStructure(): FeeStructure;
}
//# sourceMappingURL=fee-calculator.d.ts.map