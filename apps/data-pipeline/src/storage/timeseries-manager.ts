import { PrismaClient } from '@prisma/client';
import { MarketData, EnrichedMarketData, HistoricalDataRequest } from '../types';
import { Decimal } from 'decimal.js';
import pino from 'pino';

export class TimeSeriesManager {
  private prisma: PrismaClient;
  private logger = pino({ name: 'TimeSeriesManager' });
  private batchQueue: MarketData[] = [];
  private batchSize = 1000;
  private batchInterval = 5000; // 5 seconds
  private batchTimer?: NodeJS.Timeout;

  constructor(prisma?: PrismaClient) {
    this.prisma = prisma || new PrismaClient();
    this.startBatchProcessor();
  }

  private startBatchProcessor(): void {
    this.batchTimer = setInterval(() => {
      this.processBatch();
    }, this.batchInterval);
  }

  private async processBatch(): Promise<void> {
    if (this.batchQueue.length === 0) return;

    const batch = this.batchQueue.splice(0, this.batchSize);
    
    try {
      await this.bulkInsert(batch);
      this.logger.info({ count: batch.length }, 'Batch processed successfully');
    } catch (error) {
      this.logger.error({ error, batchSize: batch.length }, 'Failed to process batch');
      // Re-queue failed items
      this.batchQueue.unshift(...batch);
    }
  }

  async insert(data: MarketData): Promise<void> {
    // Add to batch queue for efficient insertion
    this.batchQueue.push(data);
    
    // If queue is getting large, process immediately
    if (this.batchQueue.length >= this.batchSize) {
      await this.processBatch();
    }
  }

  async bulkInsert(dataPoints: MarketData[]): Promise<void> {
    if (dataPoints.length === 0) return;

    // Note: In a real implementation, we'd use a proper TimescaleDB table
    // For MVP, we'll store in a regular table with optimized indexes
    
    const records = dataPoints.map(data => ({
      symbol: data.symbol,
      timestamp: new Date(data.timestamp),
      open: data.open.toNumber(),
      high: data.high.toNumber(),
      low: data.low.toNumber(),
      close: data.close.toNumber(),
      volume: data.volume.toNumber(),
      trades: data.trades,
      vwap: data.vwap?.toNumber(),
      bid: data.bid?.toNumber(),
      ask: data.ask?.toNumber(),
      spread: data.spread?.toNumber(),
      source: data.source,
      metadata: {}
    }));

    try {
      // Use raw SQL for better performance with time-series data
      await this.prisma.$executeRaw`
        INSERT INTO market_data (
          symbol, timestamp, open, high, low, close, volume, 
          trades, vwap, bid, ask, spread, source, metadata
        )
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS t(
          symbol text, timestamp timestamptz, open numeric, high numeric, 
          low numeric, close numeric, volume numeric, trades integer,
          vwap numeric, bid numeric, ask numeric, spread numeric, 
          source text, metadata jsonb
        )
        ON CONFLICT (symbol, timestamp) DO UPDATE SET
          open = EXCLUDED.open,
          high = EXCLUDED.high,
          low = EXCLUDED.low,
          close = EXCLUDED.close,
          volume = EXCLUDED.volume,
          trades = EXCLUDED.trades,
          vwap = EXCLUDED.vwap,
          bid = EXCLUDED.bid,
          ask = EXCLUDED.ask,
          spread = EXCLUDED.spread,
          source = EXCLUDED.source,
          metadata = EXCLUDED.metadata
      `;
    } catch (error) {
      this.logger.error({ error }, 'Failed to bulk insert market data');
      throw error;
    }
  }

