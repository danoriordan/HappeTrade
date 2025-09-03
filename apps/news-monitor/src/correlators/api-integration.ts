import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { NewsService } from '../services/news-service';
import { enrichTradeCards, checkPositionNewsAlerts } from './trade-card-enricher';
import { logger } from '@happetrade/shared-utils';

/**
 * Add news enrichment middleware to existing API
 */
export function setupNewsEnrichment(
  fastify: FastifyInstance,
  newsService: NewsService,
  prisma: PrismaClient
) {
  // Hook into trade card creation/retrieval
  fastify.addHook('onSend', async (request, reply, payload) => {
    try {
      // Check if this is a trade card response
      if (request.url?.includes('/trade-cards') && request.method === 'GET') {
        const data = JSON.parse(payload as string);
        
        if (data.data && Array.isArray(data.data)) {
          // Enrich trade cards with news
          const enriched = await enrichTradeCards(data.data, newsService);
          data.data = enriched;
          return JSON.stringify(data);
        } else if (data.data && data.data.id) {
          // Single trade card
          const enriched = await enrichTradeCards([data.data], newsService);
          data.data = enriched[0];
          return JSON.stringify(data);
        }
      }
    } catch (error) {
      logger.error('Error enriching trade cards with news:', error);
    }
    
    return payload;
  });

  // Hook into order execution to check for news alerts
  fastify.addHook('onSend', async (request, reply, payload) => {
    try {
      // Check if this is an order creation response
      if (request.url?.includes('/orders') && request.method === 'POST') {
        const data = JSON.parse(payload as string);
        
        if (data.success && data.data?.symbol && data.data?.userId) {
          // Check for news alerts for this position
          const symbol = data.data.symbol.replace('USDT', '');
          await checkPositionNewsAlerts(
            symbol,
            data.data.userId,
            newsService,
            prisma
          );
        }
      }
    } catch (error) {
      logger.error('Error checking position news alerts:', error);
    }
    
    return payload;
  });
}

/**
 * Get news context for a symbol (utility function for other services)
 */
export async function getNewsContext(
  symbol: string,
  newsService: NewsService,
  hours: number = 24
): Promise<{
  sentiment: number;
  magnitude: number;
  newsCount: number;
  highImpact: boolean;
  summary: string;
}> {
  try {
    const sentiment = await newsService.getSymbolSentiment(symbol, hours);
    const news = await newsService.getNewsForSymbol(symbol, hours);
    
    // Check for high-impact events
    const highImpact = news.some(item => {
      const entities = item.entities as any;
      const events = entities?.events || [];
      return events.includes('hack') || 
             events.includes('liquidation') ||
             events.includes('regulation') ||
             (Math.abs(item.sentiment) > 0.8 && item.confidence > 0.7);
    });
    
    // Generate summary
    let summary = `${sentiment.newsCount} news items in ${hours}h. `;
    if (sentiment.sentiment > 0.3) {
      summary += 'Positive sentiment overall.';
    } else if (sentiment.sentiment < -0.3) {
      summary += 'Negative sentiment detected.';
    } else {
      summary += 'Neutral sentiment.';
    }
    
    if (highImpact) {
      summary += ' High-impact events detected!';
    }
    
    return {
      sentiment: sentiment.sentiment,
      magnitude: sentiment.magnitude,
      newsCount: sentiment.newsCount,
      highImpact,
      summary
    };
  } catch (error) {
    logger.error(`Error getting news context for ${symbol}:`, error);
    return {
      sentiment: 0,
      magnitude: 0,
      newsCount: 0,
      highImpact: false,
      summary: 'Unable to fetch news data'
    };
  }
}