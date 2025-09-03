import { describe, it, expect, beforeEach } from 'vitest';
import { BacktestEngine } from './engine';
import { MovingAverageStrategy } from '../strategies/moving-average-strategy';
import type { BacktestConfig } from '../types';

describe('BacktestEngine', () => {
  let engine: BacktestEngine;
  let strategy: MovingAverageStrategy;
  let config: BacktestConfig;
  
  beforeEach(() => {
    engine = new BacktestEngine();
    strategy = new MovingAverageStrategy({
      fastPeriod: 5,
      slowPeriod: 10,
      positionSizePct: 0.1
    });
    
    config = {
      strategy: 'test',
      symbols: ['BTCUSDT'],
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-01-07'), // One week for faster tests
      initialCapital: 10000,
      leverage: 1,
      commission: 0.001,
      slippage: 0.0001,
      spread: 0.0001,
      minOrderSize: 0.001,
      maxPositions: 5,
      riskPerTrade: 0.02,
      dataFrequency: '1h',
      warmupBars: 20
    };
  });
  
  it('should run a backtest successfully', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    expect(result).toBeDefined();
    expect(result.status).toBe('completed');
    expect(result.metrics).toBeDefined();
    expect(result.equityCurve.length).toBeGreaterThan(0);
  });
  
  it('should calculate performance metrics', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    expect(result.metrics.totalReturn).toBeDefined();
    expect(result.metrics.sharpeRatio).toBeDefined();
    expect(result.metrics.maxDrawdown).toBeGreaterThanOrEqual(0);
    expect(result.metrics.winRate).toBeGreaterThanOrEqual(0);
    expect(result.metrics.winRate).toBeLessThanOrEqual(100);
  });
  
  it('should generate trades', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    // May or may not have trades depending on market conditions
    expect(result.trades).toBeDefined();
    expect(Array.isArray(result.trades)).toBe(true);
    
    if (result.trades.length > 0) {
      const trade = result.trades[0];
      expect(trade.symbol).toBeDefined();
      expect(trade.entryPrice).toBeGreaterThan(0);
      expect(trade.exitPrice).toBeGreaterThan(0);
      expect(trade.pnl).toBeDefined();
    }
  });
  
  it('should track equity curve', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    expect(result.equityCurve.length).toBeGreaterThan(0);
    
    const firstPoint = result.equityCurve[0];
    const lastPoint = result.equityCurve[result.equityCurve.length - 1];
    
    expect(firstPoint.equity).toBeCloseTo(config.initialCapital, 2);
    expect(lastPoint.equity).toBeGreaterThan(0);
  });
  
  it('should handle multiple symbols', async () => {
    config.symbols = ['BTCUSDT', 'ETHUSDT'];
    
    const result = await engine.runBacktest(strategy, config);
    
    expect(result.status).toBe('completed');
    expect(result.metrics).toBeDefined();
  });
  
  it('should respect risk limits', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    // Check that drawdown doesn't exceed reasonable limits
    expect(result.metrics.maxDrawdown).toBeLessThan(50); // Less than 50% drawdown
    
    // Check position sizing
    if (result.trades.length > 0) {
      for (const trade of result.trades) {
        const positionValue = trade.quantity * trade.entryPrice;
        const maxPosition = config.initialCapital * config.riskPerTrade * 10; // Some reasonable multiple
        expect(positionValue).toBeLessThan(maxPosition);
      }
    }
  });
  
  it('should calculate transaction costs', async () => {
    const result = await engine.runBacktest(strategy, config);
    
    if (result.trades.length > 0) {
      for (const trade of result.trades) {
        expect(trade.commission).toBeGreaterThanOrEqual(0);
        expect(trade.slippage).toBeGreaterThanOrEqual(0);
      }
    }
  });
  
  it('should emit progress events', async () => {
    let progressEmitted = false;
    
    engine.on('progress', (data) => {
      progressEmitted = true;
      expect(data.processed).toBeGreaterThanOrEqual(0);
      expect(data.total).toBeGreaterThan(0);
      expect(data.equity).toBeGreaterThan(0);
    });
    
    await engine.runBacktest(strategy, config);
    
    expect(progressEmitted).toBe(true);
  });
});