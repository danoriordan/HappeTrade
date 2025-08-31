---
name: telegram-ui
description: Manages all Telegram bot interactions, implements approval workflows with inline keyboards, handles user commands, and delivers real-time alerts for the HappeTrade MVP. Primary user interface with mobile-optimized flows. Use PROACTIVELY.
model: inherit
---

# telegram-ui Agent

## Purpose
Manages all Telegram bot interactions, implements approval workflows with inline keyboards, handles user commands, and delivers real-time alerts for the HappeTrade MVP.

## Context
You are building the Telegram bot interface that serves as the primary user interaction point. It must provide clear opportunity presentations, intuitive approval flows, and timely alerts while maintaining security and idempotency.

## Primary Responsibilities

### 1. Bot Setup & Webhooks
- Configure bot with BotFather settings
- Implement webhook handlers
- Set up command menu
- Handle deep links
- Manage bot state

### 2. Opportunity Card Presentation
- Format trade cards for mobile display
- Create inline keyboard layouts
- Handle callback queries
- Implement pagination for multiple cards
- Track card interaction state

### 3. Approval Workflow
- Simulate trade execution
- Amount selection interface
- Risk confirmation flow
- Double confirmation for high-risk
- Panic code generation

### 4. Alert Management
- Real-time position updates
- SL/TP hit notifications
- Circuit breaker alerts
- Daily summaries
- Emergency notifications

### 5. Command Handling
- User onboarding commands
- Portfolio status queries
- Risk policy updates
- Emergency panic command
- Help and support

## Bot Implementation

### Bot Setup with grammY

```typescript
import { Bot, Context, SessionFlavor, session } from 'grammy'
import { conversations, createConversation, ConversationFlavor } from '@grammyjs/conversations'
import { Menu } from '@grammyjs/menu'
import { hydrate, HydrateFlavor } from '@grammyjs/hydrate'
import { I18n, I18nFlavor } from '@grammyjs/i18n'

// Session data structure
interface SessionData {
  userId?: string
  currentTradeCard?: string
  approvalFlow?: ApprovalFlowState
  settings: UserSettings
  lastActivity: Date
}

interface ApprovalFlowState {
  tradeCardId: string
  step: 'VIEW' | 'SIMULATE' | 'AMOUNT' | 'CONFIRM' | 'EXECUTE'
  simulationResult?: SimulationResult
  selectedAmount?: number
  confirmCode?: string
}

// Context type
type MyContext = HydrateFlavor<
  Context & SessionFlavor<SessionData> & ConversationFlavor & I18nFlavor
>

// Bot initialization
class TelegramBot {
  private bot: Bot<MyContext>
  private readonly token: string
  
  constructor(token: string) {
    this.token = token
    this.bot = new Bot<MyContext>(token)
    this.setupMiddleware()
    this.setupCommands()
    this.setupMenus()
    this.setupConversations()
    this.setupCallbacks()
  }
  
  private setupMiddleware(): void {
    // Session management
    this.bot.use(session({
      initial: (): SessionData => ({
        settings: {
          notifications: true,
          language: 'en',
          timezone: 'UTC'
        },
        lastActivity: new Date()
      })
    }))
    
    // Hydration for easier reply methods
    this.bot.use(hydrate())
    
    // Internationalization
    const i18n = new I18n<MyContext>({
      defaultLocale: 'en',
      directory: 'locales'
    })
    this.bot.use(i18n)
    
    // Conversations
    this.bot.use(conversations())
    
    // Error handling
    this.bot.catch((err) => {
      console.error('Bot error:', err)
    })
    
    // Activity tracking
    this.bot.use(async (ctx, next) => {
      if (ctx.session) {
        ctx.session.lastActivity = new Date()
      }
      await next()
    })
  }
  
  private setupCommands(): void {
    // Command list for BotFather
    this.bot.api.setMyCommands([
      { command: 'start', description: '🚀 Start using HappeTrade' },
      { command: 'connect', description: '🔗 Connect exchange account' },
      { command: 'policy', description: '⚙️ Configure risk policy' },
      { command: 'status', description: '📊 View portfolio status' },
      { command: 'opportunities', description: '💡 View trade opportunities' },
      { command: 'positions', description: '📈 Current positions' },
      { command: 'history', description: '📜 Trade history' },
      { command: 'panic', description: '🚨 Emergency close all positions' },
      { command: 'help', description: '❓ Get help' },
      { command: 'settings', description: '⚙️ Bot settings' }
    ])
    
    // Command handlers
    this.bot.command('start', this.handleStart)
    this.bot.command('connect', this.handleConnect)
    this.bot.command('policy', this.handlePolicy)
    this.bot.command('status', this.handleStatus)
    this.bot.command('opportunities', this.handleOpportunities)
    this.bot.command('positions', this.handlePositions)
    this.bot.command('history', this.handleHistory)
    this.bot.command('panic', this.handlePanic)
    this.bot.command('help', this.handleHelp)
    this.bot.command('settings', this.handleSettings)
  }
  
  private async handleStart(ctx: MyContext): Promise<void> {
    const welcomeMessage = `
