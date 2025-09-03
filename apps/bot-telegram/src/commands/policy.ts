import type { MyContext } from '../types.js'
import { prisma } from '../db.js'
import { logger } from '@happetrade/shared-utils'

export async function handlePolicy(ctx: MyContext): Promise<void> {
  logger.info({ userId: ctx.session?.userId }, 'handlePolicy called')
  
  if (!ctx.session?.userId) {
    logger.warn('No userId in session')
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    logger.info({ userId: ctx.session.userId }, 'Fetching policy from database')
    // Get policy from database - use findFirst since userId alone isn't unique
    let policy = await prisma.policy.findFirst({
      where: { 
        userId: ctx.session.userId,
        isActive: true
      }
    })
    
    // If no policy exists, create a default one
    if (!policy) {
      policy = await prisma.policy.create({
        data: {
          userId: ctx.session.userId,
          riskLevel: 'LOW',
          dailyLossLimitPct: 0.02,
          perTradeCapPct: 0.02,
          maxLeverage: 2,
          allowedPlaybooks: ['NEUTRAL_GRID', 'MOMENTUM'],
          makerBias: true,
          fundingCeilingBp: 8,
          slippageBps: 10,
          requireDoubleConfirmAbovePct: 0.05,
          isActive: true
        }
      })
      logger.info({ userId: ctx.session.userId }, 'Created default policy')
    }
    
    let message = `*Your Risk Policy*\n\n`
    
    message += `*Risk Level:* ${policy.riskLevel}\n`
    message += `*Daily Loss Limit:* ${(policy.dailyLossLimitPct * 100).toFixed(1)}%\n`
    message += `*Per Trade Cap:* ${(policy.perTradeCapPct * 100).toFixed(1)}%\n`
    message += `*Max Leverage:* ${policy.maxLeverage}x\n\n`
    
    message += `*Trading Preferences:*\n`
    message += `• Maker Bias: ${policy.makerBias ? 'Yes' : 'No'}\n`
    message += `• Funding Ceiling: ${policy.fundingCeilingBp} bps\n`
    message += `• Slippage Tolerance: ${policy.slippageBps} bps\n`
    message += `• Double Confirm Above: ${(policy.requireDoubleConfirmAbovePct * 100).toFixed(1)}%\n\n`
    
    message += `*Allowed Strategies:*\n`
    policy.allowedPlaybooks.forEach((playbook: string) => {
      const emoji = playbook === 'NEUTRAL_GRID' ? '⚖️' : '📈'
      const name = playbook === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'
      message += `${emoji} ${name}\n`
    })
    
    message += `\n_Use the buttons below to adjust your risk parameters_`
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '⚙️ Edit Policy', callback_data: 'policy_edit' },
            { text: '📋 Risk Presets', callback_data: 'policy_presets' }
          ],
          [
            { text: '🔄 Refresh', callback_data: 'policy_view' }
          ]
        ]
      }
    })
  } catch (error) {
    logger.error({ error }, 'Failed to fetch policy')
    await ctx.reply('Failed to fetch policy. Please try again later.')
  }
}