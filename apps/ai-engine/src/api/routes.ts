import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { SignalGenerator, AISignal } from '../inference/signal-generator';
import { FeatureEngineer, OHLCV } from '../data/feature-engineer';
import { PatternRecognizer } from '../models/pattern-recognizer';
import { fetchMarketData } from '../data/market-fetcher';

// Request/Response schemas
const SignalRequestSchema = z.object({
  symbol: z.string(),
  timeframe: z.enum(['1m', '5m', '15m', '1h', '4h', '1d']),
  lookback: z.number().min(100).max(1000).default(200),
  riskProfile: z.enum(['conservative', 'moderate', 'aggressive']).default('moderate')
});

const PatternRequestSchema = z.object({
  timeframe: z.string().default('1h'),
  minConfidence: z.number().min(0).max(1).default(0.7)
});

const RegimeRequestSchema = z.object({
  timeframe: z.string().default('1h'),
  lookback: z.number().min(50).max(500).default(100)
});

const ConfidenceRequestSchema = z.object({
  features: z.array(z.string()).optional()
});

// Initialize services
const signalGenerator = new SignalGenerator();
const featureEngineer = new FeatureEngineer();
const patternRecognizer = new PatternRecognizer();

export async function registerAIRoutes(fastify: FastifyInstance) {
  /**
   * Generate AI trading signals
   */
  fastify.post('/api/ai/signals', {
    schema: {
      body: SignalRequestSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            signal: { type: 'object' },
            success: { type: 'boolean' }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const body = SignalRequestSchema.parse(request.body);
      
      // Fetch market data
      const marketData = await fetchMarketData(
        body.symbol,
        body.timeframe,
        body.lookback
      );
      
      // Generate signal
      const signal = await signalGenerator.generateSignal(
        body.symbol,
        marketData,
        body.riskProfile
      );
      
      // Filter low confidence signals
      if (signal.confidence < 0.6) {
        signal.action = 'HOLD';
        signal.reasons.push('Signal confidence below threshold');
      }
      
      // Log signal for monitoring
      fastify.log.info({
        symbol: body.symbol,
        action: signal.action,
        confidence: signal.confidence,
        timestamp: signal.timestamp
      }, 'AI signal generated');
      
      return reply.code(200).send({
        success: true,
        signal
      });
    } catch (error) {
      fastify.log.error(error, 'Failed to generate AI signal');
      return reply.code(500).send({
        success: false,
        error: 'Failed to generate signal'
      });
    }
  });

  /**
   * Detect chart patterns
   */
  fastify.get('/api/ai/patterns/:symbol', {
    schema: {
      params: {
        type: 'object',
        properties: {
          symbol: { type: 'string' }
        },
        required: ['symbol']
      },
      querystring: PatternRequestSchema
    }
  }, async (request: FastifyRequest<{
    Params: { symbol: string },
    Querystring: z.infer<typeof PatternRequestSchema>
  }>, reply: FastifyReply) => {
    try {
      const { symbol } = request.params;
      const query = PatternRequestSchema.parse(request.query);
      
      // Fetch market data
      const marketData = await fetchMarketData(
        symbol,
        query.timeframe,
        200
      );
      
      // Detect patterns
      const patterns = await patternRecognizer.detectPatterns(marketData);
      
      // Filter by confidence
      const filteredPatterns = patterns.filter(p => p.confidence >= query.minConfidence);
      
      return reply.code(200).send({
        success: true,
        symbol,
        patterns: filteredPatterns,
        timestamp: new Date()
      });
    } catch (error) {
      fastify.log.error(error, 'Failed to detect patterns');
      return reply.code(500).send({
        success: false,
        error: 'Failed to detect patterns'
      });
    }
  });

  /**
   * Detect market regime
   */
  fastify.get('/api/ai/regime/:symbol', {
    schema: {
      params: {
        type: 'object',
        properties: {
          symbol: { type: 'string' }
        },
        required: ['symbol']
      },
      querystring: RegimeRequestSchema
    }
  }, async (request: FastifyRequest<{
    Params: { symbol: string },
    Querystring: z.infer<typeof RegimeRequestSchema>
  }>, reply: FastifyReply) => {
    try {
      const { symbol } = request.params;
      const query = RegimeRequestSchema.parse(request.query);
      
      // Fetch market data
      const marketData = await fetchMarketData(
        symbol,
        query.timeframe,
        query.lookback
      );
      
      // Calculate features
      const features = await featureEngineer.calculateFeatures(marketData);
      
      // Detect regime
      const regime = signalGenerator.detectMarketRegime(features, marketData);
      
      // Calculate transition probability
      const transitionProbability = calculateTransitionProbability(features);
      
      return reply.code(200).send({
        success: true,
        symbol,
        regime: regime.type,
        confidence: regime.confidence,
        characteristics: regime.characteristics,
        transitionProbability,
        timestamp: new Date()
      });
    } catch (error) {
      fastify.log.error(error, 'Failed to detect market regime');
      return reply.code(500).send({
        success: false,
        error: 'Failed to detect regime'
      });
    }
  });

  /**
   * Explain AI predictions with confidence scores
   */
  fastify.get('/api/ai/confidence/:signalId', {
    schema: {
      params: {
        type: 'object',
        properties: {
          signalId: { type: 'string' }
        },
        required: ['signalId']
      },
      querystring: ConfidenceRequestSchema
    }
  }, async (request: FastifyRequest<{
    Params: { signalId: string },
    Querystring: z.infer<typeof ConfidenceRequestSchema>
  }>, reply: FastifyReply) => {
    try {
      // This would normally fetch the signal from database
      // For MVP, we'll return a mock explanation
      const explanation = {
        signalId: request.params.signalId,
        confidence: {
          overall: 0.75,
          components: {
            technical: 0.8,
            pattern: 0.7,
            regime: 0.75
          }
        },
        featureImportance: {
          rsi: 0.15,
          macd: 0.12,
          bollingerBands: 0.10,
          volume: 0.08,
          trendStrength: 0.20,
          volatility: 0.15,
          patterns: 0.20
        },
        reasoning: [
          'Strong technical indicators alignment',
          'Bullish pattern formation detected',
          'Market in favorable regime for entry',
          'Volume confirms price movement'
        ],
        risks: [
          'Approaching resistance level',
          'Elevated volatility in current session'
        ],
        timestamp: new Date()
      };
      
      return reply.code(200).send({
        success: true,
        explanation
      });
    } catch (error) {
      fastify.log.error(error, 'Failed to explain prediction');
      return reply.code(500).send({
        success: false,
        error: 'Failed to get explanation'
      });
    }
  });

  /**
   * Health check endpoint
   */
  fastify.get('/api/ai/health', async (request: FastifyRequest, reply: FastifyReply) => {
    return reply.code(200).send({
      status: 'healthy',
      service: 'ai-engine',
      timestamp: new Date()
    });
  });
}

/**
 * Calculate probability of regime transition
 */
function calculateTransitionProbability(features: any): number {
  // Simplified calculation based on volatility and trend changes
  const volatilityChange = features.volatility > 0.02 ? 0.3 : 0;
  const trendWeakening = Math.abs(features.trendStrength) < 0.005 ? 0.3 : 0;
  const adxDeclining = features.adx < 20 ? 0.2 : 0;
  const volumeAnomaly = features.volumeRatio > 2 || features.volumeRatio < 0.5 ? 0.2 : 0;
  
  return Math.min(volatilityChange + trendWeakening + adxDeclining + volumeAnomaly, 1);
}