import 'dotenv/config'
import { TelegramBot } from './bot.js'
import { AlertService } from './services/alert-service.js'
import { startWebhookServer } from './webhook-server.js'
import { logger } from '@happetrade/shared-utils'

async function main() {
  try {
    logger.info({}, 'Starting Telegram bot...')
    
    // Initialize bot
    const bot = new TelegramBot()
    
    // Initialize alert service
    const alertService = new AlertService()
    
    // Start services
    await bot.start()
    await alertService.start()
    
    // Start webhook server for receiving updates from API
    const webhookPort = parseInt(process.env.BOT_WEBHOOK_PORT || '3001')
    await startWebhookServer(webhookPort)
    logger.info({ port: webhookPort }, 'Bot webhook server listening for API updates')
    
    logger.info({}, 'Bot is running successfully')
    
    // Graceful shutdown
    process.on('SIGINT', async () => {
      logger.info({}, 'Shutting down bot...')
      await bot.stop()
      await alertService.stop()
      process.exit(0)
    })
    
    process.on('SIGTERM', async () => {
      logger.info({}, 'Shutting down bot...')
      await bot.stop()
      await alertService.stop()
      process.exit(0)
    })
    
  } catch (error) {
    logger.error({ error }, 'Failed to start bot')
    process.exit(1)
  }
}

main()