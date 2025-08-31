import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatCurrency, formatPercent, formatDate } from '../utils/formatters.js'

export async function handleHistory(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    const history = await apiClient.getTradeHistory(ctx.session.userId, { limit: 10 })
    
    if (history.trades.length === 0) {
      await ctx.reply(
        '*No trade history*\n\n' +
        'You haven\'t completed any trades yet.',
        { parse_mode: 'Markdown' }
      )
      return
    }
    
    let message = `*Recent Trade History*\n\n`
    
    for (const trade of history.trades) {
      const pnlEmoji = trade.realizedPnl >= 0 ? '💚' : '💔'
      const typeEmoji = trade.playbook === 'neutral_grid' ? '⚖️' : '📈'
      
      message += `${typeEmoji} *${trade.symbol}*\n`
      message += `${pnlEmoji} P&L: ${formatCurrency(trade.realizedPnl)} (${formatPercent(trade.realizedPnlPct)})\n`
      message += `• Strategy: ${trade.playbook === 'neutral_grid' ? 'Neutral Grid' : 'Momentum'}\n`
      message += `• Duration: ${trade.duration}\n`
      message += `• Closed: ${formatDate(trade.closedAt)}\n`
      message += `\n`
    }
    
    message += `*Summary (Last 30 Days):*\n`
    message += `• Total Trades: ${history.summary.totalTrades}\n`
    message += `• Win Rate: ${formatPercent(history.summary.winRate)}\n`
    message += `• Total P&L: ${formatCurrency(history.summary.totalPnl)}\n`
    message += `• Avg Win: ${formatCurrency(history.summary.avgWin)}\n`
    message += `• Avg Loss: ${formatCurrency(history.summary.avgLoss)}\n`
    message += `• Best Trade: ${formatCurrency(history.summary.bestTrade)}\n`
    message += `• Worst Trade: ${formatCurrency(history.summary.worstTrade)}`
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: 'Export CSV', callback_data: 'history_export' },
          { text: 'Full Report', callback_data: 'history_report' }
        ]]
      }
    })
  } catch (error) {
    await ctx.reply('Failed to fetch trade history. Please try again later.')
  }
}