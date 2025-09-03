#!/usr/bin/env node

const crypto = require('crypto');
const https = require('https');

// Test Blofin authentication
async function testBlofinAuth() {
  // You'll need to provide your actual credentials here
  const apiKey = process.env.BLOFIN_API_KEY || 'YOUR_API_KEY';
  const secretKey = process.env.BLOFIN_SECRET_KEY || 'YOUR_SECRET_KEY';
  const passphrase = process.env.BLOFIN_PASSPHRASE || 'YOUR_PASSPHRASE';
  
  if (apiKey === 'YOUR_API_KEY') {
    console.log('Please set your Blofin credentials in environment variables:');
    console.log('export BLOFIN_API_KEY=your-api-key');
    console.log('export BLOFIN_SECRET_KEY=your-secret-key');
    console.log('export BLOFIN_PASSPHRASE=your-passphrase');
    process.exit(1);
  }

  // Test 1: GET request (account info)
  console.log('\n=== Testing GET request (Account Info) ===');
  await testGetRequest(apiKey, secretKey, passphrase);

  // Test 2: POST request (test order)
  console.log('\n=== Testing POST request (Place Order) ===');
  await testPostRequest(apiKey, secretKey, passphrase);
}

function generateSignature(path, method, timestamp, nonce, body, secretKey) {
  // Blofin signature format: path + method + timestamp + nonce + body
  const prehash = path + method + timestamp + nonce + body;
  console.log('Prehash string:', prehash);
  
  // Generate HMAC-SHA256
  const signature = crypto
    .createHmac('sha256', secretKey)
    .update(prehash)
    .digest('hex');
  
  // Convert hex to Base64
  const base64Signature = Buffer.from(signature, 'hex').toString('base64');
  console.log('Signature:', base64Signature);
  
  return base64Signature;
}

async function testGetRequest(apiKey, secretKey, passphrase) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomUUID();
  const method = 'GET';
  const path = '/api/v1/account/balance';
  const body = '';

  const signature = generateSignature(path, method, timestamp, nonce, body, secretKey);

  const options = {
    hostname: 'openapi.blofin.com',
    port: 443,
    path: path,
    method: method,
    headers: {
      'ACCESS-KEY': apiKey,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-NONCE': nonce,
      'ACCESS-PASSPHRASE': passphrase,
      'ACCESS-SIGN': signature,
      'Content-Type': 'application/json'
    }
  };

  return new Promise((resolve) => {
    const req = https.request(options, (res) => {
      console.log(`Status: ${res.statusCode}`);
      
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        console.log('Response:', JSON.stringify(JSON.parse(data), null, 2));
        resolve();
      });
    });

    req.on('error', (e) => {
      console.error(`Problem with request: ${e.message}`);
      resolve();
    });

    req.end();
  });
}

async function testPostRequest(apiKey, secretKey, passphrase) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomUUID();
  const method = 'POST';
  const path = '/api/v1/trade/order';
  
  // Small test order
  const orderData = {
    instId: 'BTCUSDT',
    tdMode: 'cash',
    side: 'buy',
    ordType: 'market',
    sz: '10' // $10 worth
  };
  
  const body = JSON.stringify(orderData);
  console.log('Request body:', body);

  const signature = generateSignature(path, method, timestamp, nonce, body, secretKey);

  const options = {
    hostname: 'openapi.blofin.com',
    port: 443,
    path: path,
    method: method,
    headers: {
      'ACCESS-KEY': apiKey,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-NONCE': nonce,
      'ACCESS-PASSPHRASE': passphrase,
      'ACCESS-SIGN': signature,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body)
    }
  };

  return new Promise((resolve) => {
    const req = https.request(options, (res) => {
      console.log(`Status: ${res.statusCode}`);
      
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        console.log('Response:', JSON.stringify(JSON.parse(data), null, 2));
        resolve();
      });
    });

    req.on('error', (e) => {
      console.error(`Problem with request: ${e.message}`);
      resolve();
    });

    req.write(body);
    req.end();
  });
}

// Run the test
testBlofinAuth().catch(console.error);