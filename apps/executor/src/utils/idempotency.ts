import Redis from 'ioredis';
import { createLogger } from '@happetrade/shared-utils';
import { v4 as uuidv4 } from 'uuid';

const logger = createLogger('executor:idempotency');

interface IdempotencyRecord {
  jobId: string;
  createdAt: Date;
  status: 'processing' | 'completed' | 'failed';
  result?: any;
}

export class IdempotencyManager {
  private redis: Redis;
  private readonly prefix = 'idempotency:';
  private readonly orderPrefix = 'order:clientOid:';

  constructor(redis: Redis) {
    this.redis = redis;
  }

  /**
   * Check if a request has already been processed and set if not
   * Returns true if duplicate, false if new
   */
  async checkAndSet(key: string, jobId: string, ttl: number = 86400): Promise<boolean> {
    const fullKey = `${this.prefix}${key}`;
    
    // Try to set with NX (only if not exists)
    const result = await this.redis.set(
      fullKey,
      JSON.stringify({
        jobId,
        createdAt: new Date(),
        status: 'processing'
      }),
      'NX',
      'EX',
      ttl
    );

    const isDuplicate = result === null;
    
    if (isDuplicate) {
      logger.warn({
        message: 'Duplicate request detected',
        key,
        jobId
      });
    }

    return isDuplicate;
  }

  /**
   * Get the status of an idempotent request
   */
  async getStatus(key: string): Promise<IdempotencyRecord | null> {
    const fullKey = `${this.prefix}${key}`;
    const data = await this.redis.get(fullKey);
    
    if (!data) {
      return null;
    }

    return JSON.parse(data);
  }

  /**
   * Update the status of an idempotent request
   */
  async updateStatus(
    key: string,
    status: 'completed' | 'failed',
    result?: any,
    ttl: number = 86400
  ): Promise<void> {
    const fullKey = `${this.prefix}${key}`;
    const existing = await this.getStatus(key);
    
    if (!existing) {
      logger.warn({
        message: 'Attempted to update non-existent idempotency key',
        key
      });
      return;
    }

    await this.redis.setex(
      fullKey,
      ttl,
      JSON.stringify({
        ...existing,
        status,
        result,
        updatedAt: new Date()
      })
    );
  }

  /**
   * Remove an idempotency key (useful for retries)
   */
  async remove(key: string): Promise<void> {
    const fullKey = `${this.prefix}${key}`;
    await this.redis.del(fullKey);
  }

  /**
   * Generate a unique client order ID with trade card context
   */
  generateClientOid(
    tradeCardId: string,
    orderType: 'entry' | 'grid' | 'tp' | 'sl' | 'close',
    orderIndex: number = 0
  ): string {
    // Format: happe_<tradeCardId>_<type>_<index>_<timestamp>
    const timestamp = Date.now().toString(36);
    const shortId = uuidv4().split('-')[0];
    return `happe_${tradeCardId}_${orderType}_${orderIndex}_${timestamp}_${shortId}`;
  }

  /**
   * Parse a client order ID to extract context
   */
  parseClientOid(clientOid: string): {
    prefix: string;
    tradeCardId: string;
    orderType: string;
    orderIndex: number;
    timestamp: string;
    shortId: string;
  } | null {
    const parts = clientOid.split('_');
    
    if (parts.length !== 6 || parts[0] !== 'happe') {
      return null;
    }

    return {
      prefix: parts[0],
      tradeCardId: parts[1],
      orderType: parts[2],
      orderIndex: parseInt(parts[3]),
      timestamp: parts[4],
      shortId: parts[5]
    };
  }

  /**
   * Record a submitted order with its client order ID
   */
  async recordOrderSubmission(
    clientOid: string,
    orderId: string,
    tradeCardId: string,
    userId: string,
    details: any
  ): Promise<void> {
    const key = `${this.orderPrefix}${clientOid}`;
    
    await this.redis.setex(
      key,
      7 * 24 * 60 * 60, // 7 days TTL
      JSON.stringify({
        clientOid,
        orderId,
        tradeCardId,
        userId,
        details,
        submittedAt: new Date()
      })
    );

    // Also maintain a set of orders per trade card
    const tcKey = `orders:tradecard:${tradeCardId}`;
    await this.redis.sadd(tcKey, clientOid);
    await this.redis.expire(tcKey, 7 * 24 * 60 * 60);
  }

  /**
   * Check if an order with this client OID was already submitted
   */
  async isOrderAlreadySubmitted(clientOid: string): Promise<boolean> {
    const key = `${this.orderPrefix}${clientOid}`;
    const exists = await this.redis.exists(key);
    return exists === 1;
  }

  /**
   * Get all orders for a trade card
   */
  async getTradeCardOrders(tradeCardId: string): Promise<string[]> {
    const tcKey = `orders:tradecard:${tradeCardId}`;
    return await this.redis.smembers(tcKey);
  }

  /**
   * Clean up old idempotency records
   */
  async cleanup(olderThanDays: number = 7): Promise<number> {
    // Use Redis SCAN to find old keys
    let cursor = '0';
    let deleted = 0;
    const maxAge = Date.now() - (olderThanDays * 24 * 60 * 60 * 1000);

    do {
      const [newCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${this.prefix}*`,
        'COUNT',
        100
      );
      
      cursor = newCursor;

      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          try {
            const record = JSON.parse(data);
            const createdAt = new Date(record.createdAt).getTime();
            
            if (createdAt < maxAge) {
              await this.redis.del(key);
              deleted++;
            }
          } catch (error) {
            logger.error({
              message: 'Error parsing idempotency record',
              key,
              error: (error as Error).message
            });
          }
        }
      }
    } while (cursor !== '0');

    logger.info({
      message: 'Cleaned up old idempotency records',
      deleted,
      olderThanDays
    });

    return deleted;
  }

  /**
   * Get statistics about idempotency records
   */
  async getStats(): Promise<{
    totalKeys: number;
    processing: number;
    completed: number;
    failed: number;
  }> {
    let cursor = '0';
    let totalKeys = 0;
    let processing = 0;
    let completed = 0;
    let failed = 0;

    do {
      const [newCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${this.prefix}*`,
        'COUNT',
        100
      );
      
      cursor = newCursor;
      totalKeys += keys.length;

      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          try {
            const record = JSON.parse(data);
            switch (record.status) {
              case 'processing':
                processing++;
                break;
              case 'completed':
                completed++;
                break;
              case 'failed':
                failed++;
                break;
            }
          } catch (error) {
            // Ignore parse errors
          }
        }
      }
    } while (cursor !== '0');

    return {
      totalKeys,
      processing,
      completed,
      failed
    };
  }
}