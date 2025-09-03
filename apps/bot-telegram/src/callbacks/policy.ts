import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatPercent } from '../utils/formatters.js'

import { logger } from '@happetrade/shared-utils'

export async function handlePolicyCallbacks(
  ctx: MyContext,
  action: string,
  _params: string[]
): Promise<void> {
  switch (action) {
    case 'menu':
    case 'view':
      await ctx.answerCallbackQuery()
      
      try {
        const { prisma } = await import('../db.js')
        
        // Get current policy from database
        const policy = await prisma.policy.findFirst({
          where: { 
            userId: ctx.session!.userId!,
            isActive: true
          }
        })
        
        if (!policy) {
          await ctx.reply('No active policy found. Use /policy to create one.')
          return
        }
        
        let message = `*Risk Policy Configuration*\n\n`
        message += `Current Settings:\n`
        message += `• Risk Level: ${policy.riskLevel}\n`
        message += `• Daily Loss Limit: ${(policy.dailyLossLimitPct * 100).toFixed(1)}%\n`
        message += `• Per Trade Cap: ${(policy.perTradeCapPct * 100).toFixed(1)}%\n`
        message += `• Max Leverage: ${policy.maxLeverage}x\n`
        message += `• Allowed Strategies: ${policy.allowedPlaybooks.map(p => 
          p === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'
        ).join(', ')}\n\n`
        message += `Use the buttons below to adjust your risk parameters:`
        
        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '⚙️ Edit Settings', callback_data: 'policy_edit' },
                { text: '📋 Use Preset', callback_data: 'policy_presets' }
              ],
              [
                { text: '🔄 Refresh', callback_data: 'policy_view' }
              ]
            ]
          }
        })
        
        logger.debug({ userId: ctx.session!.userId, policy }, 'Displayed policy')
      } catch (error) {
        logger.error({ error }, 'Failed to fetch policy in callback')
        await ctx.reply('Failed to fetch policy. Please try again later.')
      }
      break
    
    case 'edit':
      await ctx.answerCallbackQuery()
      await ctx.editMessageText(
        '*Edit Risk Policy*\n\n' +
        'What would you like to change?',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Risk Level', callback_data: 'policy_risk' },
                { text: 'Daily Loss Limit', callback_data: 'policy_loss' }
              ],
              [
                { text: 'Per Trade Cap', callback_data: 'policy_cap' },
                { text: 'Max Leverage', callback_data: 'policy_leverage' }
              ],
              [
                { text: 'Allowed Strategies', callback_data: 'policy_strategies' }
              ],
              [
                { text: 'Back', callback_data: 'policy_view' }
              ]
            ]
          }
        }
      )
      break
    
    case 'presets':
      await ctx.answerCallbackQuery()
      await ctx.editMessageText(
        '*Risk Presets*\n\n' +
        '*Conservative:*\n' +
        '• Daily Loss: 1%\n' +
        '• Per Trade: 1%\n' +
        '• Max Leverage: 2x\n\n' +
        '*Moderate:*\n' +
        '• Daily Loss: 2%\n' +
        '• Per Trade: 2%\n' +
        '• Max Leverage: 3x\n\n' +
        '*Aggressive:*\n' +
        '• Daily Loss: 5%\n' +
        '• Per Trade: 3%\n' +
        '• Max Leverage: 5x\n\n' +
        'Select a preset:',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Conservative', callback_data: 'policy_preset_low' },
                { text: 'Moderate', callback_data: 'policy_preset_medium' }
              ],
              [
                { text: 'Aggressive', callback_data: 'policy_preset_high' }
              ],
              [
                { text: 'Cancel', callback_data: 'policy_view' }
              ]
            ]
          }
        }
      )
      break
    
    case 'preset_low':
    case 'preset_medium':
    case 'preset_high':
      const riskLevel = action.split('_')[1]
      await ctx.answerCallbackQuery('Updating policy...')
      
      try {
        const presets = {
          low: {
            riskLevel: 'LOW' as const,
            dailyLossLimitPct: 0.01,
            perTradeCapPct: 0.01,
            maxLeverage: 2
          },
          medium: {
            riskLevel: 'MEDIUM' as const,
            dailyLossLimitPct: 0.02,
            perTradeCapPct: 0.02,
            maxLeverage: 3
          },
          high: {
            riskLevel: 'HIGH' as const,
            dailyLossLimitPct: 0.05,
            perTradeCapPct: 0.03,
            maxLeverage: 5
          }
        }
        
        const policy = await apiClient.updateUserPolicy(
          ctx.session!.userId!,
          presets[riskLevel as keyof typeof presets]
        )
        
        await ctx.editMessageText(
          `*Policy Updated*\n\n` +
          `Risk level set to: *${riskLevel?.toUpperCase() || 'UNKNOWN'}*\n\n` +
          `Your new limits:\n` +
          `• Daily Loss: ${formatPercent(policy.dailyLossLimitPct)}\n` +
          `• Per Trade: ${formatPercent(policy.perTradeCapPct)}\n` +
          `• Max Leverage: ${policy.maxLeverage}x`,
          { parse_mode: 'Markdown' }
        )
      } catch (error) {
        await ctx.editMessageText(
          'Failed to update policy. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'risk':
      await ctx.answerCallbackQuery()
      await ctx.editMessageText(
        '*Select Risk Level:*',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Low', callback_data: 'policy_setrisk_low' },
                { text: 'Medium', callback_data: 'policy_setrisk_medium' },
                { text: 'High', callback_data: 'policy_setrisk_high' }
              ],
              [
                { text: 'Back', callback_data: 'policy_edit' }
              ]
            ]
          }
        }
      )
      break
    
    case 'setrisk':
      // params[0] will have the risk level (low, medium, high)
      const selectedRisk = _params[0]?.toUpperCase() || 'LOW'
      await ctx.answerCallbackQuery('Updating risk level...')
      
      try {
        const { prisma } = await import('../db.js')
        
        // Update policy in database - need to find it first then update by id
        const existingPolicy = await prisma.policy.findFirst({
          where: { 
            userId: ctx.session!.userId!,
            isActive: true
          }
        })
        
        if (!existingPolicy) {
          throw new Error('No active policy found')
        }
        
        const policy = await prisma.policy.update({
          where: { id: existingPolicy.id },
          data: { 
            riskLevel: selectedRisk as any,
            // Also update related limits based on risk level
            ...(selectedRisk === 'LOW' && {
              dailyLossLimitPct: 0.01,
              perTradeCapPct: 0.01,
              maxLeverage: 2
            }),
            ...(selectedRisk === 'MEDIUM' && {
              dailyLossLimitPct: 0.02,
              perTradeCapPct: 0.02,
              maxLeverage: 3
            }),
            ...(selectedRisk === 'HIGH' && {
              dailyLossLimitPct: 0.05,
              perTradeCapPct: 0.03,
              maxLeverage: 5
            })
          }
        })
        
        logger.info({ userId: ctx.session!.userId, riskLevel: selectedRisk }, 'Updated risk level')
        
        await ctx.editMessageText(
          `✅ *Risk Level Updated*\n\n` +
          `Risk level set to: *${selectedRisk}*\n\n` +
          `Your new limits:\n` +
          `• Daily Loss: ${(policy.dailyLossLimitPct * 100).toFixed(1)}%\n` +
          `• Per Trade: ${(policy.perTradeCapPct * 100).toFixed(1)}%\n` +
          `• Max Leverage: ${policy.maxLeverage}x\n\n` +
          `These settings help protect your capital while allowing for profitable trading opportunities.`,
          { 
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [[
                { text: '← Back to Policy', callback_data: 'policy_view' }
              ]]
            }
          }
        )
      } catch (error) {
        await ctx.editMessageText(
          'Failed to update risk level. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'strategies':
      await ctx.answerCallbackQuery()
      
      try {
        const policy = await apiClient.getUserPolicy(ctx.session!.userId!)
        const hasGrid = policy.allowedPlaybooks.includes('NEUTRAL_GRID')
        const hasMomentum = policy.allowedPlaybooks.includes('MOMENTUM')
        
        await ctx.editMessageText(
          '*Allowed Strategies:*\n\n' +
          `Neutral Grid: ${hasGrid ? '✅' : '❌'}\n` +
          `Momentum: ${hasMomentum ? '✅' : '❌'}\n\n` +
          'Toggle strategies:',
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  { 
                    text: `${hasGrid ? 'Disable' : 'Enable'} Grid`, 
                    callback_data: 'policy_toggle_grid' 
                  },
                  { 
                    text: `${hasMomentum ? 'Disable' : 'Enable'} Momentum`, 
                    callback_data: 'policy_toggle_momentum' 
                  }
                ],
                [
                  { text: 'Back', callback_data: 'policy_edit' }
                ]
              ]
            }
          }
        )
      } catch (error) {
        await ctx.editMessageText(
          'Failed to load strategies. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    case 'view':
      await ctx.answerCallbackQuery('Loading policy...')
      
      try {
        const policy = await apiClient.getUserPolicy(ctx.session!.userId!)
        
        let message = `*Your Risk Policy*\n\n`
        message += `*Risk Level:* ${policy.riskLevel}\n`
        message += `*Daily Loss Limit:* ${formatPercent(policy.dailyLossLimitPct)}\n`
        message += `*Per Trade Cap:* ${formatPercent(policy.perTradeCapPct)}\n`
        message += `*Max Leverage:* ${policy.maxLeverage}x\n\n`
        
        message += `*Allowed Strategies:*\n`
        policy.allowedPlaybooks.forEach((playbook: string) => {
          const emoji = playbook === 'NEUTRAL_GRID' ? '⚖️' : '📈'
          const name = playbook === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'
          message += `${emoji} ${name}\n`
        })
        
        await ctx.editMessageText(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[
              { text: 'Edit Policy', callback_data: 'policy_edit' },
              { text: 'Risk Presets', callback_data: 'policy_presets' }
            ]]
          }
        })
      } catch (error) {
        await ctx.editMessageText(
          'Failed to load policy. Please try again.',
          { parse_mode: 'Markdown' }
        )
      }
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown policy action')
  }
}