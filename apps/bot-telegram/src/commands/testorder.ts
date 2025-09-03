import { CommandContext } from 'grammy'
import { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'
import { blofinClient } from '../services/blofin-client.js'

export async function testOrderCommand(ctx: CommandContext<MyContext>) {
  try {
    if (!ctx.session?.userId) {
      await ctx.reply('Please connect your exchange first using /start')
      return
    }
    
    // Check if user has API keys configured
    const apiKey = await prisma.apiKey.findFirst({
      where: {
        userId: ctx.session.userId,
        exchange: 'BLOFIN',
        isActive: true
      }
    })
    
    if (!apiKey) {
      await ctx.reply(
        'No exchange connection found. Please connect your Blofin account first:\n' +
        '/start - Connect exchange'
      )
      return
    }
    
    await ctx.reply('🧪 *Test Order Menu*\n\nSelect an option:', {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '📈 Test Buy $10 BTC', callback_data: 'testorder_btc_buy_10' },
            { text: '📉 Test Sell $10 BTC', callback_data: 'testorder_btc_sell_10' }
          ],
          [
            { text: '📊 Check Balance', callback_data: 'testorder_balance' },
            { text: '📋 Check Positions', callback_data: 'testorder_positions' }
          ],
          [
            { text: '❌ Cancel', callback_data: 'testorder_cancel' }
          ]
        ]
      }
    })
  } catch (error) {
    logger.error({ error }, 'Test order command failed')
    await ctx.reply('Failed to show test order menu. Please try again.')
  }
}

// Handle test order callbacks
export async function handleTestOrderCallback(ctx: MyContext, action: string, params: string[]) {
  try {
    if (!ctx.callbackQuery) return
    
    switch (action) {
      case 'btc':
        const symbol = 'BTCUSDT'
        const side = params[0] as 'buy' | 'sell'
        const amount = parseFloat(params[1] || '10')
        
        await ctx.answerCallbackQuery('Placing test order...')
        
        // Load credentials and place order
        await blofinClient.loadCredentials(ctx.session.userId)
        
        try {
          const result = await blofinClient.placeTestMarketOrder(symbol, side, amount)
          
          await ctx.editMessageText(
            `✅ *Test Order Placed Successfully*\n\n` +
            `Symbol: ${symbol}\n` +
            `Side: ${side === 'buy' ? '📈 Buy' : '📉 Sell'}\n` +
            `Amount: $${amount}\n` +
            `Size: ${result.details.size} contracts\n` +
            `Price: $${result.details.currentPrice.toFixed(2)}\n` +
            `Order ID: ${result.order?.ordId || 'N/A'}\n\n` +
            `Use /positions to check your position.`,
            { parse_mode: 'Markdown' }
          )
        } catch (orderError: any) {
          await ctx.editMessageText(
            `❌ *Test Order Failed*\n\n` +
            `Error: ${orderError.message}\n\n` +
            `Please check your API keys and try again.`,
            { parse_mode: 'Markdown' }
          )
        }
        break
        
      case 'balance':
        await ctx.answerCallbackQuery('Checking balance...')
        await blofinClient.loadCredentials(ctx.session.userId)
        
        try {
          const summary = await blofinClient.getAccountSummary()
          
          await ctx.editMessageText(
            `💰 *Account Balance*\n\n` +
            `Total: $${summary.totalBalance.toFixed(2)}\n` +
            `Available: $${summary.availableBalance.toFixed(2)}\n` +
            `In Use: $${summary.frozenBalance.toFixed(2)}\n` +
            `Positions: ${summary.positions}\n\n` +
            summary.balances.map(b => 
              `${b.currency}: ${b.available.toFixed(4)}`
            ).join('\n'),
            { parse_mode: 'Markdown' }
          )
        } catch (balanceError: any) {
          await ctx.editMessageText(
            `❌ Failed to get balance: ${balanceError.message}`,
            { parse_mode: 'Markdown' }
          )
        }
        break
        
      case 'positions':
        await ctx.answerCallbackQuery('Checking positions...')
        await blofinClient.loadCredentials(ctx.session.userId)
        
        try {
          const positions = await blofinClient.getPositions()
          
          if (positions.length === 0) {
            await ctx.editMessageText('No open positions found.')
          } else {
            let message = `📊 *Open Positions*\n\n`
            
            for (const pos of positions) {
              const size = parseFloat(pos.pos) || 0
              const entryPrice = parseFloat(pos.avgPx) || 0
              const markPrice = parseFloat(pos.markPx) || 0
              const pnl = parseFloat(pos.upl) || 0
              const pnlPercent = parseFloat(pos.uplRatio) || 0
              
              message += `*${pos.instId}*\n`
              message += `• Side: ${size > 0 ? '📈 Long' : '📉 Short'}\n`
              message += `• Size: ${Math.abs(size)} contracts\n`
              message += `• Entry: $${entryPrice.toFixed(2)}\n`
              message += `• Mark: $${markPrice.toFixed(2)}\n`
              message += `• PnL: ${pnl >= 0 ? '🟢' : '🔴'} $${pnl.toFixed(2)} (${(pnlPercent * 100).toFixed(2)}%)\n`
              message += `• Leverage: ${pos.lever}x\n\n`
            }
            
            await ctx.editMessageText(message, { parse_mode: 'Markdown' })
          }
        } catch (posError: any) {
          await ctx.editMessageText(
            `❌ Failed to get positions: ${posError.message}`,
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
    await ctx.answerCallbackQuery('Operation failed')
  }
}