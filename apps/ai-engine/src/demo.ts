import { SignalGenerator } from './inference/signal-generator';
import { FeatureEngineer } from './data/feature-engineer';
import { PatternRecognizer } from './models/pattern-recognizer';
import { RandomForestClassifier } from './models/signal-classifier';
import { GradientBoostingRegressor } from './models/price-predictor';
import { fetchMarketData, fetchHistoricalData } from './data/market-fetcher';

async function runDemo() {
  console.log('=== HappeTrade AI Engine Demo ===\n');
  
  try {
    // 1. Feature Engineering Demo
    console.log('1. FEATURE ENGINEERING');
    console.log('-'.repeat(50));
    
    const symbol = 'BTCUSDT';
    const marketData = await fetchMarketData(symbol, '1h', 200);
    
    const featureEngineer = new FeatureEngineer();
    const features = await featureEngineer.calculateFeatures(marketData);
    
    console.log('Technical Features Calculated:');
    console.log(`  RSI: ${features.rsi.toFixed(2)}`);
    console.log(`  MACD Histogram: ${features.macd.histogram.toFixed(4)}`);
    console.log(`  Bollinger Band %B: ${features.bollingerBands.percentB.toFixed(3)}`);
    console.log(`  ATR: ${features.atr.toFixed(4)}`);
    console.log(`  ADX: ${features.adx.toFixed(2)}`);
    console.log(`  Volatility: ${(features.volatility * 100).toFixed(3)}%`);
    console.log(`  Trend Strength: ${(features.trendStrength * 100).toFixed(3)}%`);
    console.log(`  Volume Ratio: ${features.volumeRatio.toFixed(2)}x`);
    console.log();
    
    // 2. Pattern Recognition Demo
    console.log('2. PATTERN RECOGNITION');
    console.log('-'.repeat(50));
    
    const patternRecognizer = new PatternRecognizer();
    const patterns = await patternRecognizer.detectPatterns(marketData);
    
    if (patterns.length > 0) {
      console.log('Detected Patterns:');
      patterns.slice(0, 3).forEach(pattern => {
        console.log(`  • ${pattern.pattern.toUpperCase()}`);
        console.log(`    Confidence: ${(pattern.confidence * 100).toFixed(1)}%`);
        console.log(`    Description: ${pattern.description}`);
        if (pattern.priceTargets.length > 0) {
          console.log(`    Target: $${pattern.priceTargets[0].toFixed(2)}`);
        }
      });
    } else {
      console.log('No significant patterns detected');
    }
    console.log();
    
    // 3. ML Model Training Demo
    console.log('3. ML MODEL TRAINING');
    console.log('-'.repeat(50));
    
    // Prepare training data
    const trainingData = await prepareTrainingData(symbol);
    
    // Train Random Forest Classifier
    const classifier = new RandomForestClassifier(10, 5); // Reduced trees for demo
    await classifier.train(
      trainingData.features,
      trainingData.labels
    );
    
    console.log('Random Forest Classifier trained');
    console.log('Feature Importance:');
    const importance = classifier.getFeatureImportance();
    const topFeatures = Array.from(importance.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    
    topFeatures.forEach(([feature, value]) => {
      console.log(`  • ${feature}: ${(value * 100).toFixed(1)}%`);
    });
    console.log();
    
    // Train Gradient Boosting Regressor
    const regressor = new GradientBoostingRegressor(10, 3);
    await regressor.train(
      trainingData.features,
      trainingData.targets
    );
    
    console.log('Gradient Boosting Regressor trained');
    console.log();
    
    // 4. Signal Generation Demo
    console.log('4. AI SIGNAL GENERATION');
    console.log('-'.repeat(50));
    
    const signalGenerator = new SignalGenerator();
    
    // Generate signals for different symbols
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
    
    for (const sym of symbols) {
      const data = await fetchMarketData(sym, '1h', 200);
      const signal = await signalGenerator.generateSignal(sym, data, 'moderate');
      
      console.log(`\n${sym}:`);
      console.log(`  Action: ${signal.action} (${signal.strength})`);
      console.log(`  Confidence: ${(signal.confidence * 100).toFixed(1)}%`);
      console.log(`  Risk Score: ${(signal.riskScore * 100).toFixed(1)}%`);
      
      if (signal.suggestedEntry) {
        console.log(`  Entry: $${signal.suggestedEntry.toFixed(2)}`);
        console.log(`  Stop Loss: $${signal.suggestedStopLoss?.toFixed(2)}`);
        console.log(`  Take Profit: $${signal.suggestedTakeProfit?.toFixed(2)}`);
      }
      
      console.log('  Reasons:');
      signal.reasons.slice(0, 3).forEach(reason => {
        console.log(`    • ${reason}`);
      });
    }
    console.log();
    
    // 5. Market Regime Detection Demo
    console.log('5. MARKET REGIME DETECTION');
    console.log('-'.repeat(50));
    
    for (const sym of symbols) {
      const data = await fetchMarketData(sym, '1h', 100);
      const features = await featureEngineer.calculateFeatures(data);
      const regime = signalGenerator.detectMarketRegime(features, data);
      
      console.log(`\n${sym}:`);
      console.log(`  Regime: ${regime.type.replace('_', ' ')}`);
      console.log(`  Confidence: ${(regime.confidence * 100).toFixed(1)}%`);
      console.log(`  Characteristics:`);
      console.log(`    • Trend Strength: ${(regime.characteristics.trendStrength * 100).toFixed(2)}%`);
      console.log(`    • Volatility: ${(regime.characteristics.volatility * 100).toFixed(2)}%`);
      console.log(`    • Volume: ${regime.characteristics.volume}`);
    }
    console.log();
    
    // 6. Performance Metrics
    console.log('6. MODEL PERFORMANCE METRICS');
    console.log('-'.repeat(50));
    
    const metrics = await evaluateModelPerformance(classifier, regressor, trainingData);
    
    console.log('Classification Metrics:');
    console.log(`  Accuracy: ${(metrics.classification.accuracy * 100).toFixed(1)}%`);
    console.log(`  Precision: ${(metrics.classification.precision * 100).toFixed(1)}%`);
    console.log(`  Recall: ${(metrics.classification.recall * 100).toFixed(1)}%`);
    console.log();
    
    console.log('Regression Metrics:');
    console.log(`  MAE: ${metrics.regression.mae.toFixed(4)}`);
    console.log(`  RMSE: ${metrics.regression.rmse.toFixed(4)}`);
    console.log(`  R²: ${metrics.regression.r2.toFixed(3)}`);
    console.log();
    
    console.log('=== Demo Complete ===');
    
  } catch (error) {
    console.error('Demo failed:', error);
  }
}

/**
 * Prepare training data for demo
 */
async function prepareTrainingData(symbol: string) {
  const endTime = Date.now();
  const startTime = endTime - (7 * 24 * 60 * 60 * 1000); // 7 days
  
  const historicalData = await fetchHistoricalData(symbol, startTime, endTime, '1h');
  const featureEngineer = new FeatureEngineer();
  
  const features: number[][] = [];
  const labels: any[] = [];
  const targets: number[] = [];
  
  // Generate training samples
  for (let i = 100; i < historicalData.length - 24; i++) {
    const window = historicalData.slice(i - 100, i);
    const futurePrice = historicalData[i + 24].close;
    const currentPrice = historicalData[i].close;
    
    const windowFeatures = await featureEngineer.calculateFeatures(window);
    const normalized = featureEngineer.normalizeFeatures(windowFeatures);
    
    features.push(normalized);
    
    // Generate labels
    const priceChange = (futurePrice - currentPrice) / currentPrice;
    if (priceChange > 0.01) {
      labels.push('BUY');
    } else if (priceChange < -0.01) {
      labels.push('SELL');
    } else {
      labels.push('HOLD');
    }
    
    targets.push(priceChange);
  }
  
  return { features, labels, targets };
}

/**
 * Evaluate model performance
 */
async function evaluateModelPerformance(
  classifier: RandomForestClassifier,
  regressor: GradientBoostingRegressor,
  data: any
) {
  // Split data for evaluation (last 20%)
  const splitIdx = Math.floor(data.features.length * 0.8);
  const testFeatures = data.features.slice(splitIdx);
  const testLabels = data.labels.slice(splitIdx);
  const testTargets = data.targets.slice(splitIdx);
  
  // Classification metrics
  let correct = 0;
  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  
  for (let i = 0; i < testFeatures.length; i++) {
    const prediction = await classifier.predict(testFeatures[i]);
    if (prediction.signal === testLabels[i]) correct++;
    
    if (prediction.signal === 'BUY' && testLabels[i] === 'BUY') truePositives++;
    if (prediction.signal === 'BUY' && testLabels[i] !== 'BUY') falsePositives++;
    if (prediction.signal !== 'BUY' && testLabels[i] === 'BUY') falseNegatives++;
  }
  
  const accuracy = correct / testFeatures.length;
  const precision = truePositives / (truePositives + falsePositives) || 0;
  const recall = truePositives / (truePositives + falseNegatives) || 0;
  
  // Regression metrics
  let sumAbsError = 0;
  let sumSquaredError = 0;
  let sumTargets = 0;
  
  for (let i = 0; i < testFeatures.length; i++) {
    const prediction = await regressor.predict(testFeatures[i]);
    const error = Math.abs(prediction.magnitude - Math.abs(testTargets[i]));
    sumAbsError += error;
    sumSquaredError += error * error;
    sumTargets += testTargets[i];
  }
  
  const mae = sumAbsError / testFeatures.length;
  const rmse = Math.sqrt(sumSquaredError / testFeatures.length);
  const meanTarget = sumTargets / testFeatures.length;
  
  // Calculate R²
  let ssRes = 0;
  let ssTot = 0;
  
  for (let i = 0; i < testFeatures.length; i++) {
    const prediction = await regressor.predict(testFeatures[i]);
    ssRes += Math.pow(testTargets[i] - prediction.magnitude, 2);
    ssTot += Math.pow(testTargets[i] - meanTarget, 2);
  }
  
  const r2 = 1 - (ssRes / ssTot);
  
  return {
    classification: { accuracy, precision, recall },
    regression: { mae, rmse, r2 }
  };
}

// Run the demo
if (require.main === module) {
  runDemo().catch(console.error);
}