import type { MyContext } from '../types.js'
import { ApprovalFlow } from '../services/approval-flow.js'
import { apiClient } from '../services/api-client.js'
import { logger } from '@happetrade/shared-utils'

const approvalFlow = new ApprovalFlow()

export async function handleTradeCardCallbacks(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  const tradeCardId = params[0] || ''
  
  switch (action) {
    case 'simulate':
      await approvalFlow.handleSimulate(ctx, tradeCardId)
      break
    
    case 'amount':
      if (params[0] === 'warn') {
        // High-risk warning for large amounts
        await ctx.answerCallbackQuery({
          text: 'This trade requires a significant portion of your balance. Please review carefully.',
          show_alert: true
        })
        await approvalFlow.handleAmountSelection(ctx, params[1] || '')
      } else {
        await approvalFlow.handleAmountSelection(ctx, tradeCardId)
      }
      break
    
    case 'setamount':
      const amount = parseFloat(params[1] || '0')
      await approvalFlow.handleFinalConfirmation(ctx, tradeCardId || '', amount)
      break
    
    case 'customamount':
      await ctx.answerCallbackQuery()
      await ctx.reply(
        'Please enter the amount you want to invest (in USD):\n\n' +
        '_Example: 100 for $100_',
        { parse_mode: 'Markdown' }
      )
      
      // Store state for conversation
      if (ctx.session) {
        ctx.session.approvalFlow = {
          tradeCardId: tradeCardId || '',
          step: 'AMOUNT',
          expiresAt: new Date(Date.now() + 300000) // 5 minutes
        }
      }
      break
    
    case 'execute':
      const execAmount = parseFloat(params[1] || '0')
      await approvalFlow.handleExecution(ctx, tradeCardId || '', execAmount)
      break
    
    case 'dismiss':
      await ctx.answerCallbackQuery('Trade card dismissed')
      await apiClient.dismissTradeCard(tradeCardId || '')
      
      await ctx.editMessageText(
        '_Trade opportunity dismissed_',
        { parse_mode: 'Markdown' }
      )
      
      // Clear from session
      if (ctx.session && ctx.session.currentTradeCard === tradeCardId) {
        delete ctx.session.currentTradeCard
      }
      break
    
    case 'details':
      await ctx.answerCallbackQuery()
      const tradeCard = await apiClient.getTradeCard(tradeCardId || '')
      
      let details = `*Detailed Analysis*\n\n`
      details += `*Technical Indicators:*\n`
      
      // Note: indicators not part of the current rationale schema
      if (tradeCard.rationale.signals) {
        tradeCard.rationale.signals.forEach((signal: string) => {
          details += `• ${signal}\n`
        })
      }
      
      details += `\n*Risk Assessment:*\n`
      details += `• Max Drawdown: ${tradeCard.estimates.maxDrawdown ? `$${tradeCard.estimates.maxDrawdown.toFixed(2)}` : 'N/A'}\n`
      details += `• Expected P&L: ${tradeCard.estimates.expectedPnl ? `$${tradeCard.estimates.expectedPnl.toFixed(2)}` : 'N/A'}\n`
      details += `• Estimated Fees: ${tradeCard.estimates.estimatedFees ? `$${tradeCard.estimates.estimatedFees.toFixed(2)}` : 'N/A'}\n`
      
      await ctx.reply(details, {
        parse_mode: 'Markdown',
        reply_to_message_id: ctx.callbackQuery?.message?.message_id
      })
      break
    
    case 'cancel':
      await ctx.answerCallbackQuery('Trade cancelled')
      await ctx.editMessageText(
        '_Trade cancelled_',
        { parse_mode: 'Markdown' }
      )
      
      // Clear approval flow
      if (ctx.session) {
        delete ctx.session.approvalFlow
      }
      break
    
    case 'done':
      await ctx.answerCallbackQuery()
      await ctx.deleteMessage()
      break
    
    case 'needconfirm':
      await ctx.answerCallbackQuery({
        text: 'Please type the confirmation code to proceed',
        show_alert: true
      })
      break
    
    default:
      await ctx.answerCallbackQuery('Unknown trade card action')
      logger.warn({ action }, 'Unknown trade card action')
  }
}