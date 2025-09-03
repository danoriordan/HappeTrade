import { EventEmitter } from 'events';
import { v4 as uuidv4 } from 'uuid';
import type {
  BacktestConfig,
  BacktestResult,
  TradingStrategy,
  MarketBar,
  Signal,
  Order,
  BacktestMetrics,
  Trade,
  EquityPoint,
  DrawdownPoint
} from '../types';
import { Portfolio } from './portfolio';
import { OrderExecutor } from './order-executor';
import { PositionTracker } from './position-tracker';
import { DataLoader } from '../data/data-loader';
import { PerformanceCalculator } from '../analytics/performance-calculator';
import { logger } from '@happetrade/shared-utils';

export class BacktestEngine extends EventEmitter {
  private portfolio: Portfolio;
  private executor: OrderExecutor;
  private positionTracker: PositionTracker;
  private dataLoader: DataLoader;
  private performanceCalculator: PerformanceCalculator;
  
  private currentBar: MarketBar | null = null;
  private history: MarketBar[] = [];
  private equityCurve: EquityPoint[] = [];
  private trades: Trade[] = [];
  private highWaterMark = 0;
  private drawdownStart: Date | null = null;
  
  constructor() {
    super();
    this.dataLoader = new DataLoader();
    this.performanceCalculator = new PerformanceCalculator();
  }
  
  async runBacktest(
    strategy: TradingStrategy,
    config: BacktestConfig
  ): Promise<BacktestResult> {
    const backtestId = uuidv4();
    const startTime = Date.now();
    
    try {
      logger.info(`Starting backtest ${backtestId}`, {
        strategy: strategy.name,
        symbols: config.symbols,
        period: `${config.startDate} to ${config.endDate}`
      });
      
      // Initialize components
      this.portfolio = new Portfolio(config.initialCapital, config.leverage);
      this.executor = new OrderExecutor(config);
      this.positionTracker = new PositionTracker();
      
      // Initialize strategy
      await strategy.initialize({
        symbols: config.symbols,
        parameters: strategy.parameters,
        warmupPeriod: config.warmupBars
      });
      
      // Load historical data
      const marketData = await this.dataLoader.loadData(
        config.symbols,
        config.startDate,
        config.endDate,
        config.dataFrequency
      );
      
      // Run simulation
      let barIndex = 0;
      for (const bar of marketData) {
        this.currentBar = bar;
        
        // Skip warmup period
        if (barIndex < config.warmupBars) {
          this.history.push(bar);
          barIndex++;
          continue;
        }
        
        // Update market prices
        this.portfolio.updatePrices(bar);
        
        // Generate signals
        const signals = await strategy.generateSignals(
          bar,
          this.portfolio,
          this.history
        );
        
        // Execute orders
        const orders = await this.processSignals(signals, bar, config);
        
        // Process filled orders
        for (const order of orders) {
          if (order.status === 'filled') {
            strategy.onOrderFilled(order);
            this.updatePosition(order);
          }
        }
        
        // Check stop losses and take profits
        await this.checkExitConditions(bar);
        
        // Record equity point
        this.recordEquityPoint(bar.timestamp);
        
        // Update history
        this.history.push(bar);
        if (this.history.length > 500) {
          this.history.shift(); // Keep rolling window
        }
        
        barIndex++;
        
        // Emit progress
        if (barIndex % 100 === 0) {
          this.emit('progress', {
            processed: barIndex,
            total: marketData.length,
            equity: this.portfolio.getEquity()
          });
        }
      }
      
      // Close all open positions at end
      await this.closeAllPositions(this.currentBar!);
      
      // Calculate final metrics
      const metrics = this.calculateMetrics();
      
      // Clean up strategy
      await strategy.cleanup();
      
      const result: BacktestResult = {
        id: backtestId,
        strategy: strategy.name,
        config,
        startDate: config.startDate,
        endDate: config.endDate,
        status: 'completed',
        metrics,
        trades: this.trades,
        equityCurve: this.equityCurve,
        drawdownSeries: this.calculateDrawdownSeries(),
        monthlyReturns: this.calculateMonthlyReturns()
      };
      
      logger.info(`Backtest ${backtestId} completed`, {
        duration: Date.now() - startTime,
        totalReturn: metrics.totalReturnPct,
        sharpeRatio: metrics.sharpeRatio,
        maxDrawdown: metrics.maxDrawdown
      });
      
      return result;
      
    } catch (error) {
      logger.error(`Backtest ${backtestId} failed`, error);
      
      return {
        id: backtestId,
        strategy: strategy.name,
        config,
        startDate: config.startDate,
        endDate: config.endDate,
        status: 'failed',
        metrics: {} as BacktestMetrics,
        trades: [],
        equityCurve: [],
        drawdownSeries: [],
        monthlyReturns: [],
        error: error.message
      };
    }
  }
  