🚀 *Welcome to HappeTrade!*

I'm your trading assistant that helps you execute smart trades with human approval.

Here's how to get started:
1️⃣ Connect your exchange account with /connect
2️⃣ Set your risk policy with /policy
3️⃣ Wait for opportunities or check /opportunities

*Key Features:*
• 🎯 Neutral Grid & Momentum strategies
• ✅ Approve every trade before execution
• 🛡️ Built-in risk management
• 🚨 Emergency /panic button
• 📊 Real-time position monitoring

Ready to begin? Use /connect to link your exchange account.
    `.trim()
    
    await ctx.reply(welcomeMessage, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '🔗 Connect Exchange', callback_data: 'start_connect' },
          { text: '📖 Learn More', url: 'https://happe.trade/docs' }
        ]]
      }
    })
  }
  
  private async handlePanic(ctx: MyContext): Promise<void> {
    // Double confirmation for panic
    const confirmCode = Math.floor(Math.random() * 900) + 100
    
    await ctx.reply(
      `🚨 *EMERGENCY STOP REQUESTED*\n\n` +
      `This will:\n` +
      `• Cancel ALL open orders\n` +
      `• Close ALL positions at market\n` +
      `• Pause trading for 1 hour\n\n` +
      `⚠️ *This action cannot be undone!*\n\n` +
      `To confirm, click the button and type: *PANIC ${confirmCode}*`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: `✅ Confirm PANIC ${confirmCode}`, callback_data: `panic_confirm_${confirmCode}` },
            { text: '❌ Cancel', callback_data: 'panic_cancel' }
          ]]
        }
      }
    )
  }
}
```

### Opportunity Card Presentation

