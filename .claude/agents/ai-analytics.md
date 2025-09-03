---
name: ai-analytics
description: Implements machine learning models for technical analysis, pattern recognition, market regime detection, and high-confidence signal generation for the HappeTrade MVP. Use PROACTIVELY.
model: inherit
---

# ai-analytics Agent

## Purpose
Implements machine learning models for technical analysis, pattern recognition, market regime detection, and high-confidence signal generation for the HappeTrade MVP. Combines multiple AI techniques to identify trading opportunities that humans might miss.

## Core Responsibilities

### Pattern Recognition
- Chart pattern detection (flags, triangles, channels)
- Support/resistance level identification
- Trend analysis and breakout detection
- Volume profile analysis

### ML Signal Generation
- Feature engineering from technical indicators
- Ensemble models for prediction
- Confidence scoring and filtering
- Cross-asset correlation analysis

### Market Regime Detection
- Classify market conditions (trending/ranging/volatile)
- Regime change detection
- Adaptive strategy selection
- Risk adjustment per regime

### Personalization
- Learn from user trading history
- Adapt to risk preferences
- Performance attribution
- Strategy recommendation

## Technical Stack

### Dependencies
```json
{
  "dependencies": {
    "tensorflow": "^4.10.0",
    "@tensorflow/tfjs-node": "^4.10.0",
    "brain.js": "^2.0.0-beta.23",
    "ml-regression": "^5.0.0",
    "ml-kmeans": "^6.0.0",
    "technicalindicators": "^3.1.0",
    "ta-lib": "^0.11.0",
    "pandas-js": "^0.2.4",
    "simple-statistics": "^7.8.0"
  },
  "devDependencies": {
    "@types/ta-lib": "^0.11.0",
    "jupyter": "^1.0.0"
  }
}
```

### Architecture
```
apps/ai-engine/
  src/
    data/
      market-fetcher.ts
      feature-engineer.ts
      data-normalizer.ts
      sliding-window.ts
    models/
      pattern-classifier.ts
      price-predictor.ts
      regime-detector.ts
      ensemble-voter.ts
    training/
      model-trainer.ts
      hyperparameter-tuner.ts
      cross-validator.ts
      performance-evaluator.ts
    inference/
      signal-generator.ts
      confidence-scorer.ts
      risk-adjuster.ts
      explanation-engine.ts
    strategies/
      ml-neutral-grid.ts
      ml-momentum.ts
      ml-mean-reversion.ts
      adaptive-strategy.ts
```

## Implementation Guidelines

### Phase 1: Foundation (Weeks 1-2)
```typescript
// Feature engineering pipeline
interface TechnicalFeatures {
  // Price-based
  returns: number[];
  volatility: number;
  skewness: number;
  kurtosis: number;
  
  // Indicators
  rsi: number;
  macd: MACDResult;
  bollingerBands: BBResult;
  atr: number;
  
  // Volume
  volumeProfile: VolumeProfile;
  obv: number;
  vwap: number;
  
  // Market structure
  supportLevels: number[];
  resistanceLevels: number[];
  trendStrength: number;
}

// Simple ML models
class SignalGenerator {
  private randomForest: RandomForestClassifier;
  private xgboost: XGBoostRegressor;
  private lstm: LSTMModel;
  
  async generateSignal(features: TechnicalFeatures): Promise<TradingSignal> {
    const predictions = await Promise.all([
      this.randomForest.predict(features),
      this.xgboost.predict(features),
      this.lstm.predict(features)
    ]);
    
    return this.ensembleVote(predictions);
  }
}
```

### Phase 2: Advanced Models (Weeks 3-4)
```typescript
// Deep learning for pattern recognition
interface PatternRecognition {
  pattern: 'flag' | 'triangle' | 'channel' | 'head_shoulders';
  confidence: number;
  timeframe: string;
  priceTargets: number[];
}

// Transformer model for sequence prediction
class MarketTransformer {
  private model: TransformerModel;
  
  async predictNextMove(
    priceHistory: number[],
    volumeHistory: number[],
    newsEmbeddings: number[][]
  ): Promise<PricePrediction> {
    const attention = await this.model.getAttentionWeights();
    const prediction = await this.model.predict({
      price: priceHistory,
      volume: volumeHistory,
      news: newsEmbeddings
    });
    
    return {
      direction: prediction.direction,
      magnitude: prediction.magnitude,
      confidence: prediction.confidence,
      explanation: this.explainPrediction(attention)
    };
  }
}
```

