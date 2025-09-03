import { Bot } from 'grammy'
import type { MyContext } from '../types.js'
import { handleTradeCardCallbacks } from './trade-card.js'
import { handlePositionCallbacks } from './positions.js'
import { handlePanicCallbacks } from './panic.js'
import { handleSettingsCallbacks } from './settings.js'
import { handlePolicyCallbacks } from './policy.js'
import { handleEnvCallbacks } from './env.js'
import { handleTestOrderCallback } from './testorder.js'
import { logger } from '@happetrade/shared-utils'
import { prisma } from '../db.js'
import { apiClient } from '../services/api-client.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'

async function handleJobStatusCallback(
  ctx: MyContext,
  action: string,
  params: string[]
): Promise<void> {
  if (action === 'status') {
    const jobId = params[0]
    if (!jobId) {
      await ctx.answerCallbackQuery('Invalid job ID')
      return
    }
    
    await ctx.answerCallbackQuery('Checking status...')
    
    try {
      const jobStatus = await apiClient.getJobStatus(jobId)
      
      let statusEmoji = '⏳'
      let statusText = 'Unknown'
      
      switch (jobStatus.status) {
        case 'waiting':
          statusEmoji = '⏳'
          statusText = 'Waiting in queue'
          break
        case 'active':
          statusEmoji = '🔄'
          statusText = 'Processing'
          break
        case 'completed':
          statusEmoji = '✅'
          statusText = 'Completed'
          break
        case 'failed':
          statusEmoji = '❌'
          statusText = 'Failed'
          break
      }
      
      let message = `${statusEmoji} *Job Status*\n\n`
      message += `Job ID: \`${jobId}\`\n`
      message += `Status: ${statusText}\n`
      
      if (jobStatus.progress) {
        message += `Progress: ${formatPercent(jobStatus.progress)}\n`
      }
      
      if (jobStatus.data) {
        if (jobStatus.data.ordersPlaced !== undefined) {
          message += `\n*Execution Details:*\n`
          message += `• Orders Placed: ${jobStatus.data.ordersPlaced}\n`
          message += `• Total Volume: ${formatCurrency(jobStatus.data.totalVolume || 0)}\n`
          
          if (jobStatus.data.avgFillPrice) {
            message += `• Avg Fill Price: $${jobStatus.data.avgFillPrice.toFixed(4)}\n`
          }
        }
        
        if (jobStatus.data.error) {
          message += `\n❌ Error: ${jobStatus.data.error}\n`
        }
      }
      
      if (jobStatus.completedAt) {
        message += `\nCompleted: ${new Date(jobStatus.completedAt).toLocaleString()}\n`
      }
      
      const keyboard = []
      
      if (jobStatus.status === 'active' || jobStatus.status === 'waiting') {
        keyboard.push([
          { text: '🔄 Refresh', callback_data: `job_status_${jobId}` }
        ])
      }
      
      if (jobStatus.data?.positionId) {
        keyboard.push([
          { text: '📊 View Position', callback_data: `pos_view_${jobStatus.data.positionId}` }
        ])
      }
      
      keyboard.push([
        { text: '✅ Done', callback_data: 'tc_done' }
      ])
      
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      })
      
    } catch (error) {
      logger.error({ error, jobId }, 'Failed to get job status')
      await ctx.editMessageText(
        `❌ Failed to get job status\n\nPlease try again later.`,
        { parse_mode: 'Markdown' }
      )
    }
  }
}

