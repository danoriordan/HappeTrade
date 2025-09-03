import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'
import { blofinClient } from '../services/blofin-client.js'

export async function handlePositions(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    // Try to get real positions from Blofin
    let positions: any[] = []
    let hasExchangeConnection = false
    
    try {
      await blofinClient.loadCredentials(ctx.session.userId)
      positions = await blofinClient.getPositions()
      hasExchangeConnection = true
    } catch (blofinError: any) {
      logger.error({ error: blofinError }, 'Failed to get Blofin positions')
    }
    
    // Also check database for any active orders
    const activeOrders = await prisma.order.findMany({
      where: {
        userId: ctx.session.userId,
        status: {
          in: ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED']
        }
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 10
    })
    
    if (positions.length === 0 && activeOrders.length === 0) {
      await ctx.reply(
        '*No open positions*\n\n' +
        'You don\'t have any active positions right now.\n' +
        'Check /opportunities for new trading opportunities.',
        { parse_mode: 'Markdown' }
      )
      return
    }
    
    let message = ''
    
    // Show Blofin positions if available
    if (hasExchangeConnection && positions.length > 0) {
      message += `*Live Positions on Blofin (${positions.length})*\n\n`
      
      for (const pos of positions) {
        // Blofin returns strings for numeric values
        const upl = parseFloat(pos.upl || '0')
        const uplRatio = parseFloat(pos.uplRatio || '0') * 100
        const pnlEmoji = upl >= 0 ? '🟢' : '🔴'
        const directionEmoji = pos.posSide === 'long' ? '📈' : '📉'
        const size = parseFloat(pos.pos || '0')
        const avgPx = parseFloat(pos.avgPx || '0')
        const markPx = parseFloat(pos.markPx || '0')
        const margin = parseFloat(pos.margin || '0')
        const lever = parseFloat(pos.lever || '1')
        
        message += `${directionEmoji} *${pos.instId}*\n`
        message += `${pnlEmoji} P&L: $${upl.toFixed(2)} (${uplRatio.toFixed(2)}%)\n`
        message += `• Size: ${Math.abs(size).toFixed(4)} ${pos.ccy || 'contracts'}\n`
        message += `• Avg Price: $${avgPx.toFixed(2)}\n`
        message += `• Mark Price: $${markPx.toFixed(2)}\n`
        message += `• Margin: $${margin.toFixed(2)}\n`
        message += `• Leverage: ${lever.toFixed(1)}x\n`
        
        // Add liquidation price if available
        const liqPx = parseFloat(pos.liqPx || '0')
        if (liqPx > 0) {
          message += `• Liq Price: $${liqPx.toFixed(2)}\n`
        }
        
        message += `\n`
      }
    } else if (activeOrders.length > 0) {
      message += `*Pending Orders (${activeOrders.length})*\n\n`
      
      for (const order of activeOrders) {
        const directionEmoji = order.side === 'BUY' ? '📈' : '📉'
        
        message += `${directionEmoji} *${order.symbol}*\n`
        message += `• Status: ${order.status}\n`
        message += `• Type: ${order.type}\n`
        message += `• Side: ${order.side}\n`
        message += `• Quantity: ${order.quantity}\n`
        if (order.price) {
          message += `• Price: $${order.price.toFixed(4)}\n`
        }
        if (order.leverage) {
          message += `• Leverage: ${order.leverage}x\n`
        }
        if (order.filledQuantity > 0) {
          message += `• Filled: ${order.filledQuantity}/${order.quantity}\n`
        }
        message += `• Created: ${order.createdAt.toLocaleString()}\n`
        message += `\n`
      }
    }
    
    message += `Use /opportunities to find new trades`
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '🔄 Refresh', callback_data: 'positions_refresh' }
        ]]
      }
    })
    
    logger.info({ 
      userId: ctx.session.userId, 
      positionCount: positions.length,
      orderCount: activeOrders.length 
    }, 'Displayed positions')
  } catch (error) {
    logger.error({ error }, 'Failed to fetch positions')
    await ctx.reply('Failed to fetch positions. Please try again later.')
  }
}