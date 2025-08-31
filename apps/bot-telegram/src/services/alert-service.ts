import { Bot } from 'grammy'
import Redis from 'ioredis'
import { logger } from '@happetrade/shared-utils'
import { config } from '../config.js'
import { prisma } from '../db.js'
import { formatCurrency, formatPercent, formatTime } from '../utils/formatters.js'
import type { 
  FillEvent, 
  StopLossEvent, 
  TakeProfitEvent,
  DailySummary 
} from '../types.js'

export class AlertService {
  private bot: Bot
  private redis: Redis
  private subscriber: Redis
  private isRunning: boolean = false
  
  constructor() {
    this.bot = new Bot(config.BOT_TOKEN)
    this.redis = new Redis(config.REDIS_URL)
    this.subscriber = new Redis(config.REDIS_URL)
  }
  
  async start(): Promise<void> {
    this.isRunning = true
    
    // Subscribe to Redis channels for real-time events
    await this.subscriber.subscribe(
      'alerts:fills',
      'alerts:sl',
      'alerts:tp',
      'alerts:breaker',
      'alerts:opportunities'
    )
    
    this.subscriber.on('message', this.handleMessage.bind(this))
    
    // Schedule daily summary
    this.scheduleDailySummary()
    
    logger.info('Alert service started')
  }
  
  async stop(): Promise<void> {
    this.isRunning = false
    await this.subscriber.unsubscribe()
    await this.subscriber.quit()
    await this.redis.quit()
    logger.info('Alert service stopped')
  }
  
  private async handleMessage(channel: string, message: string): Promise<void> {
    try {
      const data = JSON.parse(message)
      
      switch (channel) {
        case 'alerts:fills':
          await this.sendFillAlert(data)
          break
        case 'alerts:sl':
          await this.sendStopLossAlert(data)
          break
        case 'alerts:tp':
          await this.sendTakeProfitAlert(data)
          break
        case 'alerts:breaker':
          await this.sendBreakerAlert(data)
          break
        case 'alerts:opportunities':
          await this.sendOpportunityAlert(data)
          break
      }
    } catch (error) {
      logger.error('Failed to handle alert message:', error)
    }
  }
  
