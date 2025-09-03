import { ErrorHandler } from 'grammy'
import type { MyContext } from '../types.js'
import { logger } from '@happetrade/shared-utils'

export const errorHandler: ErrorHandler<MyContext> = async (err) => {
  const ctx = err.ctx
  const error = err.error
  
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined
  
  logger.error({
    error: errorMessage,
    stack: errorStack,
    update: ctx.update,
    from: ctx.from?.id
  }, 'Error in bot handler')
  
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
    logger.error({ error: notifyError }, 'Failed to notify user about error')
  }
}