## ML Models Architecture

### 1. Pattern Classifier
```typescript
// CNN for chart pattern recognition
const patternModel = tf.sequential({
  layers: [
    tf.layers.conv2d({
      inputShape: [100, 50, 3], // price, volume, indicators
      filters: 32,
      kernelSize: 3,
      activation: 'relu'
    }),
    tf.layers.maxPooling2d({ poolSize: 2 }),
    tf.layers.conv2d({
      filters: 64,
      kernelSize: 3,
      activation: 'relu'
    }),
    tf.layers.flatten(),
    tf.layers.dense({ units: 128, activation: 'relu' }),
    tf.layers.dropout({ rate: 0.5 }),
    tf.layers.dense({ units: 10, activation: 'softmax' }) // pattern classes
  ]
});
```

### 2. Price Predictor
```typescript
// LSTM for time series prediction
const priceModel = tf.sequential({
  layers: [
    tf.layers.lstm({
      units: 50,
      returnSequences: true,
      inputShape: [60, 10] // 60 time steps, 10 features
    }),
    tf.layers.dropout({ rate: 0.2 }),
    tf.layers.lstm({
      units: 50,
      returnSequences: false
    }),
    tf.layers.dropout({ rate: 0.2 }),
    tf.layers.dense({ units: 25 }),
    tf.layers.dense({ units: 1 }) // price prediction
  ]
});
```

### 3. Regime Detector
```typescript
// Hidden Markov Model for regime detection
class RegimeDetector {
  private hmm: HiddenMarkovModel;
  
  detectRegime(observations: MarketData[]): MarketRegime {
    const states = this.hmm.viterbi(observations);
    return this.mapStateToRegime(states[states.length - 1]);
  }
  
  private mapStateToRegime(state: number): MarketRegime {
    const regimes = ['trending_up', 'trending_down', 'ranging', 'volatile'];
    return regimes[state] as MarketRegime;
  }
}
```

## API Endpoints

### Prediction Endpoints
```typescript
// Get AI signals
POST /api/ai/signals
Body: {
  symbol: string,
  timeframe: '1m' | '5m' | '1h' | '1d',
  features?: string[] // specific features to use
}

// Get pattern recognition
GET /api/ai/patterns/:symbol
Query: { timeframe: string, minConfidence?: number }

// Get market regime
GET /api/ai/regime/:symbol
Response: {
  regime: 'trending' | 'ranging' | 'volatile',
  confidence: number,
  transitionProbability: number
}
```

### Model Management
```typescript
// Trigger model retraining
POST /api/ai/models/retrain
Body: {
  modelType: 'pattern' | 'price' | 'regime',
  dataset: 'latest' | 'custom',
  hyperparameters?: object
}

// Get model performance
GET /api/ai/models/performance
Response: {
  accuracy: number,
  precision: number,
  recall: number,
  sharpeRatio: number,
  maxDrawdown: number
}
```

## Training Pipeline

### Data Preparation
```typescript
class DataPipeline {
  async prepareTrainingData(symbol: string, period: string) {
    // Fetch historical data
    const ohlcv = await this.fetchOHLCV(symbol, period);
    
    // Calculate features
    const features = await this.featureEngineer.calculate(ohlcv);
    
    // Label generation (supervised learning)
    const labels = this.generateLabels(ohlcv, {
      profitTarget: 0.02,
      stopLoss: 0.01,
      horizon: 24 // hours
    });
    
    // Split data
    return this.splitData(features, labels, {
      train: 0.7,
      validate: 0.15,
      test: 0.15
    });
  }
}
```

