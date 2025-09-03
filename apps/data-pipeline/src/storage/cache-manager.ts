import Redis from 'ioredis';
import { MarketData, EnrichedMarketData, CacheLayer } from '../types';
import pino from 'pino';
import { Decimal } from 'decimal.js';

export class CacheManager {
  private redis: Redis;
  private logger = pino({ name: 'CacheManager' });
  
  private layers: CacheLayer[] = [
    { name: 'hot', ttl: 60, capacity: 1000 },      // 1 minute
    { name: 'warm', ttl: 3600, capacity: 10000 },  // 1 hour
    { name: 'cold', ttl: 86400, capacity: 100000 } // 1 day
  ];

  constructor(redisUrl?: string) {
    this.redis = new Redis(redisUrl || process.env.REDIS_URL || 'redis://localhost:6379');
    
    this.redis.on('error', (error) => {
      this.logger.error({ error }, 'Redis connection error');
    });

    this.redis.on('connect', () => {
      this.logger.info('Connected to Redis');
    });
  }

  async get(key: string): Promise<MarketData | null> {
    try {
      // Check each layer
      for (const layer of this.layers) {
        const data = await this.redis.get(`${layer.name}:${key}`);
        if (data) {
          // Promote to hot cache if not already there
          if (layer.name !== 'hot') {
            await this.promote(key, data, 'hot');
          }
          return this.deserializeMarketData(JSON.parse(data));
        }
      }
      return null;
    } catch (error) {
      this.logger.error({ error, key }, 'Error getting from cache');
      return null;
    }
  }

  async set(key: string, data: MarketData, layer: 'hot' | 'warm' | 'cold' = 'hot'): Promise<void> {
    try {
      const cacheLayer = this.layers.find(l => l.name === layer);
      if (!cacheLayer) {
        throw new Error(`Unknown cache layer: ${layer}`);
      }

      const serialized = JSON.stringify(this.serializeMarketData(data));
      await this.redis.setex(
        `${layer}:${key}`,
        cacheLayer.ttl,
        serialized
      );

      // Update capacity tracking
      await this.enforceCapacity(layer);
    } catch (error) {
      this.logger.error({ error, key, layer }, 'Error setting cache');
    }
  }

  async mget(keys: string[]): Promise<Map<string, MarketData>> {
    const results = new Map<string, MarketData>();
    
    // Try hot cache first
    const hotKeys = keys.map(k => `hot:${k}`);
    const hotValues = await this.redis.mget(...hotKeys);
    
    const missingKeys: string[] = [];
    
    keys.forEach((key, index) => {
      if (hotValues[index]) {
        const data = this.deserializeMarketData(JSON.parse(hotValues[index]!));
        results.set(key, data);
      } else {
        missingKeys.push(key);
      }
    });

    // Try warm cache for missing keys
    if (missingKeys.length > 0) {
      const warmKeys = missingKeys.map(k => `warm:${k}`);
      const warmValues = await this.redis.mget(...warmKeys);
      
      missingKeys.forEach((key, index) => {
        if (warmValues[index]) {
          const data = this.deserializeMarketData(JSON.parse(warmValues[index]!));
          results.set(key, data);
          // Promote to hot cache
          this.promote(key, warmValues[index]!, 'hot');
        }
      });
    }

    return results;
  }

  async mset(entries: Map<string, MarketData>, layer: 'hot' | 'warm' | 'cold' = 'hot'): Promise<void> {
    const cacheLayer = this.layers.find(l => l.name === layer);
    if (!cacheLayer) {
      throw new Error(`Unknown cache layer: ${layer}`);
    }

    const pipeline = this.redis.pipeline();
    
    for (const [key, data] of entries) {
      const serialized = JSON.stringify(this.serializeMarketData(data));
      pipeline.setex(`${layer}:${key}`, cacheLayer.ttl, serialized);
    }

    await pipeline.exec();
    await this.enforceCapacity(layer);
  }

  private async promote(key: string, data: string, targetLayer: 'hot' | 'warm'): Promise<void> {
    const cacheLayer = this.layers.find(l => l.name === targetLayer);
    if (!cacheLayer) return;

    await this.redis.setex(
      `${targetLayer}:${key}`,
      cacheLayer.ttl,
      data
    );
  }

  private async enforceCapacity(layer: 'hot' | 'warm' | 'cold'): Promise<void> {
    const cacheLayer = this.layers.find(l => l.name === layer);
    if (!cacheLayer) return;

    const keys = await this.redis.keys(`${layer}:*`);
    if (keys.length > cacheLayer.capacity) {
      // Get TTLs for all keys
      const pipeline = this.redis.pipeline();
      keys.forEach(key => pipeline.ttl(key));
      const ttls = await pipeline.exec();

      // Sort by TTL (oldest first)
      const keysWithTtl = keys.map((key, index) => ({
        key,
        ttl: ttls![index][1] as number
      })).sort((a, b) => a.ttl - b.ttl);

      // Remove oldest keys
      const toRemove = keysWithTtl.slice(0, keys.length - cacheLayer.capacity);
      if (toRemove.length > 0) {
        await this.redis.del(...toRemove.map(k => k.key));
      }
    }
  }

