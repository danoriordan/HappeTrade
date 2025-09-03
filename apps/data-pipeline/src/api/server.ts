import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import rateLimit from '@fastify/rate-limit';
import { MarketData, HistoricalDataRequest, QualityMetrics } from '../types';
import { TimeSeriesManager } from '../storage/timeseries-manager';
import { CacheManager } from '../storage/cache-manager';
import { StreamPublisher } from '../distributors/stream-publisher';
import { QualityValidator } from '../processors/quality-validator';
import { DataNormalizer } from '../processors/data-normalizer';
import pino from 'pino';

export class DataAPIServer {
  private fastify = Fastify({
    logger: true
  });
  
  private timeseriesManager: TimeSeriesManager;
  private cacheManager: CacheManager;
  private streamPublisher: StreamPublisher;
  private qualityValidator: QualityValidator;
  private dataNormalizer: DataNormalizer;

  constructor(
    timeseriesManager: TimeSeriesManager,
    cacheManager: CacheManager,
    streamPublisher: StreamPublisher,
    qualityValidator: QualityValidator,
    dataNormalizer: DataNormalizer
  ) {
    this.timeseriesManager = timeseriesManager;
    this.cacheManager = cacheManager;
    this.streamPublisher = streamPublisher;
    this.qualityValidator = qualityValidator;
    this.dataNormalizer = dataNormalizer;

    this.setupPlugins();
    this.setupRoutes();
  }

  private async setupPlugins(): Promise<void> {
    // CORS
    await this.fastify.register(cors, {
      origin: process.env.CORS_ORIGIN || true,
      credentials: true
    });

    // Rate limiting
    await this.fastify.register(rateLimit, {
      max: 100,
      timeWindow: '1 minute'
    });

    // WebSocket support
    await this.fastify.register(websocket);
  }

