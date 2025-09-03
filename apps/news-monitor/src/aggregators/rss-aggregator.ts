import RSSParser from 'rss-parser';
import { logger } from '@happetrade/shared-utils';
import crypto from 'crypto';

export interface NewsSource {
  name: string;
  url: string;
  type: 'rss' | 'api' | 'scraper';
  reliability: number; // 0-1 score
}

export interface RawNewsItem {
  id: string;
  source: string;
  title: string;
  content?: string;
  url: string;
  publishedAt: Date;
  author?: string;
  categories?: string[];
}

// Free crypto news RSS feeds
export const RSS_SOURCES: NewsSource[] = [
  {
    name: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    type: 'rss',
    reliability: 0.9
  },
  {
    name: 'CoinTelegraph',
    url: 'https://cointelegraph.com/rss',
    type: 'rss',
    reliability: 0.85
  },
  {
    name: 'Bitcoin Magazine',
    url: 'https://bitcoinmagazine.com/feed',
    type: 'rss',
    reliability: 0.8
  },
  {
    name: 'The Block',
    url: 'https://www.theblock.co/rss.xml',
    type: 'rss',
    reliability: 0.85
  },
  {
    name: 'Decrypt',
    url: 'https://decrypt.co/feed',
    type: 'rss',
    reliability: 0.75
  }
];

export class RSSAggregator {
  private parser: RSSParser;
  private lastFetchTime: Map<string, Date> = new Map();

  constructor() {
    this.parser = new RSSParser({
      headers: {
        'User-Agent': 'HappeTrade News Monitor/1.0'
      },
      timeout: 10000,
      customFields: {
        item: [
          ['media:content', 'mediaContent'],
          ['content:encoded', 'contentEncoded'],
          ['dc:creator', 'creator']
        ]
      }
    });
  }

  /**
   * Generate a unique ID for a news item
   */
  private generateNewsId(url: string): string {
    return crypto.createHash('sha256').update(url).digest('hex').substring(0, 16);
  }

  /**
   * Clean and extract content from RSS item
   */
  private extractContent(item: any): string {
    // Try different content fields
    let content = item.contentEncoded || item.content || item.summary || item.description || '';
    
    // Strip HTML tags (basic cleanup)
    content = content.replace(/<[^>]*>/g, ' ');
    content = content.replace(/\s+/g, ' ').trim();
    
    // Limit content length
    if (content.length > 1000) {
      content = content.substring(0, 997) + '...';
    }
    
    return content;
  }

  /**
   * Fetch news from a single RSS source
   */
  async fetchFromSource(source: NewsSource): Promise<RawNewsItem[]> {
    try {
      logger.info(`Fetching RSS feed from ${source.name}`);
      
      const feed = await this.parser.parseURL(source.url);
      const items: RawNewsItem[] = [];
      
      for (const item of feed.items) {
        if (!item.link) continue;
        
        const publishedAt = item.pubDate ? new Date(item.pubDate) : new Date();
        
        // Skip old items (older than 7 days)
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        if (publishedAt < sevenDaysAgo) continue;
        
        items.push({
          id: this.generateNewsId(item.link),
          source: source.name,
          title: item.title || 'Untitled',
          content: this.extractContent(item),
          url: item.link,
          publishedAt,
          author: item.creator || item.author,
          categories: item.categories
        });
      }
      
      this.lastFetchTime.set(source.name, new Date());
      logger.info(`Fetched ${items.length} items from ${source.name}`);
      
      return items;
    } catch (error) {
      logger.error(`Failed to fetch from ${source.name}:`, error);
      return [];
    }
  }

  /**
   * Fetch news from all RSS sources
   */
  async fetchAllSources(): Promise<RawNewsItem[]> {
    const allItems: RawNewsItem[] = [];
    
    // Fetch from all sources in parallel with error handling
    const promises = RSS_SOURCES.map(source => 
      this.fetchFromSource(source).catch(err => {
        logger.error(`Error fetching from ${source.name}:`, err);
        return [];
      })
    );
    
    const results = await Promise.all(promises);
    
    for (const items of results) {
      allItems.push(...items);
    }
    
    // Sort by published date (newest first)
    allItems.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    
    logger.info(`Total news items fetched: ${allItems.length}`);
    return allItems;
  }

  /**
   * Get the last fetch time for a source
   */
  getLastFetchTime(sourceName: string): Date | undefined {
    return this.lastFetchTime.get(sourceName);
  }

  /**
   * Check if we should fetch from a source (rate limiting)
   */
  shouldFetchSource(source: NewsSource): boolean {
    const lastFetch = this.lastFetchTime.get(source.name);
    if (!lastFetch) return true;
    
    // Minimum 5 minutes between fetches per source
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    return lastFetch < fiveMinutesAgo;
  }
}