  // Latest data cache
  async setLatest(symbol: string, data: MarketData): Promise<void> {
    const key = `latest:${symbol}`;
    const serialized = JSON.stringify(this.serializeMarketData(data));
    await this.redis.set(key, serialized);
    await this.redis.expire(key, 300); // 5 minutes
  }

  async getLatest(symbol: string): Promise<MarketData | null> {
    const key = `latest:${symbol}`;
    const data = await this.redis.get(key);
    return data ? this.deserializeMarketData(JSON.parse(data)) : null;
  }

  async getLatestBatch(symbols: string[]): Promise<Map<string, MarketData>> {
    const keys = symbols.map(s => `latest:${s}`);
    const values = await this.redis.mget(...keys);
    
    const results = new Map<string, MarketData>();
    symbols.forEach((symbol, index) => {
      if (values[index]) {
        results.set(symbol, this.deserializeMarketData(JSON.parse(values[index]!)));
      }
    });
    
    return results;
  }

  // Time series cache
  async addToTimeSeries(symbol: string, interval: string, data: MarketData): Promise<void> {
    const key = `ts:${symbol}:${interval}`;
    const member = `${data.timestamp}`;
    const score = data.timestamp;
    const value = JSON.stringify(this.serializeMarketData(data));

    await this.redis.zadd(key, score, member + ':' + value);
    
    // Keep only last 1000 data points
    await this.redis.zremrangebyrank(key, 0, -1001);
    
    // Set expiry
    await this.redis.expire(key, 86400); // 1 day
  }

  async getTimeSeries(
    symbol: string, 
    interval: string, 
    from: number, 
    to: number
  ): Promise<MarketData[]> {
    const key = `ts:${symbol}:${interval}`;
    const results = await this.redis.zrangebyscore(key, from, to);
    
    return results.map(result => {
      const [, jsonData] = result.split(':', 2);
      return this.deserializeMarketData(JSON.parse(jsonData));
    });
  }

  // Aggregated data cache
  async setAggregated(
    symbol: string, 
    interval: string, 
    timestamp: number, 
    data: MarketData
  ): Promise<void> {
    const key = `agg:${symbol}:${interval}:${Math.floor(timestamp / 86400000) * 86400000}`; // Daily buckets
    const field = timestamp.toString();
    const value = JSON.stringify(this.serializeMarketData(data));
    
    await this.redis.hset(key, field, value);
    await this.redis.expire(key, 604800); // 7 days
  }

  async getAggregated(
    symbol: string,
    interval: string,
    date: Date
  ): Promise<MarketData[]> {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const key = `agg:${symbol}:${interval}:${dayStart.getTime()}`;
    
    const data = await this.redis.hgetall(key);
    
    return Object.values(data)
      .map(json => this.deserializeMarketData(JSON.parse(json)))
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  // Helper methods for serialization
  private serializeMarketData(data: MarketData): any {
    return {
      ...data,
      open: data.open.toString(),
      high: data.high.toString(),
      low: data.low.toString(),
      close: data.close.toString(),
      volume: data.volume.toString(),
      vwap: data.vwap?.toString(),
      bid: data.bid?.toString(),
      ask: data.ask?.toString(),
      spread: data.spread?.toString()
    };
  }

  private deserializeMarketData(data: any): MarketData {
    return {
      ...data,
      open: new Decimal(data.open),
      high: new Decimal(data.high),
      low: new Decimal(data.low),
      close: new Decimal(data.close),
      volume: new Decimal(data.volume),
      vwap: data.vwap ? new Decimal(data.vwap) : undefined,
      bid: data.bid ? new Decimal(data.bid) : undefined,
      ask: data.ask ? new Decimal(data.ask) : undefined,
      spread: data.spread ? new Decimal(data.spread) : undefined
    };
  }

  async flush(): Promise<void> {
    await this.redis.flushdb();
  }

  async disconnect(): Promise<void> {
    await this.redis.quit();
  }

  async getStats(): Promise<{
    hotSize: number;
    warmSize: number;
    coldSize: number;
    latestSize: number;
    memoryUsage: string;
  }> {
    const [hot, warm, cold, latest] = await Promise.all([
      this.redis.keys('hot:*'),
      this.redis.keys('warm:*'),
      this.redis.keys('cold:*'),
      this.redis.keys('latest:*')
    ]);

    const info = await this.redis.info('memory');
    const memoryMatch = info.match(/used_memory_human:(.+)/);
    
    return {
      hotSize: hot.length,
      warmSize: warm.length,
      coldSize: cold.length,
      latestSize: latest.length,
      memoryUsage: memoryMatch ? memoryMatch[1] : 'unknown'
    };
  }
}