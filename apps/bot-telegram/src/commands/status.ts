import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'

export async function handleStatus(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    // Fetch portfolio status from API
    const status = await apiClient.getPortfolioStatus(ctx.session.userId)
    
    let message = `*Portfolio Status*\n`
    message += `${new Date().toLocaleDateString()}\n\n`
    
    message += `*Account Balance:*\n`
    message += `• Total: ${formatCurrency(status.totalEquity)}\n`
    message += `• Available: ${formatCurrency(status.availableBalance)}\n`
    message += `• Margin Used: ${formatCurrency(status.usedMargin)} (${formatPercent(status.marginUsage)})\n\n`
    
    message += `*Today's Performance:*\n`
    message += `• P&L: ${status.todayPnl >= 0 ? '+' : ''}${formatCurrency(status.todayPnl)} (${formatPercent(status.todayPnlPct)})\n`
    message += `• Trades: ${status.todayTrades}\n`
    message += `• Win Rate: ${formatPercent(status.todayWinRate)}\n\n`
    
    message += `*Open Positions:* ${status.openPositions.length}\n`
    
    if (status.openPositions.length > 0) {
      message += '\n'
      for (const position of status.openPositions.slice(0, 5)) {
        const pnlEmoji = position.unrealizedPnl >= 0 ? '🟢' : '🔴'
        message += `${pnlEmoji} ${position.symbol}: ${formatCurrency(position.unrealizedPnl)} (${formatPercent(position.unrealizedPnlPct)})\n`
      }
      
      if (status.openPositions.length > 5) {
        message += `\n_...and ${status.openPositions.length - 5} more_\n`
      }
    }
    
    message += `\n*Risk Status:*\n`
    message += `• Daily Loss: ${formatCurrency(Math.abs(status.dailyLoss))} / ${formatCurrency(status.dailyLossLimit)}\n`
    message += `• Risk Level: ${status.riskLevel}\n`
    
    if (status.warnings && status.warnings.length > 0) {
      message += `\n*Warnings:*\n`
      status.warnings.forEach((warning: string) => {
        message += `• ${warning}\n`
      })
    }
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: 'View Positions', callback_data: 'positions_list' },
          { text: 'Opportunities', callback_data: 'opportunities_list' }
        ]]
      }
    })
  } catch (error) {
    await ctx.reply('Failed to fetch portfolio status. Please try again later.')
  }
}