import { Bot } from 'grammy'
import { logger } from '@happetrade/shared-utils'
import { apiClient } from './api-client.js'
import { alertService } from './alert-service.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'
import type { MyContext } from '../types.js'

interface Position {
  id: string
  symbol: string
  side: 'LONG' | 'SHORT'
  size: number
  entryPrice: number
  currentPrice: number
  pnl: number
  pnlPercent: number
  margin: number
  liquidationPrice: number
  stopLoss?: number
  takeProfit?: number | number[]
  userId: string
  tradeCardId: string
}

interface PositionUpdate {
  positionId: string
  type: 'FILL' | 'PNL_UPDATE' | 'SL_HIT' | 'TP_HIT' | 'LIQUIDATION_WARNING' | 'CLOSED'
  data: any
}

export class PositionMonitor {
  private bot: Bot<MyContext>
  private monitoring: Map<string, NodeJS.Timeout> = new Map()
  private lastPnlAlert: Map<string, number> = new Map()
  private readonly PNL_ALERT_THRESHOLD = 0.05 // 5% P&L change triggers alert
  private readonly POLL_INTERVAL = 30000 // 30 seconds
  private readonly LIQUIDATION_WARNING_THRESHOLD = 0.2 // Warn when within 20% of liquidation
  
  constructor(bot: Bot<MyContext>) {
    this.bot = bot
  }
  
  /**
   * Start monitoring a position for a user
   */
  async startMonitoring(userId: string, positionId: string): Promise<void> {
    const key = `${userId}_${positionId}`
    
    // Don't duplicate monitoring
    if (this.monitoring.has(key)) {
      return
    }
    
    logger.info({ userId, positionId }, 'Starting position monitoring')
    
    // Initial check
    await this.checkPosition(userId, positionId)
    
    // Set up polling
    const interval = setInterval(async () => {
      try {
        await this.checkPosition(userId, positionId)
      } catch (error) {
        logger.error({ error, userId, positionId }, 'Position check failed')
      }
    }, this.POLL_INTERVAL)
    
    this.monitoring.set(key, interval)
  }
  
  /**
   * Stop monitoring a position
   */
  stopMonitoring(userId: string, positionId: string): void {
    const key = `${userId}_${positionId}`
    const interval = this.monitoring.get(key)
    
    if (interval) {
      clearInterval(interval)
      this.monitoring.delete(key)
      this.lastPnlAlert.delete(key)
      logger.info({ userId, positionId }, 'Stopped position monitoring')
    }
  }
  
  /**
   * Stop all monitoring for a user
   */
  stopAllMonitoring(userId: string): void {
    for (const [key, interval] of this.monitoring.entries()) {
      if (key.startsWith(`${userId}_`)) {
        clearInterval(interval)
        this.monitoring.delete(key)
        this.lastPnlAlert.delete(key)
      }
    }
    logger.info({ userId }, 'Stopped all position monitoring for user')
  }
  
  /**
   * Check a specific position and send alerts if needed
   */
  private async checkPosition(userId: string, positionId: string): Promise<void> {
    try {
      const position = await apiClient.getPosition(positionId)
      
      if (!position) {
        this.stopMonitoring(userId, positionId)
        return
      }
      
      // Check if position is closed
      if (position.status === 'CLOSED') {
        await this.handlePositionClosed(userId, position)
        this.stopMonitoring(userId, positionId)
        return
      }
      
      // Check for significant P&L changes
      await this.checkPnlAlert(userId, position)
      
      // Check liquidation warning
      await this.checkLiquidationWarning(userId, position)
      
      // Check if SL/TP are close to being hit
      await this.checkSlTpProximity(userId, position)
      
    } catch (error) {
      logger.error({ error, userId, positionId }, 'Failed to check position')
      throw error
    }
  }
  
