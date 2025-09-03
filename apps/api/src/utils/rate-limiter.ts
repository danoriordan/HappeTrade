import { FastifyRequest } from 'fastify';
import Redis from 'ioredis';

export interface RateLimitOptions {
  points: number; // Number of points
  duration: number; // Duration in seconds
  keyPrefix?: string; // Redis key prefix
  skipSuccessfulRequests?: boolean; // Don't count successful requests
  skipFailedRequests?: boolean; // Don't count failed requests
}

export class RateLimiter {
  constructor(
    private redis: Redis,
    protected options: RateLimitOptions
  ) {}

  async consume(key: string, points: number = 1): Promise<{
    allowed: boolean;
    remaining: number;
    resetAt: Date;
  }> {
    const redisKey = `${this.options.keyPrefix || 'rate_limit'}:${key}`;
    const now = Date.now();
    const window = this.options.duration * 1000; // Convert to milliseconds
    const clearBefore = now - window;

    const pipeline = this.redis.pipeline();
    
    // Remove old entries
    pipeline.zremrangebyscore(redisKey, '-inf', clearBefore);
    
    // Count current entries
    pipeline.zcard(redisKey);
    
    // Get oldest entry
    pipeline.zrange(redisKey, 0, 0, 'WITHSCORES');
    
    const results = await pipeline.exec();
    
    if (!results) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(now + window),
      };
    }

    const currentCount = results[1]?.[1] as number || 0;
    const oldest = results[2]?.[1] as string[] || [];
    
    const remaining = this.options.points - currentCount;
    const resetAt = oldest.length > 0 && oldest[1]
      ? new Date(parseInt(oldest[1]) + window)
      : new Date(now + window);

    if (currentCount < this.options.points) {
      // Add new entry
      await this.redis.zadd(redisKey, now, `${now}-${Math.random()}`);
      await this.redis.expire(redisKey, this.options.duration);
      
      return {
        allowed: true,
        remaining: remaining - points,
        resetAt,
      };
    }

    return {
      allowed: false,
      remaining: 0,
      resetAt,
    };
  }

  async reset(key: string): Promise<void> {
    const redisKey = `${this.options.keyPrefix || 'rate_limit'}:${key}`;
    await this.redis.del(redisKey);
  }
}

// Per-user rate limiter
export class UserRateLimiter extends RateLimiter {
  getUserKey(request: FastifyRequest): string {
    const user = (request as any).user;
    return user ? `user:${user.id}` : `ip:${request.ip}`;
  }

  async consumeUser(request: FastifyRequest, points: number = 1) {
    const key = this.getUserKey(request);
    return this.consume(key, points);
  }
}

// Per-API key rate limiter
export class ApiKeyRateLimiter extends RateLimiter {
  getApiKeyKey(request: FastifyRequest): string | null {
    const apiKey = (request as any).apiKey;
    return apiKey ? `api_key:${apiKey.id}` : null;
  }

  async consumeApiKey(request: FastifyRequest, points: number = 1) {
    const key = this.getApiKeyKey(request);
    if (!key) {
      return {
        allowed: true,
        remaining: this.options.points,
        resetAt: new Date(),
      };
    }
    return this.consume(key, points);
  }
}

// Tiered rate limiting based on user role
export class TieredRateLimiter {
  private limiters: Map<string, RateLimiter>;

  constructor(redis: Redis, tiers: Record<string, RateLimitOptions>) {
    this.limiters = new Map();
    
    for (const [tier, options] of Object.entries(tiers)) {
      this.limiters.set(tier, new RateLimiter(redis, options));
    }
  }

  async consume(request: FastifyRequest, points: number = 1) {
    const user = (request as any).user;
    const tier = user?.role || 'anonymous';
    const limiter = this.limiters.get(tier) || this.limiters.get('anonymous');
    
    if (!limiter) {
      return {
        allowed: true,
        remaining: Infinity,
        resetAt: new Date(),
      };
    }

    const key = user ? `user:${user.id}` : `ip:${request.ip}`;
    return limiter.consume(key, points);
  }
}

// Distributed rate limiter with Redis Lua script
export class DistributedRateLimiter {
  private script: string;

  constructor(private redis: Redis) {
    // Lua script for atomic rate limiting
    this.script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local window = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      
      local current = redis.call('GET', key)
      if current == false then
        current = 0
      else
        current = tonumber(current)
      end
      
      if current < limit then
        redis.call('INCR', key)
        redis.call('EXPIRE', key, window)
        return {1, limit - current - 1}
      else
        local ttl = redis.call('TTL', key)
        return {0, 0, ttl}
      end
    `;
  }

  async consume(key: string, limit: number, window: number): Promise<{
    allowed: boolean;
    remaining: number;
    resetIn: number;
  }> {
    const result = await this.redis.eval(
      this.script,
      1,
      key,
      limit,
      window,
      Date.now()
    ) as [number, number, number?];

    return {
      allowed: result[0] === 1,
      remaining: result[1],
      resetIn: result[2] || window,
    };
  }
}