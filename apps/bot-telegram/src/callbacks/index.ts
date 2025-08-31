import { Bot } from 'grammy'
import type { MyContext } from '../types.js'
import { handleTradeCardCallbacks } from './trade-card.js'
import { handlePositionCallbacks } from './positions.js'
import { handlePanicCallbacks } from './panic.js'
import { handleSettingsCallbacks } from './settings.js'
import { handlePolicyCallbacks } from './policy.js'
import { logger } from '@happetrade/shared-utils'

export function setupCallbacks(bot: Bot<MyContext>): void {
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data
    const [category, action, ...params] = data.split('_')
    
    logger.debug('Callback query:', { category, action, params })
    
    if (!category || !action) {
      await ctx.answerCallbackQuery('Invalid action')
      return
    }
    
    try {
      switch (category) {
        case 'tc': // Trade card actions
          await handleTradeCardCallbacks(ctx, action, params)
          break
        
        case 'pos': // Position actions
        case 'positions':
          await handlePositionCallbacks(ctx, action, params)
          break
        
        case 'panic': // Panic actions
          await handlePanicCallbacks(ctx, action, params)
          break
        
        case 'settings': // Settings actions
          await handleSettingsCallbacks(ctx, action, params)
          break
        
        case 'policy': // Policy actions
          await handlePolicyCallbacks(ctx, action, params)
          break
        
        case 'start': // Start flow actions
          if (action === 'connect') {
            await ctx.answerCallbackQuery()
            await ctx.reply('Please use /connect to start the connection process.')
          }
          break
        
        case 'opportunities':
          if (action === 'list' || action === 'new') {
            await ctx.answerCallbackQuery()
            await ctx.reply('Use /opportunities to view available trades.')
          }
          break
        
        default:
          await ctx.answerCallbackQuery('Unknown action')
          logger.warn('Unknown callback category:', category)
      }
    } catch (error) {
      logger.error('Callback error:', error)
      await ctx.answerCallbackQuery('An error occurred. Please try again.')
    }
  })
}