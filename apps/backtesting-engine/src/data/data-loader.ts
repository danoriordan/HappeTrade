import { addMinutes, isWithinInterval } from 'date-fns';
import type { MarketBar } from '../types';

export class DataLoader {
  private cache: Map<string, MarketBar[]>;
  
  constructor() {
    this.cache = new Map();
  }
  
  async loadData(
    symbols: string[],
    startDate: Date,
    endDate: Date,
    frequency: string
  ): Promise<MarketBar[]> {
    const allBars: MarketBar[] = [];
    
    for (const symbol of symbols) {
      const bars = await this.loadSymbolData(symbol, startDate, endDate, frequency);
      allBars.push(...bars);
    }
    
    // Sort by timestamp
    allBars.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    return allBars;
  }
  
  async loadSymbolData(
    symbol: string,
    startDate: Date,
    endDate: Date,
    frequency: string
  ): Promise<MarketBar[]> {
    // Check cache
    const cacheKey = `${symbol}_${frequency}`;
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey)!;
      return cached.filter(bar => 
        isWithinInterval(bar.timestamp, { start: startDate, end: endDate })
      );
    }
    
    // For MVP, generate synthetic data
    // In production, this would fetch from a data provider
    const bars = this.generateSyntheticData(symbol, startDate, endDate, frequency);
    
    // Cache the data
    this.cache.set(cacheKey, bars);
    
    return bars;
  }
  
  private generateSyntheticData(
    symbol: string,
    startDate: Date,
    endDate: Date,
    frequency: string
  ): MarketBar[] {
    const bars: MarketBar[] = [];
    const minutesPerBar = this.getMinutesPerBar(frequency);
    
    // Generate realistic price data using random walk with trend
    let currentTime = new Date(startDate);
    let price = this.getInitialPrice(symbol);
    let volume = 100000;
    let volatility = 0.02; // 2% daily volatility
    const trend = 0.0001; // Slight upward trend
    
    while (currentTime <= endDate) {
      // Random walk with trend
      const change = (Math.random() - 0.5) * volatility + trend;
      price = price * (1 + change);
      
      // Generate OHLC
      const open = price;
      const close = price * (1 + (Math.random() - 0.5) * volatility / 10);
      const high = Math.max(open, close) * (1 + Math.random() * volatility / 20);
      const low = Math.min(open, close) * (1 - Math.random() * volatility / 20);
      
      // Random volume
      volume = volume * (0.8 + Math.random() * 0.4);
      
      // Calculate spread based on volatility
      const spread = 0.0001 + volatility * 0.001;
      
      bars.push({
        symbol,
        timestamp: new Date(currentTime),
        open,
        high,
        low,
        close,
        volume,
        vwap: (high + low + close) / 3,
        bid: close * (1 - spread / 2),
        ask: close * (1 + spread / 2),
        spread,
        volatility: volatility + (Math.random() - 0.5) * 0.001,
        fundingRate: (Math.random() - 0.5) * 0.0002 // -2bp to +2bp
      });
      
      // Update for next bar
      currentTime = addMinutes(currentTime, minutesPerBar);
      price = close;
      
      // Occasionally change volatility regime
      if (Math.random() < 0.01) {
        volatility = 0.01 + Math.random() * 0.03;
      }
    }
    
    return bars;
  }
  
  private getInitialPrice(symbol: string): number {
    // Return different initial prices based on symbol
    const prices: Record<string, number> = {
      'BTCUSDT': 45000,
      'ETHUSDT': 3000,
      'BNBUSDT': 400,
      'SOLUSDT': 100,
      'ADAUSDT': 0.5,
      'DOTUSDT': 20,
      'JUPUSDT': 0.5,
      'ATOMUSDT': 10
    };
    
    return prices[symbol] || 100;
  }
  
  private getMinutesPerBar(frequency: string): number {
    const map: Record<string, number> = {
      '1m': 1,
      '5m': 5,
      '15m': 15,
      '30m': 30,
      '1h': 60,
      '4h': 240,
      '1d': 1440
    };
    
    return map[frequency] || 5;
  }
  
  clearCache(): void {
    this.cache.clear();
  }
  
  // Load data from CSV file (for testing with real data)
  async loadFromCSV(filePath: string): Promise<MarketBar[]> {
    // This would be implemented to read CSV files
    // For now, return empty array
    return [];
  }
  
  // Load data from database
  async loadFromDatabase(
    symbol: string,
    startDate: Date,
    endDate: Date
  ): Promise<MarketBar[]> {
    // This would connect to the database and fetch historical data
    // For now, use synthetic data
    return this.generateSyntheticData(symbol, startDate, endDate, '5m');
  }
}