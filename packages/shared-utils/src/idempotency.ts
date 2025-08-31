import crypto from 'crypto';

/**
 * Generate a deterministic idempotency key for a request
 */
export const generateIdempotencyKey = (
  userId: string,
  operation: string,
  params: Record<string, any>,
  nonce?: string
): string => {
  const data = {
    userId,
    operation,
    params,
    nonce: nonce || Date.now().toString()
  };

  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(data))
    .digest('hex');

  return `idem_${hash.substring(0, 32)}`;
};

/**
 * Generate a client order ID for exchange orders
 */
export const generateClientOrderId = (
  userId: string,
  symbol: string,
  side: string,
  nonce?: string
): string => {
  const timestamp = Date.now();
  const random = nonce || crypto.randomBytes(4).toString('hex');
  const userPrefix = userId.substring(0, 8);
  
  return `${userPrefix}_${symbol}_${side}_${timestamp}_${random}`;
};

/**
 * Parse a client order ID to extract components
 */
export const parseClientOrderId = (clientOrderId: string) => {
  const parts = clientOrderId.split('_');
  
  if (parts.length !== 5 || !parts[0] || !parts[1] || !parts[2] || !parts[3] || !parts[4]) {
    throw new Error(`Invalid client order ID format: ${clientOrderId}`);
  }

  return {
    userPrefix: parts[0],
    symbol: parts[1],
    side: parts[2],
    timestamp: parseInt(parts[3], 10),
    nonce: parts[4]
  };
};

/**
 * Idempotency cache interface
 */
export interface IdempotencyCache {
  get(key: string): Promise<any | null>;
  set(key: string, value: any, ttlSeconds?: number): Promise<void>;
  exists(key: string): Promise<boolean>;
}

/**
 * In-memory idempotency cache for development
 */
export class MemoryIdempotencyCache implements IdempotencyCache {
  private cache = new Map<string, { value: any; expiresAt?: number }>();

  async get(key: string): Promise<any | null> {
    const entry = this.cache.get(key);
    
    if (!entry) {
      return null;
    }

    if (entry.expiresAt && entry.expiresAt < Date.now()) {
      this.cache.delete(key);
      return null;
    }

    return entry.value;
  }

  async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds
      ? Date.now() + ttlSeconds * 1000
      : undefined;

    this.cache.set(key, { value, expiresAt });
  }

  async exists(key: string): Promise<boolean> {
    const value = await this.get(key);
    return value !== null;
  }

  // Cleanup expired entries periodically
  cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt && entry.expiresAt < now) {
        this.cache.delete(key);
      }
    }
  }
}

/**
 * Idempotency middleware helper
 */
export const withIdempotency = async <T>(
  cache: IdempotencyCache,
  key: string,
  ttlSeconds: number,
  operation: () => Promise<T>
): Promise<T> => {
  // Check if we have a cached result
  const cached = await cache.get(key);
  if (cached !== null) {
    return cached;
  }

  // Execute the operation
  const result = await operation();

  // Cache the result
  await cache.set(key, result, ttlSeconds);

  return result;
};