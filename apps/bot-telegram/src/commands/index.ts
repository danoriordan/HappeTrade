import { Bot } from 'grammy'
import type { MyContext } from '../types.js'
import { logger } from '@happetrade/shared-utils'
import { handleStart } from './start.js'
import { handleConnect } from './connect.js'
import { handlePolicy } from './policy.js'
import { handleStatus } from './status.js'
import { handleOpportunities } from './opportunities.js'
import { handlePositions } from './positions.js'
import { handleHistory } from './history.js'
import { handlePanic } from './panic.js'
import { handleHelp } from './help.js'
import { handleSettings } from './settings.js'
import { handleSetEnv } from './setenv.js'
import { testOrderCommand } from './testorder.js'
import graduation from './graduation.js'

export function setupCommands(bot: Bot<MyContext>): void {
  // Register all command handlers
  bot.command('start', handleStart)
  bot.command('connect', handleConnect)
  bot.command('policy', handlePolicy)
  bot.command('status', handleStatus)
  bot.command('opportunities', handleOpportunities)
  bot.command('positions', handlePositions)
  bot.command('history', handleHistory)
  bot.command('panic', handlePanic)
  bot.command('help', handleHelp)
  bot.command('settings', handleSettings)
  bot.command('setenv', handleSetEnv)
  bot.command('testorder', testOrderCommand)
  
  // Register graduation command and handlers
  bot.use(graduation)
  
  // Handle API credential submission
  bot.on('message:text', async (ctx) => {
    const text = ctx.message.text
    
    // Check if user is confirming production mode
    logger.debug({ 
      expectingProdConfirmation: ctx.session?.expectingProdConfirmation,
      text: text.substring(0, 50) 
    }, 'Checking for production confirmation')
    
    if (ctx.session?.expectingProdConfirmation) {
      if (text === 'I understand the risks and want to trade with real money') {
        ctx.session.expectingProdConfirmation = false
        
        // Import the callback handler and switch to production
        const { handleEnvCallbacks } = await import('../callbacks/env.js')
        await handleEnvCallbacks(ctx, 'switch_prod_confirmed', [])
      } else {
        await ctx.reply(
          'Confirmation text did not match. Production mode switch cancelled.\n' +
          'Use /setenv to try again.'
        )
        ctx.session.expectingProdConfirmation = false
      }
      return
    }
    
    // Check if this looks like API credentials
    if (text.includes('API_KEY') || text.includes('SECRET_KEY') || text.includes('PASSPHRASE')) {
      // Parse credentials
      const apiKeyMatch = text.match(/API_KEY\s*:\s*([^\s\n]+)/i)
      const secretKeyMatch = text.match(/SECRET_KEY\s*:\s*([^\s\n]+)/i)
      const passphraseMatch = text.match(/PASSPHRASE\s*:\s*([^\s\n]+)/i)
      
      if (apiKeyMatch && secretKeyMatch && passphraseMatch) {
        try {
          // Save to database
          const { prisma } = await import('../db.js')
          const { encrypt } = await import('@happetrade/shared-utils')
          const { logger } = await import('@happetrade/shared-utils')
          
          if (!ctx.session?.userId) {
            await ctx.reply('Please use /start first to initialize your account.')
            return
          }
          
          // Encrypt sensitive data
          const encryptedSecret = encrypt(secretKeyMatch[1]!)
          const encryptedPassphrase = encrypt(passphraseMatch[1]!)
          
          // Create or update API key
          await prisma.apiKey.upsert({
            where: {
              userId_exchange_environment: {
                userId: ctx.session.userId,
                exchange: 'BLOFIN',
                environment: 'DEMO'
              }
            },
            update: {
              apiKey: apiKeyMatch[1]!,
              secretKey: encryptedSecret,
              passphrase: encryptedPassphrase,
              isActive: true,
              environment: 'DEMO', // Start with demo
              scope: 'TRADING' // TRADING includes read permissions
            },
            create: {
              userId: ctx.session.userId,
              exchange: 'BLOFIN',
              apiKey: apiKeyMatch[1]!,
              secretKey: encryptedSecret,
              passphrase: encryptedPassphrase,
              environment: 'DEMO',
              scope: 'TRADING', // TRADING includes read permissions
              isActive: true
            }
          })
          
          logger.info({ userId: ctx.session.userId }, 'API credentials saved')
          
          await ctx.reply(`✅ *API Credentials Saved Successfully!*

Your Blofin API credentials have been encrypted and stored securely.

*Configuration:*
• Exchange: Blofin
• Environment: Demo Mode
• Permissions: Read + Trade

*Next Steps:*
1. Use /policy to set your risk parameters
2. Wait for trade opportunities
3. Approve trades via Telegram

*Security Note:*
Your credentials are encrypted and never logged. You can update or remove them anytime.`, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [[
                { text: '⚙️ Configure Risk Policy', callback_data: 'policy_menu' },
                { text: '📊 View Status', callback_data: 'status_check' }
              ]]
            }
          })
          
          // Delete the message containing credentials for security
          try {
            await ctx.deleteMessage()
          } catch (e) {
            // Can't delete if bot doesn't have permission
          }
        } catch (error: any) {
          const { logger } = await import('@happetrade/shared-utils')
          logger.error({ error }, 'Failed to save API credentials')
          await ctx.reply('Failed to save credentials. Please try again.')
        }
      } else {
        await ctx.reply('Please provide all three values: API_KEY, SECRET_KEY, and PASSPHRASE')
      }
    } else if (text.startsWith('/')) {
      // Handle unknown commands
      await ctx.reply(
        'Unknown command. Use /help to see available commands.',
        { reply_to_message_id: ctx.message.message_id }
      )
    }
  })
}