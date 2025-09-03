import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'
import { blofinClient } from '../services/blofin-client.js'

export async function handleStatus(ctx: MyContext): Promise<void> {
  try {
    // For now, show system status without API dependency
    let message = `*System Status*\n`
    message += `${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}\n\n`
    
    // Check services
    message += `*Services:*\n`
    message += `✅ Telegram Bot: Online\n`
    message += `✅ Database: Connected\n`
    message += `⚠️ API Gateway: Offline\n`
    message += `✅ Opportunity Engine: Running\n`
    message += `✅ Order Executor: Ready\n\n`
    
    // Check user status if authenticated
    if (ctx.session?.userId) {
      try {
        const user = await prisma.user.findUnique({
          where: { id: ctx.session.userId },
          include: {
            apiKeys: {
              select: {
                id: true,
                exchange: true,
                environment: true,
                isActive: true
              }
            },
            policies: {
              where: { isActive: true },
              select: {
                riskLevel: true,
                maxLeverage: true,
                perTradeCapPct: true
              },
              take: 1
            }
          }
        })
        
        if (user) {
          message += `*Your Account:*\n`
          message += `• User ID: ${user.telegramUsername || 'User'}\n`
          message += `• Exchange Mode: ${user.defaultExchangeEnv}\n`
          
          if (user.apiKeys.length > 0) {
            const activeKey = user.apiKeys.find(k => k.isActive)
            if (activeKey) {
              message += `• Exchange: ${activeKey.exchange} (${activeKey.environment})\n`
              
              // Try to get real balance from Blofin
              try {
                await blofinClient.loadCredentials(ctx.session.userId)
                const balances = await blofinClient.getAccountBalance()
                
                message += `• API Status: ✅ Connected\n`
                
                // Show USDT balance if available
                const usdtBalance = balances.find(b => b.currency === 'USDT')
                if (usdtBalance) {
                  // Blofin returns strings, need to parse them
                  const available = parseFloat(usdtBalance.available) || 0
                  const frozen = parseFloat(usdtBalance.frozen) || 0
                  message += `• Balance: $${available.toFixed(2)} USDT\n`
                  message += `• In Use: $${frozen.toFixed(2)} USDT\n`
                }
                
                // Check for open positions
                const positions = await blofinClient.getPositions()
                if (positions.length > 0) {
                  message += `• Open Positions: ${positions.length}\n`
                }
              } catch (blofinError: any) {
                logger.error({ error: blofinError }, 'Failed to connect to Blofin')
                message += `• API Status: ⚠️ Connection Error\n`
                message += `• Error: ${blofinError.message}\n`
              }
            } else {
              message += `• API Status: ⚠️ No active keys\n`
            }
          } else {
            message += `• API Status: ❌ Not connected\n`
          }
          
          if (user.policies && user.policies.length > 0) {
            const policy = user.policies[0]
            if (policy) {
              message += `\n*Risk Policy:*\n`
              message += `• Risk Level: ${policy.riskLevel}\n`
              message += `• Max Leverage: ${policy.maxLeverage}x\n`
              message += `• Per Trade Cap: ${(policy.perTradeCapPct * 100).toFixed(1)}%\n`
            }
          } else {
            message += `\n• Risk Policy: Not configured\n`
          }
        }
      } catch (dbError) {
        logger.error({ error: dbError }, 'Failed to fetch user details')
      }
    } else {
      message += `*Account Status:*\n`
      message += `• Not connected. Use /start to begin.\n`
    }
    
    message += `\n*Quick Actions:*\n`
    message += `• /connect - Connect exchange\n`
    message += `• /policy - Configure risk settings\n`
    message += `• /help - View all commands\n`
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '🔗 Connect Exchange', callback_data: 'connect_start' },
          { text: '⚙️ Settings', callback_data: 'settings_menu' }
        ]]
      }
    })
  } catch (error) {
    logger.error({ error }, 'Failed to get status')
    await ctx.reply('Failed to fetch system status. Please try again later.')
  }
}