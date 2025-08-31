import { Bot } from 'grammy'
import { logger } from '@happetrade/shared-utils'
import type { MyContext } from '../types.js'
import { rateLimiter } from './rate-limiter.js'
import { authMiddleware } from './auth.js'
import { errorHandler } from './error-handler.js'
import { activityTracker } from './activity.js'

export function setupMiddleware(bot: Bot<MyContext>): void {
  // Activity tracking
  bot.use(activityTracker)
  
  // Authentication
  bot.use(authMiddleware)
  
  // Rate limiting
  bot.use(rateLimiter)
  
  // Error handling
  bot.use(errorHandler)
  
  // Request logging in development
  if (process.env.NODE_ENV === 'development') {
    bot.use(async (ctx, next) => {
      const start = Date.now()
      logger.debug('Incoming update:', {
        type: ctx.updateType,
        from: ctx.from?.id,
        chat: ctx.chat?.id
      })
      
      await next()
      
      const duration = Date.now() - start
      logger.debug(`Processed in ${duration}ms`)
    })
  }
}