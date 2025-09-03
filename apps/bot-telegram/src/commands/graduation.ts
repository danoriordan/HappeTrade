import { Composer, InlineKeyboard } from 'grammy'
import { MyContext } from '../types'
import { apiClient } from '../services/api-client'

const graduation = new Composer<MyContext>()

graduation.command('graduation', async (ctx) => {
  try {
    // Get graduation status
    const status = await apiClient.get('/graduation/status', {
      headers: {
        Authorization: `Bearer ${ctx.session.authToken}`
      }
    })
    
    const data = status.data
    
    // Format the message
    let message = '📊 *Graduation Status*\n\n'
    
    // Current environment
    message += `📍 Current Environment: *${data.currentEnvironment}*\n\n`
    
    if (data.currentEnvironment === 'PRODUCTION') {
      message += '✅ You are already trading in production!\n\n'
      
      // Show production metrics
      const metrics = await apiClient.get('/graduation/metrics?environment=PRODUCTION', {
        headers: {
          Authorization: `Bearer ${ctx.session.authToken}`
        }
      })
      
      if (metrics.data.allTime) {
        message += '*Production Performance:*\n'
        message += `• Total Trades: ${metrics.data.allTime.totalTrades}\n`
        message += `• Win Rate: ${metrics.data.allTime.winRate.toFixed(1)}%\n`
        message += `• Total P&L: $${metrics.data.allTime.totalPnL.toFixed(2)}\n`
        message += `• Max Drawdown: ${metrics.data.allTime.maxDrawdown.toFixed(1)}%\n`
        if (metrics.data.allTime.sharpeRatio) {
          message += `• Sharpe Ratio: ${metrics.data.allTime.sharpeRatio.toFixed(2)}\n`
        }
      }
      
      await ctx.reply(message, { parse_mode: 'Markdown' })
      return
    }
    
    // Check cooldown
    if (data.cooldownRemaining) {
      const hours = Math.ceil(data.cooldownRemaining / 60)
      message += `⏳ *Cooldown Active*\n`
      message += `Please wait ${hours} hours before your next graduation attempt.\n\n`
    }
    
    // Eligibility status
    if (data.eligible) {
      message += '✅ *You are eligible for graduation!*\n\n'
    } else {
      message += '❌ *Not yet eligible for graduation*\n\n'
    }
    
    // Requirements checklist
    message += '*Requirements Checklist:*\n'
    for (const req of data.requirements) {
      const icon = req.passed ? '✅' : '❌'
      const critical = req.critical ? ' *(critical)*' : ''
      message += `${icon} ${req.name}${critical}\n`
      
      if (typeof req.required === 'number' && typeof req.actual === 'number') {
        message += `   Required: ${req.required} | Actual: ${req.actual}\n`
      } else if (typeof req.required === 'boolean') {
        message += `   Status: ${req.actual ? 'Complete' : 'Incomplete'}\n`
      }
    }
    
    message += '\n'
    
    // Performance metrics
    if (data.metrics.totalTrades > 0) {
      message += '*Demo Performance:*\n'
      message += `• Total Trades: ${data.metrics.totalTrades}\n`
      message += `• Win Rate: ${data.metrics.winRate.toFixed(1)}%\n`
      message += `• Total P&L: $${data.metrics.totalPnL.toFixed(2)}\n`
      message += `• Max Drawdown: ${data.metrics.maxDrawdown.toFixed(1)}%\n`
      if (data.metrics.sharpeRatio) {
        message += `• Sharpe Ratio: ${data.metrics.sharpeRatio.toFixed(2)}\n`
      }
      message += '\n'
    }
    
    // Warnings
    if (data.warnings.length > 0) {
      message += '*⚠️ Warnings:*\n'
      for (const warning of data.warnings) {
        message += `• ${warning}\n`
      }
      message += '\n'
    }
    
    // Suspicious patterns
    if (data.suspiciousPatterns.length > 0) {
      message += '*🔍 Suspicious Patterns Detected:*\n'
      for (const pattern of data.suspiciousPatterns) {
        message += `• ${pattern}\n`
      }
      message += '\n'
    }
    
    // Action buttons
    const keyboard = new InlineKeyboard()
    
    if (data.eligible && !data.cooldownRemaining) {
      keyboard.text('🎓 Graduate to Production', 'graduation:start')
    }
    
    keyboard.text('📊 View Detailed Metrics', 'graduation:metrics')
    keyboard.text('📜 View History', 'graduation:history')
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    })
    
  } catch (error: any) {
    console.error('Graduation command error:', error)
    await ctx.reply('❌ Failed to check graduation status. Please try again.')
  }
})

