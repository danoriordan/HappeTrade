import { logger } from '@happetrade/shared-utils';
import { OpportunityWorker } from './worker';
import { OpportunityMetrics } from './monitoring/metrics';
import { config } from './config';

async function main() {
  logger.info({ config: { 
    engine: config.engine,
    strategy: config.strategy,
    monitoring: config.monitoring 
  }}, 'Starting Opportunity Engine');

  // Create and start worker
  const worker = new OpportunityWorker();

  try {
    await worker.start();

    // Start metrics collection
    setInterval(() => {
      OpportunityMetrics.recordMemoryUsage();
      OpportunityMetrics.recordCPUUsage();
    }, 60000); // Every minute

    logger.info('Opportunity Engine is running');
  } catch (error) {
    logger.fatal({ error }, 'Failed to start Opportunity Engine');
    process.exit(1);
  }
}

// Start the engine
main().catch((error) => {
  logger.fatal({ error }, 'Unhandled error in main');
  process.exit(1);
});