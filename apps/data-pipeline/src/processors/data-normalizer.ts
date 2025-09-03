import { Decimal } from 'decimal.js';
import { MarketData, EnrichedMarketData } from '../types';
import pino from 'pino';

export class DataNormalizer {
  private logger = pino({ name: 'DataNormalizer' });

  normalize(rawData: any, source: string): MarketData {
    switch (source) {
      case 'blofin':
        return this.normalizeBlofinData(rawData);
      default:
        throw new Error(`Unknown data source: ${source}`);
    }
  }

  private normalizeBlofinData(data: any): MarketData {
    return {
      symbol: data.instId || data.symbol,
      timestamp: parseInt(data.ts || data.timestamp),
      open: new Decimal(data.o || data.open || '0'),
      high: new Decimal(data.h || data.high || '0'),
      low: new Decimal(data.l || data.low || '0'),
      close: new Decimal(data.c || data.close || data.last || '0'),
      volume: new Decimal(data.vol || data.volume || data.vol24h || '0'),
      trades: parseInt(data.count || data.trades || '0'),
      vwap: data.vwap ? new Decimal(data.vwap) : undefined,
      bid: data.bidPx ? new Decimal(data.bidPx) : undefined,
      ask: data.askPx ? new Decimal(data.askPx) : undefined,
      spread: data.bidPx && data.askPx 
        ? new Decimal(data.askPx).minus(new Decimal(data.bidPx))
        : undefined,
      source: 'blofin'
    };
  }

  enrichData(marketData: MarketData, indicators?: any): EnrichedMarketData {
    const enriched: EnrichedMarketData = {
      ...marketData,
      indicators,
      metadata: {
        latency: Date.now() - marketData.timestamp,
        quality_score: this.calculateQualityScore(marketData),
        anomaly_detected: false,
        processing_time: 0
      }
    };

    return enriched;
  }

  private calculateQualityScore(data: MarketData): number {
    let score = 1.0;

    // Check for missing data
    if (!data.open || data.open.isZero()) score -= 0.2;
    if (!data.high || data.high.isZero()) score -= 0.2;
    if (!data.low || data.low.isZero()) score -= 0.2;
    if (!data.close || data.close.isZero()) score -= 0.2;
    if (!data.volume || data.volume.isZero()) score -= 0.1;

    // Check for logical consistency
    if (data.high.lt(data.low)) score -= 0.3;
    if (data.high.lt(data.open) || data.high.lt(data.close)) score -= 0.2;
    if (data.low.gt(data.open) || data.low.gt(data.close)) score -= 0.2;

    // Check spread validity
    if (data.bid && data.ask) {
      const spreadPct = data.spread!.div(data.ask).toNumber();
      if (spreadPct > 0.05) score -= 0.1; // Spread > 5%
      if (spreadPct < 0) score -= 0.5; // Negative spread
    }

    return Math.max(0, Math.min(1, score));
  }

  aggregateData(dataPoints: MarketData[]): MarketData {
    if (dataPoints.length === 0) {
      throw new Error('No data points to aggregate');
    }

    if (dataPoints.length === 1) {
      return dataPoints[0];
    }

    // Sort by timestamp
    dataPoints.sort((a, b) => a.timestamp - b.timestamp);

    const first = dataPoints[0];
    const last = dataPoints[dataPoints.length - 1];

    // Calculate aggregated values
    const high = dataPoints.reduce((max, d) => 
      d.high.gt(max) ? d.high : max, dataPoints[0].high);
    
    const low = dataPoints.reduce((min, d) => 
      d.low.lt(min) ? d.low : min, dataPoints[0].low);
    
    const volume = dataPoints.reduce((sum, d) => 
      sum.plus(d.volume), new Decimal(0));
    
    const trades = dataPoints.reduce((sum, d) => 
      sum + d.trades, 0);

    // Calculate VWAP
    let vwapNumerator = new Decimal(0);
    let vwapDenominator = new Decimal(0);
    
    for (const point of dataPoints) {
      const typicalPrice = point.high.plus(point.low).plus(point.close).div(3);
      vwapNumerator = vwapNumerator.plus(typicalPrice.mul(point.volume));
      vwapDenominator = vwapDenominator.plus(point.volume);
    }
    
    const vwap = vwapDenominator.isZero() 
      ? last.close 
      : vwapNumerator.div(vwapDenominator);

    return {
      symbol: first.symbol,
      timestamp: last.timestamp,
      open: first.open,
      high,
      low,
      close: last.close,
      volume,
      trades,
      vwap,
      bid: last.bid,
      ask: last.ask,
      spread: last.spread,
      source: first.source
    };
  }

  mergeDataSources(dataSources: Map<string, MarketData>): MarketData {
    const dataPoints = Array.from(dataSources.values());
    
    if (dataPoints.length === 0) {
      throw new Error('No data sources to merge');
    }

    if (dataPoints.length === 1) {
      return dataPoints[0];
    }

    // Weight by quality scores
    const weights = new Map<string, number>();
    const qualityScores = dataPoints.map(d => this.calculateQualityScore(d));
    const totalQuality = qualityScores.reduce((sum, q) => sum + q, 0);
    
    dataPoints.forEach((data, index) => {
      weights.set(data.source, qualityScores[index] / totalQuality);
    });

    // Calculate weighted average for prices
    let weightedClose = new Decimal(0);
    let weightedBid = new Decimal(0);
    let weightedAsk = new Decimal(0);
    let totalVolume = new Decimal(0);
    let totalTrades = 0;

    for (const [source, data] of dataSources) {
      const weight = weights.get(source) || 0;
      weightedClose = weightedClose.plus(data.close.mul(weight));
      
      if (data.bid) {
        weightedBid = weightedBid.plus(data.bid.mul(weight));
      }
      if (data.ask) {
        weightedAsk = weightedAsk.plus(data.ask.mul(weight));
      }
      
      totalVolume = totalVolume.plus(data.volume);
      totalTrades += data.trades;
    }

    const merged = dataPoints[0];
    return {
      ...merged,
      close: weightedClose,
      bid: weightedBid.isZero() ? undefined : weightedBid,
      ask: weightedAsk.isZero() ? undefined : weightedAsk,
      spread: weightedBid.isZero() || weightedAsk.isZero() 
        ? undefined 
        : weightedAsk.minus(weightedBid),
      volume: totalVolume,
      trades: totalTrades,
      source: 'aggregate'
    };
  }
}