import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import { MarketDataIngester } from './ingestors/market-data-ingester';
import { DataNormalizer } from './processors/data-normalizer';
import { QualityValidator } from './processors/quality-validator';
import { CacheManager } from './storage/cache-manager';
import { TimeSeriesManager } from './storage/timeseries-manager';
import { StreamPublisher } from './distributors/stream-publisher';
import { DataAPIServer } from './api/server';
import { EnrichedMarketData } from './types';

class DataPipeline {
  private logger = pino({ 
    name: 'DataPipeline',
    level: process.env.LOG_LEVEL || 'info'
  });

  private prisma: PrismaClient;
  private ingester?: MarketDataIngester;
  private normalizer: DataNormalizer;
  private validator: QualityValidator;
  private cacheManager: CacheManager;
  private timeseriesManager: TimeSeriesManager;
  private streamPublisher: StreamPublisher;
  private apiServer?: DataAPIServer;
  
  private isRunning = false;
  private shutdownHandlers: (() => Promise<void>)[] = [];

  constructor() {
    this.prisma = new PrismaClient();
    this.normalizer = new DataNormalizer();
    this.validator = new QualityValidator();
    this.cacheManager = new CacheManager(process.env.REDIS_URL);
    this.timeseriesManager = new TimeSeriesManager(this.prisma);
    this.streamPublisher = new StreamPublisher();

    this.setupShutdownHandlers();
  }

  async start(): Promise<void> {
    try {
      this.logger.info('Starting data pipeline...');

      // Initialize storage
      await this.initializeStorage();

      // Start market data ingestion
      await this.startIngestion();

      // Start stream publisher
      this.startStreamPublisher();

      // Start API server
      await this.startAPIServer();

      this.isRunning = true;
      this.logger.info('Data pipeline started successfully');
    } catch (error) {
      this.logger.error({ error }, 'Failed to start data pipeline');
      throw error;
    }
  }

  private async initializeStorage(): Promise<void> {
    // Test database connection
    await this.prisma.$connect();
    this.logger.info('Connected to database');

    // Test Redis connection
    const cacheStats = await this.cacheManager.getStats();
    this.logger.info({ cacheStats }, 'Connected to Redis');
  }

  private async startIngestion(): Promise<void> {
    const symbols = (process.env.SYMBOLS || 'BTCUSDT,ETHUSDT').split(',');
    const intervals = (process.env.INTERVALS || '1m,5m,1h').split(',');

    this.ingester = new MarketDataIngester({
      source: 'blofin',
      symbols,
      intervals
    });

    // Set up data processing pipeline
    this.ingester.on('data', async (rawData) => {
      try {
        // Normalize data
        const normalized = this.normalizer.normalize(rawData, 'blofin');

        // Validate quality
        const validationResult = this.validator.validate(normalized);
        
        if (!validationResult.valid) {
          this.logger.warn({ 
            symbol: normalized.symbol, 
            errors: validationResult.errors 
          }, 'Invalid data received');
          return;
        }

        // Detect outliers
        const isOutlier = this.validator.detectOutliers(normalized);
        
        // Enrich data
        const enriched: EnrichedMarketData = this.normalizer.enrichData(normalized);
        enriched.metadata.anomaly_detected = isOutlier;

        // Store in database (async)
        this.timeseriesManager.insert(normalized).catch(error => {
          this.logger.error({ error }, 'Failed to store data');
        });

        // Update cache
        await Promise.all([
          this.cacheManager.setLatest(normalized.symbol, normalized),
          this.cacheManager.addToTimeSeries(
            normalized.symbol, 
            '1m', 
            normalized
          )
        ]);

        // Publish to stream
        this.streamPublisher.publish(enriched);

        // Log metrics periodically
        if (Math.random() < 0.001) { // Log ~0.1% of data points
          this.logger.info({
            symbol: normalized.symbol,
            price: normalized.close.toString(),
            volume: normalized.volume.toString(),
            quality: enriched.metadata.quality_score,
            latency: enriched.metadata.latency
          }, 'Data processed');
        }
      } catch (error) {
        this.logger.error({ error, rawData }, 'Error processing market data');
      }
    });

    this.ingester.on('error', (error) => {
      this.logger.error({ error }, 'Ingester error');
    });

    this.ingester.on('connected', () => {
      this.logger.info('Market data ingester connected');
    });

    this.ingester.on('disconnected', () => {
      this.logger.warn('Market data ingester disconnected');
    });

    await this.ingester.connect();
  }

  private startStreamPublisher(): void {
    const wsPort = parseInt(process.env.WS_PORT || '8080');
    this.streamPublisher.startWebSocketServer(wsPort);
    this.logger.info({ port: wsPort }, 'WebSocket server started');
  }

  private async startAPIServer(): Promise<void> {
    this.apiServer = new DataAPIServer(
      this.timeseriesManager,
      this.cacheManager,
      this.streamPublisher,
      this.validator,
      this.normalizer
    );

    const apiPort = parseInt(process.env.API_PORT || '3006');
    this.logger.info(`Starting API server on port ${apiPort} (env: ${process.env.API_PORT})`);
    await this.apiServer.start(apiPort);
  }

  private setupShutdownHandlers(): void {
    const shutdown = async (signal: string) => {
      this.logger.info({ signal }, 'Shutdown signal received');
      
      if (!this.isRunning) return;
      this.isRunning = false;

      try {
        // Stop ingestion
        if (this.ingester) {
          await this.ingester.disconnect();
        }

        // Stop API server
        if (this.apiServer) {
          await this.apiServer.stop();
        }

        // Stop stream publisher
        this.streamPublisher.stop();

        // Disconnect storage
        await this.timeseriesManager.disconnect();
        await this.cacheManager.disconnect();
        await this.prisma.$disconnect();

        // Run custom shutdown handlers
        for (const handler of this.shutdownHandlers) {
          await handler();
        }

        this.logger.info('Data pipeline shutdown complete');
        process.exit(0);
      } catch (error) {
        this.logger.error({ error }, 'Error during shutdown');
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  }

  onShutdown(handler: () => Promise<void>): void {
    this.shutdownHandlers.push(handler);
  }

  async getStats(): Promise<any> {
    if (!this.isRunning) {
      throw new Error('Pipeline is not running');
    }

    const [dbStats, cacheStats, streamStats] = await Promise.all([
      this.timeseriesManager.getStats(),
      this.cacheManager.getStats(),
      Promise.resolve(this.streamPublisher.getStats())
    ]);

    return {
      status: 'running',
      ingester: this.ingester?.getStatus(),
      database: dbStats,
      cache: cacheStats,
      streaming: streamStats
    };
  }
}

// Main entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  const pipeline = new DataPipeline();
  
  pipeline.start().catch(error => {
    console.error('Failed to start data pipeline:', error);
    process.exit(1);
  });

  // Health check endpoint for monitoring
  setInterval(async () => {
    try {
      const stats = await pipeline.getStats();
      console.log('Pipeline health:', JSON.stringify(stats, null, 2));
    } catch (error) {
      console.error('Health check failed:', error);
    }
  }, 60000); // Every minute
}

export { DataPipeline };