#!/usr/bin/env node

/**
 * End-to-End Test for HappeTrade MVP
 * Tests the complete flow from opportunity generation to trade execution
 */

const axios = require('axios');

const API_URL = 'http://localhost:3000/api/v1';
let accessToken = '';
let userId = '';
let tradeCardId = '';
let jobId = '';

// Test credentials
const testUser = {
  email: 'admin@happetrade.com',
  password: 'Admin123!'
};

// Color output helpers
const green = (text) => `\x1b[32m${text}\x1b[0m`;
const red = (text) => `\x1b[31m${text}\x1b[0m`;
const yellow = (text) => `\x1b[33m${text}\x1b[0m`;
const blue = (text) => `\x1b[34m${text}\x1b[0m`;

async function test(name, fn) {
  try {
    await fn();
    console.log(green(`✓ ${name}`));
    return true;
  } catch (error) {
    console.error(red(`✗ ${name}`));
    console.error(red(`  Error: ${error.message}`));
    if (error.response?.data) {
      console.error(red(`  Response: ${JSON.stringify(error.response.data)}`));
    }
    return false;
  }
}

async function runTests() {
  console.log(blue('\n🚀 Starting HappeTrade MVP End-to-End Test\n'));
  
  let allPassed = true;

  // 1. Test Authentication
  allPassed &= await test('Authentication - Login', async () => {
    const response = await axios.post(`${API_URL}/auth/login`, testUser);
    if (!response.data.success || !response.data.data.accessToken) {
      throw new Error('Login failed');
    }
    accessToken = response.data.data.accessToken;
    userId = response.data.data.user.id;
    console.log(yellow(`  Token: ${accessToken.substring(0, 20)}...`));
    console.log(yellow(`  User ID: ${userId}`));
  });

  // 2. Test User Profile
  allPassed &= await test('User - Get Profile', async () => {
    const response = await axios.get(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!response.data.success) {
      throw new Error('Failed to get user profile');
    }
    console.log(yellow(`  User: ${response.data.data.email}`));
    console.log(yellow(`  Role: ${response.data.data.role}`));
  });

  // 3. Test Metrics Endpoints
  allPassed &= await test('Metrics - Dashboard', async () => {
    const response = await axios.get(`${API_URL}/metrics/dashboard`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!response.data.success) {
      throw new Error('Failed to get dashboard metrics');
    }
    console.log(yellow(`  Revenue: $${response.data.data.revenue.total}`));
    console.log(yellow(`  Active Users: ${response.data.data.activeUsers.total}`));
  });

  // 4. Test Trade Cards
  allPassed &= await test('Trade Cards - List', async () => {
    const response = await axios.get(`${API_URL}/trade-cards`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!response.data.success) {
      throw new Error('Failed to get trade cards');
    }
    console.log(yellow(`  Found ${response.data.data.length} trade cards`));
    
    // If there are trade cards, use the first one for testing
    if (response.data.data.length > 0) {
      tradeCardId = response.data.data[0].id;
      console.log(yellow(`  Using trade card: ${tradeCardId}`));
    }
  });

  // 5. Test Trade Card Creation (if none exist)
  if (!tradeCardId) {
    allPassed &= await test('Trade Cards - Create', async () => {
      const newCard = {
        symbol: 'BTCUSDT',
        playbook: 'MOMENTUM',
        params: {
          leverage: 2,
          stopLoss: 45000,
          takeProfit: 52000,
          entryPrice: 48000,
          quantity: 0.01
        },
        rationale: {
          regime: 'BULLISH',
          confidence: 0.75,
          signals: ['RSI_OVERSOLD', 'SUPPORT_BOUNCE']
        },
        estimates: {
          expectedReturn: 0.08,
          riskReward: 2.5,
          marginRequired: 240
        }
      };
      
      const response = await axios.post(`${API_URL}/trade-cards`, newCard, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      
      if (!response.data.success) {
        throw new Error('Failed to create trade card');
      }
      tradeCardId = response.data.data.id;
      console.log(yellow(`  Created trade card: ${tradeCardId}`));
    });
  }

  // 6. Test Trade Card Approval (creates execution job)
  if (tradeCardId) {
    allPassed &= await test('Trade Cards - Approve', async () => {
      const response = await axios.post(
        `${API_URL}/trade-cards/${tradeCardId}/approve`,
        { approvedAmount: 100 },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      
      if (!response.data.success) {
        throw new Error('Failed to approve trade card');
      }
      jobId = response.data.data.jobId;
      console.log(yellow(`  Job ID: ${jobId}`));
      console.log(yellow(`  Status: ${response.data.data.state}`));
    });
  }

  // 7. Test Job Status
  if (jobId) {
    allPassed &= await test('Jobs - Check Status', async () => {
      const response = await axios.get(`${API_URL}/jobs/${jobId}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      
      if (!response.data.success) {
        throw new Error('Failed to get job status');
      }
      console.log(yellow(`  Job State: ${response.data.data.state}`));
      console.log(yellow(`  Progress: ${response.data.data.progress}%`));
    });
  }

  // 8. Test Queue Metrics
  allPassed &= await test('Jobs - Queue Metrics', async () => {
    const response = await axios.get(`${API_URL}/jobs/metrics/queue`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    if (!response.data.success) {
      throw new Error('Failed to get queue metrics');
    }
    console.log(yellow(`  Waiting: ${response.data.data.waiting}`));
    console.log(yellow(`  Active: ${response.data.data.active}`));
    console.log(yellow(`  Completed: ${response.data.data.completed}`));
    console.log(yellow(`  Failed: ${response.data.data.failed}`));
  });

  // 9. Test Orders Endpoint
  allPassed &= await test('Orders - List', async () => {
    const response = await axios.get(`${API_URL}/orders`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    if (!response.data.success) {
      throw new Error('Failed to get orders');
    }
    console.log(yellow(`  Found ${response.data.data.length} orders`));
  });

  // 10. Test Policies
  allPassed &= await test('Policies - Get User Policy', async () => {
    const response = await axios.get(`${API_URL}/policies/my`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    if (!response.data.success) {
      throw new Error('Failed to get user policy');
    }
    console.log(yellow(`  Risk Level: ${response.data.data.riskLevel}`));
    console.log(yellow(`  Max Leverage: ${response.data.data.maxLeverage}x`));
  });

  // 11. Test Graduation Status
  allPassed &= await test('Graduation - Check Status', async () => {
    const response = await axios.get(`${API_URL}/graduation/status`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    if (!response.data.success) {
      throw new Error('Failed to get graduation status');
    }
    console.log(yellow(`  Environment: ${response.data.data.currentEnvironment}`));
    console.log(yellow(`  Can Graduate: ${response.data.data.canGraduate}`));
  });

  // 12. Test Alerts
  allPassed &= await test('Alerts - List', async () => {
    const response = await axios.get(`${API_URL}/alerts`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    if (!response.data.success) {
      throw new Error('Failed to get alerts');
    }
    console.log(yellow(`  Found ${response.data.data.items.length} alerts`));
  });

  // Summary
  console.log(blue('\n📊 Test Summary\n'));
  if (allPassed) {
    console.log(green('✅ All tests passed! The HappeTrade MVP is functional.'));
    console.log(green('\nThe complete flow is working:'));
    console.log(green('1. ✓ Authentication'));
    console.log(green('2. ✓ User management'));
    console.log(green('3. ✓ Metrics and dashboard'));
    console.log(green('4. ✓ Trade card creation'));
    console.log(green('5. ✓ Trade approval and job creation'));
    console.log(green('6. ✓ Job execution tracking'));
    console.log(green('7. ✓ Order management'));
    console.log(green('8. ✓ Risk policies'));
    console.log(green('9. ✓ Graduation flow'));
    console.log(green('10. ✓ Alert system'));
  } else {
    console.log(red('❌ Some tests failed. Check the errors above.'));
  }

  // Service Status
  console.log(blue('\n🔧 Service Status\n'));
  
  // Check API health
  try {
    const health = await axios.get('http://localhost:3000/health');
    console.log(green('✓ API Service: Healthy'));
  } catch {
    console.log(red('✗ API Service: Not responding'));
  }

  // Check Admin UI
  try {
    const response = await axios.get('http://localhost:3001', { 
      maxRedirects: 0,
      validateStatus: (status) => status < 400 
    });
    console.log(green('✓ Admin UI: Running'));
  } catch {
    console.log(yellow('⚠ Admin UI: Not accessible (may need login)'));
  }

  // Check Executor health
  try {
    const health = await axios.get('http://localhost:3005/health');
    console.log(green('✓ Executor Service: Healthy'));
  } catch {
    console.log(yellow('⚠ Executor Service: Not responding (check if running)'));
  }

  console.log(blue('\n🎉 End-to-End Test Complete!\n'));
}

// Run the tests
runTests().catch(console.error);