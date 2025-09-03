import { NextFunction } from 'grammy'
import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'

// Commands that don't require authentication
const PUBLIC_COMMANDS = ['/start', '/help', '/status']

export async function authMiddleware(ctx: MyContext, next: NextFunction): Promise<void> {
  // Skip auth for public commands
  if (ctx.message?.text && PUBLIC_COMMANDS.some(cmd => ctx.message!.text!.startsWith(cmd))) {
    return next()
  }
  
  // Skip if no user context
  if (!ctx.from) {
    return next()
  }
  
  // Store Telegram ID in session
  if (ctx.session) {
    ctx.session.telegramId = ctx.from.id
    ctx.session.username = ctx.from.username
  }
  
  // Check if user exists in database
  if (ctx.session && !ctx.session.userId) {
    try {
      const telegramIdStr = ctx.from.id.toString()
      logger.debug({ telegramId: telegramIdStr }, 'Looking up user by Telegram ID')
      
      const user = await prisma.user.findUnique({
        where: { telegramId: telegramIdStr }
      })
      
      if (user) {
        ctx.session.userId = user.id
        logger.info({ userId: user.id, telegramId: ctx.from.id }, 'User authenticated successfully')
      } else {
        logger.warn({ telegramId: telegramIdStr }, 'No user found with this Telegram ID')
      }
    } catch (error) {
      logger.error({ error, telegramId: ctx.from.id }, 'Auth check failed')
    }
  }
  
  // For non-public commands, require authentication
  if (ctx.message?.text && !PUBLIC_COMMANDS.some(cmd => ctx.message!.text!.startsWith(cmd))) {
    if (!ctx.session?.userId) {
      logger.warn({ 
        command: ctx.message.text,
        telegramId: ctx.from?.id,
        sessionExists: !!ctx.session
      }, 'Command blocked - no userId in session')
      await ctx.reply(
        'Please connect your account first. Use /start to begin.',
        { reply_to_message_id: ctx.message?.message_id }
      )
      return // Don't call next()
    }
  }
  
  return next()
}