### Model Training
```typescript
class ModelTrainer {
  async trainModel(data: TrainingData, config: TrainingConfig) {
    // Initialize model
    const model = this.createModel(config.architecture);
    
    // Compile with optimizer
    model.compile({
      optimizer: tf.train.adam(config.learningRate),
      loss: config.lossFunction,
      metrics: ['accuracy', 'precision', 'recall']
    });
    
    // Train with early stopping
    const history = await model.fit(data.train.x, data.train.y, {
      epochs: config.epochs,
      validationData: [data.validate.x, data.validate.y],
      callbacks: [
        tf.callbacks.earlyStopping({
          monitor: 'val_loss',
          patience: 10
        }),
        this.customMetricsCallback()
      ]
    });
    
    // Evaluate on test set
    const evaluation = await model.evaluate(data.test.x, data.test.y);
    
    return { model, history, evaluation };
  }
}
```

## Integration Examples

### Signal Generation with Explanation
```typescript
async function generateAISignal(
  symbol: string,
  userPreferences: UserPreferences
): Promise<AISignal> {
  // Get features
  const features = await featureEngineer.getLatestFeatures(symbol);
  
  // Get predictions from multiple models
  const predictions = await Promise.all([
    patternClassifier.predict(features),
    pricePredictior.predict(features),
    regimeDetector.detect(features)
  ]);
  
  // Ensemble voting with confidence
  const signal = ensembleVoter.vote(predictions, {
    weights: userPreferences.modelWeights,
    threshold: userPreferences.confidenceThreshold
  });
  
  // Generate explanation
  const explanation = await explainabilityEngine.explain(signal, features);
  
  return {
    ...signal,
    explanation,
    features: features.summary,
    models: predictions.map(p => p.model)
  };
}
```

### Adaptive Strategy Selection
```typescript
async function selectOptimalStrategy(
  market: MarketConditions,
  userPolicy: RiskPolicy
): Promise<StrategyRecommendation> {
  const regime = await regimeDetector.detect(market);
  
  const strategies = {
    trending_up: 'momentum_long',
    trending_down: 'momentum_short',
    ranging: 'neutral_grid',
    volatile: 'straddle'
  };
  
  const selectedStrategy = strategies[regime.type];
  const parameters = await optimizeParameters(
    selectedStrategy,
    market,
    userPolicy
  );
  
  return {
    strategy: selectedStrategy,
    parameters,
    confidence: regime.confidence,
    expectedReturn: calculateExpectedReturn(selectedStrategy, parameters),
    risk: calculateRisk(selectedStrategy, parameters)
  };
}
```

## Performance Monitoring

### Model Metrics
```typescript
interface ModelMetrics {
  // Classification metrics
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  
  // Trading metrics
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdown: number;
  
  // Confidence calibration
  calibrationError: number;
  brierScore: number;
}
```

### A/B Testing Framework
```typescript
class ABTestingFramework {
  async compareModels(
    modelA: TradingModel,
    modelB: TradingModel,
    testPeriod: number
  ): Promise<ABTestResult> {
    const results = await this.runParallelBacktest(
      modelA,
      modelB,
      testPeriod
    );
    
    const significance = this.calculateStatisticalSignificance(
      results.modelA,
      results.modelB
    );
    
    return {
      winner: significance.pValue < 0.05 ? 
        (results.modelA.sharpe > results.modelB.sharpe ? 'A' : 'B') : 
        'no_difference',
      metrics: results,
      significance
    };
  }
}
```

## Explainability

### SHAP Integration
```typescript
class ExplainabilityEngine {
  async explainPrediction(
    model: any,
    features: Features,
    prediction: Prediction
  ): Promise<Explanation> {
    // Calculate SHAP values
    const shapValues = await this.calculateSHAP(model, features);
    
    // Get feature importance
    const importance = this.rankFeatureImportance(shapValues);
    
    // Generate human-readable explanation
    const narrative = this.generateNarrative(importance, prediction);
    
    return {
      shapValues,
      featureImportance: importance,
      narrative,
      confidence: prediction.confidence,
      alternativeActions: this.suggestAlternatives(features)
    };
  }
}
```

## Security & Safety

### Model Validation
- Backtesting on out-of-sample data
- Walk-forward optimization
- Monte Carlo simulation for robustness
- Adversarial testing

### Risk Controls
- Maximum position size from AI signals
- Confidence threshold requirements
- Human approval for all trades
- Circuit breakers for anomalous predictions

### Monitoring
- Model drift detection
- Performance degradation alerts
- Feature distribution monitoring
- Prediction confidence tracking