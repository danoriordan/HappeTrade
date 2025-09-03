#!/usr/bin/env node

import 'dotenv/config';
import { BlofinWebSocketClient } from './packages/adapters-blofin/dist/ws-client.js';
import { createLogger } from './packages/shared-utils/dist/logger.js';

const logger = createLogger('WebSocketTest');

async function testWebSocketConnection() {
  logger.info('Starting WebSocket connection test...');
  
  const apiKey = process.env.BLOFIN_API_KEY;
  const apiSecret = process.env.BLOFIN_API_SECRET;
  const passphrase = process.env.BLOFIN_PASSPHRASE;
  
  if (!apiKey || !apiSecret || !passphrase) {
    logger.error('Missing Blofin credentials. Please set BLOFIN_API_KEY, BLOFIN_API_SECRET, and BLOFIN_PASSPHRASE');
    process.exit(1);
  }
  
  const wsClient = new BlofinWebSocketClient({
    apiKey,
    secretKey: apiSecret,
    passphrase,
    environment: process.env.BLOFIN_ENV === 'demo' ? 'demo' : 'prod'
  });
  
  // Set up event handlers
  wsClient.on('authenticated', () => {
    logger.info('✅ Successfully authenticated with Blofin WebSocket');
    
    // Subscribe to some test channels
    logger.info('Subscribing to market data...');
    
    // Subscribe to BTC ticker
    wsClient.subscribeTicker('BTCUSDT', (ticker) => {
      logger.info({ 
        symbol: 'BTCUSDT',
        price: ticker.last,
        bid: ticker.bidPx,
        ask: ticker.askPx,
        volume: ticker.vol24h
      }, 'Ticker update received');
    });
    
    // Subscribe to positions
    wsClient.subscribePositions((position) => {
      logger.info({ position }, 'Position update received');
    });
    
    // Subscribe to orders
    wsClient.subscribeOrders((order) => {
      logger.info({ order }, 'Order update received');
    });
  });
  
  wsClient.on('auth_failed', (error) => {
    logger.error({ error }, '❌ Authentication failed');
    process.exit(1);
  });
  
  wsClient.on('error', (error) => {
    logger.error({ error }, 'WebSocket error');
  });
  
  wsClient.on('subscribed', (arg) => {
    logger.info({ channel: arg?.channel }, '✅ Subscribed to channel');
  });
  
  // Connect
  try {
    logger.info('Connecting to Blofin WebSocket...');
    await wsClient.connect();
    
    // Keep the connection alive for testing
    logger.info('WebSocket connected. Press Ctrl+C to exit.');
    
    // Send periodic pings to keep connection alive
    setInterval(() => {
      if (wsClient.getConnectionStatus()) {
        logger.debug('Connection is alive');
      }
    }, 30000);
    
  } catch (error) {
    logger.error({ error }, 'Failed to connect');
    process.exit(1);
  }
  
  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    logger.info('Shutting down...');
    await wsClient.disconnect();
    process.exit(0);
  });
}

// Run the test
testWebSocketConnection().catch(error => {
  logger.error({ error }, 'Test failed');
  process.exit(1);
});