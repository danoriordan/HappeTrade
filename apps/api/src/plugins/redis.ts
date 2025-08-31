import { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import Redis from 'ioredis';
import { getEnv } from '../config/env.js';
import { logger } from '@happetrade/shared-utils';

declare module 'fastify' {
  interface FastifyInstance {
    redis: Redis;
  }
}

const redisPlugin: FastifyPluginAsync = async (fastify) => {
  const env = getEnv();
  
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      const delay = Math.min(times * 50, 2000);
      return delay;
    },
    reconnectOnError(err) {
      const targetError = 'READONLY';
      if (err.message.includes(targetError)) {
        // Only reconnect when the error contains "READONLY"
        return true;
      }
      return false;
    },
  });

  redis.on('connect', () => {
    logger.info('Redis connected');
  });

  redis.on('error', (error) => {
    logger.error('Redis error:', error);
  });

  redis.on('close', () => {
    logger.info('Redis connection closed');
  });

  fastify.decorate('redis', redis);
  
  fastify.addHook('onClose', async (server) => {
    await server.redis.quit();
  });
};

export default fp(redisPlugin, {
  name: 'redis',
});

export { redisPlugin };