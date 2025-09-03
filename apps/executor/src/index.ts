import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Get the directory of the current module
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from the executor directory
dotenv.config({ path: join(__dirname, '../.env') });
import { createLogger } from '@happetrade/shared-utils';
import { OrderExecutorWorker } from './worker';
import { setupGracefulShutdown } from './utils/shutdown';
import { startHealthServer } from './utils/health';
import { MetricsCollector } from './utils/metrics';

const logger = createLogger('executor');

async function main() {
  try {
    logger.info('Starting Order Executor Service...');
    logger.debug({ DATABASE_URL: process.env.DATABASE_URL }, 'Database configuration');

    // Initialize metrics collector
    const metrics = new MetricsCollector();
    await metrics.start();

    // Start health check server
    const healthServer = await startHealthServer();

    // Initialize and start the worker
    const worker = new OrderExecutorWorker({
      concurrency: parseInt(process.env.WORKER_CONCURRENCY || '5'),
      maxRetries: parseInt(process.env.MAX_RETRIES || '3'),
      jobTimeout: parseInt(process.env.JOB_TIMEOUT_MS || '60000'),
      metrics
    });

    await worker.start();

    // Setup graceful shutdown
    setupGracefulShutdown(async () => {
      logger.info('Shutting down Order Executor Service...');
      await worker.stop();
      await healthServer.close();
      await metrics.stop();
      process.exit(0);
    });

    logger.info('Order Executor Service started successfully');
  } catch (error) {
    logger.error({ message: 'Failed to start Order Executor Service', error: (error as Error).message });
    process.exit(1);
  }
}

main().catch(console.error);