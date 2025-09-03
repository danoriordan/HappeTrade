import type {
  TradingStrategy,
  StrategyConfig,
  MarketBar,
  Portfolio,
  Signal,
  Order,
  Position
} from '../types';

/**
 * Adapter to test HappeTrade strategies (Neutral Grid, Momentum) in the backtesting engine
 */
export class HappeTradeStrategyAdapter implements TradingStrategy {
  name: string;
  version = '1.0.0';
  parameters: Record<string, any>;
  
  private strategyType: 'neutral_grid' | 'momentum';
  private gridLevels: number[] = [];
  private activeGrids: Set<number> = new Set();
  private momentum: { sma20: number; sma50: number; rsi: number } = {
    sma20: 0,
    sma50: 0,
    rsi: 50
  };
  private priceHistory: Map<string, number[]> = new Map();
  
  constructor(
    strategyType: 'neutral_grid' | 'momentum',
    params: Record<string, any> = {}
  ) {
    this.strategyType = strategyType;
    this.name = strategyType === 'neutral_grid' ? 'Neutral Grid Strategy' : 'Momentum Strategy';
    
    // Default parameters based on strategy type
    if (strategyType === 'neutral_grid') {
      this.parameters = {
        gridCount: params.gridCount || 20,
        gridSpacing: params.gridSpacing || 0.005, // 0.5% spacing
        rangePercent: params.rangePercent || 0.1, // 10% total range
        positionSizePct: params.positionSizePct || 0.05,
        stopLoss: params.stopLoss || 0.95, // 5% stop loss
        takeProfit: params.takeProfit || 1.15, // 15% take profit
        ...params
      };
    } else {
      this.parameters = {
        fastMA: params.fastMA || 20,
        slowMA: params.slowMA || 50,
        rsiPeriod: params.rsiPeriod || 14,
        rsiOverbought: params.rsiOverbought || 70,
        rsiOversold: params.rsiOversold || 30,
        positionSizePct: params.positionSizePct || 0.1,
        stopLoss: params.stopLoss || 0.97, // 3% stop loss
        takeProfit: params.takeProfit || 1.05, // 5% take profit
        ...params
      };
    }
  }
  
  async initialize(config: StrategyConfig): Promise<void> {
    // Initialize price history for each symbol
    for (const symbol of config.symbols) {
      this.priceHistory.set(symbol, []);
    }
  }
  
