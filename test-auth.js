#!/usr/bin/env node

// Simple test script to verify Blofin authentication is working
import { createHmac } from 'crypto';
import { randomUUID } from 'crypto';
import axios from 'axios';

// Test credentials (these should be demo credentials for testing)
const API_KEY = process.env.BLOFIN_API_KEY;
const SECRET_KEY = process.env.BLOFIN_SECRET_KEY;
const PASSPHRASE = process.env.BLOFIN_PASSPHRASE;

if (!API_KEY || !SECRET_KEY || !PASSPHRASE) {
  console.error('Missing required environment variables: BLOFIN_API_KEY, BLOFIN_SECRET_KEY, BLOFIN_PASSPHRASE');
  process.exit(1);
}

function generateSignature(path, method, timestamp, nonce, body = '') {
  // Method must be uppercase
  const uppercaseMethod = method.toUpperCase();
  
  // Concatenate in the exact order: path + method + timestamp + nonce + body
  const prehash = path + uppercaseMethod + timestamp + nonce + body;
  
  console.log('Signature components:');
  console.log('- Path:', path);
  console.log('- Method:', uppercaseMethod);
  console.log('- Timestamp:', timestamp);
  console.log('- Nonce:', nonce);
  console.log('- Body length:', body.length);
  console.log('- Prehash:', prehash.substring(0, 100) + '...');
  
  // Generate HMAC-SHA256 with the secret key to get hex string
  const hexSignature = createHmac('sha256', SECRET_KEY)
    .update(prehash)
    .digest('hex');
  
  // Blofin expects the hex string to be encoded as UTF-8 bytes, then base64
  const base64Signature = Buffer.from(hexSignature, 'utf8').toString('base64');
  
  console.log('- Hex signature:', hexSignature.substring(0, 20) + '...');
  console.log('- Base64 signature:', base64Signature.substring(0, 20) + '...');
  
  return base64Signature;
}

async function testAuthentication() {
  const baseUrl = 'https://demo-trading-openapi.blofin.com';
  const timestamp = Date.now().toString();
  const nonce = randomUUID();
  const method = 'GET';
  const path = '/api/v1/account/balance';
  
  const signature = generateSignature(path, method, timestamp, nonce, '');
  
  const headers = {
    'ACCESS-KEY': API_KEY,
    'ACCESS-SIGN': signature,
    'ACCESS-TIMESTAMP': timestamp,
    'ACCESS-NONCE': nonce,
    'ACCESS-PASSPHRASE': PASSPHRASE,
    'Content-Type': 'application/json'
  };
  
  console.log('\nMaking request to:', baseUrl + path);
  console.log('Headers:', {
    ...headers,
    'ACCESS-KEY': headers['ACCESS-KEY'].substring(0, 8) + '...',
    'ACCESS-SIGN': headers['ACCESS-SIGN'].substring(0, 10) + '...',
    'ACCESS-PASSPHRASE': '***'
  });
  
  try {
    const response = await axios({
      method,
      url: baseUrl + path,
      headers
    });
    
    console.log('\n✅ Authentication successful!');
    console.log('Response code:', response.data?.code);
    console.log('Response message:', response.data?.msg);
    console.log('Data type:', typeof response.data?.data);
    
    if (response.data.code === '0') {
      console.log('✅ API returned success status');
    } else {
      console.log('❌ API returned error:', response.data?.msg);
    }
  } catch (error) {
    console.log('\n❌ Authentication failed!');
    console.log('Status:', error.response?.status);
    console.log('Error message:', error.response?.data?.msg || error.message);
    console.log('Error code:', error.response?.data?.code);
  }
}

console.log('Testing Blofin Authentication Fix');
console.log('=====================================');

testAuthentication()
  .then(() => {
    console.log('\nTest completed.');
  })
  .catch(error => {
    console.error('\nTest failed with error:', error.message);
    process.exit(1);
  });