  private setupRoutes(): void {
    // Health check
    this.fastify.get('/health', async () => {
      return { 
        status: 'healthy', 
        timestamp: Date.now(),
        service: 'data-pipeline'
      };
    });

    // Historical data endpoint
    this.fastify.get<{
      Params: { symbol: string };
      Querystring: {
        from: string;
        to: string;
        interval?: string;
        indicators?: string;
      };
    }>('/api/data/historical/:symbol', async (request, reply) => {
      const { symbol } = request.params;
      const { from, to, interval = '1h', indicators } = request.query;

      try {
        // Check cache first
        const cacheKey = `hist:${symbol}:${from}:${to}:${interval}`;
        const cached = await this.cacheManager.get(cacheKey);
        
        if (cached) {
          return cached;
        }

        // Fetch from database
        const historicalRequest: HistoricalDataRequest = {
          symbol,
          from: new Date(from),
          to: new Date(to),
          interval: interval as any,
          indicators: indicators ? indicators.split(',') : undefined
        };

        const data = await this.timeseriesManager.getHistoricalData(historicalRequest);

        // Calculate indicators if requested
        let enrichedData = data;
        if (indicators) {
          const indicatorMap = await this.timeseriesManager.calculateIndicators(
            symbol,
            new Date(from),
            new Date(to)
          );

          enrichedData = data.map(d => ({
            ...d,
            indicators: indicatorMap.get(d.timestamp)
          }));
        }

        // Cache the result
        await this.cacheManager.set(cacheKey, enrichedData as any, 'warm');

        return {
          symbol,
          interval,
          from,
          to,
          data: enrichedData.map(d => ({
            ...d,
            open: d.open.toString(),
            high: d.high.toString(),
            low: d.low.toString(),
            close: d.close.toString(),
            volume: d.volume.toString(),
            vwap: d.vwap?.toString(),
            bid: d.bid?.toString(),
            ask: d.ask?.toString(),
            spread: d.spread?.toString()
          }))
        };
      } catch (error) {
        this.fastify.log.error({ error, symbol }, 'Failed to get historical data');
        return reply.code(500).send({ error: 'Failed to fetch historical data' });
      }
    });

    // Real-time WebSocket streaming
    this.fastify.get('/api/data/stream', { websocket: true }, (connection, req) => {
      const { socket } = connection;
      
      socket.on('message', (message) => {
        try {
          const data = JSON.parse(message.toString());
          
          switch (data.action) {
            case 'subscribe':
              this.handleStreamSubscribe(socket, data.symbols, data.channels);
              break;
            case 'unsubscribe':
              this.handleStreamUnsubscribe(socket, data.symbols);
              break;
            case 'ping':
              socket.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
              break;
          }
        } catch (error) {
          this.fastify.log.error({ error }, 'WebSocket message error');
          socket.send(JSON.stringify({ 
            type: 'error', 
            message: 'Invalid message format' 
          }));
        }
      });

      socket.on('close', () => {
        this.fastify.log.info('WebSocket client disconnected');
      });

      // Send welcome message
      socket.send(JSON.stringify({
        type: 'connected',
        timestamp: Date.now(),
        message: 'Connected to data stream'
      }));
    });

    // Data quality metrics
    this.fastify.get('/api/data/quality', async (request, reply) => {
      try {
        const metrics = this.qualityValidator.getQualityMetrics();
        const stats = await this.timeseriesManager.getStats();
        const cacheStats = await this.cacheManager.getStats();

        const qualityMetrics: QualityMetrics = {
          overall: metrics.validationRate,
          bySource: {
            blofin: metrics.validationRate // In production, track per source
          },
          issues: Array.from(metrics.commonIssues.entries()).map(([issue, count]) => ({
            symbol: 'all',
            timestamp: Date.now(),
            issue,
            severity: 'warning',
            count
          })) as any,
          recommendations: [
            metrics.validationRate < 0.9 ? 'Data quality is below threshold' : null,
            stats.totalRecords > 10000000 ? 'Consider archiving old data' : null,
            cacheStats.memoryUsage.includes('GB') ? 'Cache memory usage is high' : null
          ].filter(Boolean) as string[]
        };

        return qualityMetrics;
      } catch (error) {
        this.fastify.log.error({ error }, 'Failed to get quality metrics');
        return reply.code(500).send({ error: 'Failed to fetch quality metrics' });
      }
    });

    // Aggregated data endpoint
    this.fastify.get<{
      Params: { symbol: string };
      Querystring: {
        sources?: string;
        period?: string;
        includeOutliers?: string;
      };
    }>('/api/data/aggregated/:symbol', async (request, reply) => {
      const { symbol } = request.params;
      const { sources, period = '1h', includeOutliers = 'false' } = request.query;

      try {
        // Get latest aggregated data
        const now = new Date();
        const periodHours = parseInt(period) || 1;
        const from = new Date(now.getTime() - periodHours * 60 * 60 * 1000);

        const data = await this.timeseriesManager.getAggregatedData(
          symbol,
          from,
          now,
          'hour'
        );

        // Filter outliers if requested
        let filteredData = data;
        if (includeOutliers === 'false') {
          filteredData = data.filter(d => {
            const marketData = {
              ...d,
              symbol,
              timestamp: new Date(d.period).getTime(),
              source: 'aggregate'
            };
            return !this.qualityValidator.detectOutliers(marketData as any);
          });
        }

        return {
          symbol,
          period,
          sources: sources ? sources.split(',') : ['blofin'],
          includeOutliers: includeOutliers === 'true',
          data: filteredData
        };
      } catch (error) {
        this.fastify.log.error({ error, symbol }, 'Failed to get aggregated data');
        return reply.code(500).send({ error: 'Failed to fetch aggregated data' });
      }
    });

    // Latest price endpoint
    this.fastify.get<{
      Params: { symbol: string };
    }>('/api/data/latest/:symbol', async (request, reply) => {
      const { symbol } = request.params;

      try {
        // Check cache first
        const cached = await this.cacheManager.getLatest(symbol);
        if (cached) {
          return {
            symbol,
            ...this.formatMarketData(cached),
            cached: true
          };
        }

        // Get from database
        const latest = await this.timeseriesManager.getLatestPrice(symbol);
        if (!latest) {
          reply.code(404).send({ error: 'No data available for symbol' });
          return;
        }

        // Cache for next request
        await this.cacheManager.setLatest(symbol, latest);

        return {
          symbol,
          ...this.formatMarketData(latest),
          cached: false
        };
      } catch (error) {
        this.fastify.log.error({ error, symbol }, 'Failed to get latest price');
        return reply.code(500).send({ error: 'Failed to fetch latest price' });
      }
    });

    // Batch latest prices
    this.fastify.post<{
      Body: { symbols: string[] };
    }>('/api/data/latest/batch', async (request, reply) => {
      const { symbols } = request.body;

      if (!symbols || symbols.length === 0) {
        return reply.code(400).send({ error: 'Symbols array is required' });
      }

      try {
        const results = await this.cacheManager.getLatestBatch(symbols);
        
        const response: Record<string, any> = {};
        for (const [symbol, data] of results) {
          response[symbol] = this.formatMarketData(data);
        }

        // Get missing symbols from database
        const missingSymbols = symbols.filter(s => !results.has(s));
        for (const symbol of missingSymbols) {
          const latest = await this.timeseriesManager.getLatestPrice(symbol);
          if (latest) {
            response[symbol] = this.formatMarketData(latest);
            await this.cacheManager.setLatest(symbol, latest);
          }
        }

        return { data: response };
      } catch (error) {
        this.fastify.log.error({ error }, 'Failed to get batch latest prices');
        return reply.code(500).send({ error: 'Failed to fetch latest prices' });
      }
    });

    // Report data issue
    this.fastify.post<{
      Body: {
        symbol: string;
        timestamp: number;
        issue: string;
        source?: string;
      };
    }>('/api/data/issues', async (request, reply) => {
      const { symbol, timestamp, issue, source } = request.body;

      try {
        // Log the issue
        this.fastify.log.warn({
          symbol,
          timestamp,
          issue,
          source,
          reportedAt: Date.now()
        }, 'Data issue reported');

        // In production, store this in a database for analysis
        
        return {
          status: 'reported',
          id: `issue_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        };
      } catch (error) {
        this.fastify.log.error({ error }, 'Failed to report data issue');
        return reply.code(500).send({ error: 'Failed to report issue' });
      }
    });

    // Stats endpoint
    this.fastify.get('/api/data/stats', async (request, reply) => {
      try {
        const [dbStats, cacheStats, streamStats] = await Promise.all([
          this.timeseriesManager.getStats(),
          this.cacheManager.getStats(),
          Promise.resolve(this.streamPublisher.getStats())
        ]);

        return {
          database: dbStats,
          cache: cacheStats,
          streaming: streamStats
        };
      } catch (error) {
        this.fastify.log.error({ error }, 'Failed to get stats');
        return reply.code(500).send({ error: 'Failed to fetch stats' });
      }
    });
  }

  private handleStreamSubscribe(socket: any, symbols: string[], channels?: string[]): void {
    // Subscribe to real-time updates for symbols
    const subscriptionId = `ws_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    this.streamPublisher.subscribe({
      id: subscriptionId,
      symbols,
      channels: channels || ['ticker', 'trades'],
      callback: (data) => {
        socket.send(JSON.stringify({
          type: 'update',
          data: this.formatMarketData(data as any),
          timestamp: Date.now()
        }));
      }
    });

    socket.send(JSON.stringify({
      type: 'subscribed',
      symbols,
      channels,
      subscriptionId
    }));
  }

  private handleStreamUnsubscribe(socket: any, symbols: string[]): void {
    // In production, track subscriptions per socket
    socket.send(JSON.stringify({
      type: 'unsubscribed',
      symbols
    }));
  }

  private formatMarketData(data: MarketData): any {
    return {
      timestamp: data.timestamp,
      open: data.open.toString(),
      high: data.high.toString(),
      low: data.low.toString(),
      close: data.close.toString(),
      volume: data.volume.toString(),
      trades: data.trades,
      vwap: data.vwap?.toString(),
      bid: data.bid?.toString(),
      ask: data.ask?.toString(),
      spread: data.spread?.toString(),
      source: data.source
    };
  }

  async start(port: number = 3006): Promise<void> {
    try {
      await this.fastify.listen({ port, host: '0.0.0.0' });
      this.fastify.log.info(`Data API server listening on port ${port}`);
    } catch (error) {
      this.fastify.log.error(error);
      process.exit(1);
    }
  }

  async stop(): Promise<void> {
    await this.fastify.close();
  }
}