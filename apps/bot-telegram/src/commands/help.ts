import type { MyContext } from '../types.js'

export async function handleHelp(ctx: MyContext): Promise<void> {
  const message = `
*HappeTrade Bot Commands*

*Getting Started:*
/start - Start using HappeTrade
/connect - Connect your exchange account
/policy - Configure your risk policy

*Trading:*
/opportunities - View available trade opportunities
/positions - View your open positions
/history - View your trade history
/status - View portfolio status

*Graduation:*
/graduation - Check demo to production graduation status

*Emergency:*
/panic - Emergency close all positions

*Settings:*
/settings - Configure bot preferences
/help - Show this help message

*Quick Tips:*
• All trades require your approval before execution
• Use inline buttons to approve/reject opportunities
• The panic command will close all positions immediately
• You'll receive alerts for fills, SL/TP hits, and important events

*Need Help?*
• Documentation: https://happetrade.com/docs
• Support: support@happetrade.com
• Telegram Community: @happetrade

*Trading Strategies:*
• *Neutral Grid:* Places buy/sell orders in a range, profits from volatility
• *Momentum:* Follows strong directional moves with defined risk/reward

Stay safe and trade smart! 💪
  `.trim()
  
  await ctx.reply(message, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[
        { text: 'Quick Start Guide', url: 'https://happetrade.com/quickstart' },
        { text: 'Video Tutorial', url: 'https://happetrade.com/tutorial' }
      ]]
    }
  })
}