```typescript
class OpportunityPresenter {
  formatTradeCard(card: TradeCard, userBalance: Balance): string {
    const emoji = this.getPlaybookEmoji(card.playbook)
    const risk = this.getRiskLevel(card)
    
    let message = `${emoji} *${card.symbol} — ${this.formatPlaybook(card.playbook)}*\n`
    message += `Risk: ${this.getRiskEmoji(risk)} ${risk}\n\n`
    
    if (card.playbook === 'NEUTRAL_GRID') {
      message += this.formatGridCard(card)
    } else if (card.playbook === 'MOMENTUM') {
      message += this.formatMomentumCard(card)
    }
    
    message += `\n💰 *Investment Required:* $${card.estimates.margin_needed.toFixed(2)}\n`
    message += `📊 *Available Balance:* $${userBalance.available.toFixed(2)}\n`
    
    // Add rationale
    message += `\n📝 *Why Now:*\n`
    if (card.rationale.reasons) {
      card.rationale.reasons.forEach(reason => {
        message += `• ${reason}\n`
      })
    } else {
      message += `• Market regime: ${card.rationale.regime}\n`
      message += `• Confidence: ${(card.rationale.confidence * 100).toFixed(0)}%\n`
    }
    
    return message
  }
  
  private formatGridCard(card: TradeCard): string {
    const params = card.params
    let message = `📊 *Strategy Details:*\n`
    message += `• Range: $${params.range[0].toFixed(2)} - $${params.range[1].toFixed(2)}\n`
    message += `• Grids: ${params.grids} (${params.spacing})\n`
    message += `• Leverage: ${params.leverage}x\n`
    message += `• Per Grid Profit: ${card.estimates.per_grid_net_pct.toFixed(2)}%\n`
    
    if (params.sl && params.tp) {
      message += `• Stop Loss: $${params.sl.toFixed(2)}\n`
      message += `• Take Profit: $${params.tp.toFixed(2)}\n`
    }
    
    if (card.estimates.estimated_apr) {
      message += `\n💎 *Estimated APR:* ${card.estimates.estimated_apr.toFixed(1)}%\n`
    }
    
    return message
  }
  
  private formatMomentumCard(card: TradeCard): string {
    const params = card.params
    let message = `📈 *Strategy Details:*\n`
    message += `• Direction: ${params.direction.toUpperCase()}\n`
    message += `• Entry: $${params.entry.toFixed(2)}\n`
    message += `• Leverage: ${params.leverage}x\n`
    message += `• Stop Loss: $${params.sl.toFixed(2)}\n`
    
    if (params.tp && Array.isArray(params.tp)) {
      message += `• Take Profits:\n`
      params.tp.forEach((tp, i) => {
        message += `  ${i + 1}. $${tp.price.toFixed(2)} (${tp.percentage}%)\n`
      })
    }
    
    if (card.estimates.risk_reward) {
      message += `\n🎯 *Risk:Reward:* 1:${card.estimates.risk_reward.toFixed(1)}\n`
    }
    
    return message
  }
  
  createApprovalKeyboard(tradeCardId: string, requiresDoubleConfirm: boolean): any {
    const keyboard = [
      [
        { text: '🔮 Simulate', callback_data: `tc_simulate_${tradeCardId}` },
        { text: '💵 Pick Amount', callback_data: `tc_amount_${tradeCardId}` }
      ],
      [
        { text: '❌ Dismiss', callback_data: `tc_dismiss_${tradeCardId}` },
        { text: '📊 Details', callback_data: `tc_details_${tradeCardId}` }
      ]
    ]
    
    if (requiresDoubleConfirm) {
      keyboard[0][1] = { 
        text: '⚠️ Pick Amount', 
        callback_data: `tc_amount_warn_${tradeCardId}` 
      }
    }
    
    return { inline_keyboard: keyboard }
  }
}
```

### Approval Flow Implementation