  async getHistoricalData(request: HistoricalDataRequest): Promise<MarketData[]> {
    try {
      // Build time bucket query based on interval
      const bucketSize = this.getIntervalSeconds(request.interval);
      
      const results = await this.prisma.$queryRaw<any[]>`
        SELECT 
          time_bucket(${bucketSize}::interval, timestamp) AS bucket_time,
          symbol,
          FIRST(open, timestamp) AS open,
          MAX(high) AS high,
          MIN(low) AS low,
          LAST(close, timestamp) AS close,
          SUM(volume) AS volume,
          SUM(trades) AS trades,
          AVG(vwap) AS vwap,
          LAST(bid, timestamp) AS bid,
          LAST(ask, timestamp) AS ask,
          LAST(source, timestamp) AS source
        FROM market_data
        WHERE symbol = ${request.symbol}
          AND timestamp >= ${request.from}
          AND timestamp <= ${request.to}
        GROUP BY bucket_time, symbol
        ORDER BY bucket_time ASC
      `;

      return results.map(row => ({
        symbol: row.symbol,
        timestamp: new Date(row.bucket_time).getTime(),
        open: new Decimal(row.open || 0),
        high: new Decimal(row.high || 0),
        low: new Decimal(row.low || 0),
        close: new Decimal(row.close || 0),
        volume: new Decimal(row.volume || 0),
        trades: parseInt(row.trades || 0),
        vwap: row.vwap ? new Decimal(row.vwap) : undefined,
        bid: row.bid ? new Decimal(row.bid) : undefined,
        ask: row.ask ? new Decimal(row.ask) : undefined,
        spread: row.bid && row.ask ? new Decimal(row.ask).minus(row.bid) : undefined,
        source: row.source
      }));
    } catch (error) {
      this.logger.error({ error, request }, 'Failed to get historical data');
      throw error;
    }
  }

  async getLatestPrice(symbol: string): Promise<MarketData | null> {
    try {
      const result = await this.prisma.$queryRaw<any[]>`
        SELECT *
        FROM market_data
        WHERE symbol = ${symbol}
        ORDER BY timestamp DESC
        LIMIT 1
      `;

      if (result.length === 0) return null;

      const row = result[0];
      return {
        symbol: row.symbol,
        timestamp: new Date(row.timestamp).getTime(),
        open: new Decimal(row.open),
        high: new Decimal(row.high),
        low: new Decimal(row.low),
        close: new Decimal(row.close),
        volume: new Decimal(row.volume),
        trades: row.trades,
        vwap: row.vwap ? new Decimal(row.vwap) : undefined,
        bid: row.bid ? new Decimal(row.bid) : undefined,
        ask: row.ask ? new Decimal(row.ask) : undefined,
        spread: row.spread ? new Decimal(row.spread) : undefined,
        source: row.source
      };
    } catch (error) {
      this.logger.error({ error, symbol }, 'Failed to get latest price');
      return null;
    }
  }

  async getAggregatedData(
    symbol: string,
    from: Date,
    to: Date,
    aggregation: 'hour' | 'day' | 'week' | 'month'
  ): Promise<any[]> {
    const interval = this.getAggregationInterval(aggregation);
    
    try {
      return await this.prisma.$queryRaw`
        SELECT 
          time_bucket(${interval}::interval, timestamp) AS period,
          symbol,
          FIRST(open, timestamp) AS open,
          MAX(high) AS high,
          MIN(low) AS low,
          LAST(close, timestamp) AS close,
          SUM(volume) AS volume,
          SUM(trades) AS trades,
          AVG(vwap) AS vwap,
          COUNT(*) AS data_points
        FROM market_data
        WHERE symbol = ${symbol}
          AND timestamp >= ${from}
          AND timestamp <= ${to}
        GROUP BY period, symbol
        ORDER BY period ASC
      `;
    } catch (error) {
      this.logger.error({ error }, 'Failed to get aggregated data');
      throw error;
    }
  }

  async calculateIndicators(
    symbol: string,
    from: Date,
    to: Date
  ): Promise<Map<number, any>> {
    const data = await this.getHistoricalData({
      symbol,
      from,
      to,
      interval: '1h'
    });

    const indicators = new Map<number, any>();
    
    // Calculate simple indicators
    for (let i = 0; i < data.length; i++) {
      const point = data[i];
      const indicatorData: any = {};

      // RSI (14 period)
      if (i >= 14) {
        indicatorData.rsi = this.calculateRSI(data.slice(i - 14, i + 1));
      }

      // SMA (20 period)
      if (i >= 20) {
        indicatorData.sma20 = this.calculateSMA(data.slice(i - 20, i + 1));
      }

      // Volume profile
      if (i >= 5) {
        indicatorData.volumeProfile = this.calculateVolumeProfile(data.slice(i - 5, i + 1));
      }

      indicators.set(point.timestamp, indicatorData);
    }

    return indicators;
  }

