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
  
  // Parse resetAt as Date if it's a string (from Redis)
  let resetAt: Date | null = null
  if (ctx.session.rateLimit?.resetAt) {
    resetAt = new Date(ctx.session.rateLimit.resetAt)
  }
  
  // Initialize or check rate limit
  if (!ctx.session.rateLimit || !resetAt) {
    ctx.session.rateLimit = {
      count: 1,
      resetAt: new Date(now.getTime() + 60000) // 1 minute from now
    }
  } else if (resetAt < now) {
    // Reset the counter
    ctx.session.rateLimit = {
      count: 1,
      resetAt: new Date(now.getTime() + 60000)
    }
  } else {
    // Increment counter
    ctx.session.rateLimit.count++
    
    if (ctx.session.rateLimit.count > maxRequests) {
      const waitTime = Math.ceil((resetAt.getTime() - now.getTime()) / 1000)
      
      logger.warn({
        userId: ctx.from.id,
        count: ctx.session.rateLimit.count,
        waitTime
      }, 'Rate limit exceeded')
      
      await ctx.reply(
        `Rate limit exceeded. Please wait ${waitTime} seconds before trying again.`,
        { reply_to_message_id: ctx.message?.message_id }
      )
      
      return // Don't call next()
    }
  }
  
  return next()
}