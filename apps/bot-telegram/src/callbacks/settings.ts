import type { MyContext } from '../types.js'

export async function handleSettingsCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  if (!ctx.session) {
    await ctx.answerCallbackQuery('Session not available')
    return
  }
  
  switch (action) {
    case 'notifications':
      if (params[0] === 'toggle') {
        ctx.session.settings.notifications = !ctx.session.settings.notifications
        await ctx.answerCallbackQuery(
          ctx.session.settings.notifications ? 'Notifications enabled' : 'Notifications disabled'
        )
        
        // Refresh settings message
        await updateSettingsMessage(ctx)
      }
      break
    
    case 'compact':
      if (params[0] === 'toggle') {
        ctx.session.settings.compactMode = !ctx.session.settings.compactMode
        await ctx.answerCallbackQuery(
          ctx.session.settings.compactMode ? 'Compact mode enabled' : 'Compact mode disabled'
        )
        
        await updateSettingsMessage(ctx)
      }
      break
    
    case 'prices':
      if (params[0] === 'toggle') {
        ctx.session.settings.showPrices = !ctx.session.settings.showPrices
        await ctx.answerCallbackQuery(
          ctx.session.settings.showPrices ? 'Prices will be shown' : 'Prices will be hidden'
        )
        
        await updateSettingsMessage(ctx)
      }
      break
    
    case 'language':
      await ctx.answerCallbackQuery()
      await ctx.editMessageText(
        '*Select Language:*',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'English', callback_data: 'settings_language_en' },
                { text: 'Spanish', callback_data: 'settings_language_es' }
              ],
              [
                { text: 'Chinese', callback_data: 'settings_language_zh' },
                { text: 'Japanese', callback_data: 'settings_language_ja' }
              ],
              [
                { text: 'Back', callback_data: 'settings_back' }
              ]
            ]
          }
        }
      )
      break
    
    case 'language_en':
    case 'language_es':
    case 'language_zh':
    case 'language_ja':
      const lang = action.split('_')[1] || 'en'
      ctx.session.settings.language = lang
      await ctx.answerCallbackQuery(`Language set to ${lang.toUpperCase()}`)
      await updateSettingsMessage(ctx)
      break
    
    case 'timezone':
      await ctx.answerCallbackQuery()
      await ctx.editMessageText(
        '*Select Timezone:*',
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'UTC', callback_data: 'settings_tz_UTC' },
                { text: 'EST', callback_data: 'settings_tz_EST' }
              ],
              [
                { text: 'PST', callback_data: 'settings_tz_PST' },
                { text: 'CET', callback_data: 'settings_tz_CET' }
              ],
              [
                { text: 'JST', callback_data: 'settings_tz_JST' },
                { text: 'CST', callback_data: 'settings_tz_CST' }
              ],
              [
                { text: 'Back', callback_data: 'settings_back' }
              ]
            ]
          }
        }
      )
      break
    
    case 'tz_UTC':
    case 'tz_EST':
    case 'tz_PST':
    case 'tz_CET':
    case 'tz_JST':
    case 'tz_CST':
      const tz = action.split('_')[1] || 'UTC'
      ctx.session.settings.timezone = tz
      await ctx.answerCallbackQuery(`Timezone set to ${tz}`)
      await updateSettingsMessage(ctx)
      break
    
    case 'back':
      await ctx.answerCallbackQuery()
      await updateSettingsMessage(ctx)
      break
    
    case 'close':
      await ctx.answerCallbackQuery()
      await ctx.deleteMessage()
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown settings action')
  }
}

async function updateSettingsMessage(ctx: MyContext): Promise<void> {
  if (!ctx.session) return
  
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
  
  await ctx.editMessageText(message, {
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
          { text: 'Close', callback_data: 'settings_close' }
        ]
      ]
    }
  })
}