async function handleTradeCardAction(
  ctx: MyContext,
  category: string,
  tradeCardId: string,
  params: string[]
): Promise<void> {
  try {
    if (!ctx.session?.userId) {
      await ctx.answerCallbackQuery('Please use /start first')
      return
    }
    
    // Get the trade card
    const tradeCard = await prisma.tradeCard.findUnique({
      where: { id: tradeCardId }
    })
    
    if (!tradeCard && category !== 'amount') {
      await ctx.answerCallbackQuery('Trade card not found')
      return
    }
    
    switch (category) {
      case 'approve':
        await ctx.answerCallbackQuery()
        
        // Show amount selection
        await ctx.editMessageText(
          '*Select Trade Amount*\n\n' +
          'How much capital do you want to allocate?\n\n' +
          '_Your available balance will be checked before execution._',
          {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '1% of Balance', callback_data: `amount_${tradeCardId}_1` },
                  { text: '2% of Balance', callback_data: `amount_${tradeCardId}_2` }
                ],
                [
                  { text: '5% of Balance', callback_data: `amount_${tradeCardId}_5` },
                  { text: 'Custom Amount', callback_data: `amount_${tradeCardId}_custom` }
                ],
                [
                  { text: '❌ Cancel', callback_data: `cancel_${tradeCardId}` }
                ]
              ]
            }
          }
        )
        break
      
      case 'reject':
        await ctx.answerCallbackQuery('Trade rejected')
        
        // Update trade card state
        await prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: {
            state: 'REJECTED',
            rejectionReason: 'User rejected'
          }
        })
        
        await ctx.editMessageText(
          '❌ *Trade Rejected*\n\n' +
          'This opportunity has been declined.\n' +
          'Use /opportunities to see other trades.',
          { parse_mode: 'Markdown' }
        )
        break
      
      case 'amount':
        // Handle amount selection
        const percentage = params[0]
        
        try {
          if (percentage === 'custom') {
            await ctx.answerCallbackQuery()
            await ctx.editMessageText(
              'Please enter the amount you want to invest (in USD):\n\n' +
              '_Example: 100 for $100_',
              { parse_mode: 'Markdown' }
            )
            
            // Store state for conversation
            if (ctx.session) {
              ctx.session.approvalFlow = {
                tradeCardId,
                step: 'AMOUNT',
                expiresAt: new Date(Date.now() + 300000) // 5 minutes
              }
            }
          } else {
            const percentNum = parseInt(percentage)
            if (!isNaN(percentNum)) {
              await ctx.answerCallbackQuery()
              
              // Get user balance from Blofin
              let balance = 10000 // Default fallback
              try {
                const { blofinClient } = await import('../services/blofin-client.js')
                await blofinClient.loadCredentials(ctx.session.userId)
                const accountBalance = await blofinClient.getAccountBalance()
                balance = accountBalance.totalBalance || 10000
              } catch (balanceError) {
                logger.warn({ balanceError }, 'Failed to fetch balance, using default')
              }
              
              const amount = (balance * percentNum) / 100
              
              // Show confirmation
              await ctx.editMessageText(
                `*Confirm Trade Execution*\n\n` +
                `Symbol: ${tradeCard?.symbol || 'BTCUSDT'}\n` +
                `Strategy: ${tradeCard?.playbook === 'NEUTRAL_GRID' ? '⚖️ Neutral Grid' : '📈 Momentum'}\n` +
                `Amount: $${amount.toFixed(2)} (${percentNum}% of balance)\n\n` +
                `⚠️ *This will execute a real trade on your account*\n\n` +
                `Are you sure you want to proceed?`,
                {
                  parse_mode: 'Markdown',
                  reply_markup: {
                    inline_keyboard: [
                      [
                        { text: '✅ Execute Trade', callback_data: `execute_${tradeCardId}_${amount}` },
                        { text: '❌ Cancel', callback_data: `cancel_${tradeCardId}` }
                      ]
                    ]
                  }
                }
              )
            } else {
              await ctx.answerCallbackQuery('Invalid percentage')
            }
          }
        } catch (amountError) {
          logger.error({ amountError, percentage, tradeCardId }, 'Error in amount selection')
          throw amountError
        }
        break
      
      case 'simulate':
        await ctx.answerCallbackQuery('Simulating...')
        
        const tradeParams = tradeCard.params as any
        const estimates = tradeCard.estimates as any
        
        let message = `📊 *Trade Simulation*\n\n`
        message += `*${tradeCard.symbol} - ${tradeCard.playbook}*\n\n`
        
        message += `*If market conditions remain stable:*\n`
        message += `• Expected return: ${estimates.expected_return_pct}%\n`
        message += `• Time to profit: ~24-48 hours\n`
        message += `• Win probability: ~65%\n\n`
        
        message += `*Risk Analysis:*\n`
        message += `• Max loss: ${estimates.max_loss_pct}%\n`
        message += `• Stop loss at: $${tradeParams.sl}\n`
        message += `• Margin required: $${estimates.margin_needed}\n\n`
        
        message += `*Fee Breakdown:*\n`
        message += `• Entry fees: ~0.06%\n`
        message += `• Grid fees: ~0.04% per trade\n`
        message += `• Total fees: ~2% of volume\n\n`
        
        message += `_This simulation assumes current market conditions persist._`
        
        await ctx.editMessageText(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Approve Trade', callback_data: `approve_${tradeCardId}` },
                { text: '❌ Reject', callback_data: `reject_${tradeCardId}` }
              ],
              [
                { text: '← Back', callback_data: `view_${tradeCardId}` }
              ]
            ]
          }
        })
        break
      
      case 'execute':
        // Execute the trade
        const executeAmount = parseFloat(params[0] || '0')
        if (executeAmount <= 0) {
          await ctx.answerCallbackQuery('Invalid amount')
          return
        }
        
        await ctx.answerCallbackQuery('Executing trade...')
        
        // Update trade card state to APPROVED
        await prisma.tradeCard.update({
          where: { id: tradeCardId },
          data: {
            state: 'APPROVED',
            approvedAmount: executeAmount
          }
        })
        
        // Execute the actual orders
        try {
          const { blofinClient } = await import('../services/blofin-client.js')
          await blofinClient.loadCredentials(ctx.session.userId)
          
          // Get trade card details
          const tradeCardDetails = await prisma.tradeCard.findUnique({
            where: { id: tradeCardId }
          })
          
          if (!tradeCardDetails) {
            throw new Error('Trade card not found')
          }
          
          const params = tradeCardDetails.params as any
          const symbol = tradeCardDetails.symbol
          const leverage = params.leverage || 2
          
          // First, set the leverage for this symbol
          try {
            await blofinClient.setLeverage(symbol, leverage)
            logger.info({ symbol, leverage }, 'Leverage set for symbol')
          } catch (leverageError) {
            logger.warn({ leverageError }, 'Failed to set leverage, continuing anyway')
          }
          
          // Get instrument info to determine precision
          let tickSize = 0.01  // Default tick size
          let stepSize = 0.001 // Default step size
          try {
            const instrumentInfo = await blofinClient.getInstrumentInfo(symbol)
            if (instrumentInfo) {
              tickSize = parseFloat(instrumentInfo.tickSz) || 0.01
              stepSize = parseFloat(instrumentInfo.lotSz) || 0.001
            }
          } catch (infoError) {
            logger.warn({ infoError }, 'Failed to get instrument info, using defaults')
          }
          
          // For NEUTRAL_GRID strategy, create grid orders
          if (tradeCardDetails.playbook === 'NEUTRAL_GRID') {
            const lowerBound = params.range[0]
            const upperBound = params.range[1]
            const gridCount = params.grids || 50
            
            // Option to start with a simple test order first
            const START_WITH_TEST = true // Set to false to place full grid
            
            if (START_WITH_TEST) {
              // Place a simple test market order first
              logger.info('Starting with test market order before full grid')
              
              try {
                const testResult = await blofinClient.placeTestMarketOrder(
                  symbol,
                  'buy', // Start with a small buy order
                  Math.min(executeAmount * 0.1, 10) // Use 10% of amount or $10, whichever is smaller
                )
                
                await ctx.editMessageText(
                  `✅ *Test Order Placed Successfully*\n\n` +
                  `Symbol: ${symbol}\n` +
                  `Side: Buy\n` +
                  `Size: ${testResult.details.size} contracts\n` +
                  `Price: $${testResult.details.currentPrice.toFixed(2)}\n` +
                  `Order ID: ${testResult.order?.ordId || 'N/A'}\n\n` +
                  `This was a test order. Full grid implementation is ready but currently in test mode.\n\n` +
                  `Use /positions to monitor your position.`,
                  { parse_mode: 'Markdown' }
                )
                
                // Store order details
                await prisma.tradeCard.update({
                  where: { id: tradeCardId },
                  data: {
                    state: 'EXECUTING',
                    executionDetails: {
                      testOrder: true,
                      orderId: testResult.order?.ordId,
                      result: testResult
                    }
                  }
                })
                
                return // Exit after test order
              } catch (testError) {
                logger.error({ testError }, 'Test order failed')
                throw testError
              }
            }
            
            // Calculate grid spacing (geometric)
            const priceRatio = upperBound / lowerBound
            const gridSpacing = Math.pow(priceRatio, 1 / (gridCount - 1))
            
            // Calculate total position size based on approved amount and leverage
            const totalPositionValue = executeAmount * leverage
            
            // Size per grid order (split evenly across all grids)
            const sizePerGrid = totalPositionValue / gridCount / ((lowerBound + upperBound) / 2)
            
            // Round size to instrument precision
            const roundedSizePerGrid = Math.floor(sizePerGrid / stepSize) * stepSize
            
            // Generate grid levels
            const gridOrders = []
            for (let i = 0; i < gridCount; i++) {
              const price = lowerBound * Math.pow(gridSpacing, i)
              
              // Round price to tick size
              const roundedPrice = Math.round(price / tickSize) * tickSize
              
              // Determine side based on current market price
              // For simplicity, place buy orders below mid-price and sell orders above
              const midPrice = (lowerBound + upperBound) / 2
              const side = roundedPrice < midPrice ? 'buy' : 'sell'
              
              gridOrders.push({
                symbol: symbol,
                side: side,
                orderType: 'limit' as const,
                size: roundedSizePerGrid.toString(),
                price: roundedPrice.toString(),
                clientOrderId: `grid_${tradeCardId}_${i}_${Date.now()}`,
                postOnly: true // Use post-only to ensure maker fees
              })
            }
            
            // Place orders in batches (Blofin typically has a batch limit)
            const BATCH_SIZE = 20
            const orderResults = []
            let successCount = 0
            let failCount = 0
            
            for (let i = 0; i < gridOrders.length; i += BATCH_SIZE) {
              const batch = gridOrders.slice(i, i + BATCH_SIZE)
              
              try {
                const result = await blofinClient.placeBatchOrders(batch)
                orderResults.push(result)
                successCount += batch.length
                
                logger.info({
                  batchIndex: i / BATCH_SIZE,
                  ordersInBatch: batch.length,
                  totalOrders: gridOrders.length
                }, 'Batch orders placed')
              } catch (batchError) {
                logger.error({ 
                  batchError,
                  batchIndex: i / BATCH_SIZE 
                }, 'Failed to place batch orders')
                failCount += batch.length
              }
              
              // Small delay between batches to avoid rate limiting
              if (i + BATCH_SIZE < gridOrders.length) {
                await new Promise(resolve => setTimeout(resolve, 500))
              }
            }
            
            // Store order details in database
            if (orderResults.length > 0) {
              await prisma.tradeCard.update({
                where: { id: tradeCardId },
                data: {
                  state: 'EXECUTING',
                  executionDetails: {
                    ordersPlaced: successCount,
                    ordersFailed: failCount,
                    totalOrders: gridOrders.length,
                    leverage: leverage,
                    results: orderResults
                  }
                }
              })
            }
            
            // Send success message with details
            await ctx.editMessageText(
              `✅ *Grid Orders Placed Successfully*\n\n` +
              `Symbol: ${symbol}\n` +
              `Strategy: ⚖️ Neutral Grid\n` +
              `Amount Invested: $${executeAmount.toFixed(2)}\n` +
              `Leverage: ${leverage}x\n` +
              `Total Position: $${totalPositionValue.toFixed(2)}\n\n` +
              `📊 *Grid Details:*\n` +
              `• Range: $${lowerBound.toLocaleString()} - $${upperBound.toLocaleString()}\n` +
              `• Grid Count: ${gridCount}\n` +
              `• Orders Placed: ${successCount}/${gridOrders.length}\n` +
              `• Size per Grid: ${roundedSizePerGrid.toFixed(4)} contracts\n\n` +
              `Your grid is now active. Orders will execute as price moves through the range.\n\n` +
              `Use /positions to monitor your trades.\n` +
              `Use /panic to close all positions if needed.`,
              { parse_mode: 'Markdown' }
            )
            
          } else if (tradeCardDetails.playbook === 'MOMENTUM') {
            // For momentum strategy, place a market order
            const side = params.direction === 'long' ? 'buy' : 'sell'
            const positionSize = (executeAmount * leverage) / parseFloat(params.entryPrice || '1')
            const roundedSize = Math.floor(positionSize / stepSize) * stepSize
            
            const order = await blofinClient.placeOrder({
              symbol: symbol,
              side: side,
              orderType: 'market',
              size: roundedSize.toString(),
              clientOrderId: `momentum_${tradeCardId}_${Date.now()}`
            })
            
            // Store order details
            await prisma.tradeCard.update({
              where: { id: tradeCardId },
              data: {
                state: 'EXECUTING',
                executionDetails: {
                  orderId: order.ordId,
                  orderPlaced: true,
                  side: side,
                  size: roundedSize,
                  leverage: leverage
                }
              }
            })
            
            await ctx.editMessageText(
              `✅ *Momentum Trade Executed*\n\n` +
              `Symbol: ${symbol}\n` +
              `Direction: ${side === 'buy' ? '📈 Long' : '📉 Short'}\n` +
              `Amount: $${executeAmount.toFixed(2)}\n` +
              `Leverage: ${leverage}x\n` +
              `Position Size: ${roundedSize.toFixed(4)} contracts\n\n` +
              `Your position is now open.\n\n` +
              `Use /positions to monitor your trades.\n` +
              `Use /panic to close position if needed.`,
              { parse_mode: 'Markdown' }
            )
          }
          
        } catch (executionError) {
          logger.error({ 
            error: executionError,
            tradeCardId,
            executeAmount 
          }, 'Failed to execute trade')
          
          // Update trade card state to failed
          await prisma.tradeCard.update({
            where: { id: tradeCardId },
            data: {
              state: 'FAILED',
              rejectionReason: executionError instanceof Error ? executionError.message : 'Execution failed'
            }
          })
          
          await ctx.editMessageText(
            `❌ *Trade Execution Failed*\n\n` +
            `An error occurred while placing your orders:\n` +
            `_${executionError instanceof Error ? executionError.message : 'Unknown error'}_\n\n` +
            `Please try again or contact support if the issue persists.`,
            { parse_mode: 'Markdown' }
          )
        }
        break
      
      case 'cancel':
        await ctx.answerCallbackQuery('Trade cancelled')
        await ctx.editMessageText(
          '_Trade cancelled_',
          { parse_mode: 'Markdown' }
        )
        break
        
      default:
        await ctx.answerCallbackQuery('Unknown action')
    }
  } catch (error) {
    logger.error({ 
      error: error instanceof Error ? {
        message: error.message,
        stack: error.stack,
        name: error.name
      } : error,
      category, 
      tradeCardId 
    }, 'Trade card action failed')
    await ctx.answerCallbackQuery('Failed to process action')
  }
}

