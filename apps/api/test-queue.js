#!/usr/bin/env node

/**
 * Test script to verify Bull queue integration is working
 */

const API_URL = 'http://localhost:3000/api/v1';
let authToken = '';

// Helper to make API requests
async function apiRequest(method, path, body = null, token = null) {
  const headers = {
    'Content-Type': 'application/json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  const options = {
    method,
    headers,
  };
  
  if (body) {
    options.body = JSON.stringify(body);
  }
  
  try {
    const response = await fetch(`${API_URL}${path}`, options);
    const data = await response.json();
    
    if (!response.ok) {
      console.error(`API Error (${response.status}):`, data);
      return { error: data, status: response.status };
    }
    
    return data;
  } catch (error) {
    console.error('Request failed:', error.message);
    return { error: error.message };
  }
}

// Test 1: Login
async function login() {
  console.log('\n1. Testing login...');
  const result = await apiRequest('POST', '/auth/login', {
    email: 'trader@example.com',
    password: 'TradeSafe123!',
  });
  
  if (result.error) {
    console.error('Login failed:', result.error);
    return false;
  }
  
  authToken = result.data.token;
  console.log('✅ Login successful');
  return true;
}

// Test 2: Get queue metrics
async function getQueueMetrics() {
  console.log('\n2. Testing queue metrics...');
  const result = await apiRequest('GET', '/jobs/metrics/queue', null, authToken);
  
  if (result.error) {
    console.error('Failed to get queue metrics:', result.error);
    return false;
  }
  
  console.log('✅ Queue metrics:', JSON.stringify(result.data, null, 2));
  return true;
}

// Test 3: Create a mock trade card and approve it (which should create a job)
async function createAndApproveTradeCard() {
  console.log('\n3. Testing trade card approval with job creation...');
  
  // First, get the list of trade cards
  const listResult = await apiRequest('GET', '/trade-cards?state=AWAITING_APPROVAL', null, authToken);
  
  if (listResult.error) {
    console.error('Failed to list trade cards:', listResult.error);
    return false;
  }
  
  if (listResult.data && listResult.data.length > 0) {
    // Approve the first awaiting trade card
    const tradeCard = listResult.data[0];
    console.log(`Found trade card ${tradeCard.id}, approving...`);
    
    const approveResult = await apiRequest('POST', `/trade-cards/${tradeCard.id}/approve`, {
      amount: 100,
    }, authToken);
    
    if (approveResult.error) {
      console.error('Failed to approve trade card:', approveResult.error);
      return false;
    }
    
    console.log('✅ Trade card approved, job ID:', approveResult.jobId);
    
    // Check job status
    if (approveResult.jobId) {
      await checkJobStatus(approveResult.jobId);
    }
    
    return true;
  } else {
    console.log('No trade cards awaiting approval found');
    return true;
  }
}

// Test 4: Check job status
async function checkJobStatus(jobId) {
  console.log(`\n4. Checking job status for ${jobId}...`);
  const result = await apiRequest('GET', `/jobs/${jobId}`, null, authToken);
  
  if (result.error) {
    console.error('Failed to get job status:', result.error);
    return false;
  }
  
  console.log('✅ Job status:', JSON.stringify(result.data, null, 2));
  return true;
}

// Test 5: Test panic endpoint
async function testPanicEndpoint() {
  console.log('\n5. Testing panic endpoint...');
  const result = await apiRequest('POST', '/orders/panic', {
    reason: 'Test panic action',
    closePositions: false,
    cancelOrders: true,
  }, authToken);
  
  if (result.error) {
    console.error('Failed to execute panic:', result.error);
    return false;
  }
  
  console.log('✅ Panic action initiated, job ID:', result.data.jobId);
  
  // Check job status
  if (result.data && result.data.jobId) {
    await checkJobStatus(result.data.jobId);
  }
  
  return true;
}

// Main test runner
async function runTests() {
  console.log('=== Bull Queue Integration Test ===');
  console.log('API URL:', API_URL);
  
  // Run tests in sequence
  const tests = [
    login,
    getQueueMetrics,
    createAndApproveTradeCard,
    testPanicEndpoint,
  ];
  
  let allPassed = true;
  
  for (const test of tests) {
    const passed = await test();
    if (!passed) {
      allPassed = false;
      console.log(`\n❌ Test failed: ${test.name}`);
      break;
    }
  }
  
  if (allPassed) {
    console.log('\n✅ All tests passed!');
  } else {
    console.log('\n❌ Some tests failed');
  }
  
  // Final queue metrics
  if (authToken) {
    console.log('\n=== Final Queue Metrics ===');
    await getQueueMetrics();
  }
}

// Run the tests
runTests().catch(console.error);