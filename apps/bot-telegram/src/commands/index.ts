import { Bot } from 'grammy'
import type { MyContext } from '../types.js'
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
  
  // Handle unknown commands
  bot.on('message:text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) {
      await ctx.reply(
        'Unknown command. Use /help to see available commands.',
        { reply_to_message_id: ctx.message.message_id }
      )
    }
  })
}