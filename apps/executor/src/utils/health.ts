import http from 'http';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import { createLogger } from '@happetrade/shared-utils';

const logger = createLogger('HealthCheck');

export interface HealthStatus {
  status: 'healthy' | 'unhealthy';
  timestamp: Date;
  checks: {
    database: boolean;
    redis: boolean;
    queue: boolean;
  };
  details?: any;
}

class HealthChecker {
  private prisma: PrismaClient;
  private redis: Redis;

  constructor() {
    this.prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DATABASE_URL
        }
      }
    });
    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000
    });
  }

  /**
   * Check overall health
   */
  async checkHealth(): Promise<HealthStatus> {
    const checks = {
      database: false,
      redis: false,
      queue: false
    };

    const details: any = {};

    // Check database
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = true;
    } catch (error) {
      details.database = (error as Error).message;
      logger.error({ message: 'Database health check failed', error: (error as Error).message });
    }

    // Check Redis
    try {
      const pong = await this.redis.ping();
      checks.redis = pong === 'PONG';
    } catch (error) {
      details.redis = (error as Error).message;
      logger.error({ message: 'Redis health check failed', error: (error as Error).message });
    }

    // Check queue (basic check - can be enhanced)
    try {
      const queueKey = 'bull:order-execution:meta';
      await this.redis.get(queueKey);
      checks.queue = true;
    } catch (error) {
      details.queue = (error as Error).message;
      logger.error({ message: 'Queue health check failed', error: (error as Error).message });
    }

    const allHealthy = Object.values(checks).every(c => c === true);

    return {
      status: allHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date(),
      checks,
      details: Object.keys(details).length > 0 ? details : undefined
    };
  }

  async cleanup(): Promise<void> {
    await this.prisma.$disconnect();
    await this.redis.quit();
  }
}

/**
 * Start health check server
 */
export async function startHealthServer(): Promise<http.Server> {
  const port = parseInt(process.env.HEALTH_CHECK_PORT || '3001');
  const healthChecker = new HealthChecker();

  const server = http.createServer(async (req, res) => {
    if (req.url === '/health') {
      try {
        const health = await healthChecker.checkHealth();
        const statusCode = health.status === 'healthy' ? 200 : 503;
        
        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(health));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'unhealthy',
          error: (error as Error).message
        }));
      }
    } else if (req.url === '/ready') {
      // Simple readiness check
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ready');
    } else if (req.url === '/live') {
      // Simple liveness check
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('alive');
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(port, () => {
      logger.info({
        message: 'Health check server started',
        port
      });
      resolve();
    });
  });

  // Cleanup on server close
  server.on('close', () => {
    healthChecker.cleanup().catch(console.error);
  });

  return server;
}