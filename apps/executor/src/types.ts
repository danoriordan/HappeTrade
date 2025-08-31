import { Playbook } from '@prisma/client';

export enum JobType {
  EXECUTE_TRADE_CARD = 'EXECUTE_TRADE_CARD',
  CANCEL_ORDERS = 'CANCEL_ORDERS',
  CLOSE_POSITIONS = 'CLOSE_POSITIONS',
  RECONCILE_ORDERS = 'RECONCILE_ORDERS',
  PANIC = 'PANIC'
}

export interface JobData {
  type: JobType;
  tradeCardId?: string;
  userId: string;
  symbol?: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface JobResult {
  success: boolean;
  data?: any;
  error?: string;
  details?: Record<string, any>;
}

export interface ExecutionContext {
  userId: string;
  tradeCardId: string;
  symbol: string;
  playbook: Playbook;
  params: any;
  approvedAmount: number;
  leverage: number;
  environment: 'demo' | 'production';
}

export interface PreFlightCheckResult {
  passed: boolean;
  checks: {
    balance: boolean;
    margin: boolean;
    leverage: boolean;
    symbolValid: boolean;
    riskLimits: boolean;
  };
  details: {
    availableBalance?: number;
    requiredMargin?: number;
    maxAllowedLeverage?: number;
    currentPositionSize?: number;
    dailyLossRemaining?: number;
  };
  errors: string[];
}

export interface OrderExecutionResult {
  orderId: string;
  clientOrderId: string;
  status: 'submitted' | 'filled' | 'partial' | 'failed';
  filledQuantity?: number;
  averagePrice?: number;
  fee?: number;
  error?: string;
}

export interface GridExecutionPlan {
  symbol: string;
  gridLevels: GridLevel[];
  totalInvestment: number;
  leverage: number;
  stopLoss?: number;
  takeProfit?: number;
  marginMode: 'isolated' | 'cross';
}

export interface GridLevel {
  index: number;
  price: number;
  quantity: number;
  side: 'buy' | 'sell';
  clientOrderId: string;
}

export interface MomentumExecutionPlan {
  symbol: string;
  entryPrice: number;
  quantity: number;
  leverage: number;
  side: 'long' | 'short';
  stopLoss: number;
  takeProfitLevels: TakeProfitLevel[];
  marginMode: 'isolated' | 'cross';
}

export interface TakeProfitLevel {
  price: number;
  quantity: number;
  percentage: number;
}

export interface ReconciliationResult {
  matched: number;
  missing: number;
  extra: number;
  resubmitted: number;
  cancelled: number;
  errors: string[];
}