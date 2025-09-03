import { Bot, webhookCallback } from 'grammy'
import type { MyContext } from './types.js'
import { logger } from '@happetrade/shared-utils'
import { config } from './config.js'

export async function setupWebhook(bot: Bot<MyContext>): Promise<void> {
  if (config.BOT_MODE !== 'webhook') {
    return
  }
  
  try {
    // Set webhook URL
    const webhookUrl = `${config.WEBHOOK_URL}/${config.BOT_TOKEN}`
    
    await bot.api.setWebhook(webhookUrl, {
      secret_token: config.WEBHOOK_SECRET,
      allowed_updates: ['message', 'callback_query', 'inline_query'],
      drop_pending_updates: true
    })
    
    logger.info({ url: webhookUrl }, 'Webhook set successfully')
    
    // Create webhook handler for use in API server
    const handleWebhook = webhookCallback(bot, 'express')
    
    // Export for use in API server
    ;(global as any).telegramWebhookHandler = handleWebhook
    
  } catch (error) {
    logger.error({ error }, 'Failed to set webhook')
    throw error
  }
}

export async function removeWebhook(bot: Bot<MyContext>): Promise<void> {
  try {
    await bot.api.deleteWebhook()
    logger.info({}, 'Webhook removed')
  } catch (error) {
    logger.error({ error }, 'Failed to remove webhook')
  }
}