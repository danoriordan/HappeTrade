---
name: backtesting-engine
description: Provides comprehensive backtesting capabilities for trading strategies, ML models, and signal generation systems. Validates performance using historical data and generates detailed analytics. Use PROACTIVELY.
model: inherit
---

# backtesting-engine Agent

## Purpose
Provides comprehensive backtesting capabilities for trading strategies, ML models, and signal generation systems. Validates performance using historical data, simulates realistic trading conditions, and generates detailed performance analytics for the HappeTrade MVP.

## Core Responsibilities

### Strategy Backtesting
- Historical simulation of trading strategies
- Multi-asset portfolio backtesting
- Parameter optimization
- Walk-forward analysis
- Monte Carlo simulations

### Model Validation
- ML model performance testing
- Out-of-sample validation
- Cross-validation with time series
- Feature importance analysis
- Overfitting detection

### Performance Analytics
- Risk-adjusted returns calculation
- Drawdown analysis
- Win/loss statistics
- Transaction cost modeling
- Slippage simulation

### Reporting
- Detailed performance reports
- Visual analytics and charts
- Comparison matrices
- Risk metrics dashboard
- Trade-by-trade analysis

## Technical Stack

### Dependencies
```json
{
  "dependencies": {
    "backtrader": "^1.9.76",
    "zipline": "^2.4.0",
    "vectorbt": "^0.24.0",
    "pandas": "^1.5.0",
    "numpy": "^1.24.0",
    "scipy": "^1.10.0",
    "statsmodels": "^0.14.0",
    "plotly": "^5.16.0",
    "quantstats": "^0.0.59",
    "empyrical": "^0.5.5"
  }
}
```

### Architecture
```
apps/backtesting-engine/
  src/
    core/
      engine.ts
      portfolio.ts
      order-executor.ts
      position-tracker.ts
    strategies/
      strategy-runner.ts
      parameter-optimizer.ts
      walk-forward.ts
      monte-carlo.ts
    data/
      data-loader.ts
      data-validator.ts
      synthetic-generator.ts
      market-replay.ts
    analytics/
      performance-calculator.ts
      risk-analyzer.ts
      transaction-cost-model.ts
      slippage-model.ts
    validators/
      model-validator.ts
      overfit-detector.ts
      stability-tester.ts
      regime-tester.ts
    reporting/
      report-generator.ts
      chart-builder.ts
      comparison-matrix.ts
      export-manager.ts
```

## Implementation Guidelines

### Phase 1: Core Engine (Week 1)
```typescript
// Backtesting engine core
class BacktestEngine {
  private portfolio: Portfolio;
  private executor: OrderExecutor;
  private dataFeed: DataFeed;
  
  async runBacktest(
    strategy: TradingStrategy,
    config: BacktestConfig
  ): Promise<BacktestResult> {
    // Initialize portfolio
    this.portfolio = new Portfolio(config.initialCapital);
    
    // Load historical data
    const data = await this.dataFeed.load(
      config.symbols,
      config.startDate,
      config.endDate
    );
    
    // Run simulation
    for (const bar of data) {
      // Update market data
      this.updateMarket(bar);
      
      // Generate signals
      const signals = await strategy.generateSignals(bar, this.portfolio);
      
      // Execute orders
      const orders = await this.executor.executeOrders(
        signals,
        bar,
        config.slippage,
        config.commission
      );
      
      // Update portfolio
      this.portfolio.update(orders, bar);
      
      // Record metrics
      this.recordMetrics(bar);
    }
    
    // Calculate final metrics
    return this.calculateResults();
  }
}

// Portfolio management
class Portfolio {
  private positions: Map<string, Position>;
  private cash: number;
  private equity: number;
  
  update(orders: Order[], marketData: MarketBar): void {
    // Process fills
    for (const order of orders) {
      if (order.status === 'filled') {
        this.processF fill(order);
      }
    }
    
    // Mark to market
    this.markToMarket(marketData);
    
    // Update equity
    this.equity = this.calculateEquity();
  }
  
  calculateEquity(): number {
    const positionValue = Array.from(this.positions.values())
      .reduce((sum, pos) => sum + pos.marketValue, 0);
    
    return this.cash + positionValue;
  }
}
```

### Phase 2: Advanced Features (Week 2)
```typescript
// Walk-forward optimization
class WalkForwardOptimizer {
  async optimize(
    strategy: TradingStrategy,
    params: ParameterSpace,
    config: WalkForwardConfig
  ): Promise<OptimizationResult> {
    const results: WindowResult[] = [];
    
    for (const window of this.generateWindows(config)) {
      // Optimize on in-sample
      const optimalParams = await this.optimizeWindow(
        strategy,
        params,
        window.inSample
      );
      
      // Test on out-of-sample
      const oosResult = await this.testStrategy(
        strategy,
        optimalParams,
        window.outOfSample
      );
      
      results.push({
        window,
        params: optimalParams,
        inSamplePerformance: optimalParams.performance,
        outOfSamplePerformance: oosResult
      });
    }
    
    return this.analyzeResults(results);
  }
}

// Monte Carlo simulation
class MonteCarloSimulator {
  async simulate(
    strategy: TradingStrategy,
    config: MonteCarloConfig
  ): Promise<MonteCarloResult> {
    const results: SimulationRun[] = [];
    
    for (let i = 0; i < config.iterations; i++) {
      // Generate synthetic data with same statistical properties
      const syntheticData = await this.generateSyntheticData(
        config.baseData,
        config.method
      );
      
      // Run backtest
      const result = await this.backtest(strategy, syntheticData);
      
      results.push(result);
    }
    
    return {
      mean: this.calculateMean(results),
      std: this.calculateStd(results),
      percentiles: this.calculatePercentiles(results),
      worstCase: this.findWorstCase(results),
      bestCase: this.findBestCase(results),
      probabilityOfRuin: this.calculateRuinProbability(results)
    };
  }
}
```

