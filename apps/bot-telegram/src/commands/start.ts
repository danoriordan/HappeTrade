import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'

export async function handleStart(ctx: MyContext): Promise<void> {
  const welcomeMessage = `
*Welcome to HappeTrade!*

I'm your trading assistant that helps you execute smart trades with human approval.

Here's how to get started:
1. Connect your exchange account with /connect
2. Set your risk policy with /policy
3. Wait for opportunities or check /opportunities

*Key Features:*
• Neutral Grid & Momentum strategies
• Approve every trade before execution
• Built-in risk management
• Emergency /panic button
• Real-time position monitoring

Ready to begin? Use /connect to link your exchange account.
  `.trim()
  
  // Check if user exists
  if (ctx.from && ctx.session) {
    try {
      let user = await prisma.user.findUnique({
        where: { telegramId: ctx.from.id.toString() }
      })
      
      if (!user) {
        // Create new user
        user = await prisma.user.create({
          data: {
            telegramId: ctx.from.id.toString(),
            telegramUsername: ctx.from.username,
            firstName: ctx.from.first_name,
            lastName: ctx.from.last_name
          }
        })
        
        logger.info('New user created', { userId: user.id, telegramId: ctx.from.id })
      }
      
      ctx.session.userId = user.id
    } catch (error) {
      logger.error('Failed to create/find user:', error)
    }
  }
  
  await ctx.reply(welcomeMessage, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[
        { text: 'Connect Exchange', callback_data: 'start_connect' },
        { text: 'Learn More', url: 'https://happetrade.com/docs' }
      ]]
    }
  })
}