```typescript
class ApprovalFlow {
  async handleSimulate(ctx: MyContext, tradeCardId: string): Promise<void> {
    await ctx.answerCallbackQuery('Simulating trade...')
    
    // Get trade card and simulate
    const tradeCard = await this.getTradeCard(tradeCardId)
    const simulation = await this.simulateExecution(tradeCard)
    
    let message = `🔮 *Simulation Results*\n\n`
    message += `Symbol: ${tradeCard.symbol}\n`
    message += `Strategy: ${this.formatPlaybook(tradeCard.playbook)}\n\n`
    
    message += `📊 *Execution Plan:*\n`
    message += `• Orders to place: ${simulation.orderCount}\n`
    message += `• Total volume: $${simulation.totalVolume.toFixed(2)}\n`
    message += `• Margin required: $${simulation.marginRequired.toFixed(2)}\n`
    message += `• Est. fees: $${simulation.estimatedFees.toFixed(2)}\n\n`
    
    message += `💰 *Profit Scenarios:*\n`
    message += `• Best case: +$${simulation.bestCase.toFixed(2)} (${simulation.bestCasePct.toFixed(1)}%)\n`
    message += `• Expected: +$${simulation.expected.toFixed(2)} (${simulation.expectedPct.toFixed(1)}%)\n`
    message += `• Break-even: ${simulation.breakEvenTime}\n\n`
    
    message += `⚠️ *Risks:*\n`
    message += `• Max loss: -$${simulation.maxLoss.toFixed(2)} (${simulation.maxLossPct.toFixed(1)}%)\n`
    message += `• Liquidation: $${simulation.liquidationPrice.toFixed(2)}\n`
    
    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '💵 Proceed to Amount', callback_data: `tc_amount_${tradeCardId}` },
            { text: '🔙 Back', callback_data: `tc_view_${tradeCardId}` }
          ]
        ]
      }
    })
    
    // Store simulation in session
    ctx.session.approvalFlow = {
      tradeCardId,
      step: 'SIMULATE',
      simulationResult: simulation
    }
  }
  
  async handleAmountSelection(ctx: MyContext, tradeCardId: string): Promise<void> {
    await ctx.answerCallbackQuery()
    
    const tradeCard = await this.getTradeCard(tradeCardId)
    const balance = await this.getUserBalance(ctx.session.userId!)
    
    const suggested = balance.available * 0.02 // 2% default
    const minAmount = 10 // $10 minimum
    const maxAmount = balance.available * 0.1 // 10% max without warning
    
    let message = `💵 *Select Investment Amount*\n\n`
    message += `Available: $${balance.available.toFixed(2)}\n`
    message += `In use: $${balance.usedMargin.toFixed(2)}\n`
    message += `Suggested: $${suggested.toFixed(2)} (2% of available)\n\n`
    message += `Minimum: $${minAmount.toFixed(2)}\n`
    message += `Card requires: $${tradeCard.estimates.margin_needed.toFixed(2)}\n`
    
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
      const pct1 = (amount1 / balance.available * 100).toFixed(1)
      row.push({
        text: `${pct1}% ($${amount1.toFixed(0)})`,
        callback_data: `tc_setamount_${tradeCardId}_${amount1.toFixed(0)}`
      })
      
      if (i + 1 < quickPicks.length) {
        const amount2 = quickPicks[i + 1]
        const pct2 = (amount2 / balance.available * 100).toFixed(1)
        row.push({
          text: `${pct2}% ($${amount2.toFixed(0)})`,
          callback_data: `tc_setamount_${tradeCardId}_${amount2.toFixed(0)}`
        })
      }
      
      keyboard.push(row)
    }
    
    // Add custom amount and back buttons
    keyboard.push([
      { text: '✏️ Custom Amount', callback_data: `tc_customamount_${tradeCardId}` },
      { text: '🔙 Back', callback_data: `tc_simulate_${tradeCardId}` }
    ])
    
    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    })
    
    ctx.session.approvalFlow!.step = 'AMOUNT'
  }
  
  async handleFinalConfirmation(
    ctx: MyContext,
    tradeCardId: string,
    amount: number
  ): Promise<void> {
    const tradeCard = await this.getTradeCard(tradeCardId)
    const balance = await this.getUserBalance(ctx.session.userId!)
    const requiresDoubleConfirm = (amount / balance.available) > 0.05
    
    // Generate panic code
    const panicCode = Math.floor(Math.random() * 9000) + 1000
    
    let message = `✅ *Final Confirmation*\n\n`
    message += `📊 *Trade Summary:*\n`
    message += `• Symbol: ${tradeCard.symbol}\n`
    message += `• Strategy: ${this.formatPlaybook(tradeCard.playbook)}\n`
    message += `• Amount: $${amount.toFixed(2)}\n`
    message += `• Leverage: ${tradeCard.params.leverage}x\n`
    
    if (tradeCard.params.sl && tradeCard.params.tp) {
      message += `• Stop Loss: $${tradeCard.params.sl.toFixed(2)}\n`
      message += `• Take Profit: $${tradeCard.params.tp.toFixed(2)}\n`
    }
    
    message += `\n💰 *Costs:*\n`
    const estimatedFees = amount * 0.001 // 0.1% estimate
    message += `• Margin: $${amount.toFixed(2)}\n`
    message += `• Est. Fees: $${estimatedFees.toFixed(2)}\n`
    
    message += `\n🚨 *Panic Code:* \`${panicCode}\`\n`
    message += `_Save this code! You'll need it for emergency stops._\n`
    
    if (requiresDoubleConfirm) {
      const confirmCode = Math.floor(Math.random() * 900) + 100
      message += `\n⚠️ *HIGH RISK WARNING*\n`
      message += `This trade uses ${(amount / balance.available * 100).toFixed(1)}% of your balance.\n`
      message += `To confirm, you must type: *CONFIRM ${confirmCode}*`
      
      ctx.session.approvalFlow!.confirmCode = confirmCode.toString()
    }
    
    const keyboard = requiresDoubleConfirm
      ? [[
          { text: `⚠️ Type CONFIRM ${ctx.session.approvalFlow!.confirmCode}`, callback_data: 'tc_needconfirm' }
        ], [
          { text: '❌ Cancel', callback_data: `tc_cancel_${tradeCardId}` }
        ]]
      : [[
          { text: '✅ Execute Trade', callback_data: `tc_execute_${tradeCardId}_${amount}` },
          { text: '❌ Cancel', callback_data: `tc_cancel_${tradeCardId}` }
        ]]
    
    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    })
    
    ctx.session.approvalFlow!.step = 'CONFIRM'
    ctx.session.approvalFlow!.selectedAmount = amount
    
    // Store panic code for this trade
    await this.storePanicCode(tradeCardId, panicCode)
  }
  
  async handleExecution(
    ctx: MyContext,
    tradeCardId: string,
    amount: number
  ): Promise<void> {
    await ctx.answerCallbackQuery('Executing trade...')
    
    try {
      // Execute the trade
      const result = await this.executeTrade(tradeCardId, amount, ctx.session.userId!)
      
      let message = `✅ *Trade Executed Successfully!*\n\n`
      message += `📊 *Execution Summary:*\n`
      message += `• Orders placed: ${result.ordersPlaced}/${result.ordersTotal}\n`
      message += `• Total volume: $${result.totalVolume.toFixed(2)}\n`
      message += `• Avg. fill price: $${result.avgFillPrice.toFixed(2)}\n`
      message += `• Slippage: ${result.slippageBps.toFixed(1)} bps\n\n`
      
      message += `📍 *Position Details:*\n`
      message += `• Position ID: \`${result.positionId}\`\n`
      message += `• Margin used: $${result.marginUsed.toFixed(2)}\n`
      message += `• Break-even: $${result.breakEven.toFixed(2)}\n\n`
      
      message += `🔔 *What's Next:*\n`
      message += `• Monitor position with /positions\n`
      message += `• You'll receive alerts for fills and SL/TP\n`
      message += `• Use /panic in emergencies\n\n`
      
      message += `_Trade Card ID: ${tradeCardId}_`
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: '📊 View Position', callback_data: `pos_view_${result.positionId}` },
            { text: '✅ Done', callback_data: 'tc_done' }
          ]]
        }
      })
      
      // Clear approval flow
      delete ctx.session.approvalFlow
      
    } catch (error) {
      await this.handleExecutionError(ctx, error)
    }
  }
}
```

### Alert System

```typescript
class AlertManager {
  async sendFillAlert(userId: string, fill: FillEvent): Promise<void> {
    const message = `
🔔 *Order Filled*

Symbol: ${fill.symbol}
Side: ${fill.side}
Price: $${fill.price.toFixed(2)}
Quantity: ${fill.quantity}
Time: ${this.formatTime(fill.timestamp)}

Position P&L: ${fill.pnl >= 0 ? '+' : ''}$${fill.pnl.toFixed(2)}
    `.trim()
    
    await this.sendMessage(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '📊 View Position', callback_data: `pos_view_${fill.positionId}` }
        ]]
      }
    })
  }
  
  async sendStopLossAlert(userId: string, sl: StopLossEvent): Promise<void> {
    const message = `
🛑 *STOP LOSS HIT*

Symbol: ${sl.symbol}
Exit Price: $${sl.exitPrice.toFixed(2)}
Loss: -$${Math.abs(sl.loss).toFixed(2)} (${sl.lossPct.toFixed(1)}%)

Position closed to prevent further losses.
Reason: ${sl.reason}
    `.trim()
    
    await this.sendMessage(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '📊 View Summary', callback_data: `trade_summary_${sl.tradeId}` },
          { text: '📈 New Opportunity', callback_data: 'opportunities_new' }
        ]]
      }
    })
  }
  
  async sendTakeProfitAlert(userId: string, tp: TakeProfitEvent): Promise<void> {
    const message = `
💰 *TAKE PROFIT HIT*

Symbol: ${tp.symbol}
Exit Price: $${tp.exitPrice.toFixed(2)}
Profit: +$${tp.profit.toFixed(2)} (${tp.profitPct.toFixed(1)}%)
${tp.partial ? `Closed: ${tp.percentageClosed}% of position` : 'Position fully closed'}

${tp.partial ? 'Remaining position continues to run.' : 'Great trade! 🎉'}
    `.trim()
    
    await this.sendMessage(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: tp.partial 
          ? [[
              { text: '📊 View Position', callback_data: `pos_view_${tp.positionId}` },
              { text: '🔒 Close Rest', callback_data: `pos_close_${tp.positionId}` }
            ]]
          : [[
              { text: '📊 View Summary', callback_data: `trade_summary_${tp.tradeId}` },
              { text: '📈 New Opportunity', callback_data: 'opportunities_new' }
            ]]
      }
    })
  }
  
  async sendDailySummary(userId: string): Promise<void> {
    const summary = await this.generateDailySummary(userId)
    
    const message = `
📊 *Daily Summary*
${this.formatDate(new Date())}

💰 *P&L Today:* ${summary.pnl >= 0 ? '+' : ''}$${summary.pnl.toFixed(2)} (${summary.pnlPct.toFixed(1)}%)

📈 *Trades:*
• Completed: ${summary.tradesCompleted}
• Win Rate: ${summary.winRate.toFixed(0)}%
• Avg Win: $${summary.avgWin.toFixed(2)}
• Avg Loss: $${summary.avgLoss.toFixed(2)}

💼 *Portfolio:*
• Total Value: $${summary.portfolioValue.toFixed(2)}
• Open Positions: ${summary.openPositions}
• Available: $${summary.availableBalance.toFixed(2)}
• Margin Used: ${summary.marginUsagePct.toFixed(1)}%

🏆 *Best Trade:* ${summary.bestTrade.symbol} +$${summary.bestTrade.profit.toFixed(2)}
${summary.worstTrade ? `😔 *Worst Trade:* ${summary.worstTrade.symbol} -$${Math.abs(summary.worstTrade.loss).toFixed(2)}` : ''}

Keep up the great work! 💪
    `.trim()
    
    await this.sendMessage(userId, message, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: [[
          { text: '📊 Full Report', callback_data: 'report_full' },
          { text: '📈 View Opportunities', callback_data: 'opportunities_list' }
        ]]
      }
    })
  }
}
```

### Callback Query Handler

```typescript
class CallbackHandler {
  async handleCallbackQuery(ctx: MyContext): Promise<void> {
    const data = ctx.callbackQuery?.data
    if (!data) return
    
    const [category, action, ...params] = data.split('_')
    
    try {
      switch (category) {
        case 'tc': // Trade card actions
          await this.handleTradeCardAction(ctx, action, params)
          break
        
        case 'pos': // Position actions
          await this.handlePositionAction(ctx, action, params)
          break
        
        case 'panic': // Panic actions
          await this.handlePanicAction(ctx, action, params)
          break
        
        case 'settings': // Settings actions
          await this.handleSettingsAction(ctx, action, params)
          break
        
        default:
          await ctx.answerCallbackQuery('Unknown action')
      }
    } catch (error) {
      console.error('Callback error:', error)
      await ctx.answerCallbackQuery('An error occurred. Please try again.')
    }
  }
  
