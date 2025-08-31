import { ErrorHandler } from 'grammy'
import type { MyContext } from '../types.js'
import { logger } from '@happetrade/shared-utils'

export const errorHandler: ErrorHandler<MyContext> = async (err) => {
  const ctx = err.ctx
  const error = err.error
  
  logger.error('Error in bot handler:', {
    error: error.message,
    stack: error.stack,
    update: ctx.update,
    from: ctx.from?.id
  })
  
  // Try to notify user about the error
  try {
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery('An error occurred. Please try again.')
    } else if (ctx.message) {
      await ctx.reply(
        'An error occurred while processing your request. Please try again later.',
        { reply_to_message_id: ctx.message.message_id }
      )
    }
  } catch (notifyError) {
    logger.error('Failed to notify user about error:', notifyError)
  }
}