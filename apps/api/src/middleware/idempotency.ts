import { FastifyRequest, FastifyReply } from 'fastify';
import { ApiError } from '../plugins/error-handler.js';
import crypto from 'crypto';

interface IdempotencyOptions {
  ttl?: number; // Time to live in seconds
  methods?: string[]; // HTTP methods to apply idempotency to
}

const DEFAULT_TTL = 86400; // 24 hours
const DEFAULT_METHODS = ['POST', 'PUT', 'PATCH'];

export async function idempotencyMiddleware(
  request: FastifyRequest,
  reply: FastifyReply,
  options: IdempotencyOptions = {}
) {
  const { ttl = DEFAULT_TTL, methods = DEFAULT_METHODS } = options;
  
  // Only apply to specified methods
  if (!methods.includes(request.method)) {
    return;
  }
  
  const idempotencyKey = request.headers['idempotency-key'] as string;
  
  if (!idempotencyKey) {
    return; // Idempotency is optional
  }
  
  // Validate idempotency key format
  if (!/^[a-zA-Z0-9_-]{16,64}$/.test(idempotencyKey)) {
    throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', 'Invalid idempotency key format');
  }
  
  const fastify = request.server;
  const userId = (request as any).user?.id || 'anonymous';
  const redisKey = `idempotency:${userId}:${idempotencyKey}`;
  
  // Check if we have a cached response
  const cached = await fastify.redis.get(redisKey);
  
  if (cached) {
    const response = JSON.parse(cached);
    
    // Check if the request body matches
    const currentBodyHash = hashRequestBody(request.body);
    if (response.bodyHash !== currentBodyHash) {
      throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'Different request body for same idempotency key');
    }
    
    // Return cached response
    reply.status(response.statusCode);
    reply.headers(response.headers);
    return reply.send(response.body);
  }
  
  // Store the request body hash for later comparison
  const bodyHash = hashRequestBody(request.body);
  
  // Store original send method
  const originalSend = reply.send.bind(reply);
  
  // Override send to cache the response
  reply.send = function(payload: any) {
    // Only cache successful responses
    if (reply.statusCode >= 200 && reply.statusCode < 300) {
      const response = {
        statusCode: reply.statusCode,
        headers: reply.getHeaders(),
        body: payload,
        bodyHash,
        timestamp: new Date().toISOString(),
      };
      
      // Cache asynchronously (don't block response)
      fastify.redis.setex(redisKey, ttl, JSON.stringify(response)).catch((error) => {
        fastify.log.error({ error }, 'Failed to cache idempotent response');
      });
    }
    
    return originalSend(payload);
  };
}

function hashRequestBody(body: any): string {
  const jsonString = JSON.stringify(body || {});
  return crypto.createHash('sha256').update(jsonString).digest('hex');
}

// Factory function to create idempotency middleware with options
export function createIdempotencyMiddleware(options: IdempotencyOptions = {}) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    return idempotencyMiddleware(request, reply, options);
  };
}