import type { Conversation } from '@grammyjs/conversations'
import type { MyContext } from '../types.js'
import { ApprovalFlow } from '../services/approval-flow.js'

export async function customAmountConversation(
  conversation: Conversation<MyContext>,
  ctx: MyContext
): Promise<void> {
  if (!ctx.session?.approvalFlow?.tradeCardId) {
    await ctx.reply('No active trade approval. Please start over.')
    return
  }
  
  const tradeCardId = ctx.session.approvalFlow.tradeCardId
  
  // Wait for amount input
  const amountCtx = await conversation.wait()
  const amountText = amountCtx.message?.text
  
  if (!amountText) {
    await ctx.reply('Invalid input. Please enter a number.')
    return
  }
  
  // Parse amount
  const amount = parseFloat(amountText.replace(/[$,]/g, ''))
  
  if (isNaN(amount) || amount <= 0) {
    await ctx.reply('Invalid amount. Please enter a positive number.')
    return
  }
  
  if (amount < 10) {
    await ctx.reply('Minimum investment is $10. Please enter a larger amount.')
    return
  }
  
  // Continue with approval flow
  const approvalFlow = new ApprovalFlow()
  await approvalFlow.handleFinalConfirmation(ctx, tradeCardId, amount)
}