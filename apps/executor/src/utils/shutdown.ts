import { createLogger } from '@happetrade/shared-utils';

const logger = createLogger('Shutdown');

/**
 * Setup graceful shutdown handlers
 */
export function setupGracefulShutdown(cleanup: () => Promise<void>): void {
  let shutdownInProgress = false;

  const handleShutdown = async (signal: string) => {
    if (shutdownInProgress) {
      logger.info('Shutdown already in progress');
      return;
    }

    shutdownInProgress = true;
    logger.info({
      message: 'Received shutdown signal',
      signal
    });

    try {
      // Give some time for cleanup
      const timeout = setTimeout(() => {
        logger.error('Cleanup timeout - forcing exit');
        process.exit(1);
      }, 30000); // 30 seconds timeout

      await cleanup();
      
      clearTimeout(timeout);
      logger.info('Cleanup completed successfully');
      process.exit(0);
    } catch (error) {
      logger.error({
        message: 'Error during cleanup',
        error: (error as Error).message,
        stack: (error as Error).stack
      });
      process.exit(1);
    }
  };

  // Handle different signals
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGHUP', () => handleShutdown('SIGHUP'));

  // Handle uncaught errors
  process.on('uncaughtException', (error) => {
    logger.error({
      message: 'Uncaught exception',
      error: error.message,
      stack: error.stack
    });
    handleShutdown('uncaughtException');
  });

  process.on('unhandledRejection', (reason, promise) => {
    logger.error({
      message: 'Unhandled rejection',
      reason,
      promise
    });
    handleShutdown('unhandledRejection');
  });

  logger.info('Graceful shutdown handlers registered');
}