import Sentiment from 'sentiment';
import { logger } from '@happetrade/shared-utils';

export interface NewsSentiment {
  score: number;      // -1 to 1
  magnitude: number;  // 0 to 1 (strength of sentiment)
  confidence: number; // 0 to 1
  keywords: {
    positive: string[];
    negative: string[];
  };
}

// Crypto-specific sentiment modifiers
const CRYPTO_POSITIVE_WORDS = [
  'bullish', 'pump', 'moon', 'rally', 'breakout', 'surge', 'adoption',
  'institutional', 'halving', 'upgrade', 'partnership', 'integration',
  'ATH', 'all-time high', 'green', 'recovery', 'support', 'accumulation',
  'golden cross', 'uptober', 'altseason'
];

const CRYPTO_NEGATIVE_WORDS = [
  'bearish', 'dump', 'crash', 'plunge', 'selloff', 'FUD', 'scam',
  'hack', 'exploit', 'rug', 'pull', 'SEC', 'lawsuit', 'regulation',
  'ban', 'crackdown', 'death cross', 'resistance', 'rejection',
  'liquidation', 'margin call', 'bankruptcy'
];

// High impact event keywords
const HIGH_IMPACT_POSITIVE = [
  'ETF approved', 'major partnership', 'institutional adoption',
  'legislative win', 'breakthrough', 'record high'
];

const HIGH_IMPACT_NEGATIVE = [
  'exchange hack', 'bankruptcy', 'SEC lawsuit', 'major liquidation',
  'protocol exploit', 'emergency', 'circuit breaker'
];

export class SentimentAnalyzer {
  private sentiment: Sentiment;

  constructor() {
    this.sentiment = new Sentiment();
    
    // Add crypto-specific words to the sentiment analyzer
    this.addCryptoVocabulary();
  }

  /**
   * Add crypto-specific vocabulary to sentiment analyzer
   */
  private addCryptoVocabulary(): void {
    // Add positive words
    CRYPTO_POSITIVE_WORDS.forEach(word => {
      this.sentiment.registerLanguage('en', {
        labels: { [word]: 3 }
      });
    });

    // Add negative words
    CRYPTO_NEGATIVE_WORDS.forEach(word => {
      this.sentiment.registerLanguage('en', {
        labels: { [word]: -3 }
      });
    });

    // Add high impact words with stronger scores
    HIGH_IMPACT_POSITIVE.forEach(word => {
      this.sentiment.registerLanguage('en', {
        labels: { [word]: 5 }
      });
    });

    HIGH_IMPACT_NEGATIVE.forEach(word => {
      this.sentiment.registerLanguage('en', {
        labels: { [word]: -5 }
      });
    });
  }

  /**
   * Analyze sentiment of news content
   */
  analyze(title: string, content?: string): NewsSentiment {
    try {
      // Combine title and content for analysis
      const fullText = `${title} ${content || ''}`;
      
      // Get base sentiment score
      const result = this.sentiment.analyze(fullText);
      
      // Normalize score to -1 to 1 range
      const maxScore = Math.max(Math.abs(result.score), 1);
      const normalizedScore = result.score / (maxScore * 5); // Assuming max individual score of 5
      
      // Calculate magnitude (strength of sentiment)
      const magnitude = Math.min(Math.abs(normalizedScore), 1);
      
      // Calculate confidence based on word count and token matches
      const wordCount = fullText.split(/\s+/).length;
      const tokenMatches = result.positive.length + result.negative.length;
      const confidence = Math.min(tokenMatches / Math.max(wordCount * 0.1, 1), 1);
      
      // Extract crypto-specific keywords
      const lowerText = fullText.toLowerCase();
      const positiveKeywords = this.extractKeywords(lowerText, [
        ...CRYPTO_POSITIVE_WORDS,
        ...HIGH_IMPACT_POSITIVE
      ]);
      const negativeKeywords = this.extractKeywords(lowerText, [
        ...CRYPTO_NEGATIVE_WORDS,
        ...HIGH_IMPACT_NEGATIVE
      ]);
      
      // Adjust score based on high-impact keywords
      let adjustedScore = normalizedScore;
      if (this.hasHighImpactKeywords(lowerText, HIGH_IMPACT_POSITIVE)) {
        adjustedScore = Math.min(adjustedScore + 0.2, 1);
      }
      if (this.hasHighImpactKeywords(lowerText, HIGH_IMPACT_NEGATIVE)) {
        adjustedScore = Math.max(adjustedScore - 0.2, -1);
      }
      
      return {
        score: Number(adjustedScore.toFixed(3)),
        magnitude: Number(magnitude.toFixed(3)),
        confidence: Number(confidence.toFixed(3)),
        keywords: {
          positive: positiveKeywords,
          negative: negativeKeywords
        }
      };
    } catch (error) {
      logger.error('Error analyzing sentiment:', error);
      return {
        score: 0,
        magnitude: 0,
        confidence: 0,
        keywords: { positive: [], negative: [] }
      };
    }
  }

  /**
   * Extract matching keywords from text
   */
  private extractKeywords(text: string, keywords: string[]): string[] {
    const found: string[] = [];
    for (const keyword of keywords) {
      if (text.includes(keyword.toLowerCase())) {
        found.push(keyword);
      }
    }
    return [...new Set(found)]; // Remove duplicates
  }

  /**
   * Check if text contains high-impact keywords
   */
  private hasHighImpactKeywords(text: string, keywords: string[]): boolean {
    return keywords.some(keyword => text.includes(keyword.toLowerCase()));
  }

  /**
   * Analyze sentiment for multiple news items and get aggregate
   */
  analyzeMultiple(items: Array<{ title: string; content?: string }>): {
    aggregate: NewsSentiment;
    individual: NewsSentiment[];
  } {
    const individual = items.map(item => this.analyze(item.title, item.content));
    
    if (individual.length === 0) {
      return {
        aggregate: {
          score: 0,
          magnitude: 0,
          confidence: 0,
          keywords: { positive: [], negative: [] }
        },
        individual: []
      };
    }
    
    // Calculate weighted average based on confidence
    const totalConfidence = individual.reduce((sum, s) => sum + s.confidence, 0);
    const weightedScore = individual.reduce(
      (sum, s) => sum + (s.score * s.confidence),
      0
    ) / (totalConfidence || 1);
    
    const avgMagnitude = individual.reduce((sum, s) => sum + s.magnitude, 0) / individual.length;
    const avgConfidence = totalConfidence / individual.length;
    
    // Combine all keywords
    const allPositive = new Set<string>();
    const allNegative = new Set<string>();
    individual.forEach(s => {
      s.keywords.positive.forEach(k => allPositive.add(k));
      s.keywords.negative.forEach(k => allNegative.add(k));
    });
    
    return {
      aggregate: {
        score: Number(weightedScore.toFixed(3)),
        magnitude: Number(avgMagnitude.toFixed(3)),
        confidence: Number(avgConfidence.toFixed(3)),
        keywords: {
          positive: Array.from(allPositive),
          negative: Array.from(allNegative)
        }
      },
      individual
    };
  }
}