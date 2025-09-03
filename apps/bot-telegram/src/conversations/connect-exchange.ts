import type { Conversation } from '@grammyjs/conversations'
import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { logger } from '@happetrade/shared-utils'

export async function connectExchangeConversation(
  conversation: Conversation<MyContext>,
  ctx: MyContext
): Promise<void> {
  await ctx.reply(
    '*Connect Exchange - Step 1/3*\n\n' +
    'Please enter your Blofin API Key:\n\n' +
    '_Your API key should look like: 12ab34cd-56ef-78gh-90ij-1234567890ab_',
    { parse_mode: 'Markdown' }
  )
  
  // Wait for API key
  const apiKeyCtx = await conversation.wait()
  const apiKey = apiKeyCtx.message?.text
  
  if (!apiKey || apiKey.length < 20) {
    await ctx.reply('Invalid API key format. Please try again with /connect')
    return
  }
  
  await ctx.reply(
    '*Connect Exchange - Step 2/3*\n\n' +
    'Please enter your Blofin Secret Key:\n\n' +
    '_Keep this secret! It will be encrypted and stored securely._',
    { parse_mode: 'Markdown' }
  )
  
  // Wait for secret key
  const secretCtx = await conversation.wait()
  const secretKey = secretCtx.message?.text
  
  if (!secretKey || secretKey.length < 20) {
    await ctx.reply('Invalid secret key format. Please try again with /connect')
    return
  }
  
  // Delete the secret message for security
  try {
    await ctx.api.deleteMessage(secretCtx.chat!.id, secretCtx.message!.message_id)
  } catch (error) {
    logger.warn({}, 'Could not delete secret key message')
  }
  
  await ctx.reply(
    '*Connect Exchange - Step 3/3*\n\n' +
    'Please enter your Blofin Passphrase (if required):\n\n' +
    '_If you don\'t have a passphrase, type "none"_',
    { parse_mode: 'Markdown' }
  )
  
  // Wait for passphrase
  const passphraseCtx = await conversation.wait()
  const passphrase = passphraseCtx.message?.text
  
  if (passphrase) {
    // Delete the passphrase message for security
    try {
      await ctx.api.deleteMessage(passphraseCtx.chat!.id, passphraseCtx.message!.message_id)
    } catch (error) {
      logger.warn({}, 'Could not delete passphrase message')
    }
  }
  
  // Show processing message
  await ctx.reply('Connecting to Blofin and validating credentials...')
  
  try {
    // Connect to exchange
    const result = await apiClient.connectExchange(ctx.session!.userId!, {
      apiKey,
      secretKey,
      passphrase: passphrase === 'none' ? undefined : passphrase,
      exchange: 'blofin',
      testnet: false // Change based on user preference
    })
    
    await ctx.reply(
      `*Exchange Connected Successfully!*\n\n` +
      `Exchange: Blofin\n` +
      `Account Type: ${result.accountType}\n` +
      `Balance: $${result.balance.toFixed(2)}\n\n` +
      `You're all set! I'll start monitoring for trading opportunities.\n` +
      `Use /opportunities to check available trades.`,
      { parse_mode: 'Markdown' }
    )
    
    logger.info({
      userId: ctx.session?.userId,
      exchange: 'blofin'
    }, 'Exchange connected')
  } catch (error) {
    logger.error({ error }, 'Failed to connect exchange')
    
    await ctx.reply(
      '*Connection Failed*\n\n' +
      `Error: ${(error as any).message || 'Invalid credentials'}\n\n` +
      'Please check your API credentials and try again with /connect\n\n' +
      '_Make sure your API key has trading permissions enabled._',
      { parse_mode: 'Markdown' }
    )
  }
}