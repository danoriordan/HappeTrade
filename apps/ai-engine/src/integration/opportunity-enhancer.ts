import { SignalGenerator, AISignal } from '../inference/signal-generator';
import { fetchMarketData } from '../data/market-fetcher';

export interface EnhancedTradeCard {
  id: string;
  symbol: string;
  playbook: string;
  params: any;
  rationale: any;
  estimates: any;
  // AI enhancements
  aiSignal?: {
    action: string;
    confidence: number;
    strength: string;
    supportingPatterns: string[];
    riskScore: number;
    marketRegime: string;
  };
  aiRecommendation?: {
    shouldTrade: boolean;
    adjustedSize?: number;
    suggestedTiming: string;
    warnings: string[];
  };
}

/**
 * Enhance opportunity cards with AI analysis
 */
export class OpportunityEnhancer {
  private signalGenerator: SignalGenerator;
  
  constructor() {
    this.signalGenerator = new SignalGenerator();
  }

  /**
   * Enhance a trade card with AI insights
   */
  async enhanceTradeCard(tradeCard: any): Promise<EnhancedTradeCard> {
    try {
      // Fetch market data for AI analysis
      const marketData = await fetchMarketData(
        tradeCard.symbol,
        '1h',
        200
      );
      
      // Generate AI signal
      const aiSignal = await this.signalGenerator.generateSignal(
        tradeCard.symbol,
        marketData,
        'moderate'
      );
      
      // Check alignment with trade card strategy
      const alignment = this.checkStrategyAlignment(tradeCard, aiSignal);
      
      // Generate AI recommendation
      const recommendation = this.generateRecommendation(
        tradeCard,
        aiSignal,
        alignment
      );
      
      // Return enhanced trade card
      return {
        ...tradeCard,
        aiSignal: {
          action: aiSignal.action,
          confidence: aiSignal.confidence,
          strength: aiSignal.strength,
          supportingPatterns: aiSignal.features.patterns
            .filter(p => p.confidence > 0.7)
            .map(p => p.pattern),
          riskScore: aiSignal.riskScore,
          marketRegime: this.getRegimeString(marketData)
        },
        aiRecommendation: recommendation
      };
    } catch (error) {
      console.error('Failed to enhance trade card:', error);
      
      // Return original card with error flag
      return {
        ...tradeCard,
        aiSignal: undefined,
        aiRecommendation: {
          shouldTrade: false,
          suggestedTiming: 'Unable to analyze',
          warnings: ['AI analysis failed - proceed with caution']
        }
      };
    }
  }

  /**
   * Check if AI signal aligns with trade card strategy
   */
  private checkStrategyAlignment(tradeCard: any, aiSignal: AISignal): number {
    let alignmentScore = 0;
    
    // Check playbook alignment
    if (tradeCard.playbook === 'neutral_grid') {
      // Neutral grid works best in ranging markets
      if (aiSignal.action === 'HOLD') alignmentScore += 0.3;
      if (aiSignal.riskScore < 0.5) alignmentScore += 0.2;
      if (aiSignal.features.technicals.volatility < 0.02) alignmentScore += 0.2;
      if (Math.abs(aiSignal.features.technicals.trendStrength) < 0.01) alignmentScore += 0.3;
    } else if (tradeCard.playbook === 'momentum') {
      // Momentum needs strong directional signal
      if (aiSignal.action !== 'HOLD') alignmentScore += 0.3;
      if (aiSignal.strength === 'STRONG') alignmentScore += 0.3;
      if (aiSignal.confidence > 0.8) alignmentScore += 0.2;
      if (Math.abs(aiSignal.features.technicals.trendStrength) > 0.02) alignmentScore += 0.2;
    }
    
    // Check technical alignment
    const rsi = aiSignal.features.technicals.rsi;
    if (tradeCard.playbook === 'momentum') {
      if (aiSignal.action === 'BUY' && rsi < 70) alignmentScore += 0.1;
      if (aiSignal.action === 'SELL' && rsi > 30) alignmentScore += 0.1;
    }
    
    return Math.min(alignmentScore, 1);
  }

