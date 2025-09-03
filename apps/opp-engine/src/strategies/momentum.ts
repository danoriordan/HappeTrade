import { BlofinClient } from '@happetrade/adapters-blofin';
import { logger } from '@happetrade/shared-utils';
import {
  MomentumSignal,
  MomentumEntry,
  MomentumExits,
  TakeProfitLevel,
  TrailingStopConfig,
  BreakoutSignal,
  VolumeSignal,
  MomentumIndicator,
  SupportResistance,
  Candle,
  MarketRegime,
} from '../types';
import { config } from '../config';

export class MomentumStrategy {
  constructor(private readonly blofinClient: BlofinClient) {}

  async detectMomentum(
    symbol: string,
    regime: MarketRegime,
    timeframe: string = '15m'
  ): Promise<MomentumSignal | null> {
    try {
      // Skip if not trending
      if (regime.type === 'SIDEWAYS' || regime.type === 'VOLATILE') {
        logger.debug({ symbol, regime: regime.type }, 'Market not suitable for momentum trading');
        return null;
      }

      const candles = await this.fetchCandles(symbol, timeframe, 100);
      if (candles.length === 0) {
        logger.warn({ symbol }, 'No candle data available');
        return null;
      }
      const lastCandle = candles[candles.length - 1];
      if (!lastCandle) {
        logger.warn({ symbol }, 'No current candle data');
        return null;
      }
      const currentPrice = lastCandle.close;

      // Calculate indicators
      const breakout = this.detectBreakout(candles, regime);
      const volumeConfirmation = this.checkVolumeConfirmation(candles);
      const momentum = this.calculateMomentum(candles);
      const support = this.findSupportResistance(candles);

      if (!breakout || !volumeConfirmation.confirmed) {
        logger.debug({ symbol }, 'No momentum signal detected');
        return null;
      }

      // Determine direction based on regime and breakout
      const direction = regime.type === 'TRENDING_UP' ? 'LONG' : 'SHORT';
      const atr = regime.metrics.atr;

      const entry: MomentumEntry = {
        type: 'LIMIT',
        price: currentPrice * (direction === 'LONG' ? 1.001 : 0.999), // Small buffer
        slippageTolerance: 0.002, // 0.2%
        size: 0, // Will be calculated based on risk
        leverage: this.calculateOptimalLeverage(regime.metrics.volatilityRank),
      };

      const exits = this.calculateExits(
        direction,
        currentPrice,
        atr,
        support,
        momentum.strength
      );

      // Check risk-reward ratio
      const riskAmount = Math.abs(entry.price - exits.stopLoss);
      const avgReward = exits.takeProfits.reduce((sum, tp) => 
        sum + (Math.abs(tp.price - entry.price) * tp.percentage / 100), 0
      );
      const rrRatio = avgReward / riskAmount;

      if (rrRatio < config.strategy.momentumMinRrRatio) {
        logger.debug({ symbol, rrRatio }, 'Risk-reward ratio too low');
        return null;
      }

      const rationale = [
        `${breakout.type} breakout detected with ${breakout.strength.toFixed(0)}% strength`,
        `Volume ${volumeConfirmation.ratio.toFixed(1)}x above average`,
        `Momentum strength: ${momentum.strength.toFixed(0)}/100`,
        `Risk-reward ratio: ${rrRatio.toFixed(1)}:1`,
        `ATR-based stops for volatility protection`,
      ];

      const signal: MomentumSignal = {
        symbol,
        direction,
        strength: (breakout.strength + volumeConfirmation.strength + momentum.strength) / 3,
        entry,
        exits,
        confidence: Math.min(0.9, (breakout.confidence + volumeConfirmation.confidence) / 2),
        rationale,
      };

      return signal;
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to detect momentum');
      return null;
    }
  }

  private async fetchCandles(symbol: string, timeframe: string, limit: number): Promise<Candle[]> {
    // Use the public getKlines method
    const klines = await this.blofinClient.getKlines(
      symbol,
      timeframe,
      undefined,
      undefined,
      limit
    );

    return klines.map((kline) => ({
      timestamp: kline.timestamp,
      open: kline.open,
      high: kline.high,
      low: kline.low,
      close: kline.close,
      volume: kline.volume,
    }));
  }