  /**
   * Check if P&L has changed significantly
   */
  private async checkPnlAlert(userId: string, position: Position): Promise<void> {
    const key = `${userId}_${position.id}`
    const lastPnl = this.lastPnlAlert.get(key) || 0
    const currentPnl = position.pnlPercent
    
    // Check if P&L change exceeds threshold
    if (Math.abs(currentPnl - lastPnl) >= this.PNL_ALERT_THRESHOLD) {
      const isProfit = position.pnl > 0
      const emoji = isProfit ? '📈' : '📉'
      
      let message = `${emoji} *P&L Update*\n\n`
      message += `Symbol: ${position.symbol}\n`
      message += `Current Price: $${position.currentPrice.toFixed(4)}\n`
      message += `Entry Price: $${position.entryPrice.toFixed(4)}\n\n`
      message += `*P&L:* ${isProfit ? '+' : ''}${formatCurrency(position.pnl)} (${formatPercent(position.pnlPercent)})\n`
      message += `Size: ${position.size}\n`
      message += `Margin: ${formatCurrency(position.margin)}\n`
      
      if (position.stopLoss) {
        const slDistance = Math.abs(position.currentPrice - position.stopLoss) / position.currentPrice
        message += `\nSL Distance: ${formatPercent(slDistance)}\n`
      }
      
      await alertService.sendAlert(userId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: '📊 View Details', callback_data: `pos_view_${position.id}` },
            { text: '🔒 Close Position', callback_data: `pos_close_${position.id}` }
          ]]
        }
      })
      
      this.lastPnlAlert.set(key, currentPnl)
    }
  }
  
  /**
   * Check if position is close to liquidation
   */
  private async checkLiquidationWarning(userId: string, position: Position): Promise<void> {
    const liquidationDistance = Math.abs(position.currentPrice - position.liquidationPrice) / position.currentPrice
    
    if (liquidationDistance <= this.LIQUIDATION_WARNING_THRESHOLD) {
      let message = `🚨 *LIQUIDATION WARNING*\n\n`
      message += `Symbol: ${position.symbol}\n`
      message += `Current Price: $${position.currentPrice.toFixed(4)}\n`
      message += `Liquidation Price: $${position.liquidationPrice.toFixed(4)}\n`
      message += `Distance: ${formatPercent(liquidationDistance)}\n\n`
      message += `⚠️ Your position is at risk of liquidation!\n`
      message += `Consider closing or adding margin.`
      
      await alertService.sendUrgentAlert(userId, message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: '🔒 CLOSE NOW', callback_data: `pos_close_urgent_${position.id}` },
            { text: '💰 Add Margin', callback_data: `pos_addmargin_${position.id}` }
          ]]
        }
      })
    }
  }
  
  /**
   * Check if SL/TP are close to being hit
   */
  private async checkSlTpProximity(userId: string, position: Position): Promise<void> {
    const PROXIMITY_THRESHOLD = 0.01 // 1% away from SL/TP
    
    // Check stop loss proximity
    if (position.stopLoss) {
      const slDistance = Math.abs(position.currentPrice - position.stopLoss) / position.currentPrice
      
      if (slDistance <= PROXIMITY_THRESHOLD) {
        let message = `⚠️ *Stop Loss Approaching*\n\n`
        message += `Symbol: ${position.symbol}\n`
        message += `Current: $${position.currentPrice.toFixed(4)}\n`
        message += `Stop Loss: $${position.stopLoss.toFixed(4)}\n`
        message += `Distance: ${formatPercent(slDistance)}\n\n`
        message += `Your stop loss may trigger soon.`
        
        await alertService.sendAlert(userId, message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: '📊 View Position', callback_data: `pos_view_${position.id}` },
              { text: '✏️ Adjust SL', callback_data: `pos_adjustsl_${position.id}` }
            ]]
          }
        })
      }
    }
    
    // Check take profit proximity
    if (position.takeProfit) {
      const tpLevels = Array.isArray(position.takeProfit) ? position.takeProfit : [position.takeProfit]
      
      for (const tp of tpLevels) {
        const tpDistance = Math.abs(position.currentPrice - tp) / position.currentPrice
        
        if (tpDistance <= PROXIMITY_THRESHOLD) {
          let message = `💰 *Take Profit Approaching*\n\n`
          message += `Symbol: ${position.symbol}\n`
          message += `Current: $${position.currentPrice.toFixed(4)}\n`
          message += `Take Profit: $${tp.toFixed(4)}\n`
          message += `Distance: ${formatPercent(tpDistance)}\n\n`
          message += `Your take profit may trigger soon!`
          
          await alertService.sendAlert(userId, message, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [[
                { text: '📊 View Position', callback_data: `pos_view_${position.id}` },
                { text: '✏️ Adjust TP', callback_data: `pos_adjusttp_${position.id}` }
              ]]
            }
          })
          break // Only alert for the closest TP
        }
      }
    }
  }
  
  /**
   * Handle position closed event
   */
  private async handlePositionClosed(userId: string, position: any): Promise<void> {
    const isProfit = position.realizedPnl > 0
    const emoji = isProfit ? '✅' : '❌'
    
    let message = `${emoji} *Position Closed*\n\n`
    message += `Symbol: ${position.symbol}\n`
    message += `Entry: $${position.entryPrice.toFixed(4)}\n`
    message += `Exit: $${position.exitPrice.toFixed(4)}\n\n`
    message += `*Result:* ${isProfit ? '+' : ''}${formatCurrency(position.realizedPnl)} (${formatPercent(position.realizedPnlPercent)})\n`
    message += `Duration: ${this.formatDuration(position.openTime, position.closeTime)}\n`
    
    if (position.closeReason) {
      message += `\nReason: ${position.closeReason}`
    }
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '📊 View Summary', callback_data: `trade_summary_${position.tradeCardId}` },
          { text: '📈 New Opportunity', callback_data: 'opportunities_new' }
        ]]
      }
    })
  }
  
  /**
   * Handle job status update from webhook
   */
  async handleJobStatusUpdate(jobId: string, status: string, data: any): Promise<void> {
    logger.info({ jobId, status }, 'Handling job status update')
    
    // Find user by job ID
    const userIdAndPosition = await this.findUserByJobId(jobId)
    if (!userIdAndPosition) {
      logger.warn({ jobId }, 'No user found for job ID')
      return
    }
    
    const { userId, tradeCardId } = userIdAndPosition
    
    switch (status) {
      case 'SUBMITTED':
        await this.handleOrderSubmitted(userId, tradeCardId, data)
        break
      
      case 'FILLED':
        await this.handleOrderFilled(userId, tradeCardId, data)
        break
      
      case 'PARTIAL_FILL':
        await this.handlePartialFill(userId, tradeCardId, data)
        break
      
      case 'FAILED':
        await this.handleExecutionFailed(userId, tradeCardId, data)
        break
      
      case 'COMPLETED':
        await this.handleExecutionCompleted(userId, tradeCardId, data)
        break
      
      default:
        logger.warn({ status }, 'Unknown job status')
    }
  }
  
  private async handleOrderSubmitted(userId: string, tradeCardId: string, data: any): Promise<void> {
    let message = `📤 *Order Submitted*\n\n`
    message += `Trade Card: \`${tradeCardId}\`\n`
    message += `Exchange Order ID: \`${data.exchangeOrderId}\`\n`
    message += `Symbol: ${data.symbol}\n`
    message += `Type: ${data.orderType}\n`
    message += `Side: ${data.side}\n`
    message += `Price: $${data.price.toFixed(4)}\n`
    message += `Quantity: ${data.quantity}\n\n`
    message += `_Waiting for fill..._`
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown'
    })
  }
  
  private async handleOrderFilled(userId: string, tradeCardId: string, data: any): Promise<void> {
    let message = `✅ *Order Filled*\n\n`
    message += `Symbol: ${data.symbol}\n`
    message += `Fill Price: $${data.fillPrice.toFixed(4)}\n`
    message += `Quantity: ${data.quantity}\n`
    message += `Total Value: ${formatCurrency(data.totalValue)}\n`
    
    if (data.slippage !== undefined) {
      message += `Slippage: ${data.slippage.toFixed(1)} bps\n`
    }
    
    if (data.positionId) {
      message += `\nPosition ID: \`${data.positionId}\`\n`
      message += `\n_Position monitoring activated._`
      
      // Start monitoring this position
      await this.startMonitoring(userId, data.positionId)
    }
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: data.positionId ? {
        inline_keyboard: [[
          { text: '📊 View Position', callback_data: `pos_view_${data.positionId}` }
        ]]
      } : undefined
    })
  }
  
  private async handlePartialFill(userId: string, tradeCardId: string, data: any): Promise<void> {
    let message = `⏳ *Partial Fill*\n\n`
    message += `Symbol: ${data.symbol}\n`
    message += `Filled: ${data.filledQuantity}/${data.totalQuantity}\n`
    message += `Fill Price: $${data.avgFillPrice.toFixed(4)}\n`
    message += `Progress: ${formatPercent(data.fillPercent)}\n\n`
    message += `_Waiting for remaining fills..._`
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown'
    })
  }
  
  private async handleExecutionFailed(userId: string, tradeCardId: string, data: any): Promise<void> {
    let message = `❌ *Execution Failed*\n\n`
    message += `Trade Card: \`${tradeCardId}\`\n`
    message += `Error: ${data.error}\n`
    
    if (data.details) {
      message += `Details: ${data.details}\n`
    }
    
    message += `\nPlease try again or contact support.`
    
    await alertService.sendUrgentAlert(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '🔄 Retry', callback_data: `tc_retry_${tradeCardId}` },
          { text: '📊 View Opportunities', callback_data: 'opportunities_list' }
        ]]
      }
    })
  }
  
  private async handleExecutionCompleted(userId: string, tradeCardId: string, data: any): Promise<void> {
    let message = `🎉 *Trade Execution Complete*\n\n`
    message += `Trade Card: \`${tradeCardId}\`\n`
    message += `Orders Placed: ${data.ordersPlaced}\n`
    message += `Total Volume: ${formatCurrency(data.totalVolume)}\n`
    message += `Avg Fill Price: $${data.avgFillPrice.toFixed(4)}\n`
    
    if (data.positionIds && data.positionIds.length > 0) {
      message += `\nPositions Created: ${data.positionIds.length}\n`
      message += `\n✅ All orders executed successfully!\n`
      message += `_Monitoring your positions._`
      
      // Start monitoring all positions
      for (const positionId of data.positionIds) {
        await this.startMonitoring(userId, positionId)
      }
    }
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '📊 View Positions', callback_data: 'positions_list' },
          { text: '📈 New Opportunity', callback_data: 'opportunities_new' }
        ]]
      }
    })
  }
  
  private async findUserByJobId(jobId: string): Promise<{ userId: string; tradeCardId: string } | null> {
    // This would query the database to find the user associated with this job
    // For now, we'll implement a simple lookup
    try {
      const job = await apiClient.getJobDetails(jobId)
      if (job && job.userId && job.tradeCardId) {
        return { userId: job.userId, tradeCardId: job.tradeCardId }
      }
    } catch (error) {
      logger.error({ error, jobId }, 'Failed to find user by job ID')
    }
    return null
  }
  
  private formatDuration(startTime: Date, endTime: Date): string {
    const duration = endTime.getTime() - startTime.getTime()
    const hours = Math.floor(duration / (1000 * 60 * 60))
    const minutes = Math.floor((duration % (1000 * 60 * 60)) / (1000 * 60))
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`
    }
    return `${minutes}m`
  }
}

// Export singleton instance
let positionMonitor: PositionMonitor | null = null

export function initPositionMonitor(bot: Bot<MyContext>): PositionMonitor {
  if (!positionMonitor) {
    positionMonitor = new PositionMonitor(bot)
  }
  return positionMonitor
}

export function getPositionMonitor(): PositionMonitor {
  if (!positionMonitor) {
    throw new Error('Position monitor not initialized')
  }
  return positionMonitor
}