  /**
   * Generate AI recommendation for the trade
   */
  private generateRecommendation(
    tradeCard: any,
    aiSignal: AISignal,
    alignmentScore: number
  ): any {
    const warnings: string[] = [];
    let shouldTrade = true;
    let adjustedSize = undefined;
    let suggestedTiming = 'Now';
    
    // Check alignment threshold
    if (alignmentScore < 0.5) {
      warnings.push('Low alignment between AI signal and strategy');
      shouldTrade = false;
    }
    
    // Check confidence
    if (aiSignal.confidence < 0.6) {
      warnings.push('Low AI confidence in current market conditions');
      shouldTrade = false;
    }
    
    // Check risk
    if (aiSignal.riskScore > 0.7) {
      warnings.push('High risk detected in current market');
      adjustedSize = 0.5; // Suggest half size
    }
    
    // Check for conflicting signals
    if (tradeCard.playbook === 'momentum' && aiSignal.action === 'HOLD') {
      warnings.push('AI suggests waiting for better entry');
      suggestedTiming = 'Wait for stronger signal';
      shouldTrade = false;
    }
    
    // Check patterns
    const bearishPatterns = ['head_shoulders', 'double_top', 'rising_wedge'];
    const bullishPatterns = ['double_bottom', 'falling_wedge'];
    
    const patterns = aiSignal.features.patterns;
    if (patterns.length > 0) {
      const topPattern = patterns[0];
      
      if (bearishPatterns.includes(topPattern.pattern) && 
          tradeCard.params.direction === 'long') {
        warnings.push(`Bearish pattern detected: ${topPattern.pattern}`);
        shouldTrade = false;
      }
      
      if (bullishPatterns.includes(topPattern.pattern) && 
          tradeCard.params.direction === 'short') {
        warnings.push(`Bullish pattern detected: ${topPattern.pattern}`);
        shouldTrade = false;
      }
    }
    
    // Volatility check for grid trading
    if (tradeCard.playbook === 'neutral_grid') {
      const volatility = aiSignal.features.technicals.volatility;
      if (volatility > 0.03) {
        warnings.push('High volatility may trigger stops in grid trading');
        adjustedSize = 0.7;
      }
    }
    
    // Entry timing based on technical indicators
    const rsi = aiSignal.features.technicals.rsi;
    if (rsi > 70 && aiSignal.action === 'BUY') {
      suggestedTiming = 'Wait for RSI cooldown';
      warnings.push('RSI indicates overbought conditions');
    } else if (rsi < 30 && aiSignal.action === 'SELL') {
      suggestedTiming = 'Wait for RSI recovery';
      warnings.push('RSI indicates oversold conditions');
    }
    
    return {
      shouldTrade,
      adjustedSize,
      suggestedTiming,
      warnings
    };
  }

  /**
   * Get market regime as string
   */
  private async getRegimeString(marketData: any[]): Promise<string> {
    const features = await new (await import('../data/feature-engineer')).FeatureEngineer()
      .calculateFeatures(marketData);
    
    const regime = this.signalGenerator.detectMarketRegime(features, marketData);
    
    return regime.type.toLowerCase().replace('_', ' ');
  }

  /**
   * Batch enhance multiple trade cards
   */
  async enhanceMultipleCards(tradeCards: any[]): Promise<EnhancedTradeCard[]> {
    return Promise.all(tradeCards.map(card => this.enhanceTradeCard(card)));
  }

  /**
   * Get high-confidence opportunities
   */
  async filterHighConfidenceOpportunities(
    tradeCards: any[],
    minConfidence: number = 0.7
  ): Promise<EnhancedTradeCard[]> {
    const enhanced = await this.enhanceMultipleCards(tradeCards);
    
    return enhanced.filter(card => 
      card.aiSignal?.confidence >= minConfidence &&
      card.aiRecommendation?.shouldTrade === true
    );
  }
}