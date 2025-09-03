import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { logger } from '@happetrade/shared-utils'

export async function handlePanicCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  switch (action) {
    case 'confirm':
      const confirmCode = params[0]
      await ctx.answerCallbackQuery('Executing emergency stop...')
      
      try {
        // Execute panic
        const result = await apiClient.executePanic(ctx.session!.userId!)
        
        await ctx.editMessageText(
          `*EMERGENCY STOP EXECUTED*\n\n` +
          `• Orders cancelled: ${result.ordersCancelled}\n` +
          `• Positions closed: ${result.positionsClosed}\n` +
          `• Total loss: $${Math.abs(result.totalLoss).toFixed(2)}\n\n` +
          `Trading has been paused for 1 hour.\n` +
          `Review your positions and policy before resuming.\n\n` +
          `_Panic code: ${confirmCode}_`,
          { parse_mode: 'Markdown' }
        )
        
        logger.warn({
          userId: ctx.session?.userId,
          confirmCode,
          result
        }, 'Panic executed')
      } catch (error) {
        logger.error({ error }, 'Panic execution failed')
        await ctx.editMessageText(
          '*Failed to execute emergency stop*\n\n' +
          'Please try again or contact support immediately.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'cancel':
      await ctx.answerCallbackQuery('Emergency stop cancelled')
      await ctx.editMessageText(
        '_Emergency stop cancelled. Trading continues normally._',
        { parse_mode: 'Markdown' }
      )
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown panic action')
  }
}