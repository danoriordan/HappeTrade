import 'dotenv/config';
import { buildServer } from './server.js';
import { logger } from '@happetrade/shared-utils';
import { validateEnv } from './config/env.js';

const start = async () => {
  try {
    // Validate environment variables
    const env = validateEnv();
    
    // Build and start server
    const server = await buildServer();
    
    await server.listen({
      port: env.PORT,
      host: env.HOST,
    });

    logger.info(`Server running at http://${env.HOST}:${env.PORT}`);
    logger.info(`API Documentation available at http://${env.HOST}:${env.PORT}/documentation`);
    
    // Graceful shutdown
    const gracefulShutdown = async (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      
      try {
        await server.close();
        logger.info('Server closed successfully');
        process.exit(0);
      } catch (error) {
        logger.error('Error during graceful shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

start();