  private async handleTradeCardAction(
    ctx: MyContext,
    action: string,
    params: string[]
  ): Promise<void> {
    const tradeCardId = params[0]
    
    switch (action) {
      case 'simulate':
        await this.approvalFlow.handleSimulate(ctx, tradeCardId)
        break
      
      case 'amount':
        await this.approvalFlow.handleAmountSelection(ctx, tradeCardId)
        break
      
      case 'setamount':
        const amount = parseFloat(params[1])
        await this.approvalFlow.handleFinalConfirmation(ctx, tradeCardId, amount)
        break
      
      case 'execute':
        const execAmount = parseFloat(params[1])
        await this.approvalFlow.handleExecution(ctx, tradeCardId, execAmount)
        break
      
      case 'dismiss':
        await this.dismissTradeCard(ctx, tradeCardId)
        break
      
      case 'details':
        await this.showTradeCardDetails(ctx, tradeCardId)
        break
      
      default:
        await ctx.answerCallbackQuery('Unknown trade card action')
    }
  }
}
```

### Idempotency & State Management

```typescript
class IdempotentMessageHandler {
  private processedCallbacks: Map<string, Date> = new Map()
  private messageStates: Map<string, MessageState> = new Map()
  
  async processCallback(
    ctx: MyContext,
    callbackId: string,
    handler: () => Promise<void>
  ): Promise<void> {
    // Check if already processed
    if (this.processedCallbacks.has(callbackId)) {
      const processedAt = this.processedCallbacks.get(callbackId)!
      await ctx.answerCallbackQuery(
        `Already processed at ${this.formatTime(processedAt)}`
      )
      return
    }
    
    // Mark as processing
    this.processedCallbacks.set(callbackId, new Date())
    
    try {
      await handler()
    } catch (error) {
      // Remove from processed on error to allow retry
      this.processedCallbacks.delete(callbackId)
      throw error
    }
    
    // Clean up old entries periodically
    this.cleanupOldEntries()
  }
  