  private detectBreakout(candles: Candle[], regime: MarketRegime): BreakoutSignal | null {
    const lookback = 20;
    const recent = candles.slice(-lookback);
    const current = candles[candles.length - 1];
    
    if (!current) return null;

    // Use regime's support/resistance if available
    if (regime.metrics.resistanceLevels.length > 0 && regime.metrics.supportLevels.length > 0) {
      const resistanceLevels = regime.metrics.resistanceLevels.filter(r => r > current.close);
      const supportLevels = regime.metrics.supportLevels.filter(s => s < current.close);
      
      if (resistanceLevels.length > 0) {
        const nearestResistance = Math.min(...resistanceLevels);
        
        // Check for resistance breakout
        if (current.close > nearestResistance && regime.type === 'TRENDING_UP') {
          const breakoutPct = ((current.close - nearestResistance) / nearestResistance) * 100;
        return {
          type: 'RESISTANCE',
          direction: 'LONG',
          level: nearestResistance,
          strength: Math.min(100, breakoutPct * 20),
          confidence: breakoutPct > 0.5 ? 0.8 : 0.6,
        };
      }

      }
      
      if (supportLevels.length > 0) {
        const nearestSupport = Math.max(...supportLevels);
        
        // Check for support breakdown
        if (current.close < nearestSupport && regime.type === 'TRENDING_DOWN') {
          const breakdownPct = ((nearestSupport - current.close) / nearestSupport) * 100;
        return {
          type: 'SUPPORT',
          direction: 'SHORT',
          level: nearestSupport,
          strength: Math.min(100, breakdownPct * 20),
          confidence: breakdownPct > 0.5 ? 0.8 : 0.6,
        };
        }
      }
    }

    // Fallback to recent high/low
    const recentHigh = Math.max(...recent.map(c => c.high));
    const recentLow = Math.min(...recent.map(c => c.low));
    const range = recentHigh - recentLow;

    if (current.close > recentHigh) {
      const strength = ((current.close - recentHigh) / range) * 100;
      return {
        type: 'RESISTANCE',
        direction: 'LONG',
        level: recentHigh,
        strength: Math.min(100, strength * 10),
        confidence: strength > 0.02 ? 0.7 : 0.5,
      };
    } else if (current.close < recentLow) {
      const strength = ((recentLow - current.close) / range) * 100;
      return {
        type: 'SUPPORT',
        direction: 'SHORT',
        level: recentLow,
        strength: Math.min(100, strength * 10),
        confidence: strength > 0.02 ? 0.7 : 0.5,
      };
    }

    return null;
  }

  private checkVolumeConfirmation(candles: Candle[]): VolumeSignal {
    const volumeMA = candles.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20;
    const current = candles[candles.length - 1];
    const currentVolume = current ? current.volume : 0;
    const ratio = volumeMA > 0 ? currentVolume / volumeMA : 0;

    return {
      confirmed: ratio > 1.5,
      ratio,
      strength: Math.min(100, (ratio - 1) * 50),
      confidence: ratio > 2 ? 0.9 : ratio > 1.5 ? 0.7 : 0.5,
    };
  }

  private calculateMomentum(candles: Candle[]): MomentumIndicator {
    // RSI calculation
    const rsi = this.calculateRSI(candles, 14);

    // Rate of change
    const roc = this.calculateROC(candles, 10);

    // MACD
    const macd = this.calculateMACD(candles);

    // Combine signals
    let strength = 0;

    // RSI contribution
    if (rsi > 70) strength += 30; // Overbought momentum
    else if (rsi > 50) strength += 20; // Bullish momentum
    else if (rsi < 30) strength += 30; // Oversold momentum
    else if (rsi < 50) strength += 20; // Bearish momentum

    // ROC contribution
    if (Math.abs(roc) > 5) strength += 30;
    else if (Math.abs(roc) > 2) strength += 20;
    else if (Math.abs(roc) > 1) strength += 10;

    // MACD contribution
    if (macd.histogram > 0 && macd.signal > 0) strength += 40;
    else if (macd.histogram > 0) strength += 20;

    return {
      rsi,
      roc,
      macd,
      strength: Math.min(100, strength),
    };
  }

  private calculateRSI(candles: Candle[], period: number): number {
    if (candles.length < period + 1) return 50;

    const gains: number[] = [];
    const losses: number[] = [];

    for (let i = 1; i < candles.length; i++) {
      const current = candles[i];
      const prev = candles[i - 1];
      if (!current || !prev) continue;
      
      const change = current.close - prev.close;
      gains.push(change > 0 ? change : 0);
      losses.push(change < 0 ? Math.abs(change) : 0);
    }

    const avgGain = gains.slice(-period).reduce((sum, g) => sum + g, 0) / period;
    const avgLoss = losses.slice(-period).reduce((sum, l) => sum + l, 0) / period;

    if (avgLoss === 0) return 100;

    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }

  private calculateROC(candles: Candle[], period: number): number {
    if (candles.length < period + 1) return 0;

    const current = candles[candles.length - 1];
    const past = candles[candles.length - period - 1];
    
    if (!current || !past || past.close === 0) return 0;

    return ((current.close - past.close) / past.close) * 100;
  }

