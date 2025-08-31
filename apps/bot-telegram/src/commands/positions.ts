import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatCurrency, formatPercent, formatTime } from '../utils/formatters.js'

export async function handlePositions(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    const positions = await apiClient.getOpenPositions(ctx.session.userId)
    
    if (positions.length === 0) {
      await ctx.reply(
        '*No open positions*\n\n' +
        'You don\'t have any active positions right now.\n' +
        'Check /opportunities for new trading opportunities.',
        { parse_mode: 'Markdown' }
      )
      return
    }
    
    let message = `*Open Positions (${positions.length})*\n\n`
    
    for (const position of positions) {
      const pnlEmoji = position.unrealizedPnl >= 0 ? '🟢' : '🔴'
      const directionEmoji = position.side === 'LONG' ? '📈' : '📉'
      
      message += `${directionEmoji} *${position.symbol}*\n`
      message += `${pnlEmoji} P&L: ${formatCurrency(position.unrealizedPnl)} (${formatPercent(position.unrealizedPnlPct)})\n`
      message += `• Entry: $${position.entryPrice.toFixed(2)}\n`
      message += `• Current: $${position.currentPrice.toFixed(2)}\n`
      message += `• Size: ${position.size} units\n`
      message += `• Leverage: ${position.leverage}x\n`
      
      if (position.stopLoss) {
        message += `• SL: $${position.stopLoss.toFixed(2)}\n`
      }
      if (position.takeProfit) {
        message += `• TP: $${position.takeProfit.toFixed(2)}\n`
      }
      
      message += `• Opened: ${formatTime(position.openedAt)}\n`
      message += `\n`
    }
    
    const totalPnl = positions.reduce((sum, p) => sum + p.unrealizedPnl, 0)
    const totalPnlEmoji = totalPnl >= 0 ? '💚' : '💔'
    
    message += `${totalPnlEmoji} *Total Unrealized P&L:* ${formatCurrency(totalPnl)}`
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: 'Refresh', callback_data: 'positions_refresh' },
          { text: 'Close All', callback_data: 'positions_closeall' }
        ]]
      }
    })
  } catch (error) {
    await ctx.reply('Failed to fetch positions. Please try again later.')
  }
}