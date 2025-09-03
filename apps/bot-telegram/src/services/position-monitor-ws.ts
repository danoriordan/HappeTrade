import { Bot } from 'grammy'
import { logger } from '@happetrade/shared-utils'
import { BlofinWebSocketClient } from '@happetrade/adapters-blofin'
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
  status?: string
  realizedPnl?: number
  realizedPnlPercent?: number
  exitPrice?: number
  openTime?: Date
  closeTime?: Date
  closeReason?: string
}

interface PositionUpdate {
  positionId: string
  type: 'FILL' | 'PNL_UPDATE' | 'SL_HIT' | 'TP_HIT' | 'LIQUIDATION_WARNING' | 'CLOSED'
  data: any
}

export class PositionMonitorWS {
  private bot: Bot<MyContext>
  private wsClient?: BlofinWebSocketClient
  private userPositions: Map<string, Set<string>> = new Map() // userId -> Set of positionIds
  private positionData: Map<string, Position> = new Map() // positionId -> Position
  private lastPnlAlert: Map<string, number> = new Map()
  private readonly PNL_ALERT_THRESHOLD = 0.05 // 5% P&L change triggers alert
  private readonly LIQUIDATION_WARNING_THRESHOLD = 0.2 // Warn when within 20% of liquidation
  private isConnected = false
  
  constructor(bot: Bot<MyContext>) {
    this.bot = bot
  }
  
  /**
   * Initialize WebSocket connection for real-time position updates
   */
  async initialize(): Promise<void> {
    const apiKey = process.env.BLOFIN_API_KEY
    const apiSecret = process.env.BLOFIN_API_SECRET
    const passphrase = process.env.BLOFIN_PASSPHRASE

    if (!apiKey || !apiSecret || !passphrase) {
      logger.error('Blofin credentials not configured for position monitoring')
      return
    }

    this.wsClient = new BlofinWebSocketClient({
      apiKey,
      secretKey: apiSecret,
      passphrase,
      environment: process.env.BLOFIN_ENV === 'demo' ? 'demo' : 'prod'
    })

    // Set up WebSocket event handlers
    this.wsClient.on('authenticated', () => {
      logger.info('Position monitor WebSocket authenticated')
      this.isConnected = true
      this.subscribeToUpdates()
    })

    this.wsClient.on('auth_failed', (error: string) => {
      logger.error({ error }, 'Position monitor WebSocket authentication failed')
      this.isConnected = false
    })

    this.wsClient.on('error', (error: any) => {
      logger.error({ error }, 'Position monitor WebSocket error')
    })

    // Subscribe to position updates
    this.wsClient.subscribePositions((position: any) => {
      this.handlePositionUpdate(position)
    })

    // Subscribe to order updates for fill notifications
    this.wsClient.subscribeOrders((order: any) => {
      this.handleOrderUpdate(order)
    })

    await this.wsClient.connect()
  }

  /**
   * Subscribe to real-time updates
   */
  private subscribeToUpdates(): void {
    if (!this.wsClient) return

    logger.info('Subscribing to position and order updates')
    
    // The subscriptions are already set up in initialize()
    // This method can be used to add additional subscriptions if needed
  }