  private calculateMACD(candles: Candle[]): { value: number; signal: number; histogram: number } {
    const closes = candles.map(c => c.close);

    const ema12 = this.calculateEMA(closes, 12);
    const ema26 = this.calculateEMA(closes, 26);
    const macdLine = ema12 - ema26;

    // Simplified signal line (9-period EMA of MACD)
    const macdHistory: number[] = [];
    for (let i = 26; i < closes.length; i++) {
      const ema12Val = this.calculateEMA(closes.slice(0, i + 1), 12);
      const ema26Val = this.calculateEMA(closes.slice(0, i + 1), 26);
      macdHistory.push(ema12Val - ema26Val);
    }

    const signalLine = this.calculateEMA(macdHistory, 9);
    const histogram = macdLine - signalLine;

    return {
      value: macdLine,
      signal: signalLine,
      histogram,
    };
  }

  private calculateEMA(values: number[], period: number): number {
    if (values.length < period) return values[values.length - 1] || 0;

    const multiplier = 2 / (period + 1);
    let ema = values.slice(0, period).reduce((sum, val) => sum + val, 0) / period;

    for (let i = period; i < values.length; i++) {
      const value = values[i];
      if (value !== undefined) {
        ema = (value - ema) * multiplier + ema;
      }
    }

    return ema;
  }

  private findSupportResistance(candles: Candle[]): SupportResistance {
    const pivots: number[] = [];
    const lookback = 5;

    // Find pivot points
    for (let i = lookback; i < candles.length - lookback; i++) {
      const slice = candles.slice(i - lookback, i + lookback + 1);
      const current = candles[i];

      if (!current) continue;
      
      // Check if local high
      const isHigh = slice.every(c => c && c.high <= current.high);
      if (isHigh) pivots.push(current.high);

      // Check if local low
      const isLow = slice.every(c => c && c.low >= current.low);
      if (isLow) pivots.push(current.low);
    }

    // Calculate pivot point
    const lastCandle = candles[candles.length - 1];
    if (!lastCandle) {
      return { support: [], resistance: [], pivotPoint: 0 };
    }
    const pivotPoint = (lastCandle.high + lastCandle.low + lastCandle.close) / 3;

    // Separate into support and resistance
    const support = pivots.filter(p => p < pivotPoint).sort((a, b) => b - a).slice(0, 3);
    const resistance = pivots.filter(p => p > pivotPoint).sort((a, b) => a - b).slice(0, 3);

    return {
      support,
      resistance,
      pivotPoint,
    };
  }

  private calculateOptimalLeverage(volatilityRank: number): number {
    // Conservative leverage based on volatility
    if (volatilityRank > 80) return 1;
    if (volatilityRank > 60) return 2;
    if (volatilityRank > 40) return 3;
    if (volatilityRank > 20) return 4;
    return 5;
  }

  private calculateExits(
    direction: 'LONG' | 'SHORT',
    entryPrice: number,
    atr: number,
    support: SupportResistance,
    momentumStrength: number
  ): MomentumExits {
    const isLong = direction === 'LONG';

    // Stop loss: 1.5 ATR from entry
    const stopLoss = isLong ? entryPrice - atr * 1.5 : entryPrice + atr * 1.5;

    // Take profits: Multiple levels based on R:R
    const riskAmount = Math.abs(entryPrice - stopLoss);
    const takeProfits: TakeProfitLevel[] = [
      {
        price: isLong
          ? entryPrice + riskAmount * 1.5
          : entryPrice - riskAmount * 1.5,
        percentage: 30,
        rationale: '1.5R - Secure initial profits',
      },
      {
        price: isLong
          ? entryPrice + riskAmount * 2.5
          : entryPrice - riskAmount * 2.5,
        percentage: 40,
        rationale: '2.5R - Core profit target',
      },
      {
        price: isLong
          ? entryPrice + riskAmount * 4
          : entryPrice - riskAmount * 4,
        percentage: 30,
        rationale: '4R - Runner for extended move',
      },
    ];

    // Adjust take profits based on support/resistance
    if (isLong && support.resistance.length > 0) {
      const nearestResistance = support.resistance.find(r => r > entryPrice);
      const tp1 = takeProfits[1];
      if (nearestResistance && tp1 && nearestResistance < tp1.price) {
        tp1.price = nearestResistance * 0.995; // Just below resistance
      }
    } else if (!isLong && support.support.length > 0) {
      const nearestSupport = support.support.find(s => s < entryPrice);
      const tp1 = takeProfits[1];
      if (nearestSupport && tp1 && nearestSupport > tp1.price) {
        tp1.price = nearestSupport * 1.005; // Just above support
      }
    }

    // Trailing stop for strong momentum
    let trailingStop: TrailingStopConfig | undefined;

    if (momentumStrength > 70) {
      trailingStop = {
        activation: isLong
          ? entryPrice + riskAmount * 1.5
          : entryPrice - riskAmount * 1.5,
        distance: atr * 0.75,
        step: atr * 0.25,
      };
    }

    return {
      stopLoss,
      takeProfits,
      trailingStop,
    };
  }
}