import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';

// Schemas
const AlertSchema = z.object({
  id: z.string(),
  type: z.enum(['info', 'warning', 'error', 'success']),
  title: z.string(),
  message: z.string(),
  timestamp: z.string(),
  read: z.boolean(),
  category: z.string().optional(),
  metadata: z.record(z.any()).optional(),
});

export const alertRoutes: FastifyPluginAsync = async (fastify) => {
  // Get alerts
  fastify.get('/', {
    schema: {
      tags: ['alerts'],
      summary: 'Get system alerts',
      description: 'Retrieve system alerts and notifications',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          unreadOnly: { type: 'boolean', default: false },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
          offset: { type: 'integer', minimum: 0, default: 0 },
          type: { 
            type: 'string', 
            enum: ['info', 'warning', 'error', 'success'] 
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  type: { 
                    type: 'string', 
                    enum: ['info', 'warning', 'error', 'success'] 
                  },
                  title: { type: 'string' },
                  message: { type: 'string' },
                  timestamp: { type: 'string' },
                  read: { type: 'boolean' },
                  category: { type: 'string' },
                  metadata: { type: 'object' },
                },
              },
            },
            pagination: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                limit: { type: 'integer' },
                offset: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { unreadOnly = false, limit = 10, offset = 0, type } = request.query as { 
      unreadOnly?: boolean; 
      limit?: number;
      offset?: number;
      type?: string;
    };
    
    try {
      // In production, fetch from database
      // For now, generate realistic mock alerts
      const mockAlerts: z.infer<typeof AlertSchema>[] = [
        {
          id: `alert_${nanoid(8)}`,
          type: 'warning',
          title: 'High Funding Rate Detected',
          message: 'BTCUSDT funding rate exceeded threshold at 0.08%',
          timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          read: false,
          category: 'market',
          metadata: {
            symbol: 'BTCUSDT',
            fundingRate: 0.0008,
            threshold: 0.0005,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'success',
          title: 'Trade Card Executed Successfully',
          message: 'Neutral Grid strategy on ETHUSDT completed with 2.3% profit',
          timestamp: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
          read: false,
          category: 'trading',
          metadata: {
            tradeCardId: 'tc_x12345',
            symbol: 'ETHUSDT',
            profit: 2.3,
            strategy: 'neutral_grid',
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'info',
          title: 'New User Registration',
          message: 'User john.doe@example.com registered and connected Telegram',
          timestamp: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
          read: true,
          category: 'users',
          metadata: {
            userId: 'user_123',
            email: 'john.doe@example.com',
            telegramConnected: true,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'error',
          title: 'API Rate Limit Warning',
          message: 'Blofin API rate limit approaching (85% utilized)',
          timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
          read: false,
          category: 'system',
          metadata: {
            exchange: 'blofin',
            utilizationPct: 85,
            remainingCalls: 150,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'success',
          title: 'Stop Loss Triggered',
          message: 'SOLUSDT position closed at stop loss, limiting losses to -1.2%',
          timestamp: new Date(Date.now() - 16 * 60 * 60 * 1000).toISOString(),
          read: true,
          category: 'trading',
          metadata: {
            symbol: 'SOLUSDT',
            loss: -1.2,
            stopPrice: 95.5,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'warning',
          title: 'Unusual Market Volatility',
          message: 'AVAXUSDT showing 15% price swing in last hour',
          timestamp: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString(),
          read: true,
          category: 'market',
          metadata: {
            symbol: 'AVAXUSDT',
            volatility: 15,
            timeframe: '1h',
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'info',
          title: 'Policy Updated',
          message: 'Risk policy updated: Max leverage changed from 3x to 2x',
          timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
          read: true,
          category: 'settings',
          metadata: {
            field: 'maxLeverage',
            oldValue: 3,
            newValue: 2,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'success',
          title: 'Daily Profit Target Reached',
          message: 'Daily profit target of 2% achieved. Total profit: $245.50',
          timestamp: new Date(Date.now() - 28 * 60 * 60 * 1000).toISOString(),
          read: false,
          category: 'trading',
          metadata: {
            targetPct: 2,
            actualProfit: 245.50,
            tradesCount: 12,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'error',
          title: 'Order Execution Failed',
          message: 'Failed to execute buy order for BTCUSDT: Insufficient balance',
          timestamp: new Date(Date.now() - 32 * 60 * 60 * 1000).toISOString(),
          read: false,
          category: 'trading',
          metadata: {
            symbol: 'BTCUSDT',
            orderType: 'buy',
            reason: 'insufficient_balance',
            requiredBalance: 1000,
            availableBalance: 850,
          },
        },
        {
          id: `alert_${nanoid(8)}`,
          type: 'warning',
          title: 'Maintenance Scheduled',
          message: 'Blofin exchange maintenance scheduled for tomorrow 2:00 AM UTC',
          timestamp: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString(),
          read: true,
          category: 'system',
          metadata: {
            exchange: 'blofin',
            maintenanceStart: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
            estimatedDuration: '2 hours',
          },
        },
      ];
      
      // Filter alerts
      let filteredAlerts = mockAlerts;
      
      if (unreadOnly) {
        filteredAlerts = filteredAlerts.filter((alert) => !alert.read);
      }
      
      if (type) {
        filteredAlerts = filteredAlerts.filter((alert) => alert.type === type);
      }
      
      // Paginate
      const total = filteredAlerts.length;
      const paginatedAlerts = filteredAlerts.slice(offset, offset + limit);
      
      return reply.send({
        success: true,
        data: paginatedAlerts,
        pagination: {
          total,
          limit,
          offset,
        },
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch alerts');
      return reply.internalServerError('Failed to fetch alerts');
    }
  });

  // Mark alert as read
  fastify.post('/:id/read', {
    schema: {
      tags: ['alerts'],
      summary: 'Mark alert as read',
      description: 'Mark a specific alert as read',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    
    try {
      // In production, update the alert in database
      fastify.log.info({ alertId: id, userId: (request.user as any).id }, 'Alert marked as read');
      
      return reply.send({ 
        success: true,
        message: 'Alert marked as read',
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to mark alert as read');
      return reply.internalServerError('Failed to update alert');
    }
  });

  // Mark all alerts as read
  fastify.post('/mark-all-read', {
    schema: {
      tags: ['alerts'],
      summary: 'Mark all alerts as read',
      description: 'Mark all alerts as read for the current user',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            count: { type: 'integer' },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    try {
      // In production, update all alerts for user in database
      const userId = (request.user as any).id;
      fastify.log.info({ userId }, 'All alerts marked as read');
      
      // Mock count of updated alerts
      const count = Math.floor(Math.random() * 10) + 1;
      
      return reply.send({ 
        success: true,
        message: 'All alerts marked as read',
        count,
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to mark all alerts as read');
      return reply.internalServerError('Failed to update alerts');
    }
  });

  // Delete alert
  fastify.delete('/:id', {
    schema: {
      tags: ['alerts'],
      summary: 'Delete alert',
      description: 'Delete a specific alert',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    
    try {
      // In production, delete the alert from database
      fastify.log.info({ alertId: id, userId: (request.user as any).id }, 'Alert deleted');
      
      return reply.send({ 
        success: true,
        message: 'Alert deleted successfully',
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to delete alert');
      return reply.internalServerError('Failed to delete alert');
    }
  });

  // Get alert statistics
  fastify.get('/stats', {
    schema: {
      tags: ['alerts'],
      summary: 'Get alert statistics',
      description: 'Get statistics about alerts',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                unread: { type: 'integer' },
                byType: {
                  type: 'object',
                  properties: {
                    info: { type: 'integer' },
                    warning: { type: 'integer' },
                    error: { type: 'integer' },
                    success: { type: 'integer' },
                  },
                },
                byCategory: {
                  type: 'object',
                  additionalProperties: { type: 'integer' },
                },
              },
            },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    try {
      // Mock statistics
      const stats = {
        total: 45,
        unread: 12,
        byType: {
          info: 15,
          warning: 10,
          error: 5,
          success: 15,
        },
        byCategory: {
          trading: 20,
          market: 10,
          system: 8,
          users: 4,
          settings: 3,
        },
      };
      
      return reply.send({
        success: true,
        data: stats,
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch alert statistics');
      return reply.internalServerError('Failed to fetch statistics');
    }
  });
};