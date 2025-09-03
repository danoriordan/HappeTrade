import { PrismaClient, TradeCard } from '@prisma/client';
import { logger } from '@happetrade/shared-utils';
import { NewsService } from '../services/news-service';

export interface NewsContext {
  sentiment: {
    score: number;
    magnitude: number;
    trend: 'improving' | 'declining' | 'stable';
  };
  recentEvents: Array<{
    type: string;
    title: string;
    impact: 'positive' | 'negative' | 'neutral';
    publishedAt: Date;
  }>;
  riskFactors: string[];
  summary: string;
}

export interface EnrichedTradeCard extends TradeCard {
  newsContext?: NewsContext;
}

/**
 * Enrich trade cards with news context
 */
export async function enrichTradeCards(
  tradeCards: TradeCard[],
  newsService: NewsService
): Promise<EnrichedTradeCard[]> {
  const enriched: EnrichedTradeCard[] = [];

  for (const card of tradeCards) {
    try {
      const newsContext = await generateNewsContext(card, newsService);
      enriched.push({
        ...card,
        newsContext
      });
    } catch (error) {
      logger.error(`Error enriching trade card ${card.id}:`, error);
      enriched.push(card); // Return unenriched card on error
    }
  }

  return enriched;
}

/**
 * Generate news context for a trade card
 */
async function generateNewsContext(
  card: TradeCard,
  newsService: NewsService
): Promise<NewsContext> {
  // Extract symbol from card (remove USDT suffix if present)
  const symbol = card.symbol.replace('USDT', '');

  // Get recent news (last 24 hours)
  const recentNews = await newsService.getNewsForSymbol(symbol, 24);
  
  // Get older news for trend comparison (24-48 hours ago)
  const olderNews = await newsService.getNewsForSymbol(symbol, 48);
  const olderNewsFiltered = olderNews.filter(n => 
    n.publishedAt < new Date(Date.now() - 24 * 60 * 60 * 1000)
  );

  // Calculate sentiment metrics
  const currentSentiment = await newsService.getSymbolSentiment(symbol, 24);
  const previousSentiment = calculateAverageSentiment(olderNewsFiltered);
  
  // Determine trend
  let trend: 'improving' | 'declining' | 'stable' = 'stable';
  const sentimentDiff = currentSentiment.sentiment - previousSentiment;
  if (sentimentDiff > 0.1) trend = 'improving';
  else if (sentimentDiff < -0.1) trend = 'declining';

  // Extract recent events
  const recentEvents = extractRecentEvents(recentNews);

  // Identify risk factors
  const riskFactors = identifyRiskFactors(recentNews, card);

  // Generate summary
  const summary = generateSummary(
    currentSentiment,
    trend,
    recentEvents,
    riskFactors
  );

  return {
    sentiment: {
      score: currentSentiment.sentiment,
      magnitude: currentSentiment.magnitude,
      trend
    },
    recentEvents,
    riskFactors,
    summary
  };
}

/**
 * Calculate average sentiment from news items
 */
function calculateAverageSentiment(news: any[]): number {
  if (news.length === 0) return 0;
  
  const totalSentiment = news.reduce((sum, item) => sum + item.sentiment, 0);
  return totalSentiment / news.length;
}

/**
 * Extract recent events from news
 */
function extractRecentEvents(news: any[]): NewsContext['recentEvents'] {
  const events: NewsContext['recentEvents'] = [];
  
  for (const item of news.slice(0, 5)) { // Top 5 most recent
    const entities = item.entities as any;
    const eventTypes = entities?.events || [];
    
    for (const eventType of eventTypes) {
      events.push({
        type: eventType,
        title: item.title,
        impact: item.sentiment > 0.2 ? 'positive' : 
                item.sentiment < -0.2 ? 'negative' : 'neutral',
        publishedAt: item.publishedAt
      });
    }
  }
  
  // If no specific events found, create generic ones from high-impact news
  if (events.length === 0) {
    for (const item of news.slice(0, 3)) {
      if (Math.abs(item.sentiment) > 0.5) {
        events.push({
          type: 'news',
          title: item.title,
          impact: item.sentiment > 0 ? 'positive' : 'negative',
          publishedAt: item.publishedAt
        });
      }
    }
  }
  
  return events;
}

