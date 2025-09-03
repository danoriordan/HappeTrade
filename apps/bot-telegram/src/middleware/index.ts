import { Bot } from 'grammy'
import { logger } from '@happetrade/shared-utils'
import type { MyContext } from '../types.js'
import { rateLimiter } from './rate-limiter.js'
import { authMiddleware } from './auth.js'
// Error handler is imported and used in bot.ts via bot.catch()
import { activityTracker } from './activity.js'

export function setupMiddleware(bot: Bot<MyContext>): void {
  // Request logging in development (should be first to log all requests)
  if (process.env.NODE_ENV === 'development') {
    bot.use(async (ctx, next) => {
      const start = Date.now()
      logger.debug({
        update: ctx.update,
        from: ctx.from?.id,
        chat: ctx.chat?.id
      }, 'Incoming update')
      
      await next()
      
      const duration = Date.now() - start
      logger.debug({ duration }, `Processed in ${duration}ms`)
    })
  }
  
  // Activity tracking
  bot.use(activityTracker)
  
  // Authentication
  bot.use(authMiddleware)
  
  // Rate limiting
  bot.use(rateLimiter)
  
  // Error handling is set in bot.ts via bot.catch()
}