import { FeatureEngineer, OHLCV, TechnicalFeatures } from '../data/feature-engineer';
import { RandomForestClassifier, Signal, Prediction } from '../models/signal-classifier';
import { GradientBoostingRegressor, PricePrediction } from '../models/price-predictor';
import { PatternRecognizer, PatternResult } from '../models/pattern-recognizer';

export interface AISignal {
  symbol: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  strength: 'STRONG' | 'MODERATE' | 'WEAK';
  reasons: string[];
  features: {
    technicals: Partial<TechnicalFeatures>;
    patterns: PatternResult[];
  };
  predictions: {
    classification: Prediction;
    regression: PricePrediction;
  };
  riskScore: number;
  suggestedEntry?: number;
  suggestedStopLoss?: number;
  suggestedTakeProfit?: number;
  timeHorizon: string;
  timestamp: Date;
}

export interface MarketRegime {
  type: 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING' | 'VOLATILE';
  confidence: number;
  characteristics: {
    trendStrength: number;
    volatility: number;
    volume: 'HIGH' | 'NORMAL' | 'LOW';
  };
}

/**
 * Main signal generator combining all ML models
 */
export class SignalGenerator {
  private featureEngineer: FeatureEngineer;
  private classifier: RandomForestClassifier;
  private regressor: GradientBoostingRegressor;
  private patternRecognizer: PatternRecognizer;
  
  constructor(
    private confidenceThreshold: number = 0.7,
    private riskThreshold: number = 0.3
  ) {
    this.featureEngineer = new FeatureEngineer();
    this.classifier = new RandomForestClassifier();
    this.regressor = new GradientBoostingRegressor();
    this.patternRecognizer = new PatternRecognizer();
  }

  /**
   * Generate AI trading signal
   */
  async generateSignal(
    symbol: string,
    data: OHLCV[],
    userRiskProfile: 'conservative' | 'moderate' | 'aggressive' = 'moderate'
  ): Promise<AISignal> {
    // Calculate features
    const features = await this.featureEngineer.calculateFeatures(data);
    const normalizedFeatures = this.featureEngineer.normalizeFeatures(features);
    
    // Get predictions from models
    const [classification, regression, patterns] = await Promise.all([
      this.classifier.predict(normalizedFeatures),
      this.regressor.predict(normalizedFeatures),
      this.patternRecognizer.detectPatterns(data)
    ]);
    
    // Detect market regime
    const regime = this.detectMarketRegime(features, data);
    
    // Ensemble voting
    const ensembleSignal = this.ensembleVote(classification, regression, patterns, regime);
    
    // Calculate risk score
    const riskScore = this.calculateRiskScore(features, regime, ensembleSignal.confidence);
    
    // Adjust for user risk profile
    const adjustedSignal = this.adjustForRiskProfile(ensembleSignal, riskScore, userRiskProfile);
    
    // Generate entry/exit points
    const currentPrice = data[data.length - 1].close;
    const { entry, stopLoss, takeProfit } = this.calculateEntryExit(
      currentPrice,
      adjustedSignal.action,
      features.atr,
      patterns,
      userRiskProfile
    );
    
    // Build explanation
    const reasons = this.buildExplanation(
      classification,
      regression,
      patterns,
      features,
      regime
    );
    
    return {
      symbol,
      action: adjustedSignal.action,
      confidence: adjustedSignal.confidence,
      strength: this.getSignalStrength(adjustedSignal.confidence),
      reasons,
      features: {
        technicals: {
          rsi: features.rsi,
          macd: features.macd,
          bollingerBands: features.bollingerBands,
          atr: features.atr,
          adx: features.adx,
          volatility: features.volatility,
          trendStrength: features.trendStrength
        },
        patterns
      },
      predictions: {
        classification,
        regression
      },
      riskScore,
      suggestedEntry: entry,
      suggestedStopLoss: stopLoss,
      suggestedTakeProfit: takeProfit,
      timeHorizon: '24 hours',
      timestamp: new Date()
    };
  }

