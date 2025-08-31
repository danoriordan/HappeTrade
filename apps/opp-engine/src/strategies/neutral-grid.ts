import { BlofinClient } from '@happetrade/adapters-blofin';
import { RiskPolicy } from '@happetrade/core-policy';
import { logger } from '@happetrade/shared-utils';
import { 
  GridParameters, 
  GridAnalysis, 
  GridLevel, 
  GridEstimates, 
  GridRiskMetrics,
  MarketRegime 
} from '../types';
import { config } from '../config';

export class NeutralGridStrategy {
  constructor(private readonly blofinClient: BlofinClient) {}

  async generateGridPlan(
    symbol: string,
    regime: MarketRegime,
    investment: number,
    policy: RiskPolicy
  ): Promise<GridAnalysis | null> {
    try {
      // Check if regime is suitable for grid trading
      if (regime.type !== 'SIDEWAYS' && regime.confidence < 0.6) {
        logger.debug({ symbol, regime: regime.type }, 'Market not suitable for grid trading');
        return null;
      }

      // Determine range based on regime
      const range = await this.calculateOptimalRange(symbol, regime);
      
      // Calculate grid parameters
      const gridCount = this.calculateOptimalGridCount(
        range,
        investment,
        policy.makerBias
      );
      
      // Determine leverage
      const leverage = Math.min(
        policy.maxLeverage,
        this.calculateSafeLeverage(range, regime.metrics.volatilityRank)
      );
      
      const parameters: GridParameters = {
        upperBound: range.upper,
        lowerBound: range.lower,
        gridCount,
        spacing: 'geometric', // Better for larger ranges
        leverage,
        totalInvestment: investment,
        stopLoss: range.lower * 0.95, // 5% below range
        takeProfit: range.upper * 1.05, // 5% above range
      };
      
      // Generate grid levels
      const gridLevels = this.generateGridLevels(parameters);
      
      // Calculate estimates
      const estimates = this.calculateEstimates(parameters, gridLevels);
      
      // Check profitability
      if (estimates.perGridProfitPct < config.strategy.gridMinProfitBps / 100) {
        logger.debug({ symbol, perGridProfitPct: estimates.perGridProfitPct }, 'Grid not profitable enough');
        return null;
      }
      
      // Risk analysis
      const riskMetrics = this.analyzeRisk(parameters, gridLevels, regime);
      
      return {
        parameters,
        gridLevels,
        estimates,
        riskMetrics,
      };
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to generate grid plan');
      return null;
    }
  }

  private async calculateOptimalRange(
    symbol: string,
    regime: MarketRegime
  ): Promise<{ upper: number; lower: number }> {
    const ticker = await this.blofinClient.rest.getTicker(symbol);
    const currentPrice = parseFloat(ticker.last);
    const atrMultiplier = regime.confidence > 0.7 ? 2 : 2.5;
    
    if (regime.type === 'SIDEWAYS' && regime.metrics.supportLevels.length > 0 && regime.metrics.resistanceLevels.length > 0) {
      // Use support and resistance levels
      const nearestSupport = regime.metrics.supportLevels.reduce((prev, curr) => 
        Math.abs(curr - currentPrice) < Math.abs(prev - currentPrice) ? curr : prev
      );
      const nearestResistance = regime.metrics.resistanceLevels.reduce((prev, curr) =>
        Math.abs(curr - currentPrice) < Math.abs(prev - currentPrice) ? curr : prev
      );
      
      return {
        upper: nearestResistance,
        lower: nearestSupport,
      };
    } else {
      // Use ATR-based range
      const range = regime.metrics.atr * atrMultiplier;
      return {
        upper: currentPrice + range,
        lower: currentPrice - range,
      };
    }
  }

  private calculateOptimalGridCount(
    range: { upper: number; lower: number },
    investment: number,
    preferMaker: boolean
  ): number {
    const rangePercent = ((range.upper - range.lower) / range.lower) * 100;
    const makerFee = 0.02; // 2 bps
    const buffer = preferMaker ? 0.03 : 0.05; // 3-5 bps buffer
    
    // Each grid should profit at least (fee + buffer)%
    const minProfitPerGrid = makerFee + buffer;
    const maxGrids = Math.floor(rangePercent / minProfitPerGrid);
    
    // Consider investment size for practical limits
    const minOrderSize = 10; // $10 minimum
    const maxGridsByInvestment = Math.floor(investment / minOrderSize);
    
    // Balance between profit and investment constraints
    const optimalGrids = Math.min(maxGrids, maxGridsByInvestment, 100); // Cap at 100 grids
    
    // Ensure minimum grids for effectiveness
    return Math.max(10, optimalGrids);
  }

