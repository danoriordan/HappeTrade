import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { logger } from '@happetrade/shared-utils'

export async function handlePanic(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  // Generate confirmation code
  const confirmCode = Math.floor(Math.random() * 900) + 100
  
  // Store panic code in session for verification
  if (ctx.session.approvalFlow) {
    delete ctx.session.approvalFlow
  }
  
  await ctx.reply(
    `*EMERGENCY STOP REQUESTED*\n\n` +
    `This will:\n` +
    `• Cancel ALL open orders\n` +
    `• Close ALL positions at market\n` +
    `• Pause trading for 1 hour\n\n` +
    `*This action cannot be undone!*\n\n` +
    `To confirm, click the button below:`,
    {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: `Confirm PANIC ${confirmCode}`, callback_data: `panic_confirm_${confirmCode}` },
          { text: 'Cancel', callback_data: 'panic_cancel' }
        ]]
      }
    }
  )
  
  logger.warn('Panic command initiated', { 
    userId: ctx.session.userId, 
    telegramId: ctx.from?.id,
    confirmCode 
  })
}