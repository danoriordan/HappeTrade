import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { formatPercent } from '../utils/formatters.js'

export async function handlePolicy(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    const policy = await apiClient.getUserPolicy(ctx.session.userId)
    
    let message = `*Your Risk Policy*\n\n`
    
    message += `*Risk Level:* ${policy.risk_level.toUpperCase()}\n`
    message += `*Daily Loss Limit:* ${formatPercent(policy.daily_loss_limit_pct)}\n`
    message += `*Per Trade Cap:* ${formatPercent(policy.per_trade_cap_pct)}\n`
    message += `*Max Leverage:* ${policy.max_leverage}x\n\n`
    
    message += `*Trading Preferences:*\n`
    message += `• Maker Bias: ${policy.maker_bias ? 'Yes' : 'No'}\n`
    message += `• Funding Ceiling: ${policy.funding_ceiling_bp} bps\n`
    message += `• Slippage Tolerance: ${policy.slippage_bps} bps\n`
    message += `• Double Confirm Above: ${formatPercent(policy.require_double_confirm_above_pct)}\n\n`
    
    message += `*Allowed Strategies:*\n`
    policy.allowed_playbooks.forEach((playbook: string) => {
      const emoji = playbook === 'neutral_grid' ? '⚖️' : '📈'
      const name = playbook === 'neutral_grid' ? 'Neutral Grid' : 'Momentum'
      message += `${emoji} ${name}\n`
    })
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: 'Edit Policy', callback_data: 'policy_edit' },
          { text: 'Risk Presets', callback_data: 'policy_presets' }
        ]]
      }
    })
  } catch (error) {
    await ctx.reply('Failed to fetch policy. Please try again later.')
  }
}