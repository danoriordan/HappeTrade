import { Bot, session } from 'grammy'
import { conversations } from '@grammyjs/conversations'
import { hydrate } from '@grammyjs/hydrate'
import { I18n } from '@grammyjs/i18n'
import { run } from '@grammyjs/runner'
import { RedisAdapter } from '@grammyjs/storage-redis'
import Redis from 'ioredis'
import { logger } from '@happetrade/shared-utils'
import { config } from './config.js'
import type { MyContext, SessionData } from './types.js'
import { setupCommands } from './commands/index.js'
import { setupMenus } from './menus/index.js'
import { setupConversations } from './conversations/index.js'
import { setupCallbacks } from './callbacks/index.js'
import { setupMiddleware } from './middleware/index.js'
import { setupWebhook } from './webhook.js'
import { initPositionMonitor } from './services/position-monitor.js'

export class TelegramBot {
  private bot: Bot<MyContext>
  private redis: Redis
  private positionMonitor: any
  
  constructor() {
    this.bot = new Bot<MyContext>(config.BOT_TOKEN)
    this.redis = new Redis(config.REDIS_URL)
    
    // Inject config into context
    this.bot.use((ctx, next) => {
      ctx.config = config
      return next()
    })
    
    this.setupBot()
  }
  
  private setupBot(): void {
    // Session management with Redis
    const storage = new RedisAdapter<SessionData>({ instance: this.redis })
    
    this.bot.use(session({
      storage,
      initial: (): SessionData => ({
        telegramId: 0,
        settings: {
          notifications: true,
          language: config.DEFAULT_LANGUAGE,
          timezone: 'UTC',
          compactMode: false,
          showPrices: true
        },
        lastActivity: new Date()
      }),
      getSessionKey: (ctx) => {
        return ctx.from?.id ? `session:${ctx.from.id}` : undefined
      }
    }))
    
    // Hydration for easier reply methods
    this.bot.use(hydrate())
    
    // Internationalization
    const i18n = new I18n<MyContext>({
      defaultLocale: config.DEFAULT_LANGUAGE,
      directory: 'locales',
      useSession: true
    })
    this.bot.use(i18n)
    
    // Conversations for complex flows
    this.bot.use(conversations())
    
    // Setup middleware
    setupMiddleware(this.bot)
    
    // Setup all components
    setupCommands(this.bot)
    setupMenus(this.bot)
    setupConversations(this.bot)
    setupCallbacks(this.bot)
    
    // Add debug logging for all updates
    this.bot.use(async (ctx, next) => {
      if (ctx.message?.text) {
        logger.info({ 
          text: ctx.message.text,
          from: ctx.from?.id,
          sessionUserId: ctx.session?.userId
        }, 'Received command/message')
      }
      return next()
    })
    
    // Error boundary
    this.bot.catch((err) => {
      logger.error({ 
        error: err,
        message: err.message,
        stack: err.stack,
        name: err.name,
        ctx: err.ctx?.update
      }, 'Bot error - detailed')
    })
  }
  
  async start(): Promise<void> {
    try {
      // Initialize position monitor
      this.positionMonitor = initPositionMonitor(this.bot)
      logger.info('Position monitor initialized')
      
      // Set bot commands
      await this.bot.api.setMyCommands([
        { command: 'start', description: 'Start using HappeTrade' },
        { command: 'connect', description: 'Connect exchange account' },
        { command: 'policy', description: 'Configure risk policy' },
        { command: 'status', description: 'View portfolio status' },
        { command: 'setenv', description: 'Switch Demo/Production' },
        { command: 'opportunities', description: 'View trade opportunities' },
        { command: 'positions', description: 'Current positions' },
        { command: 'history', description: 'Trade history' },
        { command: 'panic', description: 'Emergency close all positions' },
        { command: 'help', description: 'Get help' },
        { command: 'settings', description: 'Bot settings' }
      ])
      
      if (config.BOT_MODE === 'webhook') {
        // Setup webhook
        await setupWebhook(this.bot)
        logger.info('Bot started in webhook mode')
      } else {
        // Start polling
        run(this.bot, {
          runner: {
            fetch: {
              allowed_updates: ['message', 'callback_query', 'inline_query']
            }
          }
        })
        logger.info('Bot started in polling mode')
      }
      
      logger.info('Telegram bot is running')
    } catch (error) {
      logger.error({ error }, 'Failed to start bot')
      throw error
    }
  }
  
  async stop(): Promise<void> {
    await this.bot.stop()
    await this.redis.quit()
    logger.info('Bot stopped')
  }
}