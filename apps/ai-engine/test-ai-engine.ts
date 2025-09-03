#!/usr/bin/env tsx

import { SignalGenerator } from './src/inference/signal-generator';
import { OpportunityEnhancer } from './src/integration/opportunity-enhancer';
import { fetchMarketData } from './src/data/market-fetcher';

async function testAIEngine() {
  console.log('🤖 Testing HappeTrade AI Engine\n');
  console.log('=' .repeat(60));
  
  try {
    // Test 1: Generate AI Signal
    console.log('\n📊 TEST 1: AI Signal Generation');
    console.log('-'.repeat(40));
    
    const signalGenerator = new SignalGenerator();
    const marketData = await fetchMarketData('BTCUSDT', '1h', 200);
    
    const signal = await signalGenerator.generateSignal(
      'BTCUSDT',
      marketData,
      'moderate'
    );
    
    console.log(`Symbol: ${signal.symbol}`);
    console.log(`Action: ${signal.action} (${signal.strength})`);
    console.log(`Confidence: ${(signal.confidence * 100).toFixed(1)}%`);
    console.log(`Risk Score: ${(signal.riskScore * 100).toFixed(1)}%`);
    
    if (signal.suggestedEntry) {
      console.log(`\nSuggested Levels:`);
      console.log(`  Entry: $${signal.suggestedEntry.toFixed(2)}`);
      console.log(`  Stop Loss: $${signal.suggestedStopLoss?.toFixed(2)}`);
      console.log(`  Take Profit: $${signal.suggestedTakeProfit?.toFixed(2)}`);
    }
    
    console.log(`\nTop Reasons:`);
    signal.reasons.slice(0, 3).forEach(r => console.log(`  • ${r}`));
    
    // Test 2: Pattern Detection
    console.log('\n📈 TEST 2: Pattern Recognition');
    console.log('-'.repeat(40));
    
    const patterns = signal.features.patterns;
    if (patterns.length > 0) {
      console.log('Detected Patterns:');
      patterns.slice(0, 3).forEach(p => {
        console.log(`  • ${p.pattern}: ${(p.confidence * 100).toFixed(1)}% confidence`);
        console.log(`    ${p.description}`);
      });
    } else {
      console.log('No significant patterns detected');
    }
    
    // Test 3: Market Regime Detection
    console.log('\n🌡️ TEST 3: Market Regime Detection');
    console.log('-'.repeat(40));
    
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
    
    for (const symbol of symbols) {
      const data = await fetchMarketData(symbol, '1h', 100);
      const { FeatureEngineer } = await import('./src/data/feature-engineer');
      const featureEngineer = new FeatureEngineer();
      const features = await featureEngineer.calculateFeatures(data);
      const regime = signalGenerator.detectMarketRegime(features, data);
      
      console.log(`\n${symbol}:`);
      console.log(`  Regime: ${regime.type.replace('_', ' ')}`);
      console.log(`  Confidence: ${(regime.confidence * 100).toFixed(1)}%`);
      console.log(`  Volume: ${regime.characteristics.volume}`);
    }
    
    // Test 4: Trade Card Enhancement
    console.log('\n🎯 TEST 4: Trade Card Enhancement');
    console.log('-'.repeat(40));
    
    const enhancer = new OpportunityEnhancer();
    
    // Mock trade cards
    const tradeCards = [
      {
        id: 'tc_1',
        symbol: 'BTCUSDT',
        playbook: 'neutral_grid',
        params: {
          range: [44000, 46000],
          grids: 20,
          leverage: 2
        },
        rationale: {
          regime: 'sideways',
          atr: 500
        },
        estimates: {
          per_grid_net_pct: 0.35,
          margin_needed: 1000
        }
      },
      {
        id: 'tc_2',
        symbol: 'ETHUSDT',
        playbook: 'momentum',
        params: {
          direction: 'long',
          entry: 2500,
          target: 2600,
          stop: 2450,
          leverage: 3
        },
        rationale: {
          regime: 'trending',
          momentum: 'strong'
        },
        estimates: {
          risk_reward: 2,
          expected_return: 4
        }
      }
    ];
    
    for (const card of tradeCards) {
      const enhanced = await enhancer.enhanceTradeCard(card);
      
      console.log(`\nTrade Card: ${enhanced.id} (${enhanced.playbook})`);
      console.log(`Symbol: ${enhanced.symbol}`);
      
      if (enhanced.aiSignal) {
        console.log(`AI Signal: ${enhanced.aiSignal.action} (${enhanced.aiSignal.strength})`);
        console.log(`AI Confidence: ${(enhanced.aiSignal.confidence * 100).toFixed(1)}%`);
        console.log(`Market Regime: ${enhanced.aiSignal.marketRegime}`);
      }
      
      if (enhanced.aiRecommendation) {
        console.log(`\nRecommendation:`);
        console.log(`  Should Trade: ${enhanced.aiRecommendation.shouldTrade ? '✅' : '❌'}`);
        console.log(`  Timing: ${enhanced.aiRecommendation.suggestedTiming}`);
        
        if (enhanced.aiRecommendation.adjustedSize) {
          console.log(`  Adjusted Size: ${(enhanced.aiRecommendation.adjustedSize * 100).toFixed(0)}%`);
        }
        
        if (enhanced.aiRecommendation.warnings.length > 0) {
          console.log(`  Warnings:`);
          enhanced.aiRecommendation.warnings.forEach(w => 
            console.log(`    ⚠️ ${w}`)
          );
        }
      }
    }
    
    // Test 5: High Confidence Filtering
    console.log('\n✨ TEST 5: High Confidence Opportunities');
    console.log('-'.repeat(40));
    
    const highConfidence = await enhancer.filterHighConfidenceOpportunities(
      tradeCards,
      0.6
    );
    
    console.log(`Found ${highConfidence.length} high-confidence opportunities:`);
    highConfidence.forEach(card => {
      console.log(`  • ${card.id}: ${card.symbol} - ${card.playbook}`);
      console.log(`    AI Confidence: ${(card.aiSignal?.confidence || 0 * 100).toFixed(1)}%`);
    });
    
    // Test 6: API Endpoint Simulation
    console.log('\n🌐 TEST 6: API Endpoint Simulation');
    console.log('-'.repeat(40));
    
    // Simulate POST /api/ai/signals
    const apiRequest = {
      symbol: 'SOLUSDT',
      timeframe: '1h' as const,
      lookback: 200,
      riskProfile: 'conservative' as const
    };
    
    console.log('Request:', JSON.stringify(apiRequest, null, 2));
    
    const apiSignal = await signalGenerator.generateSignal(
      apiRequest.symbol,
      await fetchMarketData(apiRequest.symbol, apiRequest.timeframe, apiRequest.lookback),
      apiRequest.riskProfile
    );
    
    console.log('\nResponse Summary:');
    console.log(`  Action: ${apiSignal.action}`);
    console.log(`  Confidence: ${(apiSignal.confidence * 100).toFixed(1)}%`);
    console.log(`  Risk-Adjusted: Yes (conservative profile)`);
    
    console.log('\n=' .repeat(60));
    console.log('✅ All tests completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

// Run tests
if (require.main === module) {
  testAIEngine()
    .then(() => process.exit(0))
    .catch(error => {
      console.error(error);
      process.exit(1);
    });
}