  /**
   * Detect current market regime
   */
  detectMarketRegime(features: TechnicalFeatures, data: OHLCV[]): MarketRegime {
    const { trendStrength, volatility, adx } = features;
    const volumeMA = features.volumeMA;
    const currentVolume = data[data.length - 1].volume;
    
    let type: MarketRegime['type'];
    let confidence = 0;
    
    // Determine regime based on indicators
    if (adx > 25) {
      // Strong trend
      if (trendStrength > 0.01) {
        type = 'TRENDING_UP';
        confidence = Math.min(adx / 50 + Math.abs(trendStrength) * 10, 1);
      } else if (trendStrength < -0.01) {
        type = 'TRENDING_DOWN';
        confidence = Math.min(adx / 50 + Math.abs(trendStrength) * 10, 1);
      } else {
        type = 'RANGING';
        confidence = 0.5;
      }
    } else if (volatility > 0.03) {
      type = 'VOLATILE';
      confidence = Math.min(volatility * 20, 1);
    } else {
      type = 'RANGING';
      confidence = 0.7;
    }
    
    // Determine volume characteristic
    let volume: 'HIGH' | 'NORMAL' | 'LOW';
    if (currentVolume > volumeMA * 1.5) {
      volume = 'HIGH';
    } else if (currentVolume < volumeMA * 0.5) {
      volume = 'LOW';
    } else {
      volume = 'NORMAL';
    }
    
    return {
      type,
      confidence,
      characteristics: {
        trendStrength: Math.abs(trendStrength),
        volatility,
        volume
      }
    };
  }

  /**
   * Ensemble voting from multiple models
   */
  private ensembleVote(
    classification: Prediction,
    regression: PricePrediction,
    patterns: PatternResult[],
    regime: MarketRegime
  ): { action: 'BUY' | 'SELL' | 'HOLD', confidence: number } {
    const votes = { BUY: 0, SELL: 0, HOLD: 0 };
    const weights = { BUY: 0, SELL: 0, HOLD: 0 };
    
    // Classification model vote
    if (classification.signal === 'BUY') {
      votes.BUY++;
      weights.BUY += classification.confidence;
    } else if (classification.signal === 'SELL') {
      votes.SELL++;
      weights.SELL += classification.confidence;
    } else {
      votes.HOLD++;
      weights.HOLD += classification.confidence;
    }
    
    // Regression model vote
    if (regression.direction === 'UP' && regression.magnitude > 0.01) {
      votes.BUY++;
      weights.BUY += regression.confidence;
    } else if (regression.direction === 'DOWN' && regression.magnitude > 0.01) {
      votes.SELL++;
      weights.SELL += regression.confidence;
    } else {
      votes.HOLD++;
      weights.HOLD += 0.5;
    }
    
    // Pattern-based vote
    if (patterns.length > 0) {
      const topPattern = patterns[0];
      if (['double_bottom', 'falling_wedge', 'flag'].includes(topPattern.pattern) && 
          topPattern.confidence > 0.7) {
        votes.BUY++;
        weights.BUY += topPattern.confidence;
      } else if (['double_top', 'rising_wedge', 'head_shoulders'].includes(topPattern.pattern) && 
                 topPattern.confidence > 0.7) {
        votes.SELL++;
        weights.SELL += topPattern.confidence;
      }
    }
    
    // Regime-based adjustment
    if (regime.type === 'TRENDING_UP') {
      weights.BUY *= 1.2;
      weights.SELL *= 0.8;
    } else if (regime.type === 'TRENDING_DOWN') {
      weights.SELL *= 1.2;
      weights.BUY *= 0.8;
    } else if (regime.type === 'VOLATILE') {
      weights.HOLD *= 1.3;
    }
    
    // Get weighted vote
    const maxWeight = Math.max(weights.BUY, weights.SELL, weights.HOLD);
    let action: 'BUY' | 'SELL' | 'HOLD';
    
    if (weights.BUY === maxWeight) {
      action = 'BUY';
    } else if (weights.SELL === maxWeight) {
      action = 'SELL';
    } else {
      action = 'HOLD';
    }
    
    // Calculate confidence
    const totalWeight = weights.BUY + weights.SELL + weights.HOLD;
    const confidence = maxWeight / totalWeight;
    
    return { action, confidence };
  }

  /**
   * Calculate risk score
   */
  private calculateRiskScore(
    features: TechnicalFeatures,
    regime: MarketRegime,
    signalConfidence: number
  ): number {
    let riskScore = 0;
    
    // Volatility risk
    if (features.volatility > 0.03) riskScore += 0.3;
    else if (features.volatility > 0.02) riskScore += 0.2;
    else if (features.volatility > 0.01) riskScore += 0.1;
    
    // Regime risk
    if (regime.type === 'VOLATILE') riskScore += 0.3;
    else if (regime.type === 'RANGING') riskScore += 0.1;
    
    // Confidence risk (low confidence = high risk)
    riskScore += (1 - signalConfidence) * 0.3;
    
    // Spread risk
    if (features.spread > 0.002) riskScore += 0.1;
    
    return Math.min(riskScore, 1);
  }

