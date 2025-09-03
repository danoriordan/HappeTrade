import { PrismaClient, PeriodType, ExchangeEnv, Order, OrderStatus } from '@prisma/client'

export interface PerformanceMetrics {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRate: number
  totalPnL: number
  maxDrawdown: number
  sharpeRatio: number | null
  avgTradeReturn: number
  avgTradeDuration: number // in minutes
  lastTradeAt: Date | null
}

export interface TradeMetrics {
  entryPrice: number
  exitPrice: number
  side: 'BUY' | 'SELL'
  quantity: number
  entryTime: Date
  exitTime: Date
  pnl: number
  returnPct: number
  fees: number
}

export class PerformanceTracker {
  constructor(private prisma: PrismaClient) {}

  /**
   * Calculate performance metrics for a user
   */
  async calculateMetrics(
    userId: string,
    environment: ExchangeEnv,
    period: PeriodType
  ): Promise<PerformanceMetrics> {
    const startDate = this.getStartDate(period)
    
    // Get all completed orders for the user
    const orders = await this.prisma.order.findMany({
      where: {
        userId,
        status: {
          in: [OrderStatus.FILLED, OrderStatus.PARTIALLY_FILLED]
        },
        filledAt: {
          gte: startDate
        }
      },
      orderBy: {
        filledAt: 'asc'
      }
    })

    if (orders.length === 0) {
      return {
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        totalPnL: 0,
        maxDrawdown: 0,
        sharpeRatio: null,
        avgTradeReturn: 0,
        avgTradeDuration: 0,
        lastTradeAt: null
      }
    }

    // Group orders by trade card to calculate trade-level metrics
    const tradeMetrics = await this.calculateTradeMetrics(orders)
    
    // Calculate aggregate metrics
    const metrics = this.aggregateMetrics(tradeMetrics)
    
    // Store metrics in database
    await this.storeMetrics(userId, environment, period, metrics)
    
    return metrics
  }

  /**
   * Calculate trade-level metrics from orders
   */
  private async calculateTradeMetrics(orders: Order[]): Promise<TradeMetrics[]> {
    const tradesByCard = new Map<string, Order[]>()
    
    // Group orders by trade card
    for (const order of orders) {
      if (!order.tradeCardId) continue
      
      const trades = tradesByCard.get(order.tradeCardId) || []
      trades.push(order)
      tradesByCard.set(order.tradeCardId, trades)
    }
    
    const tradeMetrics: TradeMetrics[] = []
    
    for (const [, tradeOrders] of tradesByCard) {
      const buyOrders = tradeOrders.filter(o => o.side === 'BUY')
      const sellOrders = tradeOrders.filter(o => o.side === 'SELL')
      
      if (buyOrders.length > 0 && sellOrders.length > 0) {
        // Calculate average entry and exit prices
        const avgEntryPrice = this.calculateWeightedAverage(buyOrders)
        const avgExitPrice = this.calculateWeightedAverage(sellOrders)
        const totalQuantity = buyOrders.reduce((sum, o) => sum + o.filledQuantity, 0)
        const totalFees = tradeOrders.reduce((sum, o) => sum + (o.fee || 0), 0)
        
        const pnl = (avgExitPrice - avgEntryPrice) * totalQuantity - totalFees
        const returnPct = ((avgExitPrice - avgEntryPrice) / avgEntryPrice) * 100
        
        const entryTime = buyOrders[0]?.filledAt
        const exitTime = sellOrders[sellOrders.length - 1]?.filledAt
        
        if (!entryTime || !exitTime) continue
        
        tradeMetrics.push({
          entryPrice: avgEntryPrice,
          exitPrice: avgExitPrice,
          side: 'BUY', // Long trade
          quantity: totalQuantity,
          entryTime,
          exitTime,
          pnl,
          returnPct,
          fees: totalFees
        })
      }
    }
    
    return tradeMetrics
  }

