import { Decimal } from 'decimal.js';

// Market Data Types
export interface MarketData {
  symbol: string;
  timestamp: number;
  open: Decimal;
  high: Decimal;
  low: Decimal;
  close: Decimal;
  volume: Decimal;
  trades: number;
  vwap?: Decimal;
  bid?: Decimal;
  ask?: Decimal;
  spread?: Decimal;
  source: string;
}

export interface EnrichedMarketData extends MarketData {
  indicators?: {
    rsi?: number;
    macd?: {
      macd: number;
      signal: number;
      histogram: number;
    };
    bollinger?: {
      upper: number;
      middle: number;
      lower: number;
    };
    atr?: number;
    volume_profile?: Record<string, number>;
  };
  metadata: {
    latency: number;
    quality_score: number;
    anomaly_detected: boolean;
    processing_time?: number;
  };
}

// WebSocket Message Types
export interface WSMessage {
  action: 'subscribe' | 'unsubscribe' | 'ping';
  symbols?: string[];
  channels?: ('trades' | 'orderbook' | 'ticker' | 'kline')[];
  interval?: string;
}

export interface WSDataMessage {
  channel: string;
  symbol: string;
  timestamp: number;
  data: any;
}

// Data Quality Types
export interface ValidationRule {
  name: string;
  check: (data: MarketData) => boolean;
  severity: 'critical' | 'warning' | 'info';
}

export interface ValidationResult {
  valid: boolean;
  warnings: Array<{ rule: string; severity: string }>;
  errors: Array<{ rule: string; severity: string }>;
}

export interface QualityMetrics {
  overall: number;
  bySource: Record<string, number>;
  issues: Array<{
    symbol: string;
    timestamp: number;
    issue: string;
    severity: string;
  }>;
  recommendations: string[];
}

// Aggregation Types
export interface AggregatedData {
  symbol: string;
  period: string;
  open: Decimal;
  high: Decimal;
  low: Decimal;
  close: Decimal;
  volume: Decimal;
  vwap: Decimal;
  trades: number;
  sources: string[];
  confidence: number;
  timestamp: number;
}

// Stream Processing Types
export interface StreamConfig {
  batchSize: number;
  batchInterval: number;
  maxRetries: number;
  retryDelay: number;
}

export interface ProcessingMetrics {
  ingestion: {
    rate: number;        // messages/second
    lag: number;         // milliseconds
    errors: number;      // count
  };
  processing: {
    throughput: number;  // messages/second
    latency: number;     // milliseconds
    backlog: number;     // queued messages
  };
  storage: {
    writeRate: number;   // MB/second
    queryTime: number;   // milliseconds
    diskUsage: number;   // percentage
  };
}

// Cache Types
export interface CacheLayer {
  name: 'hot' | 'warm' | 'cold';
  ttl: number;      // seconds
  capacity: number;  // max items
}

// Historical Data Types
export interface HistoricalDataRequest {
  symbol: string;
  from: Date;
  to: Date;
  interval: '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';
  indicators?: string[];
}

export interface DataSubscription {
  id: string;
  symbols: string[];
  channels: string[];
  callback: (data: EnrichedMarketData) => void;
  filters?: {
    minVolume?: number;
    minPrice?: number;
    sources?: string[];
  };
}