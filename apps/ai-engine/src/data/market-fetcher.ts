import { OHLCV } from './feature-engineer';

/**
 * Fetch market data from exchange or data provider
 * For MVP, this generates realistic synthetic data
 */
export async function fetchMarketData(
  symbol: string,
  timeframe: string,
  limit: number
): Promise<OHLCV[]> {
  // In production, this would connect to exchange API or data provider
  // For MVP demonstration, we'll generate synthetic but realistic data
  
  const data: OHLCV[] = [];
  const now = Date.now();
  const intervalMs = getIntervalMs(timeframe);
  
  // Generate realistic price movement
  let basePrice = getBasePrice(symbol);
  let volume = 1000000;
  
  for (let i = limit - 1; i >= 0; i--) {
    const timestamp = now - (i * intervalMs);
    
    // Add some randomness with mean reversion
    const volatility = 0.002; // 0.2% per candle
    const trend = Math.sin(i / 20) * 0.001; // Cyclical trend
    const noise = (Math.random() - 0.5) * volatility;
    
    // Price changes
    const change = trend + noise;
    basePrice *= (1 + change);
    
    // OHLC calculation
    const open = basePrice;
    const close = basePrice * (1 + (Math.random() - 0.5) * 0.001);
    const high = Math.max(open, close) * (1 + Math.random() * 0.0005);
    const low = Math.min(open, close) * (1 - Math.random() * 0.0005);
    
    // Volume with some randomness
    volume = volume * (0.9 + Math.random() * 0.2);
    
    data.push({
      timestamp,
      open,
      high,
      low,
      close,
      volume
    });
    
    // Update base price for next candle
    basePrice = close;
  }
  
  return data;
}

/**
 * Get interval in milliseconds for timeframe
 */
function getIntervalMs(timeframe: string): number {
  const intervals: Record<string, number> = {
    '1m': 60 * 1000,
    '5m': 5 * 60 * 1000,
    '15m': 15 * 60 * 1000,
    '30m': 30 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '4h': 4 * 60 * 60 * 1000,
    '1d': 24 * 60 * 60 * 1000
  };
  
  return intervals[timeframe] || intervals['1h'];
}

/**
 * Get base price for symbol
 */
function getBasePrice(symbol: string): number {
  const prices: Record<string, number> = {
    'BTCUSDT': 45000,
    'ETHUSDT': 2500,
    'BNBUSDT': 320,
    'SOLUSDT': 100,
    'ADAUSDT': 0.5,
    'DOGEUSDT': 0.08,
    'JUPUSDT': 0.5,
    'TRBUSDT': 80
  };
  
  return prices[symbol] || 100;
}

/**
 * Fetch real-time market data from exchange
 * This would be implemented with actual exchange integration
 */
export async function fetchRealTimeData(
  symbol: string,
  exchange: string = 'blofin'
): Promise<OHLCV> {
  // In production, this would connect to WebSocket or REST API
  // For MVP, return current synthetic data point
  
  const basePrice = getBasePrice(symbol);
  const now = Date.now();
  
  const open = basePrice;
  const close = basePrice * (1 + (Math.random() - 0.5) * 0.002);
  const high = Math.max(open, close) * (1 + Math.random() * 0.001);
  const low = Math.min(open, close) * (1 - Math.random() * 0.001);
  const volume = 100000 + Math.random() * 50000;
  
  return {
    timestamp: now,
    open,
    high,
    low,
    close,
    volume
  };
}

/**
 * Fetch historical data for backtesting
 */
export async function fetchHistoricalData(
  symbol: string,
  startTime: number,
  endTime: number,
  timeframe: string
): Promise<OHLCV[]> {
  const intervalMs = getIntervalMs(timeframe);
  const numCandles = Math.floor((endTime - startTime) / intervalMs);
  
  // For MVP, generate consistent historical data
  const data: OHLCV[] = [];
  let basePrice = getBasePrice(symbol);
  
  for (let i = 0; i < numCandles; i++) {
    const timestamp = startTime + (i * intervalMs);
    
    // Historical trend simulation
    const longTermTrend = Math.sin(i / 100) * 0.01;
    const shortTermNoise = (Math.random() - 0.5) * 0.005;
    
    basePrice *= (1 + longTermTrend + shortTermNoise);
    
    const open = basePrice;
    const close = basePrice * (1 + (Math.random() - 0.5) * 0.002);
    const high = Math.max(open, close) * (1 + Math.random() * 0.001);
    const low = Math.min(open, close) * (1 - Math.random() * 0.001);
    const volume = 500000 + Math.random() * 500000;
    
    data.push({
      timestamp,
      open,
      high,
      low,
      close,
      volume
    });
    
    basePrice = close;
  }
  
  return data;
}