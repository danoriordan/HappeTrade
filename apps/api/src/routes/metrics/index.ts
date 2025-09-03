import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';

// Schemas
const MetricValueSchema = z.object({
  total: z.number(),
  change: z.number(),
  trend: z.enum(['up', 'down', 'stable']),
});

const SystemHealthSchema = z.object({
  value: z.number().min(0).max(100),
  status: z.enum(['healthy', 'degraded', 'critical']),
});

const DashboardMetricsSchema = z.object({
  revenue: MetricValueSchema,
  activeUsers: MetricValueSchema,
  activeTrades: MetricValueSchema,
  systemHealth: SystemHealthSchema,
});

const VolumeDataSchema = z.object({
  hour: z.string(),
  volume: z.number(),
  trades: z.number(),
});

const StrategyDistributionSchema = z.object({
  name: z.string(),
  value: z.number(),
  percentage: z.number(),
});

const RecentTradeCardSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  playbook: z.string(),
  state: z.string(),
  amount: z.number().optional(),
  pnl: z.number().optional(),
  createdAt: z.string(),
});

const RevenueDataSchema = z.object({
  date: z.string(),
  revenue: z.number(),
  profit: z.number(),
  volume: z.number(),
});

const AlertSchema = z.object({
  id: z.string(),
  type: z.enum(['info', 'warning', 'error', 'success']),
  title: z.string(),
  message: z.string(),
  timestamp: z.string(),
  read: z.boolean(),
});