  private calculateSafeLeverage(
    range: { upper: number; lower: number },
    volatilityRank: number
  ): number {
    const rangePercent = ((range.upper - range.lower) / range.lower) * 100;
    
    // Higher volatility -> lower leverage
    if (volatilityRank > 70) return 1;
    if (volatilityRank > 50) return 2;
    
    // Wider range -> lower leverage
    if (rangePercent > 20) return 2;
    if (rangePercent > 10) return 3;
    
    return 5; // Max leverage for tight, low-volatility ranges
  }

  private generateGridLevels(params: GridParameters): GridLevel[] {
    const levels: GridLevel[] = [];
    const { upperBound, lowerBound, gridCount, spacing, totalInvestment, leverage } = params;
    
    // Calculate price levels
    const prices: number[] = [];
    
    if (spacing === 'geometric') {
      const ratio = Math.pow(upperBound / lowerBound, 1 / (gridCount - 1));
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerBound * Math.pow(ratio, i));
      }
    } else {
      const step = (upperBound - lowerBound) / (gridCount - 1);
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerBound + step * i);
      }
    }
    
    // Calculate quantities
    const investmentPerGrid = totalInvestment / gridCount;
    const currentPrice = (upperBound + lowerBound) / 2;
    
    prices.forEach((price, index) => {
      const side = price > currentPrice ? 'SELL' : 'BUY';
      const quantity = (investmentPerGrid * leverage) / price;
      
      levels.push({
        index,
        price,
        side,
        quantity,
        notional: quantity * price,
      });
    });
    
    return levels;
  }

  private calculateEstimates(
    params: GridParameters,
    levels: GridLevel[]
  ): GridEstimates {
    const { upperBound, lowerBound, gridCount, leverage, totalInvestment } = params;
    
    // Per grid profit
    const avgGridDistance = (upperBound - lowerBound) / (gridCount - 1);
    const avgPrice = (upperBound + lowerBound) / 2;
    const perGridProfitPct = (avgGridDistance / avgPrice) * 100;
    const perGridProfit = (totalInvestment / gridCount) * (perGridProfitPct / 100);
    
    // Margin calculation
    const marginRequired = totalInvestment;
    const maxExposure = totalInvestment * leverage;
    
    // Fee calculation
    const feePerTrade = 0.0002; // 2 bps maker fee
    const feePerGrid = (totalInvestment / gridCount) * feePerTrade * 2; // Buy + Sell
    const totalFees = feePerGrid * gridCount;
    
    // Net profit calculation
    const netProfitPerGrid = perGridProfit - feePerGrid;
    const breakEvenGrids = Math.ceil(totalInvestment * 0.01 / netProfitPerGrid); // 1% profit target
    
    // APR estimation (assuming daily grid fills)
    const expectedDailyGrids = Math.min(gridCount * 0.1, 5); // Conservative: 10% of grids or 5, whichever is less
    const dailyProfit = netProfitPerGrid * expectedDailyGrids;
    const dailyReturn = dailyProfit / totalInvestment;
    const estimatedAPR = dailyReturn * 365 * 100;
    
    return {
      perGridProfit,
      perGridProfitPct,
      totalGrids: gridCount,
      marginRequired,
      maxExposure,
      breakEvenGrids,
      estimatedAPR,
      estimatedFees: totalFees,
    };
  }

  private analyzeRisk(
    params: GridParameters,
    levels: GridLevel[],
    regime: MarketRegime
  ): GridRiskMetrics {
    const { upperBound, lowerBound, stopLoss, leverage } = params;
    
    // Maximum drawdown if stop loss hits
    const maxDrawdown = stopLoss
      ? ((lowerBound - stopLoss) / lowerBound) * 100
      : 100 / leverage;
    
    // Liquidation price
    const maintenanceMargin = 0.004; // 0.4% maintenance margin
    const liquidationPrice = lowerBound * (1 - 1 / leverage + maintenanceMargin);
    
    // Regime escape probability
    const escapeProb = regime.type === 'SIDEWAYS'
      ? 0.1 * (1 - regime.confidence)
      : 0.3 * (1 - regime.confidence);
    
    const marginOfSafety = ((lowerBound - liquidationPrice) / lowerBound) * 100;
    
    return {
      maxDrawdownPct: maxDrawdown,
      liquidationPrice,
      regimeEscapeProbability: escapeProb,
      marginOfSafety,
      recommendation: this.getRiskRecommendation(maxDrawdown, escapeProb),
    };
  }

  private getRiskRecommendation(maxDrawdown: number, escapeProb: number): string {
    if (maxDrawdown > 20) {
      return 'High risk: Consider reducing leverage or tightening stop loss';
    }
    if (escapeProb > 0.2) {
      return 'Moderate risk: Market regime may change, monitor closely';
    }
    return 'Low risk: Grid parameters are conservative';
  }
}