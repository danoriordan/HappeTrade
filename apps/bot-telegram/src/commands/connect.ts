import type { MyContext } from '../types.js'

export async function handleConnect(ctx: MyContext): Promise<void> {
  const message = `
*Connect Your Exchange Account*

To connect your Blofin account:

1. Log in to your Blofin account
2. Go to API Management
3. Create a new API key with:
   • Read permissions
   • Trading permissions (for execution)
   • IP whitelist (recommended)

4. Send me your credentials securely:
   • API Key
   • Secret Key
   • Passphrase (if required)

*Security Notes:*
• Keys are encrypted and stored securely
• We never access withdrawal permissions
• You can revoke access anytime from Blofin

Click the button below to start the connection process:
  `.trim()
  
  await ctx.reply(message, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [[
        { text: 'Enter API Credentials', callback_data: 'connect_start' },
        { text: 'Blofin API Guide', url: 'https://blofin.com/docs/api' }
      ]]
    }
  })
}