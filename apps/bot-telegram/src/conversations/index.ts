import { Bot } from 'grammy'
import { createConversation } from '@grammyjs/conversations'
import type { MyContext } from '../types.js'
import { connectExchangeConversation } from './connect-exchange.js'
import { customAmountConversation } from './custom-amount.js'
import { confirmTradeConversation } from './confirm-trade.js'

export function setupConversations(bot: Bot<MyContext>): void {
  // Register conversations
  bot.use(createConversation(connectExchangeConversation))
  bot.use(createConversation(customAmountConversation))
  bot.use(createConversation(confirmTradeConversation))
}