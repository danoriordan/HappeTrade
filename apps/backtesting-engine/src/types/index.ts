import { z } from 'zod';
import Decimal from 'decimal.js';

// Market data types
export interface MarketBar {
  symbol: string;
  timestamp: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  vwap?: number;
  bid?: number;
  ask?: number;
  spread?: number;
  volatility?: number;
  fundingRate?: number;
}

// Order types
export interface Order {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit' | 'stop' | 'stop_limit';
  quantity: number;
  price: number;
  stopPrice?: number;
  status: 'pending' | 'submitted' | 'filled' | 'partial' | 'cancelled' | 'rejected';
  filledQuantity: number;
  filledPrice: number;
  commission: number;
  slippage: number;
  timestamp: Date;
  metadata?: Record<string, any>;
}

// Position types
export interface Position {
  symbol: string;
  side: 'long' | 'short';
  quantity: number;
  entryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnL: number;
  realizedPnL: number;
  openTime: Date;
  closeTime?: Date;
  stopLoss?: number;
  takeProfit?: number;
}

// Signal types
export interface Signal {
  symbol: string;
  action: 'buy' | 'sell' | 'close' | 'hold';
  quantity: number;
  orderType: 'market' | 'limit' | 'stop';
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  confidence: number;
  reason?: string;
  metadata?: Record<string, any>;
}

// Strategy interface
export interface TradingStrategy {
  name: string;
  version: string;
  parameters: Record<string, any>;
  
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

export interface StrategyConfig {
  symbols: string[];
  parameters: Record<string, any>;
  lookbackPeriod?: number;
  warmupPeriod?: number;
}

// Portfolio interface
export interface Portfolio {
  cash: number;
  equity: number;
  positions: Map<string, Position>;
  openOrders: Order[];
  closedPositions: Position[];
  transactions: Order[];
  
  getPosition(symbol: string): Position | undefined;
  getValue(): number;
  getExposure(): number;
  getMargin(): number;
}

// Backtest configuration
export const BacktestConfigSchema = z.object({
  strategy: z.string(),
  symbols: z.array(z.string()),
  startDate: z.date(),
  endDate: z.date(),
  initialCapital: z.number().positive(),
  leverage: z.number().min(1).max(100).default(1),
  commission: z.number().min(0).max(0.01).default(0.001),
  slippage: z.number().min(0).max(0.01).default(0.0001),
  spread: z.number().min(0).max(0.01).default(0.0001),
  minOrderSize: z.number().positive().default(1),
  maxPositions: z.number().positive().default(10),
  riskPerTrade: z.number().min(0.001).max(0.1).default(0.02),
  dataFrequency: z.enum(['1m', '5m', '15m', '30m', '1h', '4h', '1d']).default('5m'),
  warmupBars: z.number().min(0).default(100)
});

export type BacktestConfig = z.infer<typeof BacktestConfigSchema>;

// Backtest results
export interface BacktestResult {
  id: string;
  strategy: string;
  config: BacktestConfig;
  startDate: Date;
  endDate: Date;
  status: 'running' | 'completed' | 'failed';
  
  // Performance metrics
  metrics: BacktestMetrics;
  
  // Trade history
  trades: Trade[];
  
  // Equity curve
  equityCurve: EquityPoint[];
  
  // Drawdown series
  drawdownSeries: DrawdownPoint[];
  
  // Monthly returns
  monthlyReturns: MonthlyReturn[];
  
  // Error if failed
  error?: string;
}

export interface BacktestMetrics {
  // Returns
  totalReturn: number;
  totalReturnPct: number;
  annualizedReturn: number;
  cagr: number;
  
  // Risk metrics
  volatility: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  informationRatio: number;
  
  // Drawdown metrics
  maxDrawdown: number;
  maxDrawdownDuration: number;
  averageDrawdown: number;
  drawdownRecoveryTime: number;
  
  // Trade statistics
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  expectancy: number;
  payoffRatio: number;
  
  // Risk metrics
  valueAtRisk95: number;
  conditionalVaR95: number;
  beta: number;
  alpha: number;
  
  // Efficiency metrics
  tradesPerDay: number;
  exposureTime: number;
  turnover: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
}

export interface Trade {
  id: string;
  symbol: string;
  entryTime: Date;
  exitTime: Date;
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  pnl: number;
  pnlPct: number;
  commission: number;
  slippage: number;
  duration: number;
  mae: number; // Maximum Adverse Excursion
  mfe: number; // Maximum Favorable Excursion
}

export interface EquityPoint {
  timestamp: Date;
  equity: number;
  cash: number;
  positionValue: number;
  drawdown: number;
  drawdownPct: number;
}

export interface DrawdownPoint {
  timestamp: Date;
  drawdown: number;
  drawdownPct: number;
  duration: number;
}

export interface MonthlyReturn {
  year: number;
  month: number;
  return: number;
  trades: number;
  winRate: number;
}

// Transaction costs
export interface TransactionCosts {
  commission: number;
  slippage: number;
  marketImpact: number;
  spread: number;
  funding: number;
  total: number;
}

// Optimization types
export interface OptimizationConfig {
  strategy: string;
  parameterSpace: ParameterSpace;
  objective: 'sharpe' | 'returns' | 'calmar' | 'sortino' | 'profit_factor';
  method: 'grid' | 'random' | 'bayesian';
  iterations?: number;
  parallelJobs?: number;
}

export interface ParameterSpace {
  [key: string]: {
    type: 'continuous' | 'discrete' | 'categorical';
    min?: number;
    max?: number;
    step?: number;
    values?: any[];
  };
}

export interface OptimizationResult {
  bestParams: Record<string, any>;
  bestScore: number;
  iterations: ParameterIteration[];
  convergence: number[];
}

export interface ParameterIteration {
  params: Record<string, any>;
  score: number;
  metrics: BacktestMetrics;
}

// Validation types
export interface ValidationConfig {
  type: 'time_series_cv' | 'walk_forward' | 'monte_carlo';
  nSplits?: number;
  testSize?: number;
  gap?: number;
}

export interface ValidationResult {
  meanScore: number;
  stdScore: number;
  scores: number[];
  isOverfit: boolean;
  stability: number;
}