export const metricsRoutes: FastifyPluginAsync = async (fastify) => {
  // Main dashboard metrics endpoint - returns key metrics with trends
  fastify.get('/dashboard', {
    schema: {
      tags: ['metrics'],
      summary: 'Get dashboard metrics',
      description: 'Retrieve overall metrics for the dashboard',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            revenue: {
              type: 'object',
              properties: {
                total: { type: 'number' },
                change: { type: 'number' },
                trend: { type: 'string', enum: ['up', 'down', 'stable'] },
              },
            },
            activeUsers: {
              type: 'object',
              properties: {
                total: { type: 'number' },
                change: { type: 'number' },
                trend: { type: 'string', enum: ['up', 'down', 'stable'] },
              },
            },
            activeTrades: {
              type: 'object',
              properties: {
                total: { type: 'number' },
                change: { type: 'number' },
                trend: { type: 'string', enum: ['up', 'down', 'stable'] },
              },
            },
            systemHealth: {
              type: 'object',
              properties: {
                value: { type: 'number' },
                status: { type: 'string', enum: ['healthy', 'degraded', 'critical'] },
              },
            },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    try {
      // Get real data from database
      const [userCount, activeUserCount, previousActiveUserCount, tradeCardStats, orderStats] = await Promise.all([
        // Total users
        fastify.prisma.user.count(),
        
        // Active users (users with recent activity in last 30 days)
        fastify.prisma.user.count({
          where: {
            updatedAt: {
              gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            },
          },
        }),
        
        // Previous period active users for comparison
        fastify.prisma.user.count({
          where: {
            updatedAt: {
              gte: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
              lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            },
          },
        }),
        
        // Trade card statistics
        fastify.prisma.tradeCard.groupBy({
          by: ['state'],
          _count: true,
        }),
        
        // Order statistics for volume and profit
        fastify.prisma.order.aggregate({
          _sum: {
            filledQuantity: true,
            fee: true,
          },
          _avg: {
            averagePrice: true,
          },
        }),
      ]);

      // Calculate active trades
      const activeTrades = tradeCardStats
        .filter((stat) => ['EXECUTING', 'APPROVED'].includes(stat.state))
        .reduce((acc, stat) => acc + stat._count, 0);
      
      // Calculate revenue (mock for now, should be from actual revenue tracking)
      const totalFees = Number(orderStats._sum.fee || 0);
      const totalRevenue = totalFees * 0.2; // Mock: 20% of fees as revenue
      const revenueChange = 15.3 + (Math.random() - 0.5) * 2; // Mock with slight variation
      
      // Calculate user change
      const userChange = previousActiveUserCount > 0 
        ? ((activeUserCount - previousActiveUserCount) / previousActiveUserCount) * 100
        : 0;
      
      // Calculate trade change (mock for now)
      const tradeChange = -2.4 + (Math.random() - 0.5) * 1; // Mock with slight variation
      
      // Calculate system health
      const systemHealthValue = 95 + Math.floor(Math.random() * 5);
      const systemHealthStatus = systemHealthValue >= 90 ? 'healthy' : systemHealthValue >= 70 ? 'degraded' : 'critical';

      const metrics: z.infer<typeof DashboardMetricsSchema> = {
        revenue: {
          total: Math.round(totalRevenue * 100) / 100,
          change: Math.round(revenueChange * 10) / 10,
          trend: revenueChange > 0 ? 'up' : revenueChange < 0 ? 'down' : 'stable',
        },
        activeUsers: {
          total: activeUserCount,
          change: Math.round(userChange * 10) / 10,
          trend: userChange > 0 ? 'up' : userChange < 0 ? 'down' : 'stable',
        },
        activeTrades: {
          total: activeTrades,
          change: Math.round(tradeChange * 10) / 10,
          trend: tradeChange > 0 ? 'up' : tradeChange < 0 ? 'down' : 'stable',
        },
        systemHealth: {
          value: systemHealthValue,
          status: systemHealthStatus,
        },
      };

      return reply.send(metrics);
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch dashboard metrics');
      
      // Return mock data on error for development
      if (process.env.NODE_ENV === 'development') {
        return reply.send({
          revenue: {
            total: 12345.67,
            change: 15.3,
            trend: 'up',
          },
          activeUsers: {
            total: 1284,
            change: 12.5,
            trend: 'up',
          },
          activeTrades: {
            total: 42,
            change: -2.4,
            trend: 'down',
          },
          systemHealth: {
            value: 98,
            status: 'healthy',
          },
        });
      }
      
      return reply.internalServerError('Failed to fetch metrics');
    }
  });

  // Revenue chart data endpoint - returns time series for revenue and profit
  fastify.get('/revenue', {
    schema: {
      tags: ['metrics'],
      summary: 'Get revenue chart data',
      description: 'Retrieve revenue and profit time series data for charts',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          period: { 
            type: 'string', 
            enum: ['7d', '30d', '90d', '1y'],
            default: '30d',
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            chartData: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  revenue: { type: 'number' },
                  profit: { type: 'number' },
                },
              },
            },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { period = '30d' } = request.query as { period?: string };
    
    try {
      // Calculate date range based on period
      const now = new Date();
      let startDate = new Date();
      let groupBy = 'day';
      
      switch (period) {
        case '7d':
          startDate.setDate(now.getDate() - 7);
          groupBy = 'day';
          break;
        case '30d':
          startDate.setDate(now.getDate() - 30);
          groupBy = 'day';
          break;
        case '90d':
          startDate.setDate(now.getDate() - 90);
          groupBy = 'week';
          break;
        case '1y':
          startDate.setFullYear(now.getFullYear() - 1);
          groupBy = 'month';
          break;
      }

      // For now, return mock data
      // In production, aggregate from orders table
      const chartData = generateMockRevenueData(startDate, now, groupBy);
      
      return reply.send({ chartData });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch revenue data');
      return reply.internalServerError('Failed to fetch revenue data');
    }
  });

  // Trading volume endpoint - returns 24h volume by hour
  fastify.get('/volume', {
    schema: {
      tags: ['metrics'],
      summary: 'Get trading volume data',
      description: 'Retrieve 24-hour trading volume broken down by hour',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  hour: { type: 'string' },
                  volume: { type: 'number' },
                  trades: { type: 'number' },
                },
              },
            },
            total24h: { type: 'number' },
            totalTrades24h: { type: 'number' },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    try {
      // Generate mock 24h volume data
      const now = new Date();
      const volumeData: z.infer<typeof VolumeDataSchema>[] = [];
      let total24h = 0;
      let totalTrades24h = 0;
      
      for (let i = 23; i >= 0; i--) {
        const hour = new Date(now.getTime() - i * 60 * 60 * 1000);
        const hourStr = hour.getHours().toString().padStart(2, '0') + ':00';
        const volume = Math.floor(50000 + Math.random() * 100000);
        const trades = Math.floor(10 + Math.random() * 50);
        
        volumeData.push({
          hour: hourStr,
          volume,
          trades,
        });
        
        total24h += volume;
        totalTrades24h += trades;
      }
      
      return reply.send({
        data: volumeData,
        total24h,
        totalTrades24h,
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch volume data');
      return reply.internalServerError('Failed to fetch volume data');
    }
  });

  // Strategy distribution endpoint - returns pie chart data
  fastify.get('/strategies', {
    schema: {
      tags: ['metrics'],
      summary: 'Get strategy distribution',
      description: 'Retrieve distribution of strategies used in trading',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  value: { type: 'number' },
                  percentage: { type: 'number' },
                },
              },
            },
            total: { type: 'number' },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    try {
      // Get strategy distribution from database
      const strategyStats = await fastify.prisma.tradeCard.groupBy({
        by: ['playbook'],
        _count: true,
        where: {
          userId: (request.user as any).id,
        },
      });
      
      const total = strategyStats.reduce((acc, stat) => acc + stat._count, 0);
      
      const strategies: z.infer<typeof StrategyDistributionSchema>[] = [
        {
          name: 'Neutral Grid',
          value: strategyStats.find(s => s.playbook === 'neutral_grid')?._count || 0,
          percentage: 0,
        },
        {
          name: 'Momentum',
          value: strategyStats.find(s => s.playbook === 'momentum')?._count || 0,
          percentage: 0,
        },
      ];
      
      // Calculate percentages
      strategies.forEach(strategy => {
        strategy.percentage = total > 0 ? Math.round((strategy.value / total) * 100) : 0;
      });
      
      // Add some mock data if no real data
      if (total === 0) {
        strategies[0].value = 65;
        strategies[0].percentage = 65;
        strategies[1].value = 35;
        strategies[1].percentage = 35;
      }
      
      return reply.send({
        data: strategies,
        total: total || 100,
      });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch strategy distribution');
      return reply.internalServerError('Failed to fetch strategy distribution');
    }
  });

  // System alerts
  fastify.get('/alerts', {
    schema: {
      tags: ['metrics'],
      summary: 'Get system alerts',
      description: 'Retrieve system alerts and notifications',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          unreadOnly: { type: 'boolean', default: false },
          limit: { type: 'number', default: 10 },
        },
      },
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: { type: 'string', enum: ['info', 'warning', 'error', 'success'] },
              title: { type: 'string' },
              message: { type: 'string' },
              timestamp: { type: 'string' },
              read: { type: 'boolean' },
            },
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { unreadOnly = false, limit = 10 } = request.query as { 
      unreadOnly?: boolean; 
      limit?: number;
    };
    
    try {
      // For now, return mock alerts
      // In production, fetch from audit log or alerts table
      const alerts: z.infer<typeof AlertSchema>[] = [
        {
          id: 'alert_1',
          type: 'warning',
          title: 'High Funding Rate Detected',
          message: 'BTCUSDT funding rate exceeded threshold at 0.08%',
          timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          read: false,
        },
        {
          id: 'alert_2',
          type: 'success',
          title: 'Trade Card Executed',
          message: 'Trade card TC_X12345 executed successfully with 2.3% profit',
          timestamp: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
          read: true,
        },
        {
          id: 'alert_3',
          type: 'info',
          title: 'New User Registration',
          message: 'User john.doe@example.com registered and connected Telegram',
          timestamp: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
          read: true,
        },
        {
          id: 'alert_4',
          type: 'error',
          title: 'API Rate Limit Warning',
          message: 'Blofin API rate limit approaching (85% utilized)',
          timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
          read: false,
        },
      ];
      
      let filteredAlerts = alerts;
      if (unreadOnly) {
        filteredAlerts = alerts.filter((alert) => !alert.read);
      }
      
      return reply.send(filteredAlerts.slice(0, limit));
    } catch (error) {
      fastify.log.error({ error }, 'Failed to fetch alerts');
      return reply.internalServerError('Failed to fetch alerts');
    }
  });

  // Mark alert as read
  fastify.post('/alerts/:id/read', {
    schema: {
      tags: ['metrics'],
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
          },
        },
      },
    },
    preHandler: fastify.authenticate,
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    
    try {
      // In production, update the alert in database
      fastify.log.info({ alertId: id }, 'Alert marked as read');
      
      return reply.send({ success: true });
    } catch (error) {
      fastify.log.error({ error }, 'Failed to mark alert as read');
      return reply.internalServerError('Failed to update alert');
    }
  });
};

// Helper function to generate mock revenue data
function generateMockRevenueData(
  startDate: Date,
  endDate: Date,
  groupBy: 'day' | 'week' | 'month'
) {
  const data = [];
  const current = new Date(startDate);
  
  // For monthly view, use month names
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  while (current <= endDate) {
    const baseRevenue = 4000 + Math.random() * 3000;
    const profit = baseRevenue * (0.3 + Math.random() * 0.3);
    
    let dateLabel = '';
    if (groupBy === 'month') {
      dateLabel = monthNames[current.getMonth()];
    } else if (groupBy === 'week') {
      dateLabel = `Week ${Math.floor((current.getDate() - 1) / 7) + 1}`;
    } else {
      dateLabel = current.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    
    data.push({
      date: dateLabel,
      revenue: Math.round(baseRevenue),
      profit: Math.round(profit),
    });
    
    // Increment date based on grouping
    switch (groupBy) {
      case 'day':
        current.setDate(current.getDate() + 1);
        break;
      case 'week':
        current.setDate(current.getDate() + 7);
        break;
      case 'month':
        current.setMonth(current.getMonth() + 1);
        break;
    }
  }
  
  return data;
}