import { BlofinClient } from '@happetrade/adapters-blofin';
import { logger } from '@happetrade/shared-utils';
import { Candle, MarketRegime, RegimeMetrics } from '../types';

export class RegimeDetector {
  private readonly lookbackPeriods = {
    short: 20,
    medium: 50,
    long: 100,
  };

  constructor(private readonly blofinClient: BlofinClient) {}

  async detectRegime(symbol: string, timeframe: string = '5m'): Promise<MarketRegime> {
    try {
      // Fetch historical data
      const candles = await this.fetchCandles(symbol, timeframe, this.lookbackPeriods.long);

      // Calculate indicators
      const atr = this.calculateATR(candles, 14);
      const atrPercent = (atr / candles[candles.length - 1].close) * 100;
      const sma20 = this.calculateSMA(candles.map(c => c.close), 20);
      const sma50 = this.calculateSMA(candles.map(c => c.close), 50);
      const adx = this.calculateADX(candles, 14);
      const volumeMA = this.calculateVolumeMA(candles, 20);
      const { support, resistance } = this.findSupportResistance(candles);

      // Determine regime
      const currentPrice = candles[candles.length - 1].close;
      const currentVolume = candles[candles.length - 1].volume;
      const priceAboveSMA20 = currentPrice > sma20;
      const priceAboveSMA50 = currentPrice > sma50;
      const trendStrength = adx.value;

      let regime: MarketRegime['type'];
      let confidence: number;

      if (trendStrength < 25 && atrPercent < 2) {
        regime = 'SIDEWAYS';
        confidence = Math.min(0.9, (25 - trendStrength) / 25);
      } else if (trendStrength > 40) {
        if (priceAboveSMA20 && priceAboveSMA50) {
          regime = 'TRENDING_UP';
        } else {
          regime = 'TRENDING_DOWN';
        }
        confidence = Math.min(0.9, trendStrength / 100);
      } else if (atrPercent > 4) {
        regime = 'VOLATILE';
        confidence = Math.min(0.9, atrPercent / 10);
      } else {
        regime = 'SIDEWAYS';
        confidence = 0.5;
      }

      // Volume analysis
      const volumeRatio = currentVolume / volumeMA;
      let volumeProfile: RegimeMetrics['volumeProfile'];

      if (volumeRatio < 0.5) volumeProfile = 'LOW';
      else if (volumeRatio > 1.5) volumeProfile = 'HIGH';
      else volumeProfile = 'NORMAL';

      // Funding analysis
      const funding = await this.getFundingRate(symbol);
      let fundingBias: RegimeMetrics['fundingBias'];

      if (funding < -0.0001) fundingBias = 'NEGATIVE';
      else if (funding > 0.0001) fundingBias = 'POSITIVE';
      else fundingBias = 'NEUTRAL';

      // Calculate volatility rank
      const volatilityRank = this.calculateVolatilityRank(candles, atr);

      return {
        type: regime,
        confidence,
        metrics: {
          atr,
          atrPercent,
          trendStrength,
          volumeProfile,
          fundingBias,
          volatilityRank,
          supportLevels: support,
          resistanceLevels: resistance,
        },
        recommendation: this.getRecommendation(regime, confidence),
      };
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to detect market regime');
      throw error;
    }
  }

  private async fetchCandles(symbol: string, timeframe: string, limit: number): Promise<Candle[]> {
    const marketData = await this.blofinClient.rest.request('/api/v1/market/candles', {
      symbol,
      bar: timeframe,
      limit: limit.toString(),
    });

    return marketData.data.map((candle: any) => ({
      timestamp: parseInt(candle.ts),
      open: parseFloat(candle.o),
      high: parseFloat(candle.h),
      low: parseFloat(candle.l),
      close: parseFloat(candle.c),
      volume: parseFloat(candle.vol),
    }));
  }

  private async getFundingRate(symbol: string): Promise<number> {
    try {
      const funding = await this.blofinClient.rest.request('/api/v1/market/funding', {
        symbol,
      });
      return parseFloat(funding.data.fundingRate || '0');
    } catch (error) {
      logger.warn({ error, symbol }, 'Failed to get funding rate');
      return 0;
    }
  }

  private calculateATR(candles: Candle[], period: number): number {
    const trueRanges: number[] = [];

    for (let i = 1; i < candles.length; i++) {
      const high = candles[i].high;
      const low = candles[i].low;
      const prevClose = candles[i - 1].close;

      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      );

      trueRanges.push(tr);
    }

