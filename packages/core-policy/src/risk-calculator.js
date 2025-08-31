"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RiskCalculator = void 0;
const shared_utils_1 = require("@happetrade/shared-utils");
class RiskCalculator {
    /**
     * Calculate position risk metrics
     */
    static calculatePositionRisk(entryPrice, currentPrice, quantity, leverage, side, maintenanceMarginRate = 0.004 // 0.4% default
    ) {
        const notionalValue = quantity * currentPrice;
        const marginUsed = notionalValue / leverage;
        const maintenanceMargin = notionalValue * maintenanceMarginRate;
        // Calculate unrealized PnL
        const priceDiff = currentPrice - entryPrice;
        const unrealizedPnL = side === 'LONG'
            ? quantity * priceDiff
            : quantity * -priceDiff;
        // Calculate liquidation price
        const liquidationPrice = side === 'LONG'
            ? entryPrice * (1 - (1 / leverage) + maintenanceMarginRate)
            : entryPrice * (1 + (1 / leverage) - maintenanceMarginRate);
        // Calculate risk-reward ratio (if stop loss and take profit are provided)
        const riskRewardRatio = 0; // Will be calculated with SL/TP
        return {
            notionalValue: (0, shared_utils_1.roundToDecimals)(notionalValue, 2),
            marginUsed: (0, shared_utils_1.roundToDecimals)(marginUsed, 2),
            maintenanceMargin: (0, shared_utils_1.roundToDecimals)(maintenanceMargin, 2),
            liquidationPrice: (0, shared_utils_1.roundToDecimals)(liquidationPrice, 4),
            unrealizedPnL: (0, shared_utils_1.roundToDecimals)(unrealizedPnL, 2),
            riskRewardRatio: (0, shared_utils_1.roundToDecimals)(riskRewardRatio, 2)
        };
    }
    /**
     * Calculate Kelly Criterion for position sizing
     */
    static calculateKellyFraction(winRate, averageWin, averageLoss) {
        if (averageLoss === 0)
            return 0;
        const b = averageWin / averageLoss;
        const p = winRate;
        const q = 1 - winRate;
        const kelly = (p * b - q) / b;
        // Apply Kelly safety factor (typically 0.25)
        const safeKelly = kelly * 0.25;
        // Cap at reasonable maximum
        return Math.min(Math.max(safeKelly, 0), 0.25);
    }
    /**
     * Calculate grid strategy risk
     */
    static calculateGridRisk(lowerPrice, upperPrice, gridCount, totalInvestment, leverage = 1) {
        const priceRange = upperPrice - lowerPrice;
        const gridSpacing = priceRange / (gridCount - 1);
        const investmentPerGrid = totalInvestment / gridCount;
        // Calculate maximum exposure
        const maxExposure = totalInvestment * leverage;
        // Calculate break-even scenarios
        const midPrice = (upperPrice + lowerPrice) / 2;
        const worstCaseLoss = totalInvestment; // If price moves completely out of range
        // Calculate expected return per grid
        const expectedReturnPerGrid = gridSpacing / midPrice;
        return {
            maxExposure: (0, shared_utils_1.roundToDecimals)(maxExposure, 2),
            investmentPerGrid: (0, shared_utils_1.roundToDecimals)(investmentPerGrid, 2),
            gridSpacing: (0, shared_utils_1.roundToDecimals)(gridSpacing, 4),
            worstCaseLoss: (0, shared_utils_1.roundToDecimals)(worstCaseLoss, 2),
            expectedReturnPerGrid: (0, shared_utils_1.roundToDecimals)(expectedReturnPerGrid * 100, 2),
            breakEvenGridFills: Math.ceil(1 / expectedReturnPerGrid)
        };
    }
    /**
     * Calculate portfolio risk metrics
     */
    static calculatePortfolioRisk(positions, accountEquity) {
        const totalNotional = positions.reduce((sum, p) => sum + p.notionalValue, 0);
        const totalMarginUsed = positions.reduce((sum, p) => sum + p.marginUsed, 0);
        const totalUnrealizedPnL = positions.reduce((sum, p) => sum + p.unrealizedPnL, 0);
        const marginUtilization = totalMarginUsed / accountEquity;
        const effectiveLeverage = totalNotional / accountEquity;
        const availableMargin = accountEquity - totalMarginUsed;
        return {
            totalNotional: (0, shared_utils_1.roundToDecimals)(totalNotional, 2),
            totalMarginUsed: (0, shared_utils_1.roundToDecimals)(totalMarginUsed, 2),
            totalUnrealizedPnL: (0, shared_utils_1.roundToDecimals)(totalUnrealizedPnL, 2),
            marginUtilization: (0, shared_utils_1.roundToDecimals)(marginUtilization * 100, 2),
            effectiveLeverage: (0, shared_utils_1.roundToDecimals)(effectiveLeverage, 2),
            availableMargin: (0, shared_utils_1.roundToDecimals)(availableMargin, 2),
            riskLevel: this.getRiskLevel(marginUtilization)
        };
    }
    /**
     * Calculate Value at Risk (VaR)
     */
    static calculateVaR(positionValue, volatility, confidenceLevel = 0.95, timeHorizon = 1 // in days
    ) {
        // Z-scores for common confidence levels
        const zScores = {
            0.90: 1.28,
            0.95: 1.65,
            0.99: 2.33
        };
        const zScore = zScores[confidenceLevel] || 1.65;
        const adjustedVolatility = volatility * Math.sqrt(timeHorizon);
        const var_ = positionValue * adjustedVolatility * zScore;
        return (0, shared_utils_1.roundToDecimals)(var_, 2);
    }
    /**
     * Determine risk level based on margin utilization
     */
    static getRiskLevel(marginUtilization) {
        if (marginUtilization < 0.3)
            return 'LOW';
        if (marginUtilization < 0.5)
            return 'MEDIUM';
        if (marginUtilization < 0.7)
            return 'HIGH';
        return 'CRITICAL';
    }
    /**
     * Calculate Sharpe Ratio
     */
    static calculateSharpeRatio(returns, riskFreeRate = 0.02 // 2% annual
    ) {
        if (returns.length === 0)
            return 0;
        const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
        const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
        const stdDev = Math.sqrt(variance);
        if (stdDev === 0)
            return 0;
        const sharpe = (avgReturn - riskFreeRate / 365) / stdDev;
        return (0, shared_utils_1.roundToDecimals)(sharpe, 2);
    }
    /**
     * Calculate maximum drawdown
     */
    static calculateMaxDrawdown(equityCurve) {
        if (equityCurve.length === 0)
            return 0;
        let maxDrawdown = 0;
        let peak = equityCurve[0];
        if (peak === undefined)
            return 0;
        for (const value of equityCurve) {
            if (value > peak) {
                peak = value;
            }
            const drawdown = (peak - value) / peak;
            if (drawdown > maxDrawdown) {
                maxDrawdown = drawdown;
            }
        }
        return (0, shared_utils_1.roundToDecimals)(maxDrawdown * 100, 2);
    }
}
exports.RiskCalculator = RiskCalculator;
//# sourceMappingURL=risk-calculator.js.map