// Handle graduation start
graduation.callbackQuery('graduation:start', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  const keyboard = new InlineKeyboard()
    .text('📖 Read Risk Acknowledgment', 'graduation:read_risks')
    .row()
    .text('❌ Cancel', 'graduation:cancel')
  
  await ctx.editMessageText(
    '⚠️ *Production Trading Graduation*\n\n' +
    'You are about to graduate from demo to production trading.\n\n' +
    '*Important:*\n' +
    '• This involves real money and real risk\n' +
    '• You can lose your entire investment\n' +
    '• Past demo performance does not guarantee future results\n' +
    '• Initial safety limits will be applied for your first week\n\n' +
    'Please read and acknowledge the risks before proceeding.',
    {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    }
  )
})

// Handle read risks
graduation.callbackQuery('graduation:read_risks', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  const riskText = `📜 *PRODUCTION TRADING RISK ACKNOWLEDGMENT*

By graduating to production trading, you understand and accept:

1️⃣ *REAL MONEY RISK*
You are trading with real money and can lose your entire investment.

2️⃣ *NO GUARANTEES*
Past performance in demo does not guarantee future results.

3️⃣ *MARKET VOLATILITY*
Cryptocurrency markets are highly volatile.

4️⃣ *LEVERAGE RISKS*
Leverage amplifies both gains and losses.

5️⃣ *TECHNICAL RISKS*
System failures may affect your trades.

6️⃣ *YOUR RESPONSIBILITY*
All trading decisions and their consequences are yours alone.

7️⃣ *TAX OBLIGATIONS*
You are responsible for any tax obligations.

8️⃣ *NO FINANCIAL ADVICE*
This platform does not provide financial advice.

Do you acknowledge and accept these risks?`
  
  const keyboard = new InlineKeyboard()
    .text('✅ I Acknowledge the Risks', 'graduation:acknowledge')
    .row()
    .text('❌ Cancel', 'graduation:cancel')
  
  await ctx.editMessageText(riskText, {
    parse_mode: 'Markdown',
    reply_markup: keyboard
  })
})

// Handle acknowledge risks
graduation.callbackQuery('graduation:acknowledge', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  try {
    // First acknowledge the risks
    await apiClient.post('/graduation/acknowledge-risks', {
      type: 'PRODUCTION_TRADING_RISKS',
      confirm: true
    }, {
      headers: {
        Authorization: `Bearer ${ctx.session.authToken}`
      }
    })
    
    const keyboard = new InlineKeyboard()
      .text('🎓 Confirm Graduation', 'graduation:confirm')
      .row()
      .text('❌ Cancel', 'graduation:cancel')
    
    await ctx.editMessageText(
      '✅ *Risks Acknowledged*\n\n' +
      'You have acknowledged the production trading risks.\n\n' +
      '⚠️ *Final Confirmation Required*\n\n' +
      'To complete your graduation to production trading, you must type the confirmation code.\n\n' +
      'This is your last chance to cancel if you are not ready.\n\n' +
      '*Are you sure you want to graduate to production trading?*',
      {
        parse_mode: 'Markdown',
        reply_markup: keyboard
      }
    )
  } catch (error: any) {
    console.error('Risk acknowledgment error:', error)
    await ctx.editMessageText('❌ Failed to acknowledge risks. Please try again.')
  }
})

// Handle final confirmation
graduation.callbackQuery('graduation:confirm', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  await ctx.editMessageText(
    '🔐 *Final Confirmation*\n\n' +
    'Please type exactly:\n\n' +
    '`CONFIRM_PRODUCTION`\n\n' +
    'to complete your graduation to production trading.\n\n' +
    '_Type /cancel to abort_',
    {
      parse_mode: 'Markdown'
    }
  )
  
  // Set conversation state
  ctx.session.awaitingGraduationConfirm = true
})

