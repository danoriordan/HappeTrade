export interface RiskMetrics {
    maxDrawdown: number;
    sharpeRatio: number;
    winRate: number;
    averageWin: number;
    averageLoss: number;
    profitFactor: number;
    kellyFraction: number;
}
export interface PositionRisk {
    notionalValue: number;
    marginUsed: number;
    maintenanceMargin: number;
    liquidationPrice: number;
    unrealizedPnL: number;
    riskRewardRatio: number;
}
export declare class RiskCalculator {
    /**
     * Calculate position risk metrics
     */
    static calculatePositionRisk(entryPrice: number, currentPrice: number, quantity: number, leverage: number, side: 'LONG' | 'SHORT', maintenanceMarginRate?: number): PositionRisk;
    /**
     * Calculate Kelly Criterion for position sizing
     */
    static calculateKellyFraction(winRate: number, averageWin: number, averageLoss: number): number;
    /**
     * Calculate grid strategy risk
     */
    static calculateGridRisk(lowerPrice: number, upperPrice: number, gridCount: number, totalInvestment: number, leverage?: number): {
        maxExposure: number;
        investmentPerGrid: number;
        gridSpacing: number;
        worstCaseLoss: number;
        expectedReturnPerGrid: number;
        breakEvenGridFills: number;
    };
    /**
     * Calculate portfolio risk metrics
     */
    static calculatePortfolioRisk(positions: Array<{
        notionalValue: number;
        unrealizedPnL: number;
        marginUsed: number;
    }>, accountEquity: number): {
        totalNotional: number;
        totalMarginUsed: number;
        totalUnrealizedPnL: number;
        marginUtilization: number;
        effectiveLeverage: number;
        availableMargin: number;
        riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    };
    /**
     * Calculate Value at Risk (VaR)
     */
    static calculateVaR(positionValue: number, volatility: number, confidenceLevel?: number, timeHorizon?: number): number;
    /**
     * Determine risk level based on margin utilization
     */
    private static getRiskLevel;
    /**
     * Calculate Sharpe Ratio
     */
    static calculateSharpeRatio(returns: number[], riskFreeRate?: number): number;
    /**
     * Calculate maximum drawdown
     */
    static calculateMaxDrawdown(equityCurve: number[]): number;
}
//# sourceMappingURL=risk-calculator.d.ts.map