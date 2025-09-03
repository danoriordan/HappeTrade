import type { MyContext } from '../types.js'
import { apiClient } from './api-client.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'
import { logger } from '@happetrade/shared-utils'

export class ApprovalFlow {
  
  async handleSimulate(ctx: MyContext, tradeCardId: string): Promise<void> {
    await ctx.answerCallbackQuery('Simulating trade...')
    
    try {
      // Get trade card and simulate
      const tradeCard = await apiClient.getTradeCard(tradeCardId)
      const simulation = await apiClient.simulateTrade(tradeCardId, tradeCard.estimates.marginNeeded)
      
      let message = `*Simulation Results*\n\n`
      message += `Symbol: ${tradeCard.symbol}\n`
      message += `Strategy: ${tradeCard.playbook === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'}\n\n`
      
      message += `*Execution Plan:*\n`
      message += `• Orders to place: ${simulation.orderCount}\n`
      message += `• Total volume: ${formatCurrency(simulation.totalVolume)}\n`
      message += `• Margin required: ${formatCurrency(simulation.marginRequired)}\n`
      message += `• Est. fees: ${formatCurrency(simulation.estimatedFees)}\n\n`
      
      message += `*Profit Scenarios:*\n`
      message += `• Best case: +${formatCurrency(simulation.bestCase)} (${formatPercent(simulation.bestCasePct)})\n`
      message += `• Expected: +${formatCurrency(simulation.expected)} (${formatPercent(simulation.expectedPct)})\n`
      message += `• Break-even: ${simulation.breakEvenTime}\n\n`
      
      message += `*Risks:*\n`
      message += `• Max loss: -${formatCurrency(simulation.maxLoss)} (${formatPercent(simulation.maxLossPct)})\n`
      message += `• Liquidation: $${simulation.liquidationPrice.toFixed(2)}\n`
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Proceed to Amount', callback_data: `tc_amount_${tradeCardId}` },
              { text: 'Back', callback_data: `tc_view_${tradeCardId}` }
            ]
          ]
        }
      })
      
      // Store simulation in session
      if (ctx.session) {
        ctx.session.approvalFlow = {
          tradeCardId,
          step: 'SIMULATE',
          simulationResult: simulation,
          expiresAt: new Date(Date.now() + 300000) // 5 minutes
        }
      }
    } catch (error) {
      logger.error({ error }, 'Simulation failed')
      await ctx.editMessageText(
        'Failed to simulate trade. Please try again.',
        { parse_mode: 'Markdown' }
      )
    }
  }
  
  async handleAmountSelection(ctx: MyContext, tradeCardId: string): Promise<void> {
    await ctx.answerCallbackQuery()
    
    try {
      const tradeCard = await apiClient.getTradeCard(tradeCardId)
      const balance = await apiClient.getUserBalance(ctx.session!.userId!)
      
      const suggested = balance.available * 0.02 // 2% default
      const minAmount = 10 // $10 minimum
      // const maxAmount = balance.available * 0.1 // 10% max without warning - unused
      
      let message = `*Select Investment Amount*\n\n`
      message += `Available: ${formatCurrency(balance.available)}\n`
      message += `In use: ${formatCurrency(balance.usedMargin)}\n`
      message += `Suggested: ${formatCurrency(suggested)} (2% of available)\n\n`
      message += `Minimum: ${formatCurrency(minAmount)}\n`
      message += `Card requires: ${formatCurrency(tradeCard.estimates.marginNeeded)}\n`
      
      // Quick pick buttons
      const quickPicks = [
        balance.available * 0.01, // 1%
        balance.available * 0.02, // 2%
        balance.available * 0.03, // 3%
        balance.available * 0.05  // 5%
      ].filter(amount => amount >= minAmount)
      
      const keyboard: any[][] = []
      
      // Add quick pick buttons (2 per row)
      for (let i = 0; i < quickPicks.length; i += 2) {
        const row = []
        
        const amount1 = quickPicks[i]
        if (amount1 !== undefined) {
          const pct1 = (amount1 / balance.available * 100)
          row.push({
            text: `${pct1.toFixed(1)}% ($${amount1.toFixed(0)})`,
            callback_data: `tc_setamount_${tradeCardId}_${amount1.toFixed(0)}`
          })
        }
        
        if (i + 1 < quickPicks.length) {
          const amount2 = quickPicks[i + 1]
          if (amount2 !== undefined) {
            const pct2 = (amount2 / balance.available * 100)
            row.push({
              text: `${pct2.toFixed(1)}% ($${amount2.toFixed(0)})`,
              callback_data: `tc_setamount_${tradeCardId}_${amount2.toFixed(0)}`
            })
          }
        }
        
        keyboard.push(row)
      }
      
      // Add custom amount and back buttons
      keyboard.push([
        { text: 'Custom Amount', callback_data: `tc_customamount_${tradeCardId}` },
        { text: 'Back', callback_data: `tc_simulate_${tradeCardId}` }
      ])
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      })
      
      if (ctx.session && ctx.session.approvalFlow) {
        ctx.session.approvalFlow.step = 'AMOUNT'
      }
    } catch (error) {
      logger.error({ error }, 'Amount selection failed')
      await ctx.editMessageText(
        'Failed to load amount selection. Please try again.',
        { parse_mode: 'Markdown' }
      )
    }
  }
  
  async handleFinalConfirmation(
    ctx: MyContext,
    tradeCardId: string,
    amount: number
  ): Promise<void> {
    await ctx.answerCallbackQuery()
    
    try {
      const tradeCard = await apiClient.getTradeCard(tradeCardId)
      const balance = await apiClient.getUserBalance(ctx.session!.userId!)
      const requiresDoubleConfirm = (amount / balance.available) > 0.05
      
      // Generate panic code
      const panicCode = Math.floor(Math.random() * 9000) + 1000
      
      let message = `*Final Confirmation*\n\n`
      message += `*Trade Summary:*\n`
      message += `• Symbol: ${tradeCard.symbol}\n`
      message += `• Strategy: ${tradeCard.playbook === 'NEUTRAL_GRID' ? 'Neutral Grid' : 'Momentum'}\n`
      message += `• Amount: ${formatCurrency(amount)}\n`
      message += `• Leverage: ${tradeCard.params.leverage}x\n`
      
      if ('sl' in tradeCard.params && tradeCard.params.sl) {
        message += `• Stop Loss: $${tradeCard.params.sl.toFixed(2)}\n`
      }
      
      if ('tp' in tradeCard.params && tradeCard.params.tp) {
        if (typeof tradeCard.params.tp === 'number') {
          message += `• Take Profit: $${tradeCard.params.tp.toFixed(2)}\n`
        } else if (Array.isArray(tradeCard.params.tp)) {
          message += `• Take Profits: ${tradeCard.params.tp.length} levels\n`
        }
      }
      
      message += `\n*Costs:*\n`
      const estimatedFees = amount * 0.001 // 0.1% estimate
      message += `• Margin: ${formatCurrency(amount)}\n`
      message += `• Est. Fees: ${formatCurrency(estimatedFees)}\n`
      
      message += `\n*Panic Code:* \`${panicCode}\`\n`
      message += `_Save this code! You'll need it for emergency stops._\n`
      
      if (requiresDoubleConfirm) {
        const confirmCode = Math.floor(Math.random() * 900) + 100
        message += `\n*HIGH RISK WARNING*\n`
        message += `This trade uses ${(amount / balance.available * 100).toFixed(1)}% of your balance.\n`
        message += `To confirm, reply with: *CONFIRM ${confirmCode}*`
        
        if (ctx.session && ctx.session.approvalFlow) {
          ctx.session.approvalFlow.confirmCode = confirmCode.toString()
        }
      }
      
      const keyboard = requiresDoubleConfirm
        ? [[
            { text: `Type CONFIRM ${ctx.session?.approvalFlow?.confirmCode}`, callback_data: 'tc_needconfirm' }
          ], [
            { text: 'Cancel', callback_data: `tc_cancel_${tradeCardId}` }
          ]]
        : [[
            { text: 'Execute Trade', callback_data: `tc_execute_${tradeCardId}_${amount}` },
            { text: 'Cancel', callback_data: `tc_cancel_${tradeCardId}` }
          ]]
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      })
      
      if (ctx.session && ctx.session.approvalFlow) {
        ctx.session.approvalFlow.step = 'CONFIRM'
        ctx.session.approvalFlow.selectedAmount = amount
      }
      
      // Store panic code (in production, this would be stored securely)
      logger.info({ tradeCardId, panicCode }, 'Panic code generated')
    } catch (error) {
      logger.error({ error }, 'Confirmation failed')
      await ctx.editMessageText(
        'Failed to prepare confirmation. Please try again.',
        { parse_mode: 'Markdown' }
      )
    }
  }
  
  async handleExecution(
    ctx: MyContext,
    tradeCardId: string,
    amount: number
  ): Promise<void> {
    await ctx.answerCallbackQuery('Approving trade...')
    
    try {
      // Step 1: Approve the trade card through the API
      const approvalResult = await apiClient.approveTradeCard(tradeCardId, amount, ctx.session!.userId!)
      
      // Store job ID in session for status tracking
      if (ctx.session) {
        ctx.session.executionJobId = approvalResult.jobId
        ctx.session.executingTradeCardId = tradeCardId
      }
      
      // Show initial execution message
      let message = `✅ *Trade Approved!*\n\n`
      message += `📤 *Executing Order...*\n\n`
      message += `• Trade Card: \`${tradeCardId}\`\n`
      message += `• Amount: ${formatCurrency(amount)}\n`
      message += `• Job ID: \`${approvalResult.jobId}\`\n\n`
      message += `⏳ *Status:* Submitting to exchange...\n\n`
      message += `_You'll receive updates as the order executes._`
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: '🔄 Refresh Status', callback_data: `job_status_${approvalResult.jobId}` },
            { text: '📊 View Positions', callback_data: 'positions_list' }
          ]]
        }
      })
      
      // Clear approval flow
      if (ctx.session) {
        delete ctx.session.approvalFlow
      }
      
      logger.info({
        userId: ctx.session?.userId,
        tradeCardId,
        amount,
        jobId: approvalResult.jobId
      }, 'Trade approved and queued for execution')
      
    } catch (error) {
      logger.error({ error }, 'Trade approval failed')
      
      // Handle specific error types
      let errorMessage = 'Unknown error'
      let showRetry = true
      
      if ((error as any).response?.data?.code) {
        const errorCode = (error as any).response.data.code
        const errorDetails = (error as any).response.data.message
        
        switch (errorCode) {
          case 'POLICY_VIOLATION':
            errorMessage = `Policy violation: ${errorDetails}`
            showRetry = false
            break
          case 'INSUFFICIENT_BALANCE':
            errorMessage = 'Insufficient balance for this trade'
            showRetry = false
            break
          case 'TRADE_CARD_NOT_FOUND':
            errorMessage = 'Trade card expired or not found'
            showRetry = false
            break
          case 'CONFIRMATION_REQUIRED':
            errorMessage = 'Additional confirmation required'
            showRetry = true
            break
          default:
            errorMessage = errorDetails || errorMessage
        }
      } else if ((error as any).message) {
        errorMessage = (error as any).message
      }
      
      await ctx.editMessageText(
        `❌ *Trade Approval Failed*\n\n` +
        `Error: ${errorMessage}\n\n` +
        `${showRetry ? 'You can try again or cancel.' : 'Please review and try with a different opportunity.'}`,
        {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: showRetry ? [[
              { text: '🔄 Try Again', callback_data: `tc_amount_${tradeCardId}` },
              { text: '❌ Cancel', callback_data: `tc_cancel_${tradeCardId}` }
            ]] : [[
              { text: '📊 View Other Opportunities', callback_data: 'opportunities_list' },
              { text: '✅ Done', callback_data: 'tc_done' }
            ]]
          }
        }
      )
    }
  }
}