import Fastify from 'fastify';
import cors from '@fastify/cors';
import { registerBacktestRoutes } from './api/backtest-routes';
import { logger } from '@happetrade/shared-utils';

async function start() {
  const fastify = Fastify({
    logger: false // We use our own logger
  });
  
  // Register plugins
  await fastify.register(cors, {
    origin: true,
    credentials: true
  });
  
  // Register routes
  await registerBacktestRoutes(fastify);
  
  // Health check
  fastify.get('/health', async () => {
    return { status: 'ok', service: 'backtesting-engine' };
  });
  
  // Start server
  const port = parseInt(process.env.PORT || '3003');
  const host = process.env.HOST || '0.0.0.0';
  
  try {
    await fastify.listen({ port, host });
    logger.info(`Backtesting engine server running on ${host}:${port}`);
  } catch (err) {
    logger.error('Failed to start server', err);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

// Start the server
start().catch((err) => {
  logger.error('Failed to start backtesting engine', err);
  process.exit(1);
});