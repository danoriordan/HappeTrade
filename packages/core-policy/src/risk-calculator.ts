import { roundToDecimals } from '@happetrade/shared-utils';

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

export class RiskCalculator {
  /**
   * Calculate position risk metrics
   */
  static calculatePositionRisk(
    entryPrice: number,
    currentPrice: number,
    quantity: number,
    leverage: number,
    side: 'LONG' | 'SHORT',
    maintenanceMarginRate: number = 0.004 // 0.4% default
  ): PositionRisk {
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
      notionalValue: roundToDecimals(notionalValue, 2),
      marginUsed: roundToDecimals(marginUsed, 2),
      maintenanceMargin: roundToDecimals(maintenanceMargin, 2),
      liquidationPrice: roundToDecimals(liquidationPrice, 4),
      unrealizedPnL: roundToDecimals(unrealizedPnL, 2),
      riskRewardRatio: roundToDecimals(riskRewardRatio, 2)
    };
  }

  /**
   * Calculate Kelly Criterion for position sizing
   */
  static calculateKellyFraction(
    winRate: number,
    averageWin: number,
    averageLoss: number
  ): number {
    if (averageLoss === 0) return 0;
    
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
  static calculateGridRisk(
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    totalInvestment: number,
    leverage: number = 1
  ) {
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
      maxExposure: roundToDecimals(maxExposure, 2),
      investmentPerGrid: roundToDecimals(investmentPerGrid, 2),
      gridSpacing: roundToDecimals(gridSpacing, 4),
      worstCaseLoss: roundToDecimals(worstCaseLoss, 2),
      expectedReturnPerGrid: roundToDecimals(expectedReturnPerGrid * 100, 2),
      breakEvenGridFills: Math.ceil(1 / expectedReturnPerGrid)
    };
  }

  /**
   * Calculate portfolio risk metrics
   */
  static calculatePortfolioRisk(
    positions: Array<{
      notionalValue: number;
      unrealizedPnL: number;
      marginUsed: number;
    }>,
    accountEquity: number
  ) {
    const totalNotional = positions.reduce((sum, p) => sum + p.notionalValue, 0);
    const totalMarginUsed = positions.reduce((sum, p) => sum + p.marginUsed, 0);
    const totalUnrealizedPnL = positions.reduce((sum, p) => sum + p.unrealizedPnL, 0);
    
    const marginUtilization = totalMarginUsed / accountEquity;
    const effectiveLeverage = totalNotional / accountEquity;
    const availableMargin = accountEquity - totalMarginUsed;
    
    return {
      totalNotional: roundToDecimals(totalNotional, 2),
      totalMarginUsed: roundToDecimals(totalMarginUsed, 2),
      totalUnrealizedPnL: roundToDecimals(totalUnrealizedPnL, 2),
      marginUtilization: roundToDecimals(marginUtilization * 100, 2),
      effectiveLeverage: roundToDecimals(effectiveLeverage, 2),
      availableMargin: roundToDecimals(availableMargin, 2),
      riskLevel: this.getRiskLevel(marginUtilization)
    };
  }

  /**
   * Calculate Value at Risk (VaR)
   */
  static calculateVaR(
    positionValue: number,
    volatility: number,
    confidenceLevel: number = 0.95,
    timeHorizon: number = 1 // in days
  ): number {
    // Z-scores for common confidence levels
    const zScores: { [key: number]: number } = {
      0.90: 1.28,
      0.95: 1.65,
      0.99: 2.33
    };
    
    const zScore = zScores[confidenceLevel] || 1.65;
    const adjustedVolatility = volatility * Math.sqrt(timeHorizon);
    const var_ = positionValue * adjustedVolatility * zScore;
    
    return roundToDecimals(var_, 2);
  }

  /**
   * Determine risk level based on margin utilization
   */
  private static getRiskLevel(marginUtilization: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (marginUtilization < 0.3) return 'LOW';
    if (marginUtilization < 0.5) return 'MEDIUM';
    if (marginUtilization < 0.7) return 'HIGH';
    return 'CRITICAL';
  }

  /**
   * Calculate Sharpe Ratio
   */
  static calculateSharpeRatio(
    returns: number[],
    riskFreeRate: number = 0.02 // 2% annual
  ): number {
    if (returns.length === 0) return 0;
    
    const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
    const stdDev = Math.sqrt(variance);
    
    if (stdDev === 0) return 0;
    
    const sharpe = (avgReturn - riskFreeRate / 365) / stdDev;
    return roundToDecimals(sharpe, 2);
  }

  /**
   * Calculate maximum drawdown
   */
  static calculateMaxDrawdown(equityCurve: number[]): number {
    if (equityCurve.length === 0) return 0;
    
    let maxDrawdown = 0;
    let peak = equityCurve[0];
    
    if (peak === undefined) return 0;
    
    for (const value of equityCurve) {
      if (value > peak) {
        peak = value;
      }
      const drawdown = (peak - value) / peak;
      if (drawdown > maxDrawdown) {
        maxDrawdown = drawdown;
      }
    }
    
    return roundToDecimals(maxDrawdown * 100, 2);
  }
}