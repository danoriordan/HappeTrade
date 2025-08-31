import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatPercent } from '../utils/formatters.js'

export async function handlePolicyCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  switch (action) {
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
            risk_level: 'low',
            daily_loss_limit_pct: 0.01,
            per_trade_cap_pct: 0.01,
            max_leverage: 2
          },
          medium: {
            risk_level: 'medium',
            daily_loss_limit_pct: 0.02,
            per_trade_cap_pct: 0.02,
            max_leverage: 3
          },
          high: {
            risk_level: 'high',
            daily_loss_limit_pct: 0.05,
            per_trade_cap_pct: 0.03,
            max_leverage: 5
          }
        }
        
        const policy = await apiClient.updateUserPolicy(
          ctx.session!.userId!,
          presets[riskLevel as keyof typeof presets]
        )
        
        await ctx.editMessageText(
          `*Policy Updated*\n\n` +
          `Risk level set to: *${riskLevel.toUpperCase()}*\n\n` +
          `Your new limits:\n` +
          `• Daily Loss: ${formatPercent(policy.daily_loss_limit_pct)}\n` +
          `• Per Trade: ${formatPercent(policy.per_trade_cap_pct)}\n` +
          `• Max Leverage: ${policy.max_leverage}x`,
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
    
    case 'strategies':
      await ctx.answerCallbackQuery()
      
      try {
        const policy = await apiClient.getUserPolicy(ctx.session!.userId!)
        const hasGrid = policy.allowed_playbooks.includes('neutral_grid')
        const hasMomentum = policy.allowed_playbooks.includes('momentum')
        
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
        message += `*Risk Level:* ${policy.risk_level.toUpperCase()}\n`
        message += `*Daily Loss Limit:* ${formatPercent(policy.daily_loss_limit_pct)}\n`
        message += `*Per Trade Cap:* ${formatPercent(policy.per_trade_cap_pct)}\n`
        message += `*Max Leverage:* ${policy.max_leverage}x\n\n`
        
        message += `*Allowed Strategies:*\n`
        policy.allowed_playbooks.forEach((playbook: string) => {
          const emoji = playbook === 'neutral_grid' ? '⚖️' : '📈'
          const name = playbook === 'neutral_grid' ? 'Neutral Grid' : 'Momentum'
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