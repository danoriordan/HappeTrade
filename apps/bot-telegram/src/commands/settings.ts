import type { MyContext } from '../types.js'

export async function handleSettings(ctx: MyContext): Promise<void> {
  if (!ctx.session) {
    await ctx.reply('Session not available. Please try again.')
    return
  }
  
  const settings = ctx.session.settings
  
  const message = `
*Bot Settings*

*Notifications:* ${settings.notifications ? 'Enabled ✅' : 'Disabled ❌'}
*Language:* ${settings.language.toUpperCase()}
*Timezone:* ${settings.timezone}
*Compact Mode:* ${settings.compactMode ? 'On' : 'Off'}
*Show Prices:* ${settings.showPrices ? 'Yes' : 'No'}

Select what you'd like to change:
  `.trim()
  
  await ctx.reply(message, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [
          { 
            text: `${settings.notifications ? 'Disable' : 'Enable'} Notifications`, 
            callback_data: 'settings_notifications_toggle' 
          }
        ],
        [
          { text: 'Change Language', callback_data: 'settings_language' },
          { text: 'Change Timezone', callback_data: 'settings_timezone' }
        ],
        [
          { 
            text: `Compact Mode: ${settings.compactMode ? 'OFF' : 'ON'}`, 
            callback_data: 'settings_compact_toggle' 
          }
        ],
        [
          { 
            text: `Price Display: ${settings.showPrices ? 'HIDE' : 'SHOW'}`, 
            callback_data: 'settings_prices_toggle' 
          }
        ],
        [
          { text: 'Back', callback_data: 'settings_close' }
        ]
      ]
    }
  })
}