export function setupCallbacks(bot: Bot<MyContext>): void {
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data
    const [category, action, ...params] = data.split('_')
    
    logger.debug({ category, action, params }, 'Callback query')
    
    if (!category || !action) {
      await ctx.answerCallbackQuery('Invalid action')
      return
    }
    
    try {
      switch (category) {
        // Direct trade card actions
        case 'approve':
        case 'reject':
        case 'simulate':
        case 'amount':
        case 'execute':
        case 'cancel':
          await handleTradeCardAction(ctx, category, action, params)
          break
        
        case 'tc': // Trade card actions (legacy)
          await handleTradeCardCallbacks(ctx, action, params)
          break
        
        case 'pos': // Position actions
        case 'positions':
          await handlePositionCallbacks(ctx, action, params)
          break
        
        case 'panic': // Panic actions
          await handlePanicCallbacks(ctx, action, params)
          break
        
        case 'settings': // Settings actions
          await handleSettingsCallbacks(ctx, action, params)
          break
        
        case 'policy': // Policy actions
          await handlePolicyCallbacks(ctx, action, params)
          break
        
        case 'env': // Environment actions
          await handleEnvCallbacks(ctx, action, params)
          break
        
        case 'testorder': // Test order actions
          await handleTestOrderCallback(ctx, action, params)
          break
        
        case 'job': // Job status actions
          await handleJobStatusCallback(ctx, action, params)
          break
        
        case 'start': // Start flow actions
          if (action === 'connect') {
            await ctx.answerCallbackQuery()
            await ctx.reply('Please use /connect to start the connection process.')
          }
          break
        
        case 'connect': // Connect flow actions
          if (action === 'start') {
            await ctx.answerCallbackQuery()
            // Start a conversation to collect API credentials
            await ctx.reply(`*Enter Your API Credentials*

Please send me your Blofin API credentials in this format:

\`\`\`
API_KEY: your-api-key-here
SECRET_KEY: your-secret-key-here
PASSPHRASE: your-passphrase-here
\`\`\`

*Important:*
• Send all three values in one message
• Make sure to include the labels (API_KEY, SECRET_KEY, PASSPHRASE)
• Your credentials will be encrypted before storage

Or use /cancel to stop the process.`, {
              parse_mode: 'Markdown'
            })
          }
          break
        
        case 'opportunities':
          if (action === 'list' || action === 'new') {
            await ctx.answerCallbackQuery()
            await ctx.reply('Use /opportunities to view available trades.')
          }
          break
        
        case 'approve':
        case 'reject':
        case 'simulate':
          // Handle trade card actions - the action is the trade card ID
          await handleTradeCardAction(ctx, category, action, params)
          break
        
        case 'amount':
        case 'cancel':
        case 'view':
          // Handle trade card amount selection and other actions
          await handleTradeCardAction(ctx, category, action, params)
          break
        
        default:
          await ctx.answerCallbackQuery('Unknown action')
          logger.warn({ category }, 'Unknown callback category')
      }
    } catch (error) {
      logger.error({ error }, 'Callback error')
      await ctx.answerCallbackQuery('An error occurred. Please try again.')
    }
  })
}