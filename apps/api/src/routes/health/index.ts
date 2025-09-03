import { FastifyPluginAsync } from 'fastify';

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', {
    schema: {
      tags: ['health'],
      summary: 'Health check',
      description: 'Check if the API is running',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
            timestamp: { type: 'string' },
            uptime: { type: 'number' },
          },
        },
      },
    },
  }, async () => {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  });

  fastify.get('/ready', {
    schema: {
      tags: ['health'],
      summary: 'Readiness check',
      description: 'Check if the API is ready to accept requests',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
            services: {
              type: 'object',
              properties: {
                database: { type: 'boolean' },
                redis: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  }, async (_request, reply) => {
    let databaseHealthy = false;
    let redisHealthy = false;

    try {
      await fastify.prisma.$queryRaw`SELECT 1`;
      databaseHealthy = true;
    } catch (error) {
      fastify.log.error({ error }, 'Database health check failed');
    }

    try {
      await fastify.redis.ping();
      redisHealthy = true;
    } catch (error) {
      fastify.log.error({ error }, 'Redis health check failed');
    }

    const isReady = databaseHealthy && redisHealthy;

    return reply
      .status(isReady ? 200 : 503)
      .send({
        status: isReady ? 'ready' : 'not ready',
        services: {
          database: databaseHealthy,
          redis: redisHealthy,
        },
      });
  });

  fastify.get('/live', {
    schema: {
      tags: ['health'],
      summary: 'Liveness check',
      description: 'Check if the API process is alive',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
          },
        },
      },
    },
  }, async () => {
    return { status: 'alive' };
  });
};