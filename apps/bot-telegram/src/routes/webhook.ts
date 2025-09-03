import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { logger } from '@happetrade/shared-utils'
import { getPositionMonitor } from '../services/position-monitor.js'
import { alertService } from '../services/alert-service.js'

// Webhook payload schemas
const jobStatusUpdateSchema = z.object({
  jobId: z.string(),
  status: z.enum(['SUBMITTED', 'FILLED', 'PARTIAL_FILL', 'FAILED', 'COMPLETED']),
  data: z.object({
    userId: z.string(),
    tradeCardId: z.string(),
    positionId: z.string().optional(),
    orderId: z.string().optional(),
    exchangeOrderId: z.string().optional(),
    symbol: z.string().optional(),
    side: z.string().optional(),
    price: z.number().optional(),
    quantity: z.number().optional(),
    fillPrice: z.number().optional(),
    filledQuantity: z.number().optional(),
    totalQuantity: z.number().optional(),
    avgFillPrice: z.number().optional(),
    fillPercent: z.number().optional(),
    totalValue: z.number().optional(),
    slippage: z.number().optional(),
    error: z.string().optional(),
    details: z.string().optional(),
    ordersPlaced: z.number().optional(),
    totalVolume: z.number().optional(),
    positionIds: z.array(z.string()).optional()
  })
})

const positionUpdateSchema = z.object({
  type: z.enum(['FILL', 'PNL_UPDATE', 'SL_HIT', 'TP_HIT', 'LIQUIDATION_WARNING', 'CLOSED']),
  position: z.object({
    id: z.string(),
    userId: z.string(),
    symbol: z.string(),
    side: z.enum(['LONG', 'SHORT']),
    size: z.number(),
    entryPrice: z.number(),
    currentPrice: z.number(),
    pnl: z.number(),
    pnlPercent: z.number(),
    margin: z.number(),
    liquidationPrice: z.number(),
    stopLoss: z.number().optional(),
    takeProfit: z.union([z.number(), z.array(z.number())]).optional(),
    tradeCardId: z.string(),
    status: z.string().optional(),
    realizedPnl: z.number().optional(),
    realizedPnlPercent: z.number().optional(),
    exitPrice: z.number().optional(),
    openTime: z.date().optional(),
    closeTime: z.date().optional(),
    closeReason: z.string().optional()
  })
})

export const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  // Job status webhook endpoint
  fastify.post('/webhook/job-status', {
    schema: {
      tags: ['webhooks'],
      summary: 'Receive job status updates',
      body: {
        type: 'object',
        required: ['jobId', 'status', 'data'],
        properties: {
          jobId: { type: 'string' },
          status: { type: 'string' },
          data: { type: 'object' }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' }
          }
        }
      }
    }
  }, async (request, reply) => {
    try {
      const payload = jobStatusUpdateSchema.parse(request.body)
      
      logger.info({ 
        jobId: payload.jobId, 
        status: payload.status 
      }, 'Received job status webhook')
      
      // Get position monitor instance
      const positionMonitor = getPositionMonitor()
      
      // Handle the job status update
      await positionMonitor.handleJobStatusUpdate(
        payload.jobId,
        payload.status,
        payload.data
      )
      
      return { success: true }
    } catch (error) {
      logger.error({ error }, 'Failed to process job status webhook')
      return reply.code(400).send({
        success: false,
        error: error instanceof Error ? error.message : 'Invalid payload'
      })
    }
  })
  
  // Position update webhook endpoint
  fastify.post('/webhook/position-update', {
    schema: {
      tags: ['webhooks'],
      summary: 'Receive position updates',
      body: {
        type: 'object',
        required: ['type', 'position'],
        properties: {
          type: { type: 'string' },
          position: { type: 'object' }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' }
          }
        }
      }
    }
  }, async (request, reply) => {
    try {
      const payload = positionUpdateSchema.parse(request.body)
      
      logger.info({ 
        type: payload.type,
        positionId: payload.position.id,
        userId: payload.position.userId
      }, 'Received position update webhook')
      
      const { position, type } = payload
      
      // Send appropriate alert based on update type
      switch (type) {
        case 'SL_HIT':
          await alertService.sendStopLossAlert({
            userId: position.userId,
            symbol: position.symbol,
            exitPrice: position.exitPrice || position.currentPrice,
            loss: Math.abs(position.realizedPnl || position.pnl),
            lossPct: Math.abs(position.realizedPnlPercent || position.pnlPercent),
            reason: position.closeReason || 'Stop loss triggered',
            tradeId: position.tradeCardId
          })
          break
          
        case 'TP_HIT':
          await alertService.sendTakeProfitAlert({
            userId: position.userId,
            symbol: position.symbol,
            exitPrice: position.exitPrice || position.currentPrice,
            profit: position.realizedPnl || position.pnl,
            profitPct: position.realizedPnlPercent || position.pnlPercent,
            partial: position.status !== 'CLOSED',
            positionId: position.id,
            tradeId: position.tradeCardId
          })
          break
          
        case 'LIQUIDATION_WARNING':
          await alertService.sendUrgentAlert(
            position.userId,
            `🚨 *LIQUIDATION WARNING*\n\n` +
            `Symbol: ${position.symbol}\n` +
            `Current Price: $${position.currentPrice.toFixed(4)}\n` +
            `Liquidation Price: $${position.liquidationPrice.toFixed(4)}\n\n` +
            `Your position is at risk! Consider closing or adding margin.`,
            { parse_mode: 'Markdown' }
          )
          break
          
        case 'CLOSED':
          // Position closed notification handled by position monitor
          const positionMonitor = getPositionMonitor()
          positionMonitor.stopMonitoring(position.userId, position.id)
          break
      }
      
      return { success: true }
    } catch (error) {
      logger.error({ error }, 'Failed to process position update webhook')
      return reply.code(400).send({
        success: false,
        error: error instanceof Error ? error.message : 'Invalid payload'
      })
    }
  })
  
  // Alert webhook endpoint (generic)
  fastify.post('/webhook/alert', {
    schema: {
      tags: ['webhooks'],
      summary: 'Send alert to user',
      body: {
        type: 'object',
        required: ['userId', 'message'],
        properties: {
          userId: { type: 'string' },
          message: { type: 'string' },
          urgent: { type: 'boolean' },
          buttons: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                action: { type: 'string' }
              }
            }
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' }
          }
        }
      }
    }
  }, async (request, reply) => {
    try {
      const { userId, message, urgent, buttons } = request.body as any
      
      // Convert buttons to inline keyboard if provided
      let options: any = { parse_mode: 'Markdown' }
      if (buttons && buttons.length > 0) {
        options.reply_markup = {
          inline_keyboard: buttons.map((btn: any) => [{
            text: btn.text,
            callback_data: btn.action
          }])
        }
      }
      
      if (urgent) {
        await alertService.sendUrgentAlert(userId, message, options)
      } else {
        await alertService.sendAlert(userId, message, options)
      }
      
      return { success: true }
    } catch (error) {
      logger.error({ error }, 'Failed to send alert')
      return reply.code(500).send({
        success: false,
        error: 'Failed to send alert'
      })
    }
  })
  
  // Health check endpoint
  fastify.get('/webhook/health', {
    schema: {
      tags: ['webhooks'],
      summary: 'Health check',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
            timestamp: { type: 'string' }
          }
        }
      }
    }
  }, async () => {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString()
    }
  })
}