// Handle graduation confirmation text
graduation.on('message:text', async (ctx, next) => {
  if (!ctx.session.awaitingGraduationConfirm) {
    return next()
  }
  
  const text = ctx.message.text
  
  if (text === '/cancel') {
    ctx.session.awaitingGraduationConfirm = false
    await ctx.reply('❌ Graduation cancelled.')
    return
  }
  
  if (text !== 'CONFIRM_PRODUCTION') {
    await ctx.reply(
      '❌ Invalid confirmation code.\n\n' +
      'Please type exactly: `CONFIRM_PRODUCTION`\n\n' +
      '_Type /cancel to abort_',
      { parse_mode: 'Markdown' }
    )
    return
  }
  
  ctx.session.awaitingGraduationConfirm = false
  
  try {
    // Attempt graduation
    const result = await apiClient.post('/graduation/graduate', {
      confirmationCode: 'CONFIRM_PRODUCTION',
      acknowledgeRisks: true
    }, {
      headers: {
        Authorization: `Bearer ${ctx.session.authToken}`
      }
    })
    
    if (result.data.success) {
      await ctx.reply(
        '🎉 *CONGRATULATIONS!*\n\n' +
        'You have successfully graduated to production trading!\n\n' +
        '📋 *Initial Safety Limits Applied:*\n' +
        '• Max Leverage: 1x\n' +
        '• Max Per Trade: 1% of balance\n' +
        '• Daily Loss Limit: 2%\n\n' +
        'These limits will be automatically adjusted after your first week of successful trading.\n\n' +
        '💡 *Tips for Production Trading:*\n' +
        '• Start small and gradually increase position sizes\n' +
        '• Always use stop losses\n' +
        '• Monitor your positions regularly\n' +
        '• Use /panic if you need emergency help\n' +
        '• Remember: preserve capital first, profit second\n\n' +
        'Good luck and trade responsibly! 🚀',
        { parse_mode: 'Markdown' }
      )
    } else {
      await ctx.reply(`❌ Graduation failed: ${result.data.message}`)
    }
  } catch (error: any) {
    console.error('Graduation error:', error)
    const message = error.response?.data?.message || 'Unknown error occurred'
    await ctx.reply(`❌ Graduation failed: ${message}`)
  }
})

// Handle view metrics
graduation.callbackQuery('graduation:metrics', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  try {
    const metrics = await apiClient.get('/graduation/metrics', {
      headers: {
        Authorization: `Bearer ${ctx.session.authToken}`
      }
    })
    
    let message = '📊 *Performance Metrics (Demo)*\n\n'
    
    const periods = [
      { key: 'week', label: 'Last 7 Days' },
      { key: 'month', label: 'Last 30 Days' },
      { key: 'quarter', label: 'Last 90 Days' },
      { key: 'allTime', label: 'All Time' }
    ]
    
    for (const period of periods) {
      const data = metrics.data[period.key]
      if (data && data.totalTrades > 0) {
        message += `*${period.label}:*\n`
        message += `• Trades: ${data.totalTrades}\n`
        message += `• Win Rate: ${data.winRate.toFixed(1)}%\n`
        message += `• P&L: $${data.totalPnL.toFixed(2)}\n`
        message += `• Max DD: ${data.maxDrawdown.toFixed(1)}%\n`
        if (data.sharpeRatio) {
          message += `• Sharpe: ${data.sharpeRatio.toFixed(2)}\n`
        }
        message += '\n'
      }
    }
    
    const keyboard = new InlineKeyboard()
      .text('🔙 Back', 'graduation:back')
    
    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    })
  } catch (error: any) {
    console.error('Metrics error:', error)
    await ctx.editMessageText('❌ Failed to load metrics. Please try again.')
  }
})

// Handle view history
graduation.callbackQuery('graduation:history', async (ctx) => {
  await ctx.answerCallbackQuery()
  
  try {
    const history = await apiClient.get('/graduation/history', {
      headers: {
        Authorization: `Bearer ${ctx.session.authToken}`
      }
    })
    
    let message = '📜 *Graduation History*\n\n'
    
    if (history.data.length === 0) {
      message += 'No graduation attempts yet.'
    } else {
      for (const attempt of history.data) {
        const date = new Date(attempt.attemptedAt).toLocaleDateString()
        const icon = attempt.status === 'APPROVED' ? '✅' : '❌'
        
        message += `${icon} *${attempt.status}* - ${date}\n`
        message += `• Passed: ${attempt.passedChecks}/${attempt.totalChecks} checks\n`
        
        if (attempt.failureReasons.length > 0) {
          message += `• Reasons: ${attempt.failureReasons[0]}\n`
        }
        
        message += '\n'
      }
    }
    
    const keyboard = new InlineKeyboard()
      .text('🔙 Back', 'graduation:back')
    
    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    })
  } catch (error: any) {
    console.error('History error:', error)
    await ctx.editMessageText('❌ Failed to load history. Please try again.')
  }
})

// Handle back button
graduation.callbackQuery('graduation:back', async (ctx) => {
  await ctx.answerCallbackQuery()
  // Re-run the main graduation command
  await ctx.replyWithChatAction('typing')
  await graduation.command('graduation', ctx)
})

// Handle cancel
graduation.callbackQuery('graduation:cancel', async (ctx) => {
  await ctx.answerCallbackQuery()
  ctx.session.awaitingGraduationConfirm = false
  await ctx.editMessageText('❌ Graduation process cancelled.')
})

export default graduation