  async generateSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    history: MarketBar[]
  ): Promise<Signal[]> {
    // Update price history
    let prices = this.priceHistory.get(bar.symbol) || [];
    prices.push(bar.close);
    if (prices.length > 100) {
      prices.shift();
    }
    this.priceHistory.set(bar.symbol, prices);
    
    if (this.strategyType === 'neutral_grid') {
      return this.generateGridSignals(bar, portfolio, prices);
    } else {
      return this.generateMomentumSignals(bar, portfolio, prices);
    }
  }
  
  private generateGridSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    prices: number[]
  ): Signal[] {
    const signals: Signal[] = [];
    const position = portfolio.getPosition(bar.symbol);
    const equity = portfolio.getEquity();
    
    // Initialize grid if not set
    if (this.gridLevels.length === 0 && prices.length > 20) {
      // Calculate range based on recent volatility
      const recentPrices = prices.slice(-20);
      const avgPrice = recentPrices.reduce((a, b) => a + b, 0) / recentPrices.length;
      const rangeSize = avgPrice * this.parameters.rangePercent;
      
      // Create grid levels
      const gridCount = this.parameters.gridCount;
      const spacing = rangeSize / gridCount;
      
      for (let i = 0; i < gridCount; i++) {
        const level = avgPrice - (rangeSize / 2) + (i * spacing);
        this.gridLevels.push(level);
      }
    }
    
    // Check if price crosses any grid level
    for (let i = 0; i < this.gridLevels.length; i++) {
      const level = this.gridLevels[i];
      
      // Skip if this grid is already active
      if (this.activeGrids.has(i)) {
        continue;
      }
      
      // Check for grid activation
      if (Math.abs(bar.close - level) / level < 0.001) { // Within 0.1% of level
        const isLowerHalf = i < this.gridLevels.length / 2;
        const positionSize = equity * this.parameters.positionSizePct / this.parameters.gridCount;
        const quantity = Math.floor(positionSize / bar.close);
        
        if (quantity > 0) {
          signals.push({
            symbol: bar.symbol,
            action: isLowerHalf ? 'buy' : 'sell',
            quantity,
            orderType: 'limit',
            price: level,
            stopLoss: level * (isLowerHalf ? 0.95 : 1.05),
            takeProfit: level * (isLowerHalf ? 1.05 : 0.95),
            confidence: 0.6,
            reason: `Grid level ${i + 1}/${this.gridLevels.length} triggered`,
            metadata: {
              strategy: 'neutral_grid',
              gridLevel: i,
              gridPrice: level
            }
          });
          
          this.activeGrids.add(i);
        }
      }
    }
    
    // Check for stop loss or take profit
    if (position) {
      const pnlPct = (bar.close - position.entryPrice) / position.entryPrice;
      
      if (pnlPct <= -0.05 || pnlPct >= 0.15) {
        signals.push({
          symbol: bar.symbol,
          action: 'sell',
          quantity: position.quantity,
          orderType: 'market',
          confidence: 1.0,
          reason: pnlPct <= -0.05 ? 'Stop loss' : 'Take profit',
          metadata: {
            strategy: 'neutral_grid',
            pnlPct
          }
        });
        
        // Reset grid
        this.gridLevels = [];
        this.activeGrids.clear();
      }
    }
    
    return signals;
  }
  
  private generateMomentumSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    prices: number[]
  ): Signal[] {
    const signals: Signal[] = [];
    const position = portfolio.getPosition(bar.symbol);
    const equity = portfolio.getEquity();
    
    // Need enough data for indicators
    if (prices.length < this.parameters.slowMA) {
      return signals;
    }
    
    // Calculate indicators
    const sma20 = this.calculateSMA(prices, this.parameters.fastMA);
    const sma50 = this.calculateSMA(prices, this.parameters.slowMA);
    const rsi = this.calculateRSI(prices, this.parameters.rsiPeriod);
    
    const prevSma20 = this.momentum.sma20;
    const prevSma50 = this.momentum.sma50;
    
    // Update momentum indicators
    this.momentum = { sma20, sma50, rsi };
    
    // Entry signals
    if (!position) {
      // Bullish momentum: MA crossover + RSI confirmation
      if (prevSma20 > 0 && prevSma50 > 0) {
        if (prevSma20 <= prevSma50 && sma20 > sma50 && rsi < this.parameters.rsiOverbought) {
          const positionSize = equity * this.parameters.positionSizePct;
          const quantity = Math.floor(positionSize / bar.close);
          
          if (quantity > 0) {
            signals.push({
              symbol: bar.symbol,
              action: 'buy',
              quantity,
              orderType: 'market',
              stopLoss: bar.close * this.parameters.stopLoss,
              takeProfit: bar.close * this.parameters.takeProfit,
              confidence: 0.75,
              reason: 'Bullish momentum: MA crossover with RSI confirmation',
              metadata: {
                strategy: 'momentum',
                sma20,
                sma50,
                rsi
              }
            });
          }
        }
      }
      
      // Oversold bounce opportunity
      if (rsi < this.parameters.rsiOversold && bar.close > sma20) {
        const positionSize = equity * this.parameters.positionSizePct * 0.5; // Half position
        const quantity = Math.floor(positionSize / bar.close);
        
        if (quantity > 0) {
          signals.push({
            symbol: bar.symbol,
            action: 'buy',
            quantity,
            orderType: 'limit',
            price: bar.close * 0.995, // Slight discount
            stopLoss: bar.close * 0.97,
            takeProfit: bar.close * 1.03,
            confidence: 0.6,
            reason: 'Oversold bounce opportunity',
            metadata: {
              strategy: 'momentum',
              rsi
            }
          });
        }
      }
    }
    
    // Exit signals
    if (position) {
      // Exit on bearish momentum
      if (sma20 < sma50 || rsi > this.parameters.rsiOverbought) {
        signals.push({
          symbol: bar.symbol,
          action: 'sell',
          quantity: position.quantity,
          orderType: 'market',
          confidence: 0.8,
          reason: rsi > this.parameters.rsiOverbought 
            ? 'Overbought - taking profits' 
            : 'Bearish momentum - MA crossover',
          metadata: {
            strategy: 'momentum',
            sma20,
            sma50,
            rsi
          }
        });
      }
      
      // Stop loss / Take profit
      const pnlPct = (bar.close - position.entryPrice) / position.entryPrice;
      if (pnlPct <= -0.03 || pnlPct >= 0.05) {
        signals.push({
          symbol: bar.symbol,
          action: 'sell',
          quantity: position.quantity,
          orderType: 'market',
          confidence: 1.0,
          reason: pnlPct <= -0.03 ? 'Stop loss triggered' : 'Take profit reached',
          metadata: {
            strategy: 'momentum',
            pnlPct
          }
        });
      }
    }
    
    return signals;
  }
  
  private calculateSMA(prices: number[], period: number): number {
    if (prices.length < period) return 0;
    const relevantPrices = prices.slice(-period);
    return relevantPrices.reduce((a, b) => a + b, 0) / period;
  }
  
  private calculateRSI(prices: number[], period: number): number {
    if (prices.length < period + 1) return 50;
    
    let gains = 0;
    let losses = 0;
    
    for (let i = prices.length - period; i < prices.length; i++) {
      const change = prices[i] - prices[i - 1];
      if (change > 0) {
        gains += change;
      } else {
        losses += Math.abs(change);
      }
    }
    
    const avgGain = gains / period;
    const avgLoss = losses / period;
    
    if (avgLoss === 0) return 100;
    
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }
  
  onOrderFilled(order: Order): void {
    // Track filled orders if needed
  }
  
  onPositionClosed(position: Position): void {
    // Reset grid when position closes
    if (this.strategyType === 'neutral_grid') {
      this.gridLevels = [];
      this.activeGrids.clear();
    }
  }
  
  async cleanup(): Promise<void> {
    this.priceHistory.clear();
    this.gridLevels = [];
    this.activeGrids.clear();
  }
}