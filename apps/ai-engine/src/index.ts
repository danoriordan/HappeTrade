import Fastify from 'fastify';
import { registerAIRoutes } from './api/routes';
import { initializeModels } from './training/initializer';
import { startModelRetraining } from './training/scheduler';

const fastify = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
        ignore: 'pid,hostname'
      }
    }
  }
});

async function start() {
  try {
    // Initialize ML models
    fastify.log.info('Initializing AI models...');
    await initializeModels();
    
    // Register routes
    await registerAIRoutes(fastify);
    
    // Start model retraining scheduler
    startModelRetraining();
    
    // Start server
    const port = Number(process.env.AI_ENGINE_PORT) || 3004;
    const host = process.env.AI_ENGINE_HOST || '0.0.0.0';
    
    await fastify.listen({ port, host });
    
    fastify.log.info(`AI Engine running on ${host}:${port}`);
    
    // Graceful shutdown
    process.on('SIGTERM', async () => {
      fastify.log.info('Shutting down AI Engine...');
      await fastify.close();
      process.exit(0);
    });
    
  } catch (error) {
    fastify.log.error(error, 'Failed to start AI Engine');
    process.exit(1);
  }
}

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

start();