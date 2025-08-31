import { Bot } from 'grammy'
import { Menu } from '@grammyjs/menu'
import type { MyContext } from '../types.js'

export function setupMenus(bot: Bot<MyContext>): void {
  // Main menu
  const mainMenu = new Menu<MyContext>('main-menu')
    .text('Opportunities', async (ctx) => {
      await ctx.reply('Use /opportunities to view available trades')
    })
    .text('Positions', async (ctx) => {
      await ctx.reply('Use /positions to view open positions')
    })
    .row()
    .text('Policy', async (ctx) => {
      await ctx.reply('Use /policy to view your risk policy')
    })
    .text('Help', async (ctx) => {
      await ctx.reply('Use /help for assistance')
    })
  
  bot.use(mainMenu)
  
  // Trade approval menu
  const tradeMenu = new Menu<MyContext>('trade-menu')
    .text('Simulate', async (ctx) => {
      await ctx.answerCallbackQuery('Simulating...')
      // Handle simulation
    })
    .text('Approve', async (ctx) => {
      await ctx.answerCallbackQuery('Processing approval...')
      // Handle approval
    })
    .row()
    .text('Dismiss', async (ctx) => {
      await ctx.answerCallbackQuery('Dismissed')
      await ctx.deleteMessage()
    })
  
  bot.use(tradeMenu)
}