import * as TI from 'technicalindicators';
import * as ss from 'simple-statistics';

export interface OHLCV {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TechnicalFeatures {
  // Price-based features
  returns: number[];
  logReturns: number[];
  volatility: number;
  skewness: number;
  kurtosis: number;
  
  // Technical indicators
  rsi: number;
  macd: {
    MACD: number;
    signal: number;
    histogram: number;
  };
  bollingerBands: {
    upper: number;
    middle: number;
    lower: number;
    percentB: number;
    bandwidth: number;
  };
  atr: number;
  adx: number;
  stochastic: {
    k: number;
    d: number;
  };
  
  // Volume features
  volumeMA: number;
  volumeRatio: number;
  obv: number;
  vwap: number;
  
  // Market structure
  supportLevels: number[];
  resistanceLevels: number[];
  trendStrength: number;
  pricePosition: number; // Position within day's range
  
  // Microstructure
  spread: number;
  bidAskImbalance: number;
}

export class FeatureEngineer {
  constructor(private lookbackPeriod: number = 100) {}

  /**
   * Calculate all technical features from OHLCV data
   */
  async calculateFeatures(data: OHLCV[]): Promise<TechnicalFeatures> {
    if (data.length < this.lookbackPeriod) {
      throw new Error(`Insufficient data: need at least ${this.lookbackPeriod} candles`);
    }

    const closes = data.map(d => d.close);
    const highs = data.map(d => d.high);
    const lows = data.map(d => d.low);
    const volumes = data.map(d => d.volume);

    // Calculate returns
    const returns = this.calculateReturns(closes);
    const logReturns = this.calculateLogReturns(closes);

    // Price statistics
    const volatility = ss.standardDeviation(returns);
    const skewness = this.calculateSkewness(returns);
    const kurtosis = this.calculateKurtosis(returns);

    // Technical indicators
    const rsi = this.calculateRSI(closes);
    const macd = this.calculateMACD(closes);
    const bollingerBands = this.calculateBollingerBands(closes);
    const atr = this.calculateATR(highs, lows, closes);
    const adx = this.calculateADX(highs, lows, closes);
    const stochastic = this.calculateStochastic(highs, lows, closes);

    // Volume features
    const volumeMA = ss.mean(volumes.slice(-20));
    const volumeRatio = volumes[volumes.length - 1] / volumeMA;
    const obv = this.calculateOBV(closes, volumes);
    const vwap = this.calculateVWAP(data);

    // Market structure
    const { support, resistance } = this.findSupportResistance(data);
    const trendStrength = this.calculateTrendStrength(closes);
    const pricePosition = this.calculatePricePosition(data[data.length - 1]);

    // Microstructure (simplified for MVP)
    const spread = this.estimateSpread(data);
    const bidAskImbalance = this.estimateBidAskImbalance(data);

    return {
      returns,
      logReturns,
      volatility,
      skewness,
      kurtosis,
      rsi,
      macd,
      bollingerBands,
      atr,
      adx,
      stochastic,
      volumeMA,
      volumeRatio,
      obv,
      vwap,
      supportLevels: support,
      resistanceLevels: resistance,
      trendStrength,
      pricePosition,
      spread,
      bidAskImbalance
    };
  }

  /**
   * Normalize features for ML models
   */
  normalizeFeatures(features: TechnicalFeatures): number[] {
    const featureVector = [
      features.volatility,
      features.skewness,
      features.kurtosis,
      features.rsi / 100, // Normalize RSI to 0-1
      features.macd.histogram,
      features.bollingerBands.percentB,
      features.bollingerBands.bandwidth,
      features.atr,
      features.adx / 100, // Normalize ADX to 0-1
      features.stochastic.k / 100,
      features.stochastic.d / 100,
      features.volumeRatio,
      features.trendStrength,
      features.pricePosition,
      features.spread,
      features.bidAskImbalance
    ];

    // Z-score normalization
    const mean = ss.mean(featureVector);
    const std = ss.standardDeviation(featureVector);
    
    return featureVector.map(v => (v - mean) / (std || 1));
  }

  private calculateReturns(prices: number[]): number[] {
    const returns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
    }
    return returns;
  }