  /**
   * Handle real-time position updates from WebSocket
   */
  private async handlePositionUpdate(positionData: any): Promise<void> {
    try {
      // Convert WebSocket position data to our Position interface
      const position: Position = {
        id: positionData.posId,
        symbol: positionData.instId,
        side: positionData.posSide === 'long' ? 'LONG' : 'SHORT',
        size: parseFloat(positionData.pos),
        entryPrice: parseFloat(positionData.avgPx),
        currentPrice: parseFloat(positionData.markPx || positionData.last),
        pnl: parseFloat(positionData.upl),
        pnlPercent: parseFloat(positionData.uplRatio) * 100,
        margin: parseFloat(positionData.margin),
        liquidationPrice: parseFloat(positionData.liqPx),
        userId: '', // Will be determined from positionData
        tradeCardId: positionData.clOrdId || ''
      }

      // Find the user associated with this position
      const userId = await this.findUserByPosition(position.id)
      if (!userId) {
        logger.warn({ positionId: position.id }, 'No user found for position')
        return
      }

      position.userId = userId

      // Store position data
      this.positionData.set(position.id, position)

      // Check if position is closed
      if (parseFloat(positionData.pos) === 0 || positionData.state === 'closed') {
        await this.handlePositionClosed(userId, position)
        this.removePositionTracking(userId, position.id)
        return
      }

      // Check for significant P&L changes
      await this.checkPnlAlert(userId, position)
      
      // Check liquidation warning
      await this.checkLiquidationWarning(userId, position)
      
      // Check if SL/TP are close to being hit
      await this.checkSlTpProximity(userId, position)
      
    } catch (error) {
      logger.error({ error, positionData }, 'Error handling position update')
    }
  }

  /**
   * Handle real-time order updates from WebSocket
   */
  private async handleOrderUpdate(orderData: any): Promise<void> {
    try {
      const userId = await this.findUserByOrder(orderData.clOrdId)
      if (!userId) return

      // Handle different order states
      switch (orderData.state) {
        case 'filled':
          await this.handleOrderFilled(userId, orderData)
          break
        
        case 'partially_filled':
          await this.handlePartialFill(userId, orderData)
          break
        
        case 'canceled':
        case 'rejected':
          await this.handleOrderFailed(userId, orderData)
          break
      }
    } catch (error) {
      logger.error({ error, orderData }, 'Error handling order update')
    }
  }
  
  /**
   * Start monitoring a position for a user
   */
  async startMonitoring(userId: string, positionId: string): Promise<void> {
    // With WebSocket, we just track which positions belong to which users
    if (!this.userPositions.has(userId)) {
      this.userPositions.set(userId, new Set())
    }
    
    this.userPositions.get(userId)!.add(positionId)
    
    logger.info({ userId, positionId }, 'Started monitoring position via WebSocket')
    
    // If WebSocket is not connected, initialize it
    if (!this.isConnected && !this.wsClient) {
      await this.initialize()
    }
  }
  
  /**
   * Stop monitoring a position
   */
  stopMonitoring(userId: string, positionId: string): void {
    this.removePositionTracking(userId, positionId)
    logger.info({ userId, positionId }, 'Stopped monitoring position')
  }
  
  /**
   * Stop all monitoring for a user
   */
  stopAllMonitoring(userId: string): void {
    this.userPositions.delete(userId)
    
    // Clean up position data for this user
    for (const [posId, position] of this.positionData.entries()) {
      if (position.userId === userId) {
        this.positionData.delete(posId)
        this.lastPnlAlert.delete(`${userId}_${posId}`)
      }
    }
    
    logger.info({ userId }, 'Stopped all position monitoring for user')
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
  private async handlePositionClosed(userId: string, position: Position): Promise<void> {
    const isProfit = (position.realizedPnl || position.pnl) > 0
    const emoji = isProfit ? '✅' : '❌'
    
    let message = `${emoji} *Position Closed*\n\n`
    message += `Symbol: ${position.symbol}\n`
    message += `Entry: $${position.entryPrice.toFixed(4)}\n`
    message += `Exit: $${(position.exitPrice || position.currentPrice).toFixed(4)}\n\n`
    message += `*Result:* ${isProfit ? '+' : ''}${formatCurrency(position.realizedPnl || position.pnl)} (${formatPercent(position.realizedPnlPercent || position.pnlPercent)})\n`
    
    if (position.openTime && position.closeTime) {
      message += `Duration: ${this.formatDuration(position.openTime, position.closeTime)}\n`
    }
    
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
  
  private async handleOrderFilled(userId: string, orderData: any): Promise<void> {
    let message = `✅ *Order Filled*\n\n`
    message += `Symbol: ${orderData.instId}\n`
    message += `Fill Price: $${parseFloat(orderData.fillPx).toFixed(4)}\n`
    message += `Quantity: ${orderData.fillSz}\n`
    message += `Side: ${orderData.side}\n`
    
    if (orderData.posId) {
      message += `\nPosition ID: \`${orderData.posId}\`\n`
      message += `\n_Real-time monitoring activated._`
      
      // Start monitoring this position
      await this.startMonitoring(userId, orderData.posId)
    }
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: orderData.posId ? {
        inline_keyboard: [[
          { text: '📊 View Position', callback_data: `pos_view_${orderData.posId}` }
        ]]
      } : undefined
    })
  }
  
