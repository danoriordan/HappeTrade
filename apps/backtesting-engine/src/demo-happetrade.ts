import { BacktestEngine } from './core/engine';
import { HappeTradeStrategyAdapter } from './strategies/happetrade-adapter';
import type { BacktestConfig } from './types';
import { logger } from '@happetrade/shared-utils';

async function testNeutralGridStrategy() {
  logger.info('Testing Neutral Grid Strategy...');
  
  const strategy = new HappeTradeStrategyAdapter('neutral_grid', {
    gridCount: 20,
    gridSpacing: 0.005,
    rangePercent: 0.1,
    positionSizePct: 0.05
  });
  
  const config: BacktestConfig = {
    strategy: 'neutral_grid',
    symbols: ['JUPUSDT'],
    startDate: new Date('2024-01-01'),
    endDate: new Date('2024-02-29'),
    initialCapital: 10000,
    leverage: 2.5,
    commission: 0.0006, // 0.06% maker fee
    slippage: 0.0001,
    spread: 0.0001,
    minOrderSize: 10,
    maxPositions: 20,
    riskPerTrade: 0.01,
    dataFrequency: '15m',
    warmupBars: 50
  };
  
  const engine = new BacktestEngine();
  const result = await engine.runBacktest(strategy, config);
  
  return result;
}

async function testMomentumStrategy() {
  logger.info('Testing Momentum Strategy...');
  
  const strategy = new HappeTradeStrategyAdapter('momentum', {
    fastMA: 20,
    slowMA: 50,
    rsiPeriod: 14,
    rsiOverbought: 70,
    rsiOversold: 30,
    positionSizePct: 0.1
  });
  
  const config: BacktestConfig = {
    strategy: 'momentum',
    symbols: ['BTCUSDT', 'ETHUSDT'],
    startDate: new Date('2024-01-01'),
    endDate: new Date('2024-02-29'),
    initialCapital: 10000,
    leverage: 3,
    commission: 0.001,
    slippage: 0.0002,
    spread: 0.0001,
    minOrderSize: 0.001,
    maxPositions: 3,
    riskPerTrade: 0.02,
    dataFrequency: '1h',
    warmupBars: 100
  };
  
  const engine = new BacktestEngine();
  const result = await engine.runBacktest(strategy, config);
  
  return result;
}

async function compareStrategies() {
  logger.info('=' .repeat(60));
  logger.info('HappeTrade Strategy Backtest Comparison');
  logger.info('=' .repeat(60));
  
  // Test Neutral Grid
  logger.info('');
  const gridResult = await testNeutralGridStrategy();
  
  logger.info('Neutral Grid Results:');
  logger.info('-'.repeat(40));
  logger.info(`Total Return: ${gridResult.metrics.totalReturnPct.toFixed(2)}%`);
  logger.info(`Sharpe Ratio: ${gridResult.metrics.sharpeRatio.toFixed(2)}`);
  logger.info(`Max Drawdown: ${gridResult.metrics.maxDrawdown.toFixed(2)}%`);
  logger.info(`Win Rate: ${gridResult.metrics.winRate.toFixed(2)}%`);
  logger.info(`Total Trades: ${gridResult.metrics.totalTrades}`);
  logger.info(`Profit Factor: ${gridResult.metrics.profitFactor.toFixed(2)}`);
  
  // Test Momentum
  logger.info('');
  const momentumResult = await testMomentumStrategy();
  
  logger.info('Momentum Results:');
  logger.info('-'.repeat(40));
  logger.info(`Total Return: ${momentumResult.metrics.totalReturnPct.toFixed(2)}%`);
  logger.info(`Sharpe Ratio: ${momentumResult.metrics.sharpeRatio.toFixed(2)}`);
  logger.info(`Max Drawdown: ${momentumResult.metrics.maxDrawdown.toFixed(2)}%`);
  logger.info(`Win Rate: ${momentumResult.metrics.winRate.toFixed(2)}%`);
  logger.info(`Total Trades: ${momentumResult.metrics.totalTrades}`);
  logger.info(`Profit Factor: ${momentumResult.metrics.profitFactor.toFixed(2)}`);
  
  // Comparison
  logger.info('');
  logger.info('=' .repeat(60));
  logger.info('Strategy Comparison:');
  logger.info('-'.repeat(40));
  
  const betterReturn = gridResult.metrics.totalReturnPct > momentumResult.metrics.totalReturnPct 
    ? 'Neutral Grid' : 'Momentum';
  const betterSharpe = gridResult.metrics.sharpeRatio > momentumResult.metrics.sharpeRatio 
    ? 'Neutral Grid' : 'Momentum';
  const lowerDrawdown = gridResult.metrics.maxDrawdown < momentumResult.metrics.maxDrawdown 
    ? 'Neutral Grid' : 'Momentum';
  
  logger.info(`Best Return: ${betterReturn}`);
  logger.info(`Best Sharpe: ${betterSharpe}`);
  logger.info(`Lowest Drawdown: ${lowerDrawdown}`);
  
  // Risk-adjusted recommendation
  logger.info('');
  logger.info('Recommendation:');
  logger.info('-'.repeat(40));
  
  const gridScore = (
    gridResult.metrics.sharpeRatio * 0.4 +
    (gridResult.metrics.totalReturnPct / 100) * 0.3 +
    (1 - gridResult.metrics.maxDrawdown / 100) * 0.3
  );
  
  const momentumScore = (
    momentumResult.metrics.sharpeRatio * 0.4 +
    (momentumResult.metrics.totalReturnPct / 100) * 0.3 +
    (1 - momentumResult.metrics.maxDrawdown / 100) * 0.3
  );
  
  if (gridScore > momentumScore) {
    logger.info('Neutral Grid strategy shows better risk-adjusted performance');
    logger.info(`Score: ${gridScore.toFixed(3)} vs ${momentumScore.toFixed(3)}`);
    logger.info('Suitable for: Sideways/ranging markets with low volatility');
  } else {
    logger.info('Momentum strategy shows better risk-adjusted performance');
    logger.info(`Score: ${momentumScore.toFixed(3)} vs ${gridScore.toFixed(3)}`);
    logger.info('Suitable for: Trending markets with clear directional moves');
  }
  
  // Sample trades from each strategy
  logger.info('');
  logger.info('Sample Trades:');
  logger.info('-'.repeat(40));
  
  if (gridResult.trades.length > 0) {
    logger.info('Neutral Grid (last 3 trades):');
    const gridTrades = gridResult.trades.slice(-3);
    for (const trade of gridTrades) {
      logger.info(
        `  ${trade.symbol}: $${trade.entryPrice.toFixed(2)} → $${trade.exitPrice.toFixed(2)} ` +
        `(${trade.pnlPct > 0 ? '+' : ''}${(trade.pnlPct * 100).toFixed(2)}%)`
      );
    }
  }
  
  if (momentumResult.trades.length > 0) {
    logger.info('Momentum (last 3 trades):');
    const momentumTrades = momentumResult.trades.slice(-3);
    for (const trade of momentumTrades) {
      logger.info(
        `  ${trade.symbol}: $${trade.entryPrice.toFixed(2)} → $${trade.exitPrice.toFixed(2)} ` +
        `(${trade.pnlPct > 0 ? '+' : ''}${(trade.pnlPct * 100).toFixed(2)}%)`
      );
    }
  }
  
  logger.info('');
  logger.info('=' .repeat(60));
  logger.info('Backtest comparison completed!');
}

// Run the comparison
compareStrategies().catch((error) => {
  logger.error('Strategy comparison failed:', error);
  process.exit(1);
});