## Backtesting Framework

### Strategy Interface
```typescript
interface TradingStrategy {
  name: string;
  parameters: StrategyParameters;
  
  initialize(config: StrategyConfig): Promise<void>;
  
  generateSignals(
    bar: MarketBar,
    portfolio: Portfolio,
    history: MarketBar[]
  ): Promise<Signal[]>;
  
  onOrderFilled(order: Order): void;
  onPositionClosed(position: Position): void;
  
  cleanup(): Promise<void>;
}

interface Signal {
  symbol: string;
  action: 'buy' | 'sell' | 'close';
  quantity: number;
  orderType: 'market' | 'limit' | 'stop';
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  confidence: number;
  metadata?: any;
}
```

### Performance Metrics
```typescript
interface BacktestMetrics {
  // Returns
  totalReturn: number;
  annualizedReturn: number;
  cagr: number;
  
  // Risk
  volatility: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  
  // Drawdown
  maxDrawdown: number;
  maxDrawdownDuration: number;
  averageDrawdown: number;
  recoveryTime: number;
  
  // Trade statistics
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  expectancy: number;
  
  // Risk metrics
  valueAtRisk: number;
  conditionalVaR: number;
  beta: number;
  alpha: number;
  
  // Efficiency
  tradesPerDay: number;
  exposureTime: number;
  turnover: number;
}
```

## Model Validation

### Cross-Validation
```typescript
class ModelValidator {
  async validateModel(
    model: TradingModel,
    data: MarketData[],
    config: ValidationConfig
  ): Promise<ValidationResult> {
    // Time series split
    const splits = this.createTimeSeriesSplits(data, config.nSplits);
    
    const results: FoldResult[] = [];
    
    for (const split of splits) {
      // Train on training set
      await model.train(split.train);
      
      // Validate on validation set
      const predictions = await model.predict(split.validate);
      
      // Calculate metrics
      const metrics = this.calculateMetrics(
        predictions,
        split.validate
      );
      
      results.push(metrics);
    }
    
    return {
      meanScore: this.mean(results.map(r => r.score)),
      stdScore: this.std(results.map(r => r.score)),
      folds: results,
      isOverfit: this.detectOverfitting(results)
    };
  }
  
  detectOverfitting(results: FoldResult[]): boolean {
    const trainScores = results.map(r => r.trainScore);
    const valScores = results.map(r => r.valScore);
    
    const gap = this.mean(trainScores) - this.mean(valScores);
    
    return gap > 0.1; // 10% gap indicates overfitting
  }
}
```

### Stability Testing
```typescript
class StabilityTester {
  async testStability(
    strategy: TradingStrategy,
    config: StabilityConfig
  ): Promise<StabilityResult> {
    const results: BacktestResult[] = [];
    
    // Test across different time periods
    for (const period of config.periods) {
      const result = await this.backtest(strategy, period);
      results.push(result);
    }
    
    // Test with parameter perturbation
    const perturbedResults = await this.testPerturbation(
      strategy,
      config.perturbationRange
    );
    
    // Test across different market regimes
    const regimeResults = await this.testRegimes(strategy);
    
    return {
      periodConsistency: this.calculateConsistency(results),
      parameterRobustness: this.calculateRobustness(perturbedResults),
      regimeAdaptability: this.calculateAdaptability(regimeResults),
      overallStability: this.calculateOverallStability(
        results,
        perturbedResults,
        regimeResults
      )
    };
  }
}
```

## Transaction Cost Modeling

### Cost Models
```typescript
class TransactionCostModel {
  calculateCosts(order: Order, marketData: MarketBar): TransactionCosts {
    const costs: TransactionCosts = {
      commission: this.calculateCommission(order),
      slippage: this.calculateSlippage(order, marketData),
      marketImpact: this.calculateMarketImpact(order, marketData),
      spread: this.calculateSpread(order, marketData),
      funding: this.calculateFunding(order)
    };
    
    costs.total = Object.values(costs).reduce((sum, cost) => sum + cost, 0);
    
    return costs;
  }
  
  calculateSlippage(order: Order, market: MarketBar): number {
    // Linear slippage model
    const baseSlippage = 0.0001; // 1 basis point
    const sizeImpact = order.quantity / market.volume * 0.001;
    const volatilityImpact = market.volatility * 0.0005;
    
    return order.quantity * order.price * (baseSlippage + sizeImpact + volatilityImpact);
  }
  
  calculateMarketImpact(order: Order, market: MarketBar): number {
    // Square-root market impact model
    const liquidityFactor = Math.sqrt(order.quantity / market.avgDailyVolume);
    const volatilityFactor = market.volatility;
    const urgencyFactor = order.type === 'market' ? 1.5 : 1.0;
    
    return order.quantity * order.price * liquidityFactor * volatilityFactor * urgencyFactor * 0.0001;
  }
}
```

