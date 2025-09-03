import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { getEnv } from './config/env.js';
import { errorHandler } from './plugins/error-handler.js';
import { requestLogger } from './plugins/request-logger.js';
import { authentication } from './plugins/authentication.js';
import { prismaPlugin } from './plugins/prisma.js';
import { redisPlugin } from './plugins/redis.js';
import { bullmqPlugin } from './plugins/bullmq.js';

// Import routes
import { healthRoutes } from './routes/health/index.js';
import { authRoutes } from './routes/auth/index.js';
import { userRoutes } from './routes/users/index.js';
import { policyRoutes } from './routes/policies/index.js';
import { tradeCardRoutes } from './routes/trade-cards/index.js';
import { orderRoutes } from './routes/orders/index.js';
import { jobRoutes } from './routes/jobs/index.js';
import { auditRoutes } from './routes/audit/index.js';
import { webhookRoutes } from './routes/webhooks/index.js';
import { wsRoutes } from './routes/websocket/index.js';
import { metricsRoutes } from './routes/metrics/index.js';
import { alertRoutes } from './routes/alerts/index.js';
import { graduationRoutes } from './routes/graduation/index.js';
import { opportunityRoutes } from './routes/opportunities/index.js';

export async function buildServer(): Promise<FastifyInstance> {
  const env = getEnv();
  
  const server = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      ...(env.NODE_ENV === 'development' && {
        transport: {
          target: 'pino-pretty',
          options: {
            translateTime: 'HH:MM:ss Z',
            ignore: 'pid,hostname',
          },
        },
      }),
    },
    requestIdHeader: 'x-request-id',
    requestIdLogLabel: 'requestId',
    disableRequestLogging: true,
    trustProxy: true,
  });

  // Register core plugins
  await server.register(cors, {
    origin: (origin, cb) => {
      const allowedOrigins = env.CORS_ORIGIN;
      // Allow requests with no origin (like mobile apps or curl)
      if (!origin) return cb(null, true);
      
      if (allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error('Not allowed by CORS'));
      }
    },
    credentials: env.CORS_CREDENTIALS,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
  });

  await server.register(helmet, {
    contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: false,
  });

  await server.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_TIMEWINDOW,
    cache: 10000,
    allowList: ['127.0.0.1'],
    // Don't use Redis for rate limiting in development
    // redis: env.REDIS_URL ? env.REDIS_URL : undefined,
  });

  await server.register(sensible);

  await server.register(jwt, {
    secret: env.JWT_SECRET,
    sign: {
      expiresIn: env.JWT_EXPIRES_IN,
    },
  });

  await server.register(websocket);

  // Register OpenAPI documentation
  await server.register(swagger, {
    openapi: {
      openapi: '3.0.0',
      info: {
        title: 'HappeTrade API',
        description: 'API for HappeTrade - Human-approved trade workflow on Blofin',
        version: '0.1.0',
      },
      servers: [
        {
          url: `http://${env.HOST}:${env.PORT}`,
          description: 'Development server',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
          apiKey: {
            type: 'apiKey',
            in: 'header',
            name: 'X-API-Key',
          },
        },
      },
      tags: [
        { name: 'health', description: 'Health check endpoints' },
        { name: 'auth', description: 'Authentication endpoints' },
        { name: 'users', description: 'User management' },
        { name: 'policies', description: 'Risk policy management' },
        { name: 'trade-cards', description: 'Trade card operations' },
        { name: 'opportunities', description: 'Trading opportunity generation' },
        { name: 'orders', description: 'Order management' },
        { name: 'graduation', description: 'Demo to production graduation' },
        { name: 'audit', description: 'Audit log queries' },
        { name: 'metrics', description: 'Dashboard metrics and analytics' },
        { name: 'alerts', description: 'System alerts and notifications' },
        { name: 'webhooks', description: 'Webhook handlers' },
        { name: 'websocket', description: 'WebSocket connections' },
      ],
    },
  });

  await server.register(swaggerUi, {
    routePrefix: '/documentation',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
    staticCSP: true,
    transformStaticCSP: (header) => header,
  });

  // Register custom plugins
  await server.register(errorHandler);
  await server.register(requestLogger);
  await server.register(prismaPlugin);
  await server.register(redisPlugin);
  await server.register(bullmqPlugin);
  await server.register(authentication);

  // Register routes with prefix
  await server.register(healthRoutes, { prefix: '/health' });
  await server.register(authRoutes, { prefix: `${env.API_PREFIX}/auth` });
  await server.register(userRoutes, { prefix: `${env.API_PREFIX}/users` });
  await server.register(policyRoutes, { prefix: `${env.API_PREFIX}/policies` });
  await server.register(tradeCardRoutes, { prefix: `${env.API_PREFIX}/trade-cards` });
  await server.register(opportunityRoutes, { prefix: `${env.API_PREFIX}/opportunities` });
  await server.register(orderRoutes, { prefix: `${env.API_PREFIX}/orders` });
  await server.register(graduationRoutes, { prefix: `${env.API_PREFIX}/graduation` });
  await server.register(jobRoutes, { prefix: `${env.API_PREFIX}/jobs` });
  await server.register(auditRoutes, { prefix: `${env.API_PREFIX}/audit` });
  await server.register(metricsRoutes, { prefix: `${env.API_PREFIX}/metrics` });
  await server.register(alertRoutes, { prefix: `${env.API_PREFIX}/alerts` });
  await server.register(webhookRoutes, { prefix: '/webhook' });
  await server.register(wsRoutes, { prefix: '/ws' });

  // Add hooks
  server.addHook('onClose', async (instance) => {
    await instance.prisma.$disconnect();
    await instance.redis.quit();
  });

  return server;
}