    // Calculate EMA of true ranges
    return this.calculateEMA(trueRanges, period);
  }

  private calculateEMA(values: number[], period: number): number {
    if (values.length < period) return 0;

    const multiplier = 2 / (period + 1);
    let ema = values.slice(0, period).reduce((sum, val) => sum + val, 0) / period;

    for (let i = period; i < values.length; i++) {
      ema = (values[i] - ema) * multiplier + ema;
    }

    return ema;
  }

  private calculateSMA(values: number[], period: number): number {
    if (values.length < period) return 0;
    const slice = values.slice(-period);
    return slice.reduce((sum, val) => sum + val, 0) / period;
  }

  private calculateADX(candles: Candle[], period: number): { value: number; trend: string } {
    // Simplified ADX calculation
    const dxValues: number[] = [];

    for (let i = period; i < candles.length; i++) {
      const slice = candles.slice(i - period, i);
      const upMoves = slice.map((c, idx) =>
        idx > 0 ? Math.max(0, c.high - slice[idx - 1].high) : 0
      );
      const downMoves = slice.map((c, idx) =>
        idx > 0 ? Math.max(0, slice[idx - 1].low - c.low) : 0
      );

      const avgUp = upMoves.reduce((a, b) => a + b) / period;
      const avgDown = downMoves.reduce((a, b) => a + b) / period;

      const di = avgUp + avgDown > 0 ? (Math.abs(avgUp - avgDown) / (avgUp + avgDown)) * 100 : 0;
      dxValues.push(di);
    }

    const adx = dxValues.length >= period 
      ? dxValues.slice(-period).reduce((a, b) => a + b) / period 
      : 0;

    return {
      value: adx,
      trend: adx > 25 ? 'STRONG' : 'WEAK',
    };
  }

  private calculateVolumeMA(candles: Candle[], period: number): number {
    const volumes = candles.slice(-period).map(c => c.volume);
    return volumes.reduce((sum, vol) => sum + vol, 0) / period;
  }

  private calculateVolatilityRank(candles: Candle[], currentATR: number): number {
    // Calculate historical ATR values
    const historicalATRs: number[] = [];
    const atrPeriod = 14;

    for (let i = atrPeriod; i <= candles.length - atrPeriod; i += 5) {
      const slice = candles.slice(i - atrPeriod, i + atrPeriod);
      const atr = this.calculateATR(slice, atrPeriod);
      historicalATRs.push(atr);
    }

    if (historicalATRs.length === 0) return 50;

    // Calculate percentile rank
    historicalATRs.sort((a, b) => a - b);
    const rank = historicalATRs.filter(atr => atr <= currentATR).length;
    return (rank / historicalATRs.length) * 100;
  }

  private findSupportResistance(candles: Candle[]): { support: number[]; resistance: number[] } {
    const pivots: { high: number; low: number }[] = [];
    const lookback = 5;

    // Find pivot points
    for (let i = lookback; i < candles.length - lookback; i++) {
      const slice = candles.slice(i - lookback, i + lookback + 1);
      const current = candles[i];

      // Check if local high
      const isHigh = slice.every(c => c.high <= current.high);
      if (isHigh) {
        pivots.push({ high: current.high, low: 0 });
      }

      // Check if local low
      const isLow = slice.every(c => c.low >= current.low);
      if (isLow) {
        pivots.push({ high: 0, low: current.low });
      }
    }

    // Cluster nearby levels
    const threshold = candles[candles.length - 1].close * 0.005; // 0.5% threshold
    const resistance: number[] = [];
    const support: number[] = [];

    pivots.forEach(pivot => {
      if (pivot.high > 0) {
        const exists = resistance.some(r => Math.abs(r - pivot.high) < threshold);
        if (!exists) resistance.push(pivot.high);
      }
      if (pivot.low > 0) {
        const exists = support.some(s => Math.abs(s - pivot.low) < threshold);
        if (!exists) support.push(pivot.low);
      }
    });

    // Sort and limit to top 3 levels
    resistance.sort((a, b) => b - a);
    support.sort((a, b) => a - b);

    return {
      resistance: resistance.slice(0, 3),
      support: support.slice(0, 3),
    };
  }

  private getRecommendation(regime: MarketRegime['type'], confidence: number): string {
    const recommendations = {
      'SIDEWAYS': 'Neutral Grid strategy recommended for range-bound conditions',
      'TRENDING_UP': 'Momentum long strategy with trailing stops recommended',
      'TRENDING_DOWN': 'Avoid long positions or use tight stops',
      'VOLATILE': 'Reduce position size and widen stops',
    };

    const confidenceQualifier = confidence > 0.7 ? 'High confidence' : 'Moderate confidence';
    return `${confidenceQualifier}: ${recommendations[regime]}`;
  }
}