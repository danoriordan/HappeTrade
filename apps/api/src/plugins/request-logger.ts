import { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import { logger } from '@happetrade/shared-utils';

const requestLogger: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('onRequest', async (request, reply) => {
    // Skip logging for health checks
    if (request.url.startsWith('/health')) {
      return;
    }
    
    request.log.info({
      requestId: request.id,
      method: request.method,
      url: request.url,
      userAgent: request.headers['user-agent'],
      ip: request.ip,
    }, 'Incoming request');
  });

  fastify.addHook('onResponse', async (request, reply) => {
    // Skip logging for health checks
    if (request.url.startsWith('/health')) {
      return;
    }
    
    const responseTime = reply.getResponseTime();
    
    request.log.info({
      requestId: request.id,
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      responseTime: `${responseTime.toFixed(2)}ms`,
    }, 'Request completed');
  });
};

export default fp(requestLogger, {
  name: 'request-logger',
});

export { requestLogger };