import Decimal from 'decimal.js';
import type { Order, MarketBar, TransactionCosts, BacktestConfig } from '../types';

export class TransactionCostModel {
  private config: BacktestConfig;
  
  constructor(config: BacktestConfig) {
    this.config = config;
  }
  
  calculateCosts(
    order: Order,
    bar: MarketBar,
    executionPrice: number
  ): TransactionCosts & { slippagePct: number } {
    const orderValue = new Decimal(order.quantity).mul(executionPrice);
    
    // Commission (percentage of order value)
    const commission = orderValue.mul(this.config.commission).toNumber();
    
    // Slippage (depends on order type and market conditions)
    const slippagePct = this.calculateSlippagePct(order, bar);
    const slippage = orderValue.mul(slippagePct).toNumber();
    
    // Market impact (square-root model)
    const marketImpact = this.calculateMarketImpact(order, bar, orderValue.toNumber());
    
    // Spread cost
    const spread = this.calculateSpreadCost(order, bar, orderValue.toNumber());
    
    // Funding cost (for leveraged positions)
    const funding = this.calculateFundingCost(order, bar);
    
    const total = commission + slippage + marketImpact + spread + funding;
    
    return {
      commission,
      slippage,
      marketImpact,
      spread,
      funding,
      total,
      slippagePct
    };
  }
  
  private calculateSlippagePct(order: Order, bar: MarketBar): number {
    let baseSlippage = this.config.slippage;
    
    // Market orders have higher slippage
    if (order.type === 'market') {
      baseSlippage *= 2;
    }
    
    // Volatility adjustment
    if (bar.volatility) {
      const volMultiplier = 1 + (bar.volatility - 0.01) * 10; // Assume 1% is normal volatility
      baseSlippage *= Math.max(0.5, Math.min(3, volMultiplier));
    }
    
    // Volume impact
    if (bar.volume > 0) {
      const volumeRatio = order.quantity / bar.volume;
      if (volumeRatio > 0.01) { // Order is > 1% of bar volume
        baseSlippage *= (1 + volumeRatio * 10);
      }
    }
    
    return baseSlippage;
  }
  
  private calculateMarketImpact(
    order: Order,
    bar: MarketBar,
    orderValue: number
  ): number {
    // Simplified square-root market impact model
    // Impact = spread * sqrt(order_size / avg_daily_volume)
    
    if (!bar.volume || bar.volume === 0) {
      return 0;
    }
    
    // Estimate daily volume (assuming this is minute data)
    const estimatedDailyVolume = bar.volume * 60 * 24;
    const volumeRatio = order.quantity / estimatedDailyVolume;
    
    // Use spread or default
    const spread = bar.spread || this.config.spread;
    
    // Square-root impact
    const impact = spread * Math.sqrt(volumeRatio) * orderValue;
    
    // Cap impact at 0.5% of order value
    return Math.min(impact, orderValue * 0.005);
  }
  
  private calculateSpreadCost(
    order: Order,
    bar: MarketBar,
    orderValue: number
  ): number {
    // Half-spread cost for crossing the spread
    const spread = bar.spread || this.config.spread;
    
    // Market orders always pay half spread
    if (order.type === 'market') {
      return orderValue * (spread / 2);
    }
    
    // Limit orders might not pay spread if they add liquidity
    // Assume 50% chance of being a maker vs taker
    return orderValue * (spread / 4);
  }
  
  private calculateFundingCost(order: Order, bar: MarketBar): number {
    // Only applies to leveraged positions held overnight
    if (this.config.leverage <= 1) {
      return 0;
    }
    
    // Use funding rate from market data if available
    const fundingRate = bar.fundingRate || 0.0001; // Default 1 basis point
    
    // Simplified: assume position held for 1 period
    const leveragedAmount = order.quantity * order.price * (this.config.leverage - 1);
    
    return leveragedAmount * fundingRate;
  }
  
  estimateTotalCost(
    orderValue: number,
    isMarketOrder: boolean = false
  ): number {
    // Quick estimate without full market data
    let totalCostPct = this.config.commission;
    
    if (isMarketOrder) {
      totalCostPct += this.config.slippage * 2;
      totalCostPct += this.config.spread;
    } else {
      totalCostPct += this.config.slippage;
      totalCostPct += this.config.spread / 2;
    }
    
    return orderValue * totalCostPct;
  }
}