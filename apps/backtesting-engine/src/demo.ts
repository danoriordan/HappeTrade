import { BacktestEngine } from './core/engine';
import { MovingAverageStrategy } from './strategies/moving-average-strategy';
import type { BacktestConfig } from './types';
import { logger } from '@happetrade/shared-utils';

async function runDemo() {
  logger.info('Starting backtesting demo...');
  
  // Create strategy
  const strategy = new MovingAverageStrategy({
    fastPeriod: 10,
    slowPeriod: 30,
    positionSizePct: 0.1
  });
  
  // Configure backtest
  const config: BacktestConfig = {
    strategy: 'moving_average',
    symbols: ['BTCUSDT', 'ETHUSDT'],
    startDate: new Date('2024-01-01'),
    endDate: new Date('2024-03-31'),
    initialCapital: 10000,
    leverage: 1,
    commission: 0.001, // 0.1%
    slippage: 0.0001, // 0.01%
    spread: 0.0001,
    minOrderSize: 0.001,
    maxPositions: 5,
    riskPerTrade: 0.02, // 2% per trade
    dataFrequency: '5m',
    warmupBars: 50
  };
  
  // Create and run backtest
  const engine = new BacktestEngine();
  
  // Listen to progress
  engine.on('progress', (data) => {
    const progressPct = Math.round((data.processed / data.total) * 100);
    logger.info(`Progress: ${progressPct}%, Current Equity: $${data.equity.toFixed(2)}`);
  });
  
  logger.info('Running backtest...');
  const result = await engine.runBacktest(strategy, config);
  
  // Display results
  logger.info('Backtest completed!');
  logger.info('='.repeat(50));
  
  logger.info('Performance Summary:');
  logger.info(`Total Return: ${result.metrics.totalReturnPct.toFixed(2)}%`);
  logger.info(`Annualized Return: ${result.metrics.annualizedReturn.toFixed(2)}%`);
  logger.info(`Sharpe Ratio: ${result.metrics.sharpeRatio.toFixed(2)}`);
  logger.info(`Max Drawdown: ${result.metrics.maxDrawdown.toFixed(2)}%`);
  logger.info(`Win Rate: ${result.metrics.winRate.toFixed(2)}%`);
  
  logger.info('');
  logger.info('Trade Statistics:');
  logger.info(`Total Trades: ${result.metrics.totalTrades}`);
  logger.info(`Winning Trades: ${result.metrics.winningTrades}`);
  logger.info(`Losing Trades: ${result.metrics.losingTrades}`);
  logger.info(`Average Win: $${result.metrics.avgWin.toFixed(2)}`);
  logger.info(`Average Loss: $${result.metrics.avgLoss.toFixed(2)}`);
  logger.info(`Profit Factor: ${result.metrics.profitFactor.toFixed(2)}`);
  
  logger.info('');
  logger.info('Risk Metrics:');
  logger.info(`Volatility: ${result.metrics.volatility.toFixed(2)}%`);
  logger.info(`Sortino Ratio: ${result.metrics.sortinoRatio.toFixed(2)}`);
  logger.info(`Calmar Ratio: ${result.metrics.calmarRatio.toFixed(2)}`);
  logger.info(`VaR (95%): ${result.metrics.valueAtRisk95.toFixed(2)}%`);
  
  // Display sample trades
  if (result.trades.length > 0) {
    logger.info('');
    logger.info('Sample Trades (last 5):');
    const sampleTrades = result.trades.slice(-5);
    
    for (const trade of sampleTrades) {
      const duration = Math.round(trade.duration / 60); // Convert to hours
      logger.info(
        `${trade.symbol} ${trade.side}: ` +
        `Entry $${trade.entryPrice.toFixed(2)} → Exit $${trade.exitPrice.toFixed(2)} ` +
        `(${trade.pnlPct > 0 ? '+' : ''}${(trade.pnlPct * 100).toFixed(2)}%, ${duration}h)`
      );
    }
  }
  
  // Display monthly returns
  if (result.monthlyReturns.length > 0) {
    logger.info('');
    logger.info('Monthly Returns:');
    for (const month of result.monthlyReturns) {
      logger.info(
        `${month.year}-${String(month.month).padStart(2, '0')}: ` +
        `${(month.return * 100).toFixed(2)}% ` +
        `(${month.trades} trades, ${(month.winRate * 100).toFixed(0)}% win rate)`
      );
    }
  }
  
  logger.info('');
  logger.info('='.repeat(50));
  logger.info('Demo completed successfully!');
}

// Run the demo
runDemo().catch((error) => {
  logger.error('Demo failed:', error);
  process.exit(1);
});