# Backtesting Engine

Comprehensive backtesting engine for validating trading strategies using historical data.

## Features

- **Strategy Backtesting**: Test any trading strategy against historical data
- **Performance Analytics**: Calculate Sharpe ratio, max drawdown, win rate, and 30+ metrics
- **Transaction Cost Modeling**: Realistic simulation of commissions, slippage, and market impact
- **Parameter Optimization**: Grid search and random search for optimal parameters
- **Risk Management**: Position sizing, stop-loss, take-profit, and exposure limits
- **Async Processing**: Background job processing for long-running backtests

## Quick Start

### Running the Demo

```bash
# Install dependencies
pnpm install

# Run the demo
pnpm tsx src/demo.ts
```

### Starting the Server

```bash
# Start the backtesting API server
pnpm dev

# Or build and run
pnpm build
node dist/index.js
```

## API Endpoints

### Run Backtest

```bash
POST /api/backtest/run
{
  "strategy": "moving_average",
  "parameters": {
    "fastPeriod": 10,
    "slowPeriod": 30,
    "positionSizePct": 0.1
  },
  "symbols": ["BTCUSDT", "ETHUSDT"],
  "startDate": "2024-01-01",
  "endDate": "2024-03-31",
  "initialCapital": 10000,
  "config": {
    "leverage": 1,
    "commission": 0.001,
    "slippage": 0.0001,
    "dataFrequency": "5m"
  }
}
```

### Check Status

```bash
GET /api/backtest/status/:id
```

### Get Results

```bash
GET /api/backtest/results/:id
```

### Parameter Optimization

```bash
POST /api/backtest/optimize
{
  "strategy": "moving_average",
  "parameterSpace": {
    "fastPeriod": {
      "type": "discrete",
      "min": 5,
      "max": 20,
      "step": 5
    },
    "slowPeriod": {
      "type": "discrete",
      "min": 20,
      "max": 50,
      "step": 10
    }
  },
  "objective": "sharpe",
  "method": "grid",
  "symbols": ["BTCUSDT"],
  "startDate": "2024-01-01",
  "endDate": "2024-03-31",
  "initialCapital": 10000
}
```

## Creating Custom Strategies

```typescript
import type { TradingStrategy, Signal, MarketBar, Portfolio } from './types';

export class MyStrategy implements TradingStrategy {
  name = 'My Custom Strategy';
  version = '1.0.0';
  parameters: Record<string, any>;
  
  async initialize(config: StrategyConfig): Promise<void> {
    // Initialize your strategy
  }
  
  async generateSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    history: MarketBar[]
  ): Promise<Signal[]> {
    const signals: Signal[] = [];
    
    // Your trading logic here
    if (shouldBuy) {
      signals.push({
        symbol: bar.symbol,
        action: 'buy',
        quantity: 100,
        orderType: 'market',
        confidence: 0.8
      });
    }
    
    return signals;
  }
  
  onOrderFilled(order: Order): void {
    // Handle filled orders
  }
  
  onPositionClosed(position: Position): void {
    // Handle closed positions
  }
  
  async cleanup(): Promise<void> {
    // Clean up resources
  }
}
```

## Performance Metrics

The backtesting engine calculates comprehensive metrics:

### Returns
- Total Return (%)
- Annualized Return
- CAGR (Compound Annual Growth Rate)

### Risk Metrics
- Volatility
- Sharpe Ratio
- Sortino Ratio
- Calmar Ratio
- Maximum Drawdown
- Value at Risk (95%)
- Conditional VaR

### Trade Statistics
- Total Trades
- Win Rate
- Average Win/Loss
- Profit Factor
- Expectancy
- Maximum Consecutive Wins/Losses

### Efficiency
- Trades per Day
- Exposure Time
- Portfolio Turnover

## Transaction Cost Model

The engine includes realistic transaction cost modeling:

- **Commission**: Percentage-based trading fees
- **Slippage**: Price impact from order execution
- **Market Impact**: Square-root model based on order size
- **Spread Cost**: Bid-ask spread crossing
- **Funding Cost**: For leveraged positions

## Testing

```bash
# Run tests
pnpm test

# Run with coverage
pnpm test:coverage

# Run specific test
pnpm test src/core/engine.test.ts
```

## Architecture

```
backtesting-engine/
├── core/
│   ├── engine.ts          # Main backtest engine
│   ├── portfolio.ts       # Portfolio management
│   ├── order-executor.ts  # Order simulation
│   └── position-tracker.ts # Position tracking
├── strategies/
│   └── moving-average-strategy.ts # Example strategy
├── data/
│   └── data-loader.ts     # Historical data loading
├── analytics/
│   └── performance-calculator.ts # Metrics calculation
└── api/
    └── backtest-routes.ts # REST API endpoints
```

## Configuration

### Environment Variables

```env
PORT=3003
HOST=0.0.0.0
REDIS_HOST=localhost
REDIS_PORT=6379
```

### Backtest Configuration

```typescript
interface BacktestConfig {
  strategy: string;
  symbols: string[];
  startDate: Date;
  endDate: Date;
  initialCapital: number;
  leverage: number;        // 1-100
  commission: number;       // 0-1% (0.001 = 0.1%)
  slippage: number;        // 0-1%
  spread: number;          // 0-1%
  minOrderSize: number;
  maxPositions: number;
  riskPerTrade: number;    // 0-10% of capital
  dataFrequency: string;   // 1m, 5m, 15m, 30m, 1h, 4h, 1d
  warmupBars: number;      // Bars for indicator warmup
}
```

## Integration with HappeTrade

The backtesting engine integrates with the HappeTrade ecosystem:

1. **Strategy Testing**: Validate Neutral Grid and Momentum strategies
2. **AI Signal Validation**: Test ML model predictions
3. **Risk Policy Testing**: Verify guardrails and position limits
4. **Performance Reporting**: Generate reports for users

## Performance Optimization

- Parallel processing for multiple strategies
- Result caching for repeated backtests
- Efficient data loading with rolling windows
- Optimized metric calculations

## Limitations

Current MVP limitations:
- Synthetic data generation (no real historical data API)
- Limited to basic order types (market, limit)
- Single exchange simulation
- No options or futures support
- Basic optimization methods (grid, random)

## Future Enhancements

- Real historical data integration
- Advanced order types
- Multi-exchange support
- Machine learning optimization
- Real-time paper trading
- Portfolio optimization
- Risk parity strategies