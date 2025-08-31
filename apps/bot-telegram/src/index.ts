import 'dotenv/config'
import { TelegramBot } from './bot.js'
import { AlertService } from './services/alert-service.js'
import { logger } from '@happetrade/shared-utils'

async function main() {
  try {
    logger.info('Starting Telegram bot...')
    
    // Initialize bot
    const bot = new TelegramBot()
    
    // Initialize alert service
    const alertService = new AlertService()
    
    // Start services
    await bot.start()
    await alertService.start()
    
    logger.info('Bot is running successfully')
    
    // Graceful shutdown
    process.on('SIGINT', async () => {
      logger.info('Shutting down bot...')
      await bot.stop()
      await alertService.stop()
      process.exit(0)
    })
    
    process.on('SIGTERM', async () => {
      logger.info('Shutting down bot...')
      await bot.stop()
      await alertService.stop()
      process.exit(0)
    })
    
  } catch (error) {
    logger.error('Failed to start bot:', error)
    process.exit(1)
  }
}

main()