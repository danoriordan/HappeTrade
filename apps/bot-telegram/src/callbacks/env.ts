import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'
import { blofinClient } from '../services/blofin-client.js'

export async function handleEnvCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  // Handle compound actions
  if (action === 'confirm' && params[0] === 'prod') {
    action = 'confirm_prod'
  } else if (action === 'switch' && params[0] === 'demo') {
    action = 'switch_demo'
  } else if (action === 'switch' && params[0] === 'prod' && params[1] === 'confirmed') {
    action = 'switch_prod_confirmed'
  } else if (action === 'check' && params[0] === 'balance') {
    action = 'check_balance'
  }
  
  switch (action) {
    case 'confirm_prod':
      await ctx.answerCallbackQuery()
      
      await ctx.editMessageText(
        '*⚠️ IMPORTANT: Production Mode Confirmation*\n\n' +
        '🔴 *WARNING: You are about to switch to PRODUCTION mode*\n\n' +
        'This means:\n' +
        '• You will trade with REAL money\n' +
        '• All losses are permanent\n' +
        '• Mistakes can cost you actual funds\n' +
        '• There is no undo button\n\n' +
        '*Are you absolutely sure?*\n\n' +
        '_Type the following to confirm:_\n' +
        '`I understand the risks and want to trade with real money`',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: '❌ Cancel', callback_data: 'env_cancel' }
            ]]
          }
        }
      )
      
      // Set a flag in session to expect confirmation text
      if (ctx.session) {
        ctx.session.expectingProdConfirmation = true
      }
      
      logger.info({ userId: ctx.session?.userId }, 'Waiting for production confirmation text')
      break
    
    case 'switch_demo':
      await ctx.answerCallbackQuery('Switching to Demo mode...')
      
      try {
        // Find the API key
        const apiKey = await prisma.apiKey.findFirst({
          where: {
            userId: ctx.session!.userId!,
            exchange: 'BLOFIN',
            isActive: true
          }
        })
        
        if (!apiKey) {
          throw new Error('No API key found')
        }
        
        // Update to DEMO
        await prisma.apiKey.update({
          where: { id: apiKey.id },
          data: { environment: 'DEMO' }
        })
        
        // Also update user's default environment
        await prisma.user.update({
          where: { id: ctx.session!.userId! },
          data: { defaultExchangeEnv: 'DEMO' }
        })
        
        logger.info({ userId: ctx.session!.userId }, 'Switched to DEMO environment')
        
        await ctx.editMessageText(
          '✅ *Switched to Demo Mode*\n\n' +
          'You are now trading with virtual funds.\n' +
          'Perfect for testing strategies without risk!\n\n' +
          'Use /status to check your demo balance.',
          { parse_mode: 'Markdown' }
        )
      } catch (error) {
        logger.error({ error }, 'Failed to switch to demo')
        await ctx.editMessageText(
          'Failed to switch environment. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'switch_prod_confirmed':
      // Don't call answerCallbackQuery if this is from a message handler
      if (ctx.callbackQuery) {
        await ctx.answerCallbackQuery('Switching to Production mode...')
      }
      
      try {
        // Find the API key
        const apiKey = await prisma.apiKey.findFirst({
          where: {
            userId: ctx.session!.userId!,
            exchange: 'BLOFIN',
            isActive: true
          }
        })
        
        if (!apiKey) {
          throw new Error('No API key found')
        }
        
        // Update to PRODUCTION
        await prisma.apiKey.update({
          where: { id: apiKey.id },
          data: { environment: 'PRODUCTION' }
        })
        
        // Also update user's default environment
        await prisma.user.update({
          where: { id: ctx.session!.userId! },
          data: { defaultExchangeEnv: 'PRODUCTION' }
        })
        
        logger.info({ userId: ctx.session!.userId }, 'Switched to PRODUCTION environment')
        
        await ctx.reply(
          '🔴 *PRODUCTION MODE ACTIVATED*\n\n' +
          '⚠️ You are now trading with REAL money!\n\n' +
          '*Safety Tips:*\n' +
          '• Start with small positions\n' +
          '• Always use stop-losses\n' +
          '• Double-check before approving trades\n' +
          '• Monitor your positions closely\n' +
          '• Use /panic to close all positions in emergency\n\n' +
          'Use /status to check your real balance.\n' +
          'Use /policy to review your risk settings.',
          { parse_mode: 'Markdown' }
        )
      } catch (error) {
        logger.error({ error }, 'Failed to switch to production')
        await ctx.reply(
          'Failed to switch environment. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'check_balance':
      await ctx.answerCallbackQuery('Checking balance...')
      
      try {
        await blofinClient.loadCredentials(ctx.session!.userId!)
        const balances = await blofinClient.getAccountBalance()
        
        let message = '*Account Balances*\n\n'
        
        for (const balance of balances) {
          if (balance.balance > 0) {
            message += `*${balance.currency}:*\n`
            message += `• Total: ${balance.balance.toFixed(4)}\n`
            message += `• Available: ${balance.available.toFixed(4)}\n`
            message += `• In Use: ${balance.frozen.toFixed(4)}\n\n`
          }
        }
        
        await ctx.reply(message, { parse_mode: 'Markdown' })
      } catch (error) {
        logger.error({ error }, 'Failed to check balance')
        await ctx.reply('Failed to check balance. Please try again.')
      }
      break
    
    case 'cancel':
      await ctx.answerCallbackQuery('Cancelled')
      
      if (ctx.session) {
        ctx.session.expectingProdConfirmation = false
      }
      
      await ctx.editMessageText(
        'Environment switch cancelled.\n' +
        'Use /setenv to manage your trading environment.',
        { parse_mode: 'Markdown' }
      )
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown action')
  }
}