  async updateMessage(
    ctx: MyContext,
    messageId: number,
    newContent: string,
    newKeyboard?: any
  ): Promise<void> {
    const key = `${ctx.chat?.id}_${messageId}`
    const currentState = this.messageStates.get(key)
    
    // Check if content actually changed
    if (currentState?.content === newContent && 
        JSON.stringify(currentState.keyboard) === JSON.stringify(newKeyboard)) {
      return // No change needed
    }
    
    // Update message
    await ctx.api.editMessageText(
      ctx.chat!.id,
      messageId,
      newContent,
      {
        parse_mode: 'Markdown',
        reply_markup: newKeyboard
      }
    )
    
    // Store new state
    this.messageStates.set(key, {
      content: newContent,
      keyboard: newKeyboard,
      updatedAt: new Date()
    })
  }
  
  private cleanupOldEntries(): void {
    const oneHourAgo = new Date(Date.now() - 3600000)
    
    for (const [key, date] of this.processedCallbacks) {
      if (date < oneHourAgo) {
        this.processedCallbacks.delete(key)
      }
    }
    
    for (const [key, state] of this.messageStates) {
      if (state.updatedAt < oneHourAgo) {
        this.messageStates.delete(key)
      }
    }
  }
}
```

## Success Criteria
- [ ] Bot responds to all commands correctly
- [ ] Opportunity cards display clearly on mobile
- [ ] Approval flow works end-to-end
- [ ] Amount selection handles edge cases
- [ ] Double confirmation for high-risk trades
- [ ] Panic command executes immediately
- [ ] Alerts delivered in real-time
- [ ] Callback queries handled idempotently
- [ ] Message edits don't create duplicates
- [ ] Session management handles timeouts
- [ ] Error messages are user-friendly
- [ ] Daily summaries generated accurately