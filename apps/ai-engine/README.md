# HappeTrade AI Engine

AI-powered technical analysis engine for generating high-confidence trading signals, pattern recognition, and market regime detection.

## Features

### 1. Technical Feature Engineering
- RSI, MACD, Bollinger Bands, ATR, ADX calculation
- Market microstructure features (spread, volume profile)
- Statistical features (volatility, skewness, kurtosis)
- Support/resistance level detection

### 2. Machine Learning Models
- **Random Forest Classifier**: Buy/sell/hold signal generation
- **Gradient Boosting Regressor**: Price movement prediction
- **Pattern Recognizer**: Chart pattern detection (head & shoulders, triangles, channels, etc.)

### 3. Signal Generation
- Ensemble voting from multiple models
- Confidence scoring and risk assessment
- Entry/exit point calculation
- Market regime detection

### 4. Integration
- REST API endpoints for signal generation
- Trade card enhancement with AI insights
- High-confidence opportunity filtering
- Real-time pattern detection

## Quick Start

```bash
# Install dependencies
npm install

# Run demo
npm run test:demo

# Start server
npm run dev

# Run tests
npx tsx test-ai-engine.ts
```

## API Endpoints

### Generate AI Signal
```http
POST /api/ai/signals
{
  "symbol": "BTCUSDT",
  "timeframe": "1h",
  "lookback": 200,
  "riskProfile": "conservative"
}
```

### Detect Patterns
```http
GET /api/ai/patterns/BTCUSDT?timeframe=1h&minConfidence=0.7
```

### Detect Market Regime
```http
GET /api/ai/regime/BTCUSDT?timeframe=1h&lookback=100
```

### Get Signal Explanation
```http
GET /api/ai/confidence/:signalId
```

## Model Architecture

### Random Forest Classifier
- 100 decision trees
- Max depth: 10
- Min samples split: 5
- Bootstrap aggregating for robustness

### Gradient Boosting Regressor
- 50 trees
- Max depth: 5
- Learning rate: 0.1
- Sequential boosting for accuracy

### Pattern Recognition
- Rule-based detection for 7 chart patterns
- Confidence scoring based on pattern criteria
- Price target calculation

## Usage Examples

### Generate AI Signal
```typescript
import { SignalGenerator } from './src/inference/signal-generator';

const generator = new SignalGenerator();
const signal = await generator.generateSignal(
  'BTCUSDT',
  marketData,
  'moderate'
);

console.log(`Action: ${signal.action}`);
console.log(`Confidence: ${signal.confidence}`);
```

### Enhance Trade Card
```typescript
import { OpportunityEnhancer } from './src/integration/opportunity-enhancer';

const enhancer = new OpportunityEnhancer();
const enhanced = await enhancer.enhanceTradeCard(tradeCard);

if (enhanced.aiRecommendation.shouldTrade) {
  // Proceed with trade
}
```

## Performance Metrics

The AI engine tracks:
- Classification accuracy, precision, recall
- Regression MAE, RMSE, R²
- Feature importance rankings
- Pattern detection confidence

## Risk Management

- Confidence thresholds for signal filtering
- Risk scoring based on volatility and market conditions
- Position size adjustment recommendations
- Conservative/moderate/aggressive profile support

## Future Enhancements

- Deep learning models (LSTM, Transformer)
- Real-time model retraining
- Backtesting integration
- Multi-timeframe analysis
- Sentiment analysis integration