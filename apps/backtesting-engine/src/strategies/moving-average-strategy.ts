import type {
  TradingStrategy,
  StrategyConfig,
  MarketBar,
  Portfolio,
  Signal,
  Order,
  Position
} from '../types';

export class MovingAverageStrategy implements TradingStrategy {
  name = 'Moving Average Crossover';
  version = '1.0.0';
  parameters: Record<string, any>;
  
  private fastPeriod: number;
  private slowPeriod: number;
  private symbols: string[];
  private priceHistory: Map<string, number[]>;
  private positionSizes: Map<string, number>;
  
  constructor(params: {
    fastPeriod?: number;
    slowPeriod?: number;
    positionSizePct?: number;
  } = {}) {
    this.parameters = {
      fastPeriod: params.fastPeriod || 10,
      slowPeriod: params.slowPeriod || 30,
      positionSizePct: params.positionSizePct || 0.1
    };
    
    this.fastPeriod = this.parameters.fastPeriod;
    this.slowPeriod = this.parameters.slowPeriod;
    this.priceHistory = new Map();
    this.positionSizes = new Map();
    this.symbols = [];
  }
  
  async initialize(config: StrategyConfig): Promise<void> {
    this.symbols = config.symbols;
    
    // Initialize price history for each symbol
    for (const symbol of this.symbols) {
      this.priceHistory.set(symbol, []);
    }
  }
  
  async generateSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    history: MarketBar[]
  ): Promise<Signal[]> {
    const signals: Signal[] = [];
    
    // Update price history
    let prices = this.priceHistory.get(bar.symbol);
    if (!prices) {
      prices = [];
      this.priceHistory.set(bar.symbol, prices);
    }
    
    prices.push(bar.close);
    
    // Keep only necessary history
    if (prices.length > this.slowPeriod * 2) {
      prices.shift();
    }
    
    // Need enough data for slow MA
    if (prices.length < this.slowPeriod) {
      return signals;
    }
    
    // Calculate moving averages
    const fastMA = this.calculateMA(prices, this.fastPeriod);
    const slowMA = this.calculateMA(prices, this.slowPeriod);
    
    // Get previous MAs for crossover detection
    const prevPrices = prices.slice(0, -1);
    const prevFastMA = this.calculateMA(prevPrices, this.fastPeriod);
    const prevSlowMA = this.calculateMA(prevPrices, this.slowPeriod);
    
    // Check for crossovers
    const position = portfolio.getPosition(bar.symbol);
    const equity = portfolio.getEquity();
    
    // Golden cross (bullish)
    if (prevFastMA <= prevSlowMA && fastMA > slowMA && !position) {
      const positionSize = equity * this.parameters.positionSizePct;
      const quantity = Math.floor(positionSize / bar.close);
      
      if (quantity > 0) {
        signals.push({
          symbol: bar.symbol,
          action: 'buy',
          quantity,
          orderType: 'market',
          confidence: 0.7,
          reason: 'Golden cross - Fast MA crossed above Slow MA',
          metadata: {
            fastMA,
            slowMA,
            strategy: this.name
          }
        });
      }
    }
    
    // Death cross (bearish)
    if (prevFastMA >= prevSlowMA && fastMA < slowMA && position) {
      signals.push({
        symbol: bar.symbol,
        action: 'sell',
        quantity: position.quantity,
        orderType: 'market',
        confidence: 0.7,
        reason: 'Death cross - Fast MA crossed below Slow MA',
        metadata: {
          fastMA,
          slowMA,
          strategy: this.name
        }
      });
    }
    
    // Optional: Add stop loss and take profit
    if (position && signals.length === 0) {
      // Trailing stop loss
      const stopLoss = position.entryPrice * 0.95; // 5% stop loss
      const takeProfit = position.entryPrice * 1.10; // 10% take profit
      
      if (bar.close <= stopLoss) {
        signals.push({
          symbol: bar.symbol,
          action: 'sell',
          quantity: position.quantity,
          orderType: 'market',
          confidence: 1.0,
          reason: 'Stop loss triggered',
          metadata: {
            stopLoss,
            entryPrice: position.entryPrice,
            strategy: this.name
          }
        });
      } else if (bar.close >= takeProfit) {
        signals.push({
          symbol: bar.symbol,
          action: 'sell',
          quantity: position.quantity,
          orderType: 'market',
          confidence: 1.0,
          reason: 'Take profit triggered',
          metadata: {
            takeProfit,
            entryPrice: position.entryPrice,
            strategy: this.name
          }
        });
      }
    }
    
    return signals;
  }
  
  onOrderFilled(order: Order): void {
    // Track position sizes for risk management
    if (order.side === 'buy') {
      const currentSize = this.positionSizes.get(order.symbol) || 0;
      this.positionSizes.set(order.symbol, currentSize + order.filledQuantity);
    } else {
      const currentSize = this.positionSizes.get(order.symbol) || 0;
      this.positionSizes.set(order.symbol, Math.max(0, currentSize - order.filledQuantity));
    }
  }
  
  onPositionClosed(position: Position): void {
    // Reset position tracking
    this.positionSizes.delete(position.symbol);
  }
  
  async cleanup(): Promise<void> {
    this.priceHistory.clear();
    this.positionSizes.clear();
  }
  
  private calculateMA(prices: number[], period: number): number {
    if (prices.length < period) {
      return 0;
    }
    
    const relevantPrices = prices.slice(-period);
    const sum = relevantPrices.reduce((a, b) => a + b, 0);
    return sum / period;
  }
}