  private calculateLogReturns(prices: number[]): number[] {
    const returns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.log(prices[i] / prices[i - 1]));
    }
    return returns;
  }

  private calculateSkewness(data: number[]): number {
    const mean = ss.mean(data);
    const std = ss.standardDeviation(data);
    const n = data.length;
    
    const m3 = data.reduce((sum, x) => sum + Math.pow(x - mean, 3), 0) / n;
    return m3 / Math.pow(std, 3);
  }

  private calculateKurtosis(data: number[]): number {
    const mean = ss.mean(data);
    const std = ss.standardDeviation(data);
    const n = data.length;
    
    const m4 = data.reduce((sum, x) => sum + Math.pow(x - mean, 4), 0) / n;
    return m4 / Math.pow(std, 4) - 3; // Excess kurtosis
  }

  private calculateRSI(prices: number[], period: number = 14): number {
    const rsiResult = TI.RSI.calculate({
      values: prices,
      period
    });
    return rsiResult[rsiResult.length - 1] || 50;
  }

  private calculateMACD(prices: number[]) {
    const macdResult = TI.MACD.calculate({
      values: prices,
      fastPeriod: 12,
      slowPeriod: 26,
      signalPeriod: 9,
      SimpleMAOscillator: false,
      SimpleMASignal: false
    });
    
    const lastMACD = macdResult[macdResult.length - 1];
    return {
      MACD: lastMACD?.MACD || 0,
      signal: lastMACD?.signal || 0,
      histogram: lastMACD?.histogram || 0
    };
  }

  private calculateBollingerBands(prices: number[], period: number = 20, stdDev: number = 2) {
    const bbResult = TI.BollingerBands.calculate({
      period,
      values: prices,
      stdDev
    });
    
    const lastBB = bbResult[bbResult.length - 1];
    const currentPrice = prices[prices.length - 1];
    
    const upper = lastBB?.upper || currentPrice;
    const middle = lastBB?.middle || currentPrice;
    const lower = lastBB?.lower || currentPrice;
    
    const percentB = (currentPrice - lower) / (upper - lower);
    const bandwidth = (upper - lower) / middle;
    
    return { upper, middle, lower, percentB, bandwidth };
  }

  private calculateATR(highs: number[], lows: number[], closes: number[], period: number = 14): number {
    const atrResult = TI.ATR.calculate({
      high: highs,
      low: lows,
      close: closes,
      period
    });
    return atrResult[atrResult.length - 1] || 0;
  }

  private calculateADX(highs: number[], lows: number[], closes: number[], period: number = 14): number {
    const adxResult = TI.ADX.calculate({
      high: highs,
      low: lows,
      close: closes,
      period
    });
    return adxResult[adxResult.length - 1]?.adx || 0;
  }

  private calculateStochastic(highs: number[], lows: number[], closes: number[]) {
    const stochResult = TI.Stochastic.calculate({
      high: highs,
      low: lows,
      close: closes,
      period: 14,
      signalPeriod: 3
    });
    
    const lastStoch = stochResult[stochResult.length - 1];
    return {
      k: lastStoch?.k || 50,
      d: lastStoch?.d || 50
    };
  }

  private calculateOBV(closes: number[], volumes: number[]): number {
    const obvResult = TI.OBV.calculate({
      close: closes,
      volume: volumes
    });
    return obvResult[obvResult.length - 1] || 0;
  }

  private calculateVWAP(data: OHLCV[]): number {
    const typicalPrices = data.map(d => (d.high + d.low + d.close) / 3);
    const pv = typicalPrices.map((p, i) => p * data[i].volume);
    const totalPV = pv.reduce((sum, v) => sum + v, 0);
    const totalVolume = data.reduce((sum, d) => sum + d.volume, 0);
    return totalVolume > 0 ? totalPV / totalVolume : data[data.length - 1].close;
  }

  private findSupportResistance(data: OHLCV[]): { support: number[]; resistance: number[] } {
    const pivots: number[] = [];
    
    // Find pivot points (simplified)
    for (let i = 2; i < data.length - 2; i++) {
      const isHighPivot = data[i].high > data[i - 1].high && 
                          data[i].high > data[i - 2].high &&
                          data[i].high > data[i + 1].high && 
                          data[i].high > data[i + 2].high;
      
      const isLowPivot = data[i].low < data[i - 1].low && 
                         data[i].low < data[i - 2].low &&
                         data[i].low < data[i + 1].low && 
                         data[i].low < data[i + 2].low;
      
      if (isHighPivot) pivots.push(data[i].high);
      if (isLowPivot) pivots.push(data[i].low);
    }
    
    // Cluster pivots to find levels
    const currentPrice = data[data.length - 1].close;
    const support = pivots.filter(p => p < currentPrice).sort((a, b) => b - a).slice(0, 3);
    const resistance = pivots.filter(p => p > currentPrice).sort((a, b) => a - b).slice(0, 3);
    
    return { support, resistance };
  }

  private calculateTrendStrength(prices: number[]): number {
    // Use linear regression slope as trend strength
    const x = Array.from({ length: prices.length }, (_, i) => i);
    const regression = ss.linearRegression([x, prices]);
    const slope = regression.m;
    
    // Normalize slope by price level
    const avgPrice = ss.mean(prices);
    return slope / avgPrice;
  }

  private calculatePricePosition(candle: OHLCV): number {
    // Position of close within the day's range
    const range = candle.high - candle.low;
    if (range === 0) return 0.5;
    return (candle.close - candle.low) / range;
  }

  private estimateSpread(data: OHLCV[]): number {
    // Simplified spread estimation using high-low
    const lastCandle = data[data.length - 1];
    const avgPrice = (lastCandle.high + lastCandle.low) / 2;
    return (lastCandle.high - lastCandle.low) / avgPrice;
  }

  private estimateBidAskImbalance(data: OHLCV[]): number {
    // Simplified imbalance using close position in range
    const lastCandle = data[data.length - 1];
    const position = this.calculatePricePosition(lastCandle);
    return position - 0.5; // -0.5 to 0.5, positive means buying pressure
  }
}