  async sendFillAlert(event: FillEvent & { userId: string }): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: event.userId }
      })
      
      if (!user?.telegramId) return
      
      const message = `
*Order Filled*

Symbol: ${event.symbol}
Side: ${event.side}
Price: $${event.price.toFixed(2)}
Quantity: ${event.quantity}
Time: ${formatTime(event.timestamp)}

Position P&L: ${event.pnl >= 0 ? '+' : ''}${formatCurrency(event.pnl)}
      `.trim()
      
      await this.bot.api.sendMessage(user.telegramId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: 'View Position', callback_data: `pos_view_${event.positionId}` }
          ]]
        }
      })
      
      logger.debug('Fill alert sent', { userId: event.userId, symbol: event.symbol })
    } catch (error) {
      logger.error('Failed to send fill alert:', error)
    }
  }
  
  async sendStopLossAlert(event: StopLossEvent & { userId: string }): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: event.userId }
      })
      
      if (!user?.telegramId) return
      
      const message = `
*STOP LOSS HIT*

Symbol: ${event.symbol}
Exit Price: $${event.exitPrice.toFixed(2)}
Loss: -${formatCurrency(Math.abs(event.loss))} (${formatPercent(event.lossPct)})

Position closed to prevent further losses.
Reason: ${event.reason}
      `.trim()
      
      await this.bot.api.sendMessage(user.telegramId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: 'View Summary', callback_data: `trade_summary_${event.tradeId}` },
            { text: 'New Opportunity', callback_data: 'opportunities_new' }
          ]]
        }
      })
      
      logger.info('Stop loss alert sent', { userId: event.userId, symbol: event.symbol, loss: event.loss })
    } catch (error) {
      logger.error('Failed to send stop loss alert:', error)
    }
  }
  
  async sendTakeProfitAlert(event: TakeProfitEvent & { userId: string }): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: event.userId }
      })
      
      if (!user?.telegramId) return
      
      const message = `
*TAKE PROFIT HIT*

Symbol: ${event.symbol}
Exit Price: $${event.exitPrice.toFixed(2)}
Profit: +${formatCurrency(event.profit)} (${formatPercent(event.profitPct)})
${event.partial ? `Closed: ${event.percentageClosed}% of position` : 'Position fully closed'}

${event.partial ? 'Remaining position continues to run.' : 'Great trade!'}
      `.trim()
      
      await this.bot.api.sendMessage(user.telegramId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: event.partial 
            ? [[
                { text: 'View Position', callback_data: `pos_view_${event.positionId}` },
                { text: 'Close Rest', callback_data: `pos_close_${event.positionId}` }
              ]]
            : [[
                { text: 'View Summary', callback_data: `trade_summary_${event.tradeId}` },
                { text: 'New Opportunity', callback_data: 'opportunities_new' }
              ]]
        }
      })
      
      logger.info('Take profit alert sent', { userId: event.userId, symbol: event.symbol, profit: event.profit })
    } catch (error) {
      logger.error('Failed to send take profit alert:', error)
    }
  }
  
  async sendBreakerAlert(data: any): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: data.userId }
      })
      
      if (!user?.telegramId) return
      
      const message = `
*CIRCUIT BREAKER TRIGGERED*

Type: ${data.breakerType}
Reason: ${data.reason}

Trading has been automatically paused.
Current Loss: ${formatCurrency(Math.abs(data.currentLoss))}
Limit: ${formatCurrency(data.limit)}

Please review your positions and risk policy before resuming.
      `.trim()
      
      await this.bot.api.sendMessage(user.telegramId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: 'View Positions', callback_data: 'positions_list' },
            { text: 'Edit Policy', callback_data: 'policy_edit' }
          ]]
        }
      })
      
      logger.warn('Circuit breaker alert sent', { userId: data.userId, type: data.breakerType })
    } catch (error) {
      logger.error('Failed to send breaker alert:', error)
    }
  }
  
  async sendOpportunityAlert(data: any): Promise<void> {
    try {
      const user = await prisma.user.findUnique({
        where: { id: data.userId }
      })
      
      if (!user?.telegramId) return
      
      const emoji = data.playbook === 'NEUTRAL_GRID' ? '⚖️' : '📈'
      const strategy = data.playbook === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'
      
      const message = `
${emoji} *New Opportunity Available*

${data.symbol} - ${strategy}
Confidence: ${formatPercent(data.confidence)}
Required: ${formatCurrency(data.marginRequired)}

Check it out before it expires!
      `.trim()
      
      await this.bot.api.sendMessage(user.telegramId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: 'View Opportunity', callback_data: `tc_view_${data.tradeCardId}` },
            { text: 'Dismiss', callback_data: `tc_dismiss_${data.tradeCardId}` }
          ]]
        }
      })
      
      logger.info('Opportunity alert sent', { userId: data.userId, symbol: data.symbol })
    } catch (error) {
      logger.error('Failed to send opportunity alert:', error)
    }
  }
  
  private scheduleDailySummary(): void {
    // Schedule daily summary at 9 AM UTC
    const now = new Date()
    const scheduledTime = new Date()
    scheduledTime.setUTCHours(9, 0, 0, 0)
    
    if (scheduledTime <= now) {
      scheduledTime.setDate(scheduledTime.getDate() + 1)
    }
    
    const timeout = scheduledTime.getTime() - now.getTime()
    
    setTimeout(() => {
      if (this.isRunning) {
        this.sendDailySummaries()
        this.scheduleDailySummary() // Reschedule for next day
      }
    }, timeout)
    
    logger.info('Daily summary scheduled', { at: scheduledTime })
  }
  
  private async sendDailySummaries(): Promise<void> {
    try {
      // Get all active users
      const users = await prisma.user.findMany({
        where: {
          telegramId: { not: null },
          isActive: true
        }
      })
      
      for (const user of users) {
        try {
          const summary = await this.generateDailySummary(user.id)
          if (summary) {
            await this.sendDailySummary(user.telegramId!, summary)
          }
        } catch (error) {
          logger.error('Failed to send daily summary to user:', { userId: user.id, error })
        }
      }
      
      logger.info('Daily summaries sent', { count: users.length })
    } catch (error) {
      logger.error('Failed to send daily summaries:', error)
    }
  }
  
  private async generateDailySummary(userId: string): Promise<DailySummary | null> {
    // This would fetch actual data from the database
    // For now, returning mock data
    return {
      pnl: 125.50,
      pnlPct: 0.025,
      tradesCompleted: 5,
      winRate: 0.8,
      avgWin: 45.25,
      avgLoss: 15.50,
      portfolioValue: 5250.00,
      openPositions: 3,
      availableBalance: 3500.00,
      marginUsagePct: 0.33,
      bestTrade: {
        symbol: 'BTCUSDT',
        profit: 85.00
      },
      worstTrade: {
        symbol: 'ETHUSDT',
        loss: 25.00
      }
    }
  }
  
  private async sendDailySummary(telegramId: string, summary: DailySummary): Promise<void> {
    const message = `
*Daily Summary*
${new Date().toLocaleDateString()}

*P&L Today:* ${summary.pnl >= 0 ? '+' : ''}${formatCurrency(summary.pnl)} (${formatPercent(summary.pnlPct)})

*Trades:*
• Completed: ${summary.tradesCompleted}
• Win Rate: ${formatPercent(summary.winRate)}
• Avg Win: ${formatCurrency(summary.avgWin)}
• Avg Loss: ${formatCurrency(summary.avgLoss)}

*Portfolio:*
• Total Value: ${formatCurrency(summary.portfolioValue)}
• Open Positions: ${summary.openPositions}
• Available: ${formatCurrency(summary.availableBalance)}
• Margin Used: ${formatPercent(summary.marginUsagePct)}

*Best Trade:* ${summary.bestTrade.symbol} +${formatCurrency(summary.bestTrade.profit)}
${summary.worstTrade ? `*Worst Trade:* ${summary.worstTrade.symbol} -${formatCurrency(Math.abs(summary.worstTrade.loss))}` : ''}

Keep up the great work!
    `.trim()
    
    await this.bot.api.sendMessage(telegramId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: 'Full Report', callback_data: 'report_full' },
          { text: 'View Opportunities', callback_data: 'opportunities_list' }
        ]]
      }
    })
  }
}