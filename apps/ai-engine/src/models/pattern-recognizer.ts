import { OHLCV } from '../data/feature-engineer';

export interface PatternResult {
  pattern: ChartPattern;
  confidence: number;
  priceTargets: number[];
  timeframe: string;
  description: string;
}

export type ChartPattern = 
  | 'flag'
  | 'triangle'
  | 'channel'
  | 'head_shoulders'
  | 'double_top'
  | 'double_bottom'
  | 'wedge'
  | 'none';

/**
 * Pattern recognition using technical analysis rules
 */
export class PatternRecognizer {
  constructor(private minConfidence: number = 0.7) {}

  /**
   * Detect all patterns in the price data
   */
  async detectPatterns(data: OHLCV[]): Promise<PatternResult[]> {
    const patterns: PatternResult[] = [];
    
    // Check for each pattern type
    const flag = this.detectFlag(data);
    if (flag.confidence >= this.minConfidence) patterns.push(flag);
    
    const triangle = this.detectTriangle(data);
    if (triangle.confidence >= this.minConfidence) patterns.push(triangle);
    
    const channel = this.detectChannel(data);
    if (channel.confidence >= this.minConfidence) patterns.push(channel);
    
    const headShoulders = this.detectHeadShoulders(data);
    if (headShoulders.confidence >= this.minConfidence) patterns.push(headShoulders);
    
    const doubleTop = this.detectDoubleTop(data);
    if (doubleTop.confidence >= this.minConfidence) patterns.push(doubleTop);
    
    const doubleBottom = this.detectDoubleBottom(data);
    if (doubleBottom.confidence >= this.minConfidence) patterns.push(doubleBottom);
    
    const wedge = this.detectWedge(data);
    if (wedge.confidence >= this.minConfidence) patterns.push(wedge);
    
    // Sort by confidence
    patterns.sort((a, b) => b.confidence - a.confidence);
    
    return patterns;
  }

  /**
   * Detect flag pattern
   */
  private detectFlag(data: OHLCV[]): PatternResult {
    const prices = data.map(d => d.close);
    const n = prices.length;
    
    // Look for strong trend followed by consolidation
    const trendPeriod = Math.floor(n * 0.3);
    const flagPeriod = Math.floor(n * 0.2);
    
    // Calculate trend before flag
    const trendPrices = prices.slice(n - trendPeriod - flagPeriod, n - flagPeriod);
    const trendSlope = this.calculateSlope(trendPrices);
    
    // Calculate flag consolidation
    const flagPrices = prices.slice(n - flagPeriod);
    const flagVolatility = this.calculateVolatility(flagPrices);
    const flagSlope = this.calculateSlope(flagPrices);
    
    // Flag criteria
    const strongTrend = Math.abs(trendSlope) > 0.02;
    const consolidation = flagVolatility < 0.01;
    const counterTrend = Math.sign(flagSlope) !== Math.sign(trendSlope);
    
    let confidence = 0;
    if (strongTrend) confidence += 0.4;
    if (consolidation) confidence += 0.3;
    if (counterTrend) confidence += 0.3;
    
    // Calculate price target
    const flagHeight = Math.abs(trendPrices[trendPrices.length - 1] - trendPrices[0]);
    const currentPrice = prices[n - 1];
    const target = trendSlope > 0 ? 
      currentPrice + flagHeight : 
      currentPrice - flagHeight;
    
    return {
      pattern: 'flag',
      confidence,
      priceTargets: [target],
      timeframe: `${trendPeriod + flagPeriod} candles`,
      description: `${trendSlope > 0 ? 'Bullish' : 'Bearish'} flag pattern detected`
    };
  }

  /**
   * Detect triangle pattern (ascending, descending, or symmetrical)
   */
  private detectTriangle(data: OHLCV[]): PatternResult {
    const highs = data.map(d => d.high);
    const lows = data.map(d => d.low);
    const n = data.length;
    
    // Find peaks and troughs
    const peaks = this.findPeaks(highs);
    const troughs = this.findTroughs(lows);
    
    if (peaks.length < 2 || troughs.length < 2) {
      return this.createEmptyPattern('triangle');
    }
    
    // Calculate trendlines
    const upperTrendSlope = this.calculateSlope(peaks.map(p => p.value));
    const lowerTrendSlope = this.calculateSlope(troughs.map(t => t.value));
    
    // Determine triangle type
    let triangleType = '';
    let confidence = 0;
    
    const convergence = Math.abs(upperTrendSlope - lowerTrendSlope) < 0.01;
    
    if (upperTrendSlope < -0.001 && Math.abs(lowerTrendSlope) < 0.001) {
      triangleType = 'descending';
      confidence = 0.8;
    } else if (upperTrendSlope > 0.001 && Math.abs(lowerTrendSlope) < 0.001) {
      triangleType = 'ascending';
      confidence = 0.8;
    } else if (convergence) {
      triangleType = 'symmetrical';
      confidence = 0.7;
    }
    
    // Calculate breakout target
    const triangleHeight = peaks[0].value - troughs[0].value;
    const currentPrice = data[n - 1].close;
    const target = triangleType === 'ascending' ?
      currentPrice + triangleHeight :
      currentPrice - triangleHeight;
    
    return {
      pattern: 'triangle',
      confidence,
      priceTargets: [target],
      timeframe: `${n} candles`,
      description: `${triangleType} triangle pattern`
    };
  }

