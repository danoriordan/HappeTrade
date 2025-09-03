import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'
import { logger } from '@happetrade/shared-utils'

export async function handlePositionCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  switch (action) {
    case 'view':
      const positionId = params[0]
      await ctx.answerCallbackQuery()
      
      try {
        const position = await apiClient.getOpenPositions(ctx.session!.userId!)
          .then(positions => positions.find(p => p.id === positionId))
        
        if (!position) {
          await ctx.reply('Position not found or already closed.')
          return
        }
        
        const pnlEmoji = position.unrealizedPnl >= 0 ? '🟢' : '🔴'
        
        let message = `*Position Details*\n\n`
        message += `*${position.symbol}*\n`
        message += `${pnlEmoji} P&L: ${formatCurrency(position.unrealizedPnl)} (${formatPercent(position.unrealizedPnlPct)})\n\n`
        message += `• Side: ${position.side}\n`
        message += `• Entry: $${position.entryPrice.toFixed(2)}\n`
        message += `• Current: $${position.currentPrice.toFixed(2)}\n`
        message += `• Size: ${position.size} units\n`
        message += `• Leverage: ${position.leverage}x\n`
        message += `• Margin: ${formatCurrency(position.marginUsed)}\n`
        
        if (position.stopLoss) {
          message += `• Stop Loss: $${position.stopLoss.toFixed(2)}\n`
        }
        if (position.takeProfit) {
          message += `• Take Profit: $${position.takeProfit.toFixed(2)}\n`
        }
        
        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: 'Close Position', callback_data: `pos_close_${positionId}` },
              { text: 'Refresh', callback_data: `pos_view_${positionId}` }
            ]]
          }
        })
      } catch (error) {
        logger.error({ error }, 'Failed to view position')
        await ctx.reply('Failed to load position details.')
      }
      break
    
    case 'close':
      const closePositionId = params[0] || ''
      await ctx.answerCallbackQuery('Closing position...')
      
      try {
        const result = await apiClient.closePosition(closePositionId)
        
        const pnlEmoji = result.realizedPnl >= 0 ? '💚' : '💔'
        
        await ctx.editMessageText(
          `*Position Closed*\n\n` +
          `Symbol: ${result.symbol}\n` +
          `${pnlEmoji} Realized P&L: ${formatCurrency(result.realizedPnl)} (${formatPercent(result.realizedPnlPct)})\n` +
          `Exit Price: $${result.exitPrice.toFixed(2)}\n` +
          `Duration: ${result.duration}`,
          { parse_mode: 'Markdown' }
        )
      } catch (error) {
        logger.error({ error }, 'Failed to close position')
        await ctx.editMessageText(
          'Failed to close position. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'list':
    case 'refresh':
      await ctx.answerCallbackQuery('Refreshing positions...')
      
      try {
        const positions = await apiClient.getOpenPositions(ctx.session!.userId!)
        
        if (positions.length === 0) {
          await ctx.editMessageText(
            '*No open positions*\n\n' +
            'You don\'t have any active positions right now.',
            { parse_mode: 'Markdown' }
          )
          return
        }
        
        let message = `*Open Positions (${positions.length})*\n\n`
        
        for (const position of positions.slice(0, 10)) {
          const pnlEmoji = position.unrealizedPnl >= 0 ? '🟢' : '🔴'
          
          message += `${pnlEmoji} ${position.symbol}: ${formatCurrency(position.unrealizedPnl)} (${formatPercent(position.unrealizedPnlPct)})\n`
        }
        
        if (positions.length > 10) {
          message += `\n_...and ${positions.length - 10} more_\n`
        }
        
        const totalPnl = positions.reduce((sum, p) => sum + p.unrealizedPnl, 0)
        message += `\n*Total P&L:* ${formatCurrency(totalPnl)}`
        
        await ctx.editMessageText(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: 'Refresh', callback_data: 'positions_refresh' },
              { text: 'Close All', callback_data: 'positions_closeall' }
            ]]
          }
        })
      } catch (error) {
        logger.error({ error }, 'Failed to refresh positions')
        await ctx.editMessageText(
          'Failed to refresh positions. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'closeall':
      await ctx.answerCallbackQuery()
      
      await ctx.editMessageText(
        '*Close All Positions?*\n\n' +
        'This will close all your open positions at market price.\n' +
        'This action cannot be undone.\n\n' +
        'Are you sure?',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: 'Yes, Close All', callback_data: 'positions_closeall_confirm' },
              { text: 'Cancel', callback_data: 'positions_list' }
            ]]
          }
        }
      )
      break
    
    case 'closeall_confirm':
      await ctx.answerCallbackQuery('Closing all positions...')
      
      try {
        const result = await apiClient.closeAllPositions(ctx.session!.userId!)
        
        const pnlEmoji = result.totalPnl >= 0 ? '💚' : '💔'
        
        await ctx.editMessageText(
          `*All Positions Closed*\n\n` +
          `• Positions closed: ${result.positionsClosed}\n` +
          `${pnlEmoji} Total P&L: ${formatCurrency(result.totalPnl)}\n\n` +
          `Check /history for details.`,
          { parse_mode: 'Markdown' }
        )
      } catch (error) {
        logger.error({ error }, 'Failed to close all positions')
        await ctx.editMessageText(
          'Failed to close all positions. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown position action')
  }
}