import { Job } from 'bullmq';

// Job names for different queue operations
export enum JobName {
  // Order execution jobs
  EXECUTE_MARKET_ORDER = 'execute_market_order',
  EXECUTE_LIMIT_ORDER = 'execute_limit_order',
  EXECUTE_GRID_ORDERS = 'execute_grid_orders',
  CANCEL_ORDER = 'cancel_order',
  CANCEL_ALL_ORDERS = 'cancel_all_orders',
  
  // Position management
  CLOSE_POSITION = 'close_position',
  UPDATE_STOP_LOSS = 'update_stop_loss',
  UPDATE_TAKE_PROFIT = 'update_take_profit',
  
  // Trade card lifecycle
  EXECUTE_TRADE_CARD = 'execute_trade_card',
  CANCEL_TRADE_CARD = 'cancel_trade_card',
  
  // Emergency actions
  PANIC_CLOSE_ALL = 'panic_close_all',
}

// Base job data that all jobs share
export interface BaseJobData {
  userId: string;
  tradeCardId?: string;
  idempotencyKey: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

// Market order job data
export interface MarketOrderJobData extends BaseJobData {
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  leverage?: number;
  stopLoss?: number;
  takeProfit?: number;
  reduceOnly?: boolean;
}

// Limit order job data
export interface LimitOrderJobData extends BaseJobData {
  symbol: string;
  side: 'buy' | 'sell';
  price: number;
  quantity: number;
  leverage?: number;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY';
  postOnly?: boolean;
  stopLoss?: number;
  takeProfit?: number;
}

// Grid orders job data (for neutral grid strategy)
export interface GridOrdersJobData extends BaseJobData {
  symbol: string;
  gridLevels: Array<{
    price: number;
    quantity: number;
    side: 'buy' | 'sell';
  }>;
  leverage: number;
  stopLoss?: number;
  takeProfit?: number;
}

// Cancel order job data
export interface CancelOrderJobData extends BaseJobData {
  orderId?: string;
  clientOrderId?: string;
  symbol?: string;
}

// Cancel all orders job data
export interface CancelAllOrdersJobData extends BaseJobData {
  symbol?: string;
  side?: 'buy' | 'sell';
}

// Close position job data
export interface ClosePositionJobData extends BaseJobData {
  symbol: string;
  side?: 'long' | 'short';
  quantity?: number; // Optional, close entire position if not specified
}

// Execute trade card job data
export interface ExecuteTradeCardJobData extends BaseJobData {
  tradeCardId: string;
  approvedAmount: number;
  playbook: 'neutral_grid' | 'momentum';
  params: Record<string, any>;
}

// Panic close all job data
export interface PanicCloseAllJobData extends BaseJobData {
  reason: string;
  closePositions: boolean;
  cancelOrders: boolean;
}

// Job data union type
export type JobData = 
  | MarketOrderJobData
  | LimitOrderJobData
  | GridOrdersJobData
  | CancelOrderJobData
  | CancelAllOrdersJobData
  | ClosePositionJobData
  | ExecuteTradeCardJobData
  | PanicCloseAllJobData;

// Job result types
export interface JobResult {
  success: boolean;
  orderId?: string;
  orderIds?: string[];
  message?: string;
  error?: string;
  details?: any;
}

// Job status for tracking
export interface JobStatus {
  jobId: string;
  name: string;
  status: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'paused';
  progress?: number;
  result?: JobResult;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
  attemptsMade?: number;
  finishedAt?: Date;
}

// Queue metrics
export interface QueueMetrics {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
  averageProcessingTime?: number;
  throughput?: number;
}

// Type guards
export function isMarketOrderJob(job: Job): job is Job<MarketOrderJobData> {
  return job.name === JobName.EXECUTE_MARKET_ORDER;
}

export function isLimitOrderJob(job: Job): job is Job<LimitOrderJobData> {
  return job.name === JobName.EXECUTE_LIMIT_ORDER;
}

export function isGridOrdersJob(job: Job): job is Job<GridOrdersJobData> {
  return job.name === JobName.EXECUTE_GRID_ORDERS;
}

export function isExecuteTradeCardJob(job: Job): job is Job<ExecuteTradeCardJobData> {
  return job.name === JobName.EXECUTE_TRADE_CARD;
}

export function isPanicCloseAllJob(job: Job): job is Job<PanicCloseAllJobData> {
  return job.name === JobName.PANIC_CLOSE_ALL;
}