  private async handlePartialFill(userId: string, orderData: any): Promise<void> {
    const fillPercent = (parseFloat(orderData.accFillSz) / parseFloat(orderData.sz)) * 100
    
    let message = `⏳ *Partial Fill*\n\n`
    message += `Symbol: ${orderData.instId}\n`
    message += `Filled: ${orderData.accFillSz}/${orderData.sz}\n`
    message += `Fill Price: $${parseFloat(orderData.avgPx).toFixed(4)}\n`
    message += `Progress: ${formatPercent(fillPercent)}\n\n`
    message += `_Waiting for remaining fills..._`
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown'
    })
  }
  
  private async handleOrderFailed(userId: string, orderData: any): Promise<void> {
    let message = `❌ *Order ${orderData.state === 'canceled' ? 'Canceled' : 'Rejected'}*\n\n`
    message += `Symbol: ${orderData.instId}\n`
    message += `Order ID: \`${orderData.ordId}\`\n`
    
    if (orderData.cancelSource) {
      message += `Reason: ${orderData.cancelSource}\n`
    }
    
    await alertService.sendAlert(userId, message, {
      parse_mode: 'Markdown'
    })
  }
  
  /**
   * Helper methods
   */
  private async findUserByPosition(positionId: string): Promise<string | null> {
    // Check our local tracking first
    for (const [userId, positions] of this.userPositions.entries()) {
      if (positions.has(positionId)) {
        return userId
      }
    }
    
    // If not found locally, query the API
    try {
      const position = await apiClient.getPosition(positionId)
      if (position?.userId) {
        // Add to tracking
        if (!this.userPositions.has(position.userId)) {
          this.userPositions.set(position.userId, new Set())
        }
        this.userPositions.get(position.userId)!.add(positionId)
        return position.userId
      }
    } catch (error) {
      logger.error({ error, positionId }, 'Failed to find user by position')
    }
    
    return null
  }
  
  private async findUserByOrder(clientOrderId: string): Promise<string | null> {
    try {
      // Query the API to find the user associated with this order
      const order = await apiClient.getOrderByClientId(clientOrderId)
      return order?.userId || null
    } catch (error) {
      logger.error({ error, clientOrderId }, 'Failed to find user by order')
      return null
    }
  }
  
  private removePositionTracking(userId: string, positionId: string): void {
    const positions = this.userPositions.get(userId)
    if (positions) {
      positions.delete(positionId)
      if (positions.size === 0) {
        this.userPositions.delete(userId)
      }
    }
    
    this.positionData.delete(positionId)
    this.lastPnlAlert.delete(`${userId}_${positionId}`)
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
  
  /**
   * Cleanup on shutdown
   */
  async shutdown(): Promise<void> {
    if (this.wsClient) {
      await this.wsClient.disconnect()
      this.wsClient = undefined
    }
    
    this.userPositions.clear()
    this.positionData.clear()
    this.lastPnlAlert.clear()
    
    logger.info('Position monitor WebSocket shut down')
  }
}

// Export singleton instance
let positionMonitorWS: PositionMonitorWS | null = null

export function initPositionMonitorWS(bot: Bot<MyContext>): PositionMonitorWS {
  if (!positionMonitorWS) {
    positionMonitorWS = new PositionMonitorWS(bot)
  }
  return positionMonitorWS
}

export function getPositionMonitorWS(): PositionMonitorWS {
  if (!positionMonitorWS) {
    throw new Error('Position monitor WebSocket not initialized')
  }
  return positionMonitorWS
}