  /**
   * Detect channel pattern
   */
  private detectChannel(data: OHLCV[]): PatternResult {
    const highs = data.map(d => d.high);
    const lows = data.map(d => d.low);
    const prices = data.map(d => d.close);
    
    // Calculate parallel trendlines
    const upperSlope = this.calculateSlope(highs);
    const lowerSlope = this.calculateSlope(lows);
    
    // Check if slopes are parallel
    const parallel = Math.abs(upperSlope - lowerSlope) < 0.002;
    
    // Calculate channel width consistency
    const channelWidths = highs.map((h, i) => h - lows[i]);
    const avgWidth = channelWidths.reduce((a, b) => a + b, 0) / channelWidths.length;
    const widthStdDev = Math.sqrt(
      channelWidths.reduce((sum, w) => sum + Math.pow(w - avgWidth, 2), 0) / channelWidths.length
    );
    const consistent = widthStdDev / avgWidth < 0.1;
    
    let confidence = 0;
    if (parallel) confidence += 0.5;
    if (consistent) confidence += 0.5;
    
    // Price targets at channel boundaries
    const currentPrice = prices[prices.length - 1];
    const upperTarget = currentPrice + avgWidth / 2;
    const lowerTarget = currentPrice - avgWidth / 2;
    
    return {
      pattern: 'channel',
      confidence,
      priceTargets: [upperTarget, lowerTarget],
      timeframe: `${data.length} candles`,
      description: upperSlope > 0.001 ? 'Ascending channel' : 
                   upperSlope < -0.001 ? 'Descending channel' : 'Horizontal channel'
    };
  }

  /**
   * Detect head and shoulders pattern
   */
  private detectHeadShoulders(data: OHLCV[]): PatternResult {
    const prices = data.map(d => d.close);
    const peaks = this.findPeaks(prices);
    
    if (peaks.length < 3) {
      return this.createEmptyPattern('head_shoulders');
    }
    
    // Look for three peaks with middle one highest
    let confidence = 0;
    let isHeadShoulders = false;
    
    for (let i = 0; i < peaks.length - 2; i++) {
      const leftShoulder = peaks[i].value;
      const head = peaks[i + 1].value;
      const rightShoulder = peaks[i + 2].value;
      
      // Check if head is higher than shoulders
      if (head > leftShoulder && head > rightShoulder) {
        // Check if shoulders are roughly equal
        const shoulderSymmetry = Math.abs(leftShoulder - rightShoulder) / head < 0.05;
        
        if (shoulderSymmetry) {
          isHeadShoulders = true;
          confidence = 0.85;
          
          // Calculate neckline and target
          const neckline = (leftShoulder + rightShoulder) / 2;
          const patternHeight = head - neckline;
          const target = neckline - patternHeight;
          
          return {
            pattern: 'head_shoulders',
            confidence,
            priceTargets: [target],
            timeframe: `${peaks[i + 2].index - peaks[i].index} candles`,
            description: 'Head and shoulders reversal pattern'
          };
        }
      }
    }
    
    return this.createEmptyPattern('head_shoulders');
  }

  /**
   * Detect double top pattern
   */
  private detectDoubleTop(data: OHLCV[]): PatternResult {
    const prices = data.map(d => d.close);
    const peaks = this.findPeaks(prices);
    
    if (peaks.length < 2) {
      return this.createEmptyPattern('double_top');
    }
    
    // Look for two similar peaks
    for (let i = 0; i < peaks.length - 1; i++) {
      const peak1 = peaks[i].value;
      const peak2 = peaks[i + 1].value;
      
      // Check if peaks are similar
      const similarity = Math.abs(peak1 - peak2) / Math.max(peak1, peak2) < 0.03;
      
      if (similarity) {
        // Find valley between peaks
        const valleyStart = peaks[i].index;
        const valleyEnd = peaks[i + 1].index;
        const valleyPrices = prices.slice(valleyStart, valleyEnd);
        const valley = Math.min(...valleyPrices);
        
        // Calculate pattern height and target
        const patternHeight = Math.max(peak1, peak2) - valley;
        const target = valley - patternHeight;
        
        return {
          pattern: 'double_top',
          confidence: 0.8,
          priceTargets: [target],
          timeframe: `${valleyEnd - valleyStart} candles`,
          description: 'Double top reversal pattern'
        };
      }
    }
    
    return this.createEmptyPattern('double_top');
  }