  private async processSignals(
    signals: Signal[],
    bar: MarketBar,
    config: BacktestConfig
  ): Promise<Order[]> {
    const orders: Order[] = [];
    
    for (const signal of signals) {
      // Risk check
      if (!this.checkRiskLimits(signal, config)) {
        continue;
      }
      
      // Position sizing
      const size = this.calculatePositionSize(signal, config);
      
      // Create order
      const order = await this.executor.executeOrder({
        ...signal,
        quantity: size
      }, bar);
      
      if (order) {
        orders.push(order);
        this.portfolio.addOrder(order);
      }
    }
    
    return orders;
  }
  
  private checkRiskLimits(signal: Signal, config: BacktestConfig): boolean {
    const equity = this.portfolio.getEquity();
    const exposure = this.portfolio.getExposure();
    const numPositions = this.portfolio.positions.size;
    
    // Check max positions
    if (signal.action === 'buy' && numPositions >= config.maxPositions) {
      return false;
    }
    
    // Check exposure limits
    const maxExposure = equity * config.leverage;
    if (exposure >= maxExposure * 0.95) {
      return false;
    }
    
    // Check drawdown limits
    const currentDrawdown = this.calculateCurrentDrawdown();
    if (currentDrawdown > 0.2) { // 20% max drawdown
      return false;
    }
    
    return true;
  }
  
  private calculatePositionSize(signal: Signal, config: BacktestConfig): number {
    const equity = this.portfolio.getEquity();
    const riskAmount = equity * config.riskPerTrade;
    
    if (signal.stopLoss && signal.price) {
      // Risk-based sizing
      const riskPerUnit = Math.abs(signal.price - signal.stopLoss);
      const size = riskAmount / riskPerUnit;
      return Math.max(config.minOrderSize, Math.floor(size));
    }
    
    // Fixed percentage sizing
    const positionValue = equity * config.riskPerTrade;
    const size = positionValue / (signal.price || this.currentBar!.close);
    return Math.max(config.minOrderSize, Math.floor(size));
  }
  
  private updatePosition(order: Order): void {
    if (order.side === 'buy') {
      this.positionTracker.openPosition({
        symbol: order.symbol,
        side: 'long',
        quantity: order.filledQuantity,
        entryPrice: order.filledPrice,
        timestamp: order.timestamp
      });
    } else {
      const position = this.positionTracker.getPosition(order.symbol);
      if (position) {
        const trade = this.positionTracker.closePosition(
          order.symbol,
          order.filledPrice,
          order.timestamp
        );
        
        if (trade) {
          this.trades.push(trade);
          this.portfolio.realizePnL(trade.pnl);
        }
      }
    }
  }
  
  private async checkExitConditions(bar: MarketBar): Promise<void> {
    for (const [symbol, position] of this.portfolio.positions) {
      // Check stop loss
      if (position.stopLoss) {
        if (position.side === 'long' && bar.low <= position.stopLoss) {
          await this.closePosition(symbol, position.stopLoss, 'stop_loss');
        } else if (position.side === 'short' && bar.high >= position.stopLoss) {
          await this.closePosition(symbol, position.stopLoss, 'stop_loss');
        }
      }
      
      // Check take profit
      if (position.takeProfit) {
        if (position.side === 'long' && bar.high >= position.takeProfit) {
          await this.closePosition(symbol, position.takeProfit, 'take_profit');
        } else if (position.side === 'short' && bar.low <= position.takeProfit) {
          await this.closePosition(symbol, position.takeProfit, 'take_profit');
        }
      }
    }
  }
  