  /**
   * Adjust signal for user risk profile
   */
  private adjustForRiskProfile(
    signal: { action: 'BUY' | 'SELL' | 'HOLD', confidence: number },
    riskScore: number,
    profile: 'conservative' | 'moderate' | 'aggressive'
  ): { action: 'BUY' | 'SELL' | 'HOLD', confidence: number } {
    let adjustedConfidence = signal.confidence;
    let adjustedAction = signal.action;
    
    if (profile === 'conservative') {
      // Reduce confidence for risky signals
      if (riskScore > 0.5) {
        adjustedConfidence *= 0.7;
      }
      // Convert to HOLD if confidence too low
      if (adjustedConfidence < 0.8) {
        adjustedAction = 'HOLD';
      }
    } else if (profile === 'aggressive') {
      // Boost confidence for strong signals
      if (signal.confidence > 0.7 && riskScore < 0.3) {
        adjustedConfidence = Math.min(adjustedConfidence * 1.2, 1);
      }
    }
    
    return { action: adjustedAction, confidence: adjustedConfidence };
  }

  /**
   * Calculate entry, stop loss, and take profit levels
   */
  private calculateEntryExit(
    currentPrice: number,
    action: 'BUY' | 'SELL' | 'HOLD',
    atr: number,
    patterns: PatternResult[],
    profile: 'conservative' | 'moderate' | 'aggressive'
  ) {
    if (action === 'HOLD') {
      return { entry: undefined, stopLoss: undefined, takeProfit: undefined };
    }
    
    // Risk multipliers based on profile
    const riskMultipliers = {
      conservative: { stop: 1.5, target: 2 },
      moderate: { stop: 2, target: 3 },
      aggressive: { stop: 2.5, target: 4 }
    };
    
    const multiplier = riskMultipliers[profile];
    
    // Use pattern targets if available
    let entry = currentPrice;
    let stopLoss: number;
    let takeProfit: number;
    
    if (patterns.length > 0 && patterns[0].priceTargets.length > 0) {
      takeProfit = patterns[0].priceTargets[0];
    } else {
      takeProfit = action === 'BUY' ? 
        currentPrice + (atr * multiplier.target) :
        currentPrice - (atr * multiplier.target);
    }
    
    stopLoss = action === 'BUY' ?
      currentPrice - (atr * multiplier.stop) :
      currentPrice + (atr * multiplier.stop);
    
    return { entry, stopLoss, takeProfit };
  }

  /**
   * Build human-readable explanation
   */
  private buildExplanation(
    classification: Prediction,
    regression: PricePrediction,
    patterns: PatternResult[],
    features: TechnicalFeatures,
    regime: MarketRegime
  ): string[] {
    const reasons: string[] = [];
    
    // Classification reason
    reasons.push(
      `Random Forest classifier predicts ${classification.signal} with ${(classification.confidence * 100).toFixed(1)}% confidence`
    );
    
    // Regression reason
    reasons.push(
      `Price prediction shows ${regression.direction} movement of ${(regression.magnitude * 100).toFixed(2)}% expected`
    );
    
    // Pattern reasons
    if (patterns.length > 0) {
      const topPattern = patterns[0];
      reasons.push(
        `${topPattern.description} with ${(topPattern.confidence * 100).toFixed(1)}% confidence`
      );
    }
    
    // Technical indicator reasons
    if (features.rsi > 70) {
      reasons.push('RSI indicates overbought conditions');
    } else if (features.rsi < 30) {
      reasons.push('RSI indicates oversold conditions');
    }
    
    if (features.macd.histogram > 0) {
      reasons.push('MACD histogram shows bullish momentum');
    } else if (features.macd.histogram < 0) {
      reasons.push('MACD histogram shows bearish momentum');
    }
    
    // Regime reason
    reasons.push(`Market regime: ${regime.type.replace('_', ' ').toLowerCase()}`);
    
    return reasons;
  }

  /**
   * Get signal strength based on confidence
   */
  private getSignalStrength(confidence: number): 'STRONG' | 'MODERATE' | 'WEAK' {
    if (confidence >= 0.8) return 'STRONG';
    if (confidence >= 0.6) return 'MODERATE';
    return 'WEAK';
  }

  /**
   * Train models with historical data
   */
  async trainModels(trainingData: Array<{features: number[], label: Signal, target: number}>) {
    const features = trainingData.map(d => d.features);
    const labels = trainingData.map(d => d.label);
    const targets = trainingData.map(d => d.target);
    
    await Promise.all([
      this.classifier.train(features, labels),
      this.regressor.train(features, targets)
    ]);
  }
}