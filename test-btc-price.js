#!/usr/bin/env node

// Test script to verify BTC price fetching works correctly

async function testBTCPrice() {
  console.log('Testing BTC price fetching...\n');

  // Test 1: Check Blofin public API directly
  try {
    const response = await fetch('https://openapi.blofin.com/api/v1/market/tickers?instType=SWAP');
    const data = await response.json();
    
    if (data.code === '0' && data.data) {
      const btcTicker = data.data.find(t => t.instId === 'BTC-USDT' || t.instId === 'BTC-USD');
      if (btcTicker) {
        console.log('✓ Direct Blofin API test:');
        console.log(`  ${btcTicker.instId} last price: $${parseFloat(btcTicker.last).toLocaleString()}`);
        const volume = btcTicker.volCurrency24h || btcTicker.vol24h;
        const changePercent = btcTicker.open24h ? ((parseFloat(btcTicker.last) - parseFloat(btcTicker.open24h)) / parseFloat(btcTicker.open24h) * 100).toFixed(2) : 'N/A';
        console.log(`  24h volume: ${volume ? parseFloat(volume).toLocaleString() : 'N/A'}`);
        console.log(`  24h change: ${changePercent}%\n`);
      } else {
        console.log('✗ BTC-USDT-SWAP not found in ticker list\n');
      }
    } else {
      console.log('✗ Failed to fetch from Blofin API:', data.msg || 'Unknown error\n');
    }
  } catch (error) {
    console.log('✗ Error fetching from Blofin API:', error.message, '\n');
  }

  // Test 2: Calculate grid parameters based on current price
  // Use the actual fetched price or fallback
  let currentPrice = 107000;
  try {
    const response = await fetch('https://openapi.blofin.com/api/v1/market/tickers?instType=SWAP');
    const data = await response.json();
    if (data.code === '0' && data.data) {
      const btcTicker = data.data.find(t => t.instId === 'BTC-USDT' || t.instId === 'BTC-USD');
      if (btcTicker) {
        currentPrice = Math.round(parseFloat(btcTicker.last));
      }
    }
  } catch (error) {
    // Use fallback
  }
  const rangePercent = 0.08; // 8% range
  const lowerBound = Math.round(currentPrice * (1 - rangePercent / 2));
  const upperBound = Math.round(currentPrice * (1 + rangePercent / 2));
  const stopLoss = Math.round(lowerBound * 0.95);
  const takeProfit = Math.round(upperBound * 1.05);
  
  console.log('✓ Grid parameters calculation:');
  console.log(`  Current Price: $${currentPrice.toLocaleString()}`);
  console.log(`  Grid Range: $${lowerBound.toLocaleString()} - $${upperBound.toLocaleString()}`);
  console.log(`  Stop Loss: $${stopLoss.toLocaleString()}`);
  console.log(`  Take Profit: $${takeProfit.toLocaleString()}`);
  console.log(`  Range Width: ${rangePercent * 100}%\n`);

  // Test 3: Compare with old hardcoded values
  console.log('✓ Comparison with old hardcoded values:');
  console.log('  Old range: $60,000 - $65,000 (outdated!)');
  console.log(`  New range: $${lowerBound.toLocaleString()} - $${upperBound.toLocaleString()} (realistic)`);
  console.log(`  Price difference: ~${Math.round((currentPrice - 62500) / 625)}% higher\n`);
}

testBTCPrice().catch(console.error);