  /**
   * Detect double bottom pattern
   */
  private detectDoubleBottom(data: OHLCV[]): PatternResult {
    const prices = data.map(d => d.close);
    const troughs = this.findTroughs(prices);
    
    if (troughs.length < 2) {
      return this.createEmptyPattern('double_bottom');
    }
    
    // Look for two similar troughs
    for (let i = 0; i < troughs.length - 1; i++) {
      const trough1 = troughs[i].value;
      const trough2 = troughs[i + 1].value;
      
      // Check if troughs are similar
      const similarity = Math.abs(trough1 - trough2) / Math.min(trough1, trough2) < 0.03;
      
      if (similarity) {
        // Find peak between troughs
        const peakStart = troughs[i].index;
        const peakEnd = troughs[i + 1].index;
        const peakPrices = prices.slice(peakStart, peakEnd);
        const peak = Math.max(...peakPrices);
        
        // Calculate pattern height and target
        const patternHeight = peak - Math.min(trough1, trough2);
        const target = peak + patternHeight;
        
        return {
          pattern: 'double_bottom',
          confidence: 0.8,
          priceTargets: [target],
          timeframe: `${peakEnd - peakStart} candles`,
          description: 'Double bottom reversal pattern'
        };
      }
    }
    
    return this.createEmptyPattern('double_bottom');
  }

  /**
   * Detect wedge pattern
   */
  private detectWedge(data: OHLCV[]): PatternResult {
    const highs = data.map(d => d.high);
    const lows = data.map(d => d.low);
    const prices = data.map(d => d.close);
    
    // Calculate trendlines
    const upperSlope = this.calculateSlope(highs);
    const lowerSlope = this.calculateSlope(lows);
    
    // Check for convergence
    const converging = Math.abs(upperSlope - lowerSlope) > 0.001 &&
                      Math.sign(upperSlope) === Math.sign(lowerSlope);
    
    if (!converging) {
      return this.createEmptyPattern('wedge');
    }
    
    // Determine wedge type
    const risingWedge = upperSlope > 0 && lowerSlope > 0;
    const fallingWedge = upperSlope < 0 && lowerSlope < 0;
    
    let confidence = 0.75;
    const currentPrice = prices[prices.length - 1];
    
    // Calculate breakout target
    const wedgeHeight = highs[0] - lows[0];
    const target = risingWedge ? 
      currentPrice - wedgeHeight : 
      currentPrice + wedgeHeight;
    
    return {
      pattern: 'wedge',
      confidence,
      priceTargets: [target],
      timeframe: `${data.length} candles`,
      description: risingWedge ? 'Rising wedge (bearish)' : 'Falling wedge (bullish)'
    };
  }

  /**
   * Helper: Find peaks in price data
   */
  private findPeaks(prices: number[]): Array<{index: number, value: number}> {
    const peaks: Array<{index: number, value: number}> = [];
    
    for (let i = 2; i < prices.length - 2; i++) {
      if (prices[i] > prices[i - 1] && prices[i] > prices[i - 2] &&
          prices[i] > prices[i + 1] && prices[i] > prices[i + 2]) {
        peaks.push({ index: i, value: prices[i] });
      }
    }
    
    return peaks;
  }

  /**
   * Helper: Find troughs in price data
   */
  private findTroughs(prices: number[]): Array<{index: number, value: number}> {
    const troughs: Array<{index: number, value: number}> = [];
    
    for (let i = 2; i < prices.length - 2; i++) {
      if (prices[i] < prices[i - 1] && prices[i] < prices[i - 2] &&
          prices[i] < prices[i + 1] && prices[i] < prices[i + 2]) {
        troughs.push({ index: i, value: prices[i] });
      }
    }
    
    return troughs;
  }

  /**
   * Helper: Calculate linear regression slope
   */
  private calculateSlope(values: number[]): number {
    const n = values.length;
    const x = Array.from({ length: n }, (_, i) => i);
    
    const sumX = x.reduce((a, b) => a + b, 0);
    const sumY = values.reduce((a, b) => a + b, 0);
    const sumXY = x.reduce((sum, xi, i) => sum + xi * values[i], 0);
    const sumX2 = x.reduce((sum, xi) => sum + xi * xi, 0);
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const avgPrice = sumY / n;
    
    // Normalize slope by average price
    return slope / avgPrice;
  }

  /**
   * Helper: Calculate price volatility
   */
  private calculateVolatility(prices: number[]): number {
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
    }
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    
    return Math.sqrt(variance);
  }

  /**
   * Helper: Create empty pattern result
   */
  private createEmptyPattern(pattern: ChartPattern): PatternResult {
    return {
      pattern,
      confidence: 0,
      priceTargets: [],
      timeframe: '',
      description: `No ${pattern} pattern detected`
    };
  }
}