/**
 * Identify risk factors from news
 */
function identifyRiskFactors(news: any[], card: TradeCard): string[] {
  const risks: string[] = [];
  
  for (const item of news) {
    const entities = item.entities as any;
    const events = entities?.events || [];
    
    // Check for high-risk events
    if (events.includes('hack')) {
      risks.push('Recent security breach reported');
    }
    if (events.includes('regulation')) {
      risks.push('Regulatory concerns mentioned');
    }
    if (events.includes('liquidation')) {
      risks.push('Large liquidations reported');
    }
    
    // Check sentiment
    if (item.sentiment < -0.7 && item.confidence > 0.5) {
      risks.push('Strong negative sentiment in recent news');
    }
    
    // Check for high-impact negative keywords
    const keywords = item.keywords as any;
    if (keywords?.negative?.includes('SEC lawsuit')) {
      risks.push('SEC lawsuit mentioned');
    }
    if (keywords?.negative?.includes('bankruptcy')) {
      risks.push('Bankruptcy concerns raised');
    }
  }
  
  // Check if playbook matches market conditions
  const playbook = card.playbook;
  const avgSentiment = calculateAverageSentiment(news);
  
  if (playbook === 'MOMENTUM' && avgSentiment < -0.3) {
    risks.push('Negative sentiment conflicts with momentum strategy');
  }
  
  if (playbook === 'NEUTRAL_GRID' && news.some((n: any) => 
    n.entities?.events?.includes('hack') || 
    n.entities?.events?.includes('liquidation')
  )) {
    risks.push('High volatility events may impact grid strategy');
  }
  
  // Remove duplicates and limit to top 3
  return [...new Set(risks)].slice(0, 3);
}

/**
 * Generate summary text
 */
function generateSummary(
  sentiment: { sentiment: number; magnitude: number; newsCount: number },
  trend: 'improving' | 'declining' | 'stable',
  events: NewsContext['recentEvents'],
  risks: string[]
): string {
  const parts: string[] = [];
  
  // Sentiment summary
  if (sentiment.newsCount > 0) {
    const sentimentLabel = 
      sentiment.sentiment > 0.3 ? 'positive' :
      sentiment.sentiment < -0.3 ? 'negative' : 'neutral';
    
    parts.push(`News sentiment is ${sentimentLabel} (${sentiment.sentiment.toFixed(2)}) and ${trend}.`);
  } else {
    parts.push('No recent news available.');
  }
  
  // Events summary
  if (events.length > 0) {
    const positiveEvents = events.filter(e => e.impact === 'positive').length;
    const negativeEvents = events.filter(e => e.impact === 'negative').length;
    
    if (positiveEvents > negativeEvents) {
      parts.push(`${positiveEvents} positive developments noted.`);
    } else if (negativeEvents > positiveEvents) {
      parts.push(`${negativeEvents} concerning events detected.`);
    }
  }
  
  // Risk summary
  if (risks.length > 0) {
    parts.push(`Risks: ${risks[0]}.`);
  }
  
  return parts.join(' ');
}

/**
 * Check if news warrants an alert for a position
 */
export async function checkPositionNewsAlerts(
  symbol: string,
  userId: string,
  newsService: NewsService,
  prisma: PrismaClient
): Promise<void> {
  try {
    // Get recent high-impact news
    const news = await newsService.getNewsForSymbol(symbol, 1); // Last hour
    
    for (const item of news) {
      // Check for critical events
      const entities = item.entities as any;
      const events = entities?.events || [];
      
      const isCritical = 
        events.includes('hack') ||
        events.includes('liquidation') ||
        (item.sentiment < -0.8 && item.confidence > 0.7);
      
      if (isCritical) {
        // Create alert
        await prisma.newsAlert.create({
          data: {
            userId,
            newsId: item.id,
            type: 'POSITION_NEWS',
            severity: 'CRITICAL',
            symbol: symbol.toUpperCase(),
            message: `Critical news for ${symbol}: ${item.title}`,
            delivered: false
          }
        });
        
        logger.warn(`Critical news alert created for user ${userId}, symbol ${symbol}`);
      }
    }
  } catch (error) {
    logger.error(`Error checking position news alerts for ${symbol}:`, error);
  }
}