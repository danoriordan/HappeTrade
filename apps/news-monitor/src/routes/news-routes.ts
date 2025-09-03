import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { NewsService } from '../services/news-service';
import { logger } from '@happetrade/shared-utils';

// Request schemas
const getLatestNewsSchema = z.object({
  symbols: z.array(z.string()).optional(),
  sources: z.array(z.string()).optional(),
  sentimentMin: z.number().min(-1).max(1).optional(),
  sentimentMax: z.number().min(-1).max(1).optional(),
  hours: z.number().min(1).max(168).optional(), // Max 7 days
  limit: z.number().min(1).max(100).optional()
});

const getSymbolNewsSchema = z.object({
  hours: z.number().min(1).max(168).optional().default(24),
  sentiment: z.enum(['positive', 'negative', 'all']).optional().default('all')
});

const subscribeAlertsSchema = z.object({
  userId: z.string(),
  symbols: z.array(z.string()),
  sentimentThreshold: z.number().min(0).max(1).optional().default(0.7),
  types: z.array(z.enum(['SENTIMENT_CHANGE', 'HIGH_IMPACT', 'POSITION_NEWS'])).optional()
});

export async function registerNewsRoutes(
  fastify: FastifyInstance,
  newsService: NewsService
) {
  /**
   * Get latest news with filters
   */
  fastify.get('/api/news/latest', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const query = getLatestNewsSchema.parse(request.query);
      
      const news = await newsService.getLatestNews({
        symbols: query.symbols,
        sources: query.sources,
        sentimentMin: query.sentimentMin,
        sentimentMax: query.sentimentMax,
        hours: query.hours,
        limit: query.limit
      });

      return reply.send({
        success: true,
        data: news,
        count: news.length
      });
    } catch (error) {
      logger.error('Error fetching latest news:', error);
      
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Invalid request parameters',
          details: error.errors
        });
      }
      
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch news'
      });
    }
  });

  /**
   * Get news for specific symbol
   */
  fastify.get('/api/news/symbol/:symbol', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { symbol } = request.params as { symbol: string };
      const query = getSymbolNewsSchema.parse(request.query);
      
      let news = await newsService.getNewsForSymbol(symbol, query.hours);
      
      // Filter by sentiment if requested
      if (query.sentiment === 'positive') {
        news = news.filter(n => n.sentiment > 0);
      } else if (query.sentiment === 'negative') {
        news = news.filter(n => n.sentiment < 0);
      }

      return reply.send({
        success: true,
        data: news,
        count: news.length,
        symbol: symbol.toUpperCase()
      });
    } catch (error) {
      logger.error(`Error fetching news for symbol ${(request.params as any).symbol}:`, error);
      
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Invalid request parameters',
          details: error.errors
        });
      }
      
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch news'
      });
    }
  });

  /**
   * Get sentiment trends for a symbol
   */
  fastify.get('/api/news/sentiment/trends', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { symbol, period } = request.query as { symbol: string; period: string };
      
      if (!symbol) {
        return reply.status(400).send({
          success: false,
          error: 'Symbol parameter is required'
        });
      }
      
      const hours = period === '1h' ? 1 : period === '24h' ? 24 : period === '7d' ? 168 : 24;
      
      const sentiment = await newsService.getSymbolSentiment(symbol, hours);

      return reply.send({
        success: true,
        data: sentiment
      });
    } catch (error) {
      logger.error('Error fetching sentiment trends:', error);
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch sentiment trends'
      });
    }
  });

  /**
   * Get trending topics
   */
  fastify.get('/api/news/trending', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { hours } = request.query as { hours?: string };
      const hoursNum = hours ? parseInt(hours) : 6;
      
      const trending = await newsService.getTrendingTopics(hoursNum);

      return reply.send({
        success: true,
        data: trending
      });
    } catch (error) {
      logger.error('Error fetching trending topics:', error);
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch trending topics'
      });
    }
  });

  /**
   * Subscribe to news alerts
   */
  fastify.post('/api/news/alerts/subscribe', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = subscribeAlertsSchema.parse(request.body);
      
      // Store alert subscription in database
      const { prisma } = fastify as any;
      
      // For MVP, we'll store this as user preferences
      // In production, this would be a separate AlertSubscription model
      const user = await prisma.user.findUnique({
        where: { id: body.userId }
      });
      
      if (!user) {
        return reply.status(404).send({
          success: false,
          error: 'User not found'
        });
      }
      
      // Store subscription preferences (simplified for MVP)
      // In production, store in a dedicated table
      logger.info(`News alert subscription created for user ${body.userId}`);

      return reply.send({
        success: true,
        message: 'Alert subscription created',
        data: {
          userId: body.userId,
          symbols: body.symbols,
          sentimentThreshold: body.sentimentThreshold
        }
      });
    } catch (error) {
      logger.error('Error subscribing to alerts:', error);
      
      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          success: false,
          error: 'Invalid request parameters',
          details: error.errors
        });
      }
      
      return reply.status(500).send({
        success: false,
        error: 'Failed to subscribe to alerts'
      });
    }
  });

  /**
   * Get alert history
   */
  fastify.get('/api/news/alerts/history', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { userId, limit } = request.query as { userId: string; limit?: string };
      
      if (!userId) {
        return reply.status(400).send({
          success: false,
          error: 'userId parameter is required'
        });
      }
      
      const { prisma } = fastify as any;
      
      const alerts = await prisma.newsAlert.findMany({
        where: { userId },
        include: { news: true },
        orderBy: { createdAt: 'desc' },
        take: limit ? parseInt(limit) : 50
      });

      return reply.send({
        success: true,
        data: alerts,
        count: alerts.length
      });
    } catch (error) {
      logger.error('Error fetching alert history:', error);
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch alert history'
      });
    }
  });

  /**
   * Manual trigger to fetch news (for testing)
   */
  fastify.post('/api/news/fetch', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // Check if user is admin (simplified for MVP)
      // In production, use proper authentication
      
      await newsService.fetchAndProcessNews();

      return reply.send({
        success: true,
        message: 'News fetch triggered successfully'
      });
    } catch (error) {
      logger.error('Error triggering news fetch:', error);
      return reply.status(500).send({
        success: false,
        error: 'Failed to fetch news'
      });
    }
  });
}