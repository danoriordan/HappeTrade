import type { MyContext } from '../types.js'
import { logger } from '@happetrade/shared-utils'
import { blofinClient } from '../services/blofin-client.js'

export async function handleTestOrderCallback(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  try {
    if (!ctx.session?.userId) {
      await ctx.answerCallbackQuery('Please use /start first')
      return
    }

    switch (action) {
      case 'btc':
        const side = params[0] as 'buy' | 'sell'
        const amount = parseFloat(params[1] || '10')
        
        await ctx.answerCallbackQuery('Placing test order...')
        
        try {
          // Load credentials
          await blofinClient.loadCredentials(ctx.session.userId)
          
          // Place test order
          const result = await blofinClient.placeTestMarketOrder(
            'BTC-USDT',
            side,
            amount
          )
          
          if (result.success) {
            await ctx.editMessageText(
              `✅ *Test Order Placed Successfully!*\n\n` +
              `Symbol: BTC-USDT\n` +
              `Side: ${side.toUpperCase()}\n` +
              `Amount: $${amount}\n` +
              `Order ID: ${result.order?.ordId || 'N/A'}\n\n` +
              `Check your Blofin account to verify the order.`,
              { parse_mode: 'Markdown' }
            )
          } else {
            await ctx.editMessageText(
              `❌ *Test Order Failed*\n\n` +
              `Error: ${result.error || 'Unknown error'}\n\n` +
              `Please check your API credentials and try again.`,
              { parse_mode: 'Markdown' }
            )
          }
        } catch (error) {
          logger.error({ 
            error: error instanceof Error ? {
              message: error.message,
              stack: error.stack,
              name: error.name
            } : error
          }, 'Test order execution failed')
          await ctx.editMessageText(
            `❌ *Error placing test order*\n\n` +
            `${error instanceof Error ? error.message : 'Unknown error'}`,
            { parse_mode: 'Markdown' }
          )
        }
        break

      case 'balance':
        await ctx.answerCallbackQuery('Fetching balance...')
        
        try {
          await blofinClient.loadCredentials(ctx.session.userId)
          const balance = await blofinClient.getAccountBalance()
          
          await ctx.editMessageText(
            `💰 *Account Balance*\n\n` +
            `Total: $${balance.totalBalance?.toFixed(2) || '0.00'} USDT\n` +
            `Available: $${balance.availableBalance?.toFixed(2) || '0.00'} USDT\n` +
            `Used: $${balance.usedBalance?.toFixed(2) || '0.00'} USDT\n\n` +
            `_Updated: ${new Date().toLocaleTimeString()}_`,
            { parse_mode: 'Markdown' }
          )
        } catch (error) {
          logger.error({ error }, 'Failed to fetch balance')
          await ctx.editMessageText(
            `❌ Failed to fetch balance. Please try again.`,
            { parse_mode: 'Markdown' }
          )
        }
        break

      case 'positions':
        await ctx.answerCallbackQuery('Fetching positions...')
        
        try {
          await blofinClient.loadCredentials(ctx.session.userId)
          const positions = await blofinClient.getPositions()
          
          if (!positions || positions.length === 0) {
            await ctx.editMessageText(
              `📊 *No Open Positions*\n\n` +
              `You don't have any open positions on Blofin.`,
              { parse_mode: 'Markdown' }
            )
          } else {
            let message = `📊 *Open Positions*\n\n`
            
            for (const pos of positions.slice(0, 5)) {
              const pnl = parseFloat(pos.upl || '0')
              const pnlEmoji = pnl >= 0 ? '🟢' : '🔴'
              
              message += `${pnlEmoji} *${pos.instId}*\n`
              message += `• Size: ${pos.pos}\n`
              message += `• Avg Price: $${pos.avgPx}\n`
              message += `• PnL: $${pnl.toFixed(2)}\n`
              message += `• Leverage: ${pos.lever}x\n\n`
            }
            
            await ctx.editMessageText(message, { parse_mode: 'Markdown' })
          }
        } catch (error) {
          logger.error({ error }, 'Failed to fetch positions')
          await ctx.editMessageText(
            `❌ Failed to fetch positions. Please try again.`,
            { parse_mode: 'Markdown' }
          )
        }
        break

      case 'cancel':
        await ctx.answerCallbackQuery('Cancelled')
        await ctx.deleteMessage()
        break

      default:
        await ctx.answerCallbackQuery('Unknown action')
    }
  } catch (error) {
    logger.error({ error, action, params }, 'Test order callback failed')
    await ctx.answerCallbackQuery('Failed to process action')
  }
}