  /**
   * Calculate weighted average price from orders
   */
  private calculateWeightedAverage(orders: Order[]): number {
    let totalValue = 0
    let totalQuantity = 0
    
    for (const order of orders) {
      const price = order.averagePrice || order.price || 0
      totalValue += price * order.filledQuantity
      totalQuantity += order.filledQuantity
    }
    
    return totalQuantity > 0 ? totalValue / totalQuantity : 0
  }

  /**
   * Aggregate trade metrics into performance metrics
   */
  private aggregateMetrics(trades: TradeMetrics[]): PerformanceMetrics {
    if (trades.length === 0) {
      return {
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        totalPnL: 0,
        maxDrawdown: 0,
        sharpeRatio: null,
        avgTradeReturn: 0,
        avgTradeDuration: 0,
        lastTradeAt: null
      }
    }
    
    const winningTrades = trades.filter(t => t.pnl > 0)
    const losingTrades = trades.filter(t => t.pnl <= 0)
    const totalPnL = trades.reduce((sum, t) => sum + t.pnl, 0)
    
    // Calculate max drawdown
    const maxDrawdown = this.calculateMaxDrawdown(trades)
    
    // Calculate Sharpe ratio
    const sharpeRatio = this.calculateSharpeRatio(trades)
    
    // Calculate average trade return
    const avgTradeReturn = trades.reduce((sum, t) => sum + t.returnPct, 0) / trades.length
    
    // Calculate average trade duration
    const avgTradeDuration = trades.reduce((sum, t) => {
      const duration = (t.exitTime.getTime() - t.entryTime.getTime()) / (1000 * 60)
      return sum + duration
    }, 0) / trades.length
    
    // Get last trade date
    const lastTrade = trades[trades.length - 1]
    const lastTradeAt = lastTrade ? lastTrade.exitTime : null
    
    return {
      totalTrades: trades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate: (winningTrades.length / trades.length) * 100,
      totalPnL,
      maxDrawdown,
      sharpeRatio,
      avgTradeReturn,
      avgTradeDuration,
      lastTradeAt
    }
  }

  /**
   * Calculate maximum drawdown from peak to trough
   */
  private calculateMaxDrawdown(trades: TradeMetrics[]): number {
    let peak = 0
    let maxDrawdown = 0
    let cumulativePnL = 0
    
    for (const trade of trades) {
      cumulativePnL += trade.pnl
      
      if (cumulativePnL > peak) {
        peak = cumulativePnL
      }
      
      const drawdown = peak - cumulativePnL
      const drawdownPct = peak > 0 ? (drawdown / peak) * 100 : 0
      
      if (drawdownPct > maxDrawdown) {
        maxDrawdown = drawdownPct
      }
    }
    
    return maxDrawdown
  }

  /**
   * Calculate Sharpe ratio (risk-adjusted returns)
   */
  private calculateSharpeRatio(trades: TradeMetrics[]): number | null {
    if (trades.length < 2) return null
    
    const returns = trades.map(t => t.returnPct)
    const avgReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length
    
    // Calculate standard deviation
    const squaredDiffs = returns.map(r => Math.pow(r - avgReturn, 2))
    const variance = squaredDiffs.reduce((sum, d) => sum + d, 0) / returns.length
    const stdDev = Math.sqrt(variance)
    
    if (stdDev === 0) return null
    
    // Annualized Sharpe ratio (assuming 252 trading days)
    const riskFreeRate = 0.02 // 2% annual risk-free rate
    const annualizedReturn = avgReturn * 252
    const annualizedStdDev = stdDev * Math.sqrt(252)
    
    return (annualizedReturn - riskFreeRate) / annualizedStdDev
  }

  /**
   * Store calculated metrics in database
   */
  private async storeMetrics(
    userId: string,
    environment: ExchangeEnv,
    period: PeriodType,
    metrics: PerformanceMetrics
  ): Promise<void> {
    await this.prisma.userPerformance.upsert({
      where: {
        userId_environment_period: {
          userId,
          environment,
          period
        }
      },
      update: {
        ...metrics,
        calculatedAt: new Date(),
        updatedAt: new Date()
      },
      create: {
        userId,
        environment,
        period,
        ...metrics,
        calculatedAt: new Date()
      }
    })
  }

