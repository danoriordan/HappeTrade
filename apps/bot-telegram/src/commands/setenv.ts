import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'

export async function handleSetEnv(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    // Get current API key
    const apiKey = await prisma.apiKey.findFirst({
      where: {
        userId: ctx.session.userId,
        exchange: 'BLOFIN',
        isActive: true
      }
    })
    
    if (!apiKey) {
      await ctx.reply(
        '*No API Key Found*\n\n' +
        'Please connect your exchange first using /connect',
        { parse_mode: 'Markdown' }
      )
      return
    }
    
    const currentEnv = apiKey.environment
    
    let message = `*Exchange Environment Settings*\n\n`
    message += `Current Mode: *${currentEnv}*\n\n`
    
    if (currentEnv === 'DEMO') {
      message += `⚠️ *Demo Mode Active*\n`
      message += `• Trading with virtual funds\n`
      message += `• No real money at risk\n`
      message += `• Perfect for testing strategies\n\n`
      message += `Switch to Production to trade with real funds.`
    } else {
      message += `🔴 *PRODUCTION MODE ACTIVE*\n`
      message += `• Trading with REAL funds\n`
      message += `• Real money at risk\n`
      message += `• All trades are executed on live market\n\n`
      message += `⚠️ Be extra careful with your decisions!`
    }
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: currentEnv === 'DEMO' ? '🔄 Switch to Production' : '🔄 Switch to Demo',
              callback_data: currentEnv === 'DEMO' ? 'env_confirm_prod' : 'env_switch_demo'
            }
          ],
          [
            { text: '🔍 Check Balance', callback_data: 'env_check_balance' }
          ]
        ]
      }
    })
  } catch (error) {
    logger.error({ error }, 'Failed to get environment settings')
    await ctx.reply('Failed to retrieve environment settings. Please try again.')
  }
}