  private async closePosition(
    symbol: string,
    price: number,
    reason: string
  ): Promise<void> {
    const position = this.portfolio.positions.get(symbol);
    if (!position) return;
    
    const order: Order = {
      id: uuidv4(),
      symbol,
      side: position.side === 'long' ? 'sell' : 'buy',
      type: 'market',
      quantity: position.quantity,
      price,
      filledQuantity: position.quantity,
      filledPrice: price,
      status: 'filled',
      commission: 0,
      slippage: 0,
      timestamp: this.currentBar!.timestamp
    };
    
    this.updatePosition(order);
    this.portfolio.removePosition(symbol);
    
    logger.debug(`Position closed: ${symbol} at ${price} (${reason})`);
  }
  
  private async closeAllPositions(bar: MarketBar): Promise<void> {
    for (const [symbol, position] of this.portfolio.positions) {
      await this.closePosition(symbol, bar.close, 'end_of_backtest');
    }
  }
  
  private recordEquityPoint(timestamp: Date): void {
    const equity = this.portfolio.getEquity();
    const cash = this.portfolio.getCash();
    const positionValue = equity - cash;
    
    // Update high water mark
    if (equity > this.highWaterMark) {
      this.highWaterMark = equity;
      this.drawdownStart = null;
    } else if (!this.drawdownStart) {
      this.drawdownStart = timestamp;
    }
    
    const drawdown = this.highWaterMark - equity;
    const drawdownPct = this.highWaterMark > 0 ? drawdown / this.highWaterMark : 0;
    
    this.equityCurve.push({
      timestamp,
      equity,
      cash,
      positionValue,
      drawdown,
      drawdownPct
    });
  }
  
  private calculateCurrentDrawdown(): number {
    if (this.equityCurve.length === 0) return 0;
    
    const currentEquity = this.portfolio.getEquity();
    return this.highWaterMark > 0 
      ? (this.highWaterMark - currentEquity) / this.highWaterMark 
      : 0;
  }
  
  private calculateMetrics(): BacktestMetrics {
    return this.performanceCalculator.calculate(
      this.trades,
      this.equityCurve,
      this.portfolio.getInitialCapital()
    );
  }
  
  private calculateDrawdownSeries(): DrawdownPoint[] {
    const series: DrawdownPoint[] = [];
    let drawdownStart: Date | null = null;
    let maxEquity = 0;
    
    for (const point of this.equityCurve) {
      if (point.equity > maxEquity) {
        maxEquity = point.equity;
        drawdownStart = null;
      } else {
        if (!drawdownStart) {
          drawdownStart = point.timestamp;
        }
        
        const drawdown = maxEquity - point.equity;
        const drawdownPct = maxEquity > 0 ? drawdown / maxEquity : 0;
        const duration = drawdownStart 
          ? (point.timestamp.getTime() - drawdownStart.getTime()) / (1000 * 60 * 60 * 24)
          : 0;
        
        series.push({
          timestamp: point.timestamp,
          drawdown,
          drawdownPct,
          duration
        });
      }
    }
    
    return series;
  }
  
  private calculateMonthlyReturns(): MonthlyReturn[] {
    const monthlyData = new Map<string, {
      startEquity: number;
      endEquity: number;
      trades: Trade[];
    }>();
    
    // Group by month
    for (let i = 0; i < this.equityCurve.length; i++) {
      const point = this.equityCurve[i];
      const year = point.timestamp.getFullYear();
      const month = point.timestamp.getMonth() + 1;
      const key = `${year}-${month}`;
      
      if (!monthlyData.has(key)) {
        monthlyData.set(key, {
          startEquity: point.equity,
          endEquity: point.equity,
          trades: []
        });
      } else {
        const data = monthlyData.get(key)!;
        data.endEquity = point.equity;
      }
    }
    
    // Add trades to months
    for (const trade of this.trades) {
      const year = trade.exitTime.getFullYear();
      const month = trade.exitTime.getMonth() + 1;
      const key = `${year}-${month}`;
      
      const data = monthlyData.get(key);
      if (data) {
        data.trades.push(trade);
      }
    }
    
    // Calculate returns
    const returns: MonthlyReturn[] = [];
    for (const [key, data] of monthlyData) {
      const [year, month] = key.split('-').map(Number);
      const winningTrades = data.trades.filter(t => t.pnl > 0).length;
      
      returns.push({
        year,
        month,
        return: (data.endEquity - data.startEquity) / data.startEquity,
        trades: data.trades.length,
        winRate: data.trades.length > 0 ? winningTrades / data.trades.length : 0
      });
    }
    
    return returns.sort((a, b) => 
      a.year === b.year ? a.month - b.month : a.year - b.year
    );
  }
}