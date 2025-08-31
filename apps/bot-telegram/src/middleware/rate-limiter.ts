import { NextFunction } from 'grammy'
import type { MyContext } from '../types.js'
import { logger } from '@happetrade/shared-utils'

export async function rateLimiter(ctx: MyContext, next: NextFunction): Promise<void> {
  if (!ctx.config.ENABLE_RATE_LIMITING) {
    return next()
  }
  
  if (!ctx.from || !ctx.session) {
    return next()
  }
  
  const now = new Date()
  const maxRequests = ctx.config.MAX_REQUESTS_PER_MINUTE
  
  // Initialize or check rate limit
  if (!ctx.session.rateLimit) {
    ctx.session.rateLimit = {
      count: 1,
      resetAt: new Date(now.getTime() + 60000) // 1 minute from now
    }
  } else if (ctx.session.rateLimit.resetAt < now) {
    // Reset the counter
    ctx.session.rateLimit = {
      count: 1,
      resetAt: new Date(now.getTime() + 60000)
    }
  } else {
    // Increment counter
    ctx.session.rateLimit.count++
    
    if (ctx.session.rateLimit.count > maxRequests) {
      const waitTime = Math.ceil((ctx.session.rateLimit.resetAt.getTime() - now.getTime()) / 1000)
      
      logger.warn('Rate limit exceeded', {
        userId: ctx.from.id,
        count: ctx.session.rateLimit.count,
        waitTime
      })
      
      await ctx.reply(
        `Rate limit exceeded. Please wait ${waitTime} seconds before trying again.`,
        { reply_to_message_id: ctx.message?.message_id }
      )
      
      return // Don't call next()
    }
  }
  
  return next()
}