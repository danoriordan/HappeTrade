import { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import { ExecutionQueue } from '../queues/execution-queue.js';
import { getEnv } from '../config/env.js';
import { logger } from '@happetrade/shared-utils';

declare module 'fastify' {
  interface FastifyInstance {
    executionQueue: ExecutionQueue;
  }
}

const bullmqPlugin: FastifyPluginAsync = async (fastify) => {
  const env = getEnv();
  
  // Initialize the execution queue
  const executionQueue = new ExecutionQueue(env.REDIS_URL);
  
  // Decorate Fastify instance with the queue
  fastify.decorate('executionQueue', executionQueue);
  
  // Add health check for the queue
  fastify.addHook('onReady', async () => {
    try {
      const metrics = await executionQueue.getMetrics();
      logger.info({ metrics }, 'Execution queue initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize execution queue');
      throw error;
    }
  });
  
  // Cleanup on server close
  fastify.addHook('onClose', async (instance) => {
    logger.info('Closing execution queue...');
    await instance.executionQueue.close();
    logger.info('Execution queue closed');
  });
};

export default fp(bullmqPlugin, {
  name: 'bullmq',
  dependencies: ['redis'], // Ensure Redis is initialized first
});

export { bullmqPlugin };