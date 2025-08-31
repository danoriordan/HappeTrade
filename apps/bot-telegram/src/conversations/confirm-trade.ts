import type { Conversation } from '@grammyjs/conversations'
import type { MyContext } from '../types.js'
import { ApprovalFlow } from '../services/approval-flow.js'

export async function confirmTradeConversation(
  conversation: Conversation<MyContext>,
  ctx: MyContext
): Promise<void> {
  if (!ctx.session?.approvalFlow) {
    await ctx.reply('No active trade approval. Please start over.')
    return
  }
  
  const { tradeCardId, selectedAmount, confirmCode } = ctx.session.approvalFlow
  
  if (!confirmCode) {
    await ctx.reply('No confirmation required. Processing trade...')
    return
  }
  
  await ctx.reply(
    `Please type *CONFIRM ${confirmCode}* to execute this high-risk trade:`,
    { parse_mode: 'Markdown' }
  )
  
  // Wait for confirmation
  const confirmCtx = await conversation.wait()
  const confirmText = confirmCtx.message?.text
  
  if (confirmText !== `CONFIRM ${confirmCode}`) {
    await ctx.reply(
      'Incorrect confirmation code. Trade cancelled for safety.\n' +
      'Use /opportunities to view other trades.'
    )
    
    // Clear approval flow
    delete ctx.session.approvalFlow
    return
  }
  
  // Execute the trade
  const approvalFlow = new ApprovalFlow()
  await approvalFlow.handleExecution(ctx, tradeCardId!, selectedAmount!)
}