  /**
   * Get start date for period
   */
  private getStartDate(period: PeriodType): Date {
    const now = new Date()
    
    switch (period) {
      case PeriodType.WEEK_1:
        return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      case PeriodType.MONTH_1:
        return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      case PeriodType.MONTH_3:
        return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
      case PeriodType.ALL_TIME:
        return new Date(0) // Beginning of time
      default:
        return new Date(0)
    }
  }

  /**
   * Check if user has suspicious patterns
   */
  async detectSuspiciousPatterns(
    userId: string,
    environment: ExchangeEnv
  ): Promise<{
    suspicious: boolean
    reasons: string[]
  }> {
    const reasons: string[] = []
    
    // Get recent performance
    const weekMetrics = await this.prisma.userPerformance.findUnique({
      where: {
        userId_environment_period: {
          userId,
          environment,
          period: PeriodType.WEEK_1
        }
      }
    })
    
    const monthMetrics = await this.prisma.userPerformance.findUnique({
      where: {
        userId_environment_period: {
          userId,
          environment,
          period: PeriodType.MONTH_1
        }
      }
    })
    
    if (!weekMetrics || !monthMetrics) {
      return { suspicious: false, reasons }
    }
    
    // Check for unrealistic win rate
    if (weekMetrics.winRate > 90 && weekMetrics.totalTrades > 5) {
      reasons.push('Unusually high win rate (>90%) in recent week')
    }
    
    // Check for sudden improvement
    if (monthMetrics.winRate < 30 && weekMetrics.winRate > 70) {
      reasons.push('Sudden improvement in performance')
    }
    
    // Check for minimal drawdown with high returns
    if (weekMetrics.totalPnL > 1000 && weekMetrics.maxDrawdown < 1) {
      reasons.push('High returns with minimal drawdown')
    }
    
    // Check for very short trade durations (potential exploitation)
    if (weekMetrics.avgTradeDuration < 5 && weekMetrics.totalTrades > 10) {
      reasons.push('Very short average trade duration (<5 minutes)')
    }
    
    return {
      suspicious: reasons.length > 0,
      reasons
    }
  }

  /**
   * Get performance summary for display
   */
  async getPerformanceSummary(
    userId: string,
    environment: ExchangeEnv
  ): Promise<{
    week: PerformanceMetrics | null
    month: PerformanceMetrics | null
    quarter: PerformanceMetrics | null
    allTime: PerformanceMetrics | null
  }> {
    const [week, month, quarter, allTime] = await Promise.all([
      this.prisma.userPerformance.findUnique({
        where: {
          userId_environment_period: { userId, environment, period: PeriodType.WEEK_1 }
        }
      }),
      this.prisma.userPerformance.findUnique({
        where: {
          userId_environment_period: { userId, environment, period: PeriodType.MONTH_1 }
        }
      }),
      this.prisma.userPerformance.findUnique({
        where: {
          userId_environment_period: { userId, environment, period: PeriodType.MONTH_3 }
        }
      }),
      this.prisma.userPerformance.findUnique({
        where: {
          userId_environment_period: { userId, environment, period: PeriodType.ALL_TIME }
        }
      })
    ])
    
    return {
      week: week ? this.mapToMetrics(week) : null,
      month: month ? this.mapToMetrics(month) : null,
      quarter: quarter ? this.mapToMetrics(quarter) : null,
      allTime: allTime ? this.mapToMetrics(allTime) : null
    }
  }

  private mapToMetrics(data: any): PerformanceMetrics {
    return {
      totalTrades: data.totalTrades,
      winningTrades: data.winningTrades,
      losingTrades: data.losingTrades,
      winRate: data.winRate,
      totalPnL: data.totalPnL,
      maxDrawdown: data.maxDrawdown,
      sharpeRatio: data.sharpeRatio,
      avgTradeReturn: data.avgTradeReturn,
      avgTradeDuration: data.avgTradeDuration,
      lastTradeAt: data.lastTradeAt
    }
  }
}