  private calculateRSI(data: MarketData[]): number {
    let gains = new Decimal(0);
    let losses = new Decimal(0);

    for (let i = 1; i < data.length; i++) {
      const change = data[i].close.minus(data[i - 1].close);
      if (change.gt(0)) {
        gains = gains.plus(change);
      } else {
        losses = losses.plus(change.abs());
      }
    }

    const avgGain = gains.div(data.length - 1);
    const avgLoss = losses.div(data.length - 1);
    
    if (avgLoss.isZero()) return 100;
    
    const rs = avgGain.div(avgLoss);
    const rsi = 100 - (100 / (1 + rs.toNumber()));
    
    return rsi;
  }

  private calculateSMA(data: MarketData[]): number {
    const sum = data.reduce((acc, d) => acc.plus(d.close), new Decimal(0));
    return sum.div(data.length).toNumber();
  }

  private calculateVolumeProfile(data: MarketData[]): Record<string, number> {
    const profile: Record<string, number> = {};
    const priceStep = 0.01; // 1 cent steps
    
    for (const point of data) {
      const price = Math.floor(point.close.toNumber() / priceStep) * priceStep;
      const key = price.toFixed(2);
      profile[key] = (profile[key] || 0) + point.volume.toNumber();
    }
    
    return profile;
  }

  private getIntervalSeconds(interval: string): string {
    const intervals: Record<string, string> = {
      '1m': '1 minute',
      '5m': '5 minutes',
      '15m': '15 minutes',
      '30m': '30 minutes',
      '1h': '1 hour',
      '4h': '4 hours',
      '1d': '1 day'
    };
    return intervals[interval] || '1 hour';
  }

  private getAggregationInterval(aggregation: string): string {
    const intervals: Record<string, string> = {
      'hour': '1 hour',
      'day': '1 day',
      'week': '1 week',
      'month': '1 month'
    };
    return intervals[aggregation] || '1 day';
  }

  async cleanup(olderThan: Date): Promise<number> {
    try {
      const result = await this.prisma.$executeRaw`
        DELETE FROM market_data
        WHERE timestamp < ${olderThan}
      `;
      
      this.logger.info({ deletedRows: result }, 'Cleaned up old market data');
      return result;
    } catch (error) {
      this.logger.error({ error }, 'Failed to cleanup old data');
      throw error;
    }
  }

  async getStats(): Promise<{
    totalRecords: number;
    uniqueSymbols: number;
    oldestRecord: Date | null;
    newestRecord: Date | null;
    averageRecordsPerDay: number;
  }> {
    const stats = await this.prisma.$queryRaw<any[]>`
      SELECT 
        COUNT(*) AS total_records,
        COUNT(DISTINCT symbol) AS unique_symbols,
        MIN(timestamp) AS oldest_record,
        MAX(timestamp) AS newest_record,
        COUNT(*) / NULLIF(DATE_PART('day', MAX(timestamp) - MIN(timestamp)), 0) AS avg_per_day
      FROM market_data
    `;

    const result = stats[0];
    return {
      totalRecords: parseInt(result.total_records || 0),
      uniqueSymbols: parseInt(result.unique_symbols || 0),
      oldestRecord: result.oldest_record,
      newestRecord: result.newest_record,
      averageRecordsPerDay: parseFloat(result.avg_per_day || 0)
    };
  }

  async disconnect(): Promise<void> {
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
    }
    
    // Process any remaining items in the queue
    if (this.batchQueue.length > 0) {
      await this.processBatch();
    }
    
    await this.prisma.$disconnect();
  }
}