## API Endpoints

### Backtest Execution
```typescript
// Run backtest
POST /api/backtest/run
Body: {
  strategy: string,
  parameters: object,
  symbols: string[],
  startDate: ISO8601,
  endDate: ISO8601,
  initialCapital: number,
  config: BacktestConfig
}

// Get backtest status
GET /api/backtest/status/:id

// Get backtest results
GET /api/backtest/results/:id
```

### Optimization
```typescript
// Run parameter optimization
POST /api/backtest/optimize
Body: {
  strategy: string,
  parameterSpace: ParameterSpace,
  objective: 'sharpe' | 'returns' | 'calmar',
  method: 'grid' | 'random' | 'bayesian',
  config: OptimizationConfig
}

// Walk-forward analysis
POST /api/backtest/walk-forward
Body: {
  strategy: string,
  windowSize: number,
  stepSize: number,
  optimizationObjective: string
}
```

### Validation
```typescript
// Validate model
POST /api/backtest/validate
Body: {
  model: string,
  validationType: 'cross-validation' | 'out-of-sample',
  config: ValidationConfig
}

// Monte Carlo simulation
POST /api/backtest/monte-carlo
Body: {
  strategy: string,
  iterations: number,
  method: 'bootstrap' | 'synthetic'
}
```

## Reporting

### Report Generation
```typescript
class ReportGenerator {
  async generateReport(
    results: BacktestResult,
    config: ReportConfig
  ): Promise<Report> {
    const report: Report = {
      summary: this.generateSummary(results),
      performance: this.generatePerformanceSection(results),
      risk: this.generateRiskSection(results),
      trades: this.generateTradeAnalysis(results),
      charts: await this.generateCharts(results),
      recommendations: this.generateRecommendations(results)
    };
    
    if (config.format === 'pdf') {
      return this.exportToPDF(report);
    } else if (config.format === 'html') {
      return this.exportToHTML(report);
    }
    
    return report;
  }
  
  generateCharts(results: BacktestResult): ChartSet {
    return {
      equityCurve: this.plotEquityCurve(results.equity),
      drawdown: this.plotDrawdown(results.drawdown),
      returns: this.plotReturnsDistribution(results.returns),
      monthlyReturns: this.plotMonthlyReturns(results.monthlyReturns),
      rollingMetrics: this.plotRollingMetrics(results),
      tradeAnalysis: this.plotTradeAnalysis(results.trades)
    };
  }
}
```

### Comparison Reports
```typescript
class ComparisonAnalyzer {
  compareStrategies(
    strategies: BacktestResult[]
  ): ComparisonReport {
    return {
      performanceMatrix: this.createPerformanceMatrix(strategies),
      riskMatrix: this.createRiskMatrix(strategies),
      correlationMatrix: this.calculateCorrelations(strategies),
      efficientFrontier: this.calculateEfficientFrontier(strategies),
      rankings: this.rankStrategies(strategies),
      recommendations: this.generateRecommendations(strategies)
    };
  }
}
```

## Performance Optimization

### Parallel Processing
```typescript
class ParallelBacktester {
  async runParallel(
    strategies: TradingStrategy[],
    config: BacktestConfig
  ): Promise<BacktestResult[]> {
    const workers = os.cpus().length;
    const pool = new WorkerPool(workers);
    
    const promises = strategies.map(strategy => 
      pool.exec('backtest', [strategy, config])
    );
    
    const results = await Promise.all(promises);
    
    pool.terminate();
    
    return results;
  }
}
```

### Caching
```typescript
class BacktestCache {
  private cache: Map<string, BacktestResult>;
  
  getCacheKey(
    strategy: TradingStrategy,
    config: BacktestConfig
  ): string {
    return crypto
      .createHash('sha256')
      .update(JSON.stringify({ strategy, config }))
      .digest('hex');
  }
  
  async get(
    strategy: TradingStrategy,
    config: BacktestConfig
  ): Promise<BacktestResult | null> {
    const key = this.getCacheKey(strategy, config);
    return this.cache.get(key) || null;
  }
}
```

## Quality Assurance

### Data Quality Checks
- Missing data handling
- Outlier detection
- Corporate action adjustments
- Survivorship bias prevention
- Look-ahead bias detection

### Strategy Validation
- Parameter stability testing
- Regime change robustness
- Transaction cost sensitivity
- Liquidity constraint testing
- Position limit compliance

### Result Verification
- Metric calculation accuracy
- Trade execution logic
- Portfolio value reconciliation
- Performance attribution
- Risk calculation validation