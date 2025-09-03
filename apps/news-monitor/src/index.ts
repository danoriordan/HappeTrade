import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';
import * as cron from 'node-cron';
import { logger } from '@happetrade/shared-utils';
import { NewsService } from './services/news-service';
import { registerNewsRoutes } from './routes/news-routes';
import { enrichTradeCards } from './correlators/trade-card-enricher';
import { TelegramIntegration } from './services/telegram-integration';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Initialize services
const newsService = new NewsService(prisma, redis);

// Initialize Telegram integration
const telegramIntegration = new TelegramIntegration(prisma, {
  botApiUrl: process.env.TELEGRAM_BOT_API_URL || 'http://localhost:3002',
  enabled: process.env.ENABLE_TELEGRAM_ALERTS === 'true'
});

// Create Fastify instance
const fastify = Fastify({
  logger: false // We use our own logger
});

// Register routes
async function setupRoutes() {
  await registerNewsRoutes(fastify, newsService);
}

// Setup cron jobs
function setupCronJobs() {
  // Fetch news every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    logger.info('Running scheduled news fetch');
    try {
      await newsService.fetchAndProcessNews();
    } catch (error) {
      logger.error('Error in scheduled news fetch:', error);
    }
  });

  // Clean up old news daily at 3 AM
  cron.schedule('0 3 * * *', async () => {
    logger.info('Running news cleanup');
    try {
      const deleted = await prisma.newsItem.deleteMany({
        where: {
          publishedAt: {
            lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
          }
        }
      });
      logger.info(`Cleaned up ${deleted.count} old news items`);
    } catch (error) {
      logger.error('Error in news cleanup:', error);
    }
  });

  // Process news alerts every 5 minutes
  cron.schedule('*/5 * * * *', async () => {
    logger.info('Processing pending news alerts');
    try {
      await telegramIntegration.processPendingAlerts();
      await telegramIntegration.checkHighImpactNews();
    } catch (error) {
      logger.error('Error processing news alerts:', error);
    }
  });

  logger.info('Cron jobs scheduled');
}

// Start the service
async function start() {
  try {
    // Setup routes
    await setupRoutes();

    // Start server
    const port = process.env.NEWS_MONITOR_PORT || 3003;
    await fastify.listen({ port: Number(port), host: '0.0.0.0' });
    
    logger.info(`News monitor service started on port ${port}`);

    // Setup cron jobs
    setupCronJobs();

    // Do initial news fetch
    logger.info('Performing initial news fetch...');
    await newsService.fetchAndProcessNews();

  } catch (error) {
    logger.error('Failed to start news monitor service:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  
  await fastify.close();
  await prisma.$disconnect();
  redis.disconnect();
  
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully');
  
  await fastify.close();
  await prisma.$disconnect();
  redis.disconnect();
  
  process.exit(0);
});

// Export for testing
export { newsService, fastify };

// Start if running directly
if (require.main === module) {
  start();
}