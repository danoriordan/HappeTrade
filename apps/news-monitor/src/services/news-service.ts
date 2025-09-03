import { PrismaClient, NewsItem, NewsCorrelation, Prisma } from '@prisma/client';
import { logger } from '@happetrade/shared-utils';
import { RSSAggregator, RawNewsItem } from '../aggregators/rss-aggregator';
import { SentimentAnalyzer } from '../analyzers/sentiment-analyzer';
import { EntityExtractor } from '../analyzers/entity-extractor';
import { deduplicationService } from './deduplication';
import Redis from 'ioredis';

export interface NewsFilter {
  symbols?: string[];
  sources?: string[];
  sentimentMin?: number;
  sentimentMax?: number;
  hours?: number;
  limit?: number;
}

export interface EnrichedNewsItem extends NewsItem {
  correlations?: NewsCorrelation[];
}

export class NewsService {
  private prisma: PrismaClient;
  private redis: Redis;
  private rssAggregator: RSSAggregator;
  private sentimentAnalyzer: SentimentAnalyzer;
  private entityExtractor: EntityExtractor;

  constructor(prisma: PrismaClient, redis: Redis) {
    this.prisma = prisma;
    this.redis = redis;
    this.rssAggregator = new RSSAggregator();
    this.sentimentAnalyzer = new SentimentAnalyzer();
    this.entityExtractor = new EntityExtractor();
  }

  /**
   * Fetch and process news from all sources
   */
  async fetchAndProcessNews(): Promise<void> {
    try {
      logger.info('Starting news fetch and process cycle');

      // Fetch raw news
      const rawNews = await this.rssAggregator.fetchAllSources();
      logger.info(`Fetched ${rawNews.length} raw news items`);

      // Process each news item
      let processed = 0;
      let duplicates = 0;

      for (const item of rawNews) {
        const isDuplicate = await this.processNewsItem(item);
        if (isDuplicate) {
          duplicates++;
        } else {
          processed++;
        }
      }

      logger.info(`Processed ${processed} new items, skipped ${duplicates} duplicates`);

      // Clean up old news (older than 7 days)
      await this.cleanupOldNews();
    } catch (error) {
      logger.error('Error in news fetch cycle:', error);
      throw error;
    }
  }

  /**
   * Process a single news item
   */
  private async processNewsItem(item: RawNewsItem): Promise<boolean> {
    try {
      // Check for duplicates
      const dupCheck = deduplicationService.checkDuplicate(
        item.id,
        item.url,
        item.title,
        item.content
      );

      if (dupCheck.isDuplicate) {
        logger.debug(`Duplicate news item: ${item.title}`);
        return true;
      }

      // Check if already in database
      const existing = await this.prisma.newsItem.findUnique({
        where: { url: item.url }
      });

      if (existing) {
        return true;
      }

      // Analyze sentiment
      const sentiment = this.sentimentAnalyzer.analyze(item.title, item.content);

      // Extract entities
      const entities = this.entityExtractor.extract(item.title, item.content);

      // Get source reliability (from RSS_SOURCES config)
      const reliability = 0.8; // Default, should be fetched from source config

      // Save to database
      const newsItem = await this.prisma.newsItem.create({
        data: {
          source: item.source,
          title: item.title,
          content: item.content,
          url: item.url,
          publishedAt: item.publishedAt,
          sentiment: sentiment.score,
          magnitude: sentiment.magnitude,
          confidence: sentiment.confidence,
          entities,
          keywords: sentiment.keywords,
          reliability
        }
      });

      // Create correlations for extracted symbols
      if (entities.symbols.length > 0) {
        await this.createCorrelations(newsItem.id, entities.symbols);
      }

      // Cache in Redis for quick access
      await this.cacheNewsItem(newsItem);

      // Check if news triggers any alerts
      await this.checkNewsAlerts(newsItem);

      return false;
    } catch (error) {
      logger.error(`Error processing news item: ${item.title}`, error);
      return false;
    }
  }

  /**
   * Create correlations for symbols
   */
  private async createCorrelations(newsId: string, symbols: string[]): Promise<void> {
    const correlations = symbols.map(symbol => ({
      newsId,
      symbol: symbol.toUpperCase(),
      relevance: 1.0 // Direct mention = highest relevance
    }));

    await this.prisma.newsCorrelation.createMany({
      data: correlations,
      skipDuplicates: true
    });
  }

  /**
   * Cache news item in Redis
   */
  private async cacheNewsItem(item: NewsItem): Promise<void> {
    const key = `news:${item.id}`;
    const ttl = 3600; // 1 hour cache

    await this.redis.setex(key, ttl, JSON.stringify(item));

    // Also add to sorted sets for quick retrieval
    await this.redis.zadd('news:recent', Date.now(), item.id);
    await this.redis.zadd('news:sentiment', item.sentiment, item.id);
  }

  /**
   * Check if news triggers any alerts
   */
  private async checkNewsAlerts(item: NewsItem): Promise<void> {
    // This will be implemented when integrating with Telegram
    // For now, just log high-impact news
    if (Math.abs(item.sentiment) > 0.7 && item.confidence > 0.5) {
      logger.warn(`High-impact news detected: ${item.title} (sentiment: ${item.sentiment})`);
    }
  }

  /**
   * Get latest news with filters
   */
  async getLatestNews(filter: NewsFilter = {}): Promise<EnrichedNewsItem[]> {
    const where: Prisma.NewsItemWhereInput = {};

    // Time filter
    if (filter.hours) {
      const since = new Date(Date.now() - filter.hours * 60 * 60 * 1000);
      where.publishedAt = { gte: since };
    }

    // Source filter
    if (filter.sources?.length) {
      where.source = { in: filter.sources };
    }

    // Sentiment filter
    if (filter.sentimentMin !== undefined || filter.sentimentMax !== undefined) {
      where.sentiment = {
        gte: filter.sentimentMin ?? -1,
        lte: filter.sentimentMax ?? 1
      };
    }

    // Symbol filter (via correlations)
    let newsIds: string[] | undefined;
    if (filter.symbols?.length) {
      const correlations = await this.prisma.newsCorrelation.findMany({
        where: {
          symbol: { in: filter.symbols.map(s => s.toUpperCase()) }
        },
        select: { newsId: true }
      });
      newsIds = [...new Set(correlations.map(c => c.newsId))];
      
      if (newsIds.length === 0) {
        return []; // No news for these symbols
      }
      
      where.id = { in: newsIds };
    }

    const news = await this.prisma.newsItem.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      take: filter.limit ?? 50,
      include: {
        correlations: filter.symbols ? true : false
      }
    });

    return news;
  }

  /**
   * Get news for a specific symbol
   */
  async getNewsForSymbol(
    symbol: string,
    hours: number = 24
  ): Promise<EnrichedNewsItem[]> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    const correlations = await this.prisma.newsCorrelation.findMany({
      where: {
        symbol: symbol.toUpperCase(),
        createdAt: { gte: since }
      },
      include: {
        news: true
      },
      orderBy: {
        news: {
          publishedAt: 'desc'
        }
      }
    });

    return correlations.map(c => ({
      ...c.news,
      correlations: [c]
    }));
  }

  /**
   * Get aggregated sentiment for a symbol
   */
  async getSymbolSentiment(
    symbol: string,
    hours: number = 24
  ): Promise<{
    symbol: string;
    sentiment: number;
    magnitude: number;
    newsCount: number;
    period: number;
  }> {
    const news = await this.getNewsForSymbol(symbol, hours);

    if (news.length === 0) {
      return {
        symbol: symbol.toUpperCase(),
        sentiment: 0,
        magnitude: 0,
        newsCount: 0,
        period: hours
      };
    }

    // Calculate weighted average sentiment
    const totalWeight = news.reduce((sum, n) => sum + n.confidence, 0);
    const weightedSentiment = news.reduce(
      (sum, n) => sum + (n.sentiment * n.confidence),
      0
    ) / (totalWeight || 1);

    const avgMagnitude = news.reduce((sum, n) => sum + n.magnitude, 0) / news.length;

    return {
      symbol: symbol.toUpperCase(),
      sentiment: Number(weightedSentiment.toFixed(3)),
      magnitude: Number(avgMagnitude.toFixed(3)),
      newsCount: news.length,
      period: hours
    };
  }

  /**
   * Clean up old news items
   */
  private async cleanupOldNews(): Promise<void> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const deleted = await this.prisma.newsItem.deleteMany({
      where: {
        publishedAt: { lt: sevenDaysAgo }
      }
    });

    if (deleted.count > 0) {
      logger.info(`Cleaned up ${deleted.count} old news items`);
    }
  }

  /**
   * Get trending topics
   */
  async getTrendingTopics(hours: number = 6): Promise<{
    symbols: Array<{ symbol: string; count: number; sentiment: number }>;
    events: Array<{ event: string; count: number }>;
  }> {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    // Get recent news
    const news = await this.prisma.newsItem.findMany({
      where: {
        publishedAt: { gte: since }
      }
    });

    // Count symbols
    const symbolCounts = new Map<string, { count: number; sentimentSum: number }>();
    
    for (const item of news) {
      const entities = item.entities as any;
      if (entities?.symbols) {
        for (const symbol of entities.symbols) {
          const existing = symbolCounts.get(symbol) || { count: 0, sentimentSum: 0 };
          symbolCounts.set(symbol, {
            count: existing.count + 1,
            sentimentSum: existing.sentimentSum + item.sentiment
          });
        }
      }
    }

    // Count events
    const eventCounts = new Map<string, number>();
    
    for (const item of news) {
      const entities = item.entities as any;
      if (entities?.events) {
        for (const event of entities.events) {
          eventCounts.set(event, (eventCounts.get(event) || 0) + 1);
        }
      }
    }

    // Sort and format results
    const symbols = Array.from(symbolCounts.entries())
      .map(([symbol, data]) => ({
        symbol,
        count: data.count,
        sentiment: data.sentimentSum / data.count
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const events = Array.from(eventCounts.entries())
      .map(([event, count]) => ({ event, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return { symbols, events };
  }
}