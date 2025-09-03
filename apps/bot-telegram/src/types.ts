import { Context, SessionFlavor } from 'grammy'
import { ConversationFlavor } from '@grammyjs/conversations'
import { HydrateFlavor } from '@grammyjs/hydrate'
import { I18nFlavor } from '@grammyjs/i18n'

// Session data structure
export interface SessionData {
  userId?: string
  telegramId: number
  username?: string
  currentTradeCard?: string
  approvalFlow?: ApprovalFlowState
  executionJobId?: string
  executingTradeCardId?: string
  settings: UserSettings
  lastActivity: Date
  rateLimit?: {
    count: number
    resetAt: Date
  }
  expectingProdConfirmation?: boolean
  expectingTradeAmount?: string
  awaitingGraduationConfirm?: boolean
  authToken?: string
}

export interface UserSettings {
  notifications: boolean
  language: string
  timezone: string
  compactMode: boolean
  showPrices: boolean
}

export interface ApprovalFlowState {
  tradeCardId: string
  step: 'VIEW' | 'SIMULATE' | 'AMOUNT' | 'CONFIRM' | 'EXECUTE'
  simulationResult?: SimulationResult
  selectedAmount?: number
  confirmCode?: string
  expiresAt: Date
}

export interface SimulationResult {
  orderCount: number
  totalVolume: number
  marginRequired: number
  estimatedFees: number
  bestCase: number
  bestCasePct: number
  expected: number
  expectedPct: number
  breakEvenTime: string
  maxLoss: number
  maxLossPct: number
  liquidationPrice: number
}

// Enhanced context type with all flavors
export type MyContext = HydrateFlavor<
  Context & 
  SessionFlavor<SessionData> & 
  ConversationFlavor & 
  I18nFlavor & {
    config: typeof import('./config').config
  }
>

// Alert types
export interface FillEvent {
  symbol: string
  side: 'BUY' | 'SELL'
  price: number
  quantity: number
  timestamp: Date
  pnl: number
  positionId: string
}

export interface StopLossEvent {
  symbol: string
  exitPrice: number
  loss: number
  lossPct: number
  reason: string
  tradeId: string
}

export interface TakeProfitEvent {
  symbol: string
  exitPrice: number
  profit: number
  profitPct: number
  partial: boolean
  percentageClosed?: number
  positionId: string
  tradeId: string
}

export interface DailySummary {
  pnl: number
  pnlPct: number
  tradesCompleted: number
  winRate: number
  avgWin: number
  avgLoss: number
  portfolioValue: number
  openPositions: number
  availableBalance: number
  marginUsagePct: number
  bestTrade: {
    symbol: string
    profit: number
  }
  worstTrade?: {
    symbol: string
    loss: number
  }
}

export interface Balance {
  available: number
  usedMargin: number
  total: number
}

export interface MessageState {
  content: string
  keyboard?: any
  updatedAt: Date
}