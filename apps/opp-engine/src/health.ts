import { createServer, IncomingMessage, ServerResponse } from 'http';
import { logger } from '@happetrade/shared-utils';

interface HealthStatus {
  status: 'healthy' | 'unhealthy';
  timestamp: string;
  uptime: number;
  checks: {
    redis: boolean;
    database: boolean;
    queue: boolean;
  };
}

export class HealthServer {
  private server: ReturnType<typeof createServer>;
  private healthChecks: {
    redis: () => Promise<boolean>;
    database: () => Promise<boolean>;
    queue: () => Promise<boolean>;
  };

  constructor(
    port: number = 3003,
    healthChecks: {
      redis: () => Promise<boolean>;
      database: () => Promise<boolean>;
      queue: () => Promise<boolean>;
    }
  ) {
    this.healthChecks = healthChecks;
    
    this.server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      if (req.url === '/health' && req.method === 'GET') {
        await this.handleHealth(res);
      } else if (req.url === '/ready' && req.method === 'GET') {
        await this.handleReady(res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    this.server.listen(port, () => {
      logger.info({ port }, 'Health server started');
    });
  }

  private async handleHealth(res: ServerResponse): Promise<void> {
    try {
      const [redis, database, queue] = await Promise.all([
        this.healthChecks.redis().catch(() => false),
        this.healthChecks.database().catch(() => false),
        this.healthChecks.queue().catch(() => false),
      ]);

      const allHealthy = redis && database && queue;
      
      const status: HealthStatus = {
        status: allHealthy ? 'healthy' : 'unhealthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        checks: {
          redis,
          database,
          queue,
        },
      };

      res.writeHead(allHealthy ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status));
    } catch (error) {
      logger.error({ error }, 'Health check failed');
      res.writeHead(503);
      res.end('Service Unavailable');
    }
  }

  private async handleReady(res: ServerResponse): Promise<void> {
    // Simple readiness check
    res.writeHead(200);
    res.end('Ready');
  }

  stop(): void {
    this.server.close();
  }
}