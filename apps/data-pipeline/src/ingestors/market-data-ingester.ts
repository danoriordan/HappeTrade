import { EventEmitter } from 'events';
import WebSocket from 'ws';
import { Decimal } from 'decimal.js';
import pino from 'pino';
import { MarketData, WSMessage, WSDataMessage } from '../types';
import { BlofinWebSocketClient } from '@happetrade/adapters-blofin';

export interface MarketDataIngesterConfig {
  source: 'blofin' | 'binance' | 'aggregate';
  symbols: string[];
  intervals: string[];
  reconnectDelay?: number;
  maxReconnectAttempts?: number;
  heartbeatInterval?: number;
}

export class MarketDataIngester extends EventEmitter {
  private config: MarketDataIngesterConfig;
  private ws: WebSocket | null = null;
  private blofinClient: BlofinWebSocketClient | null = null;
  private reconnectAttempts = 0;
  private isConnected = false;
  private heartbeatTimer?: NodeJS.Timeout;
  private lastHeartbeat?: number;
  private logger = pino({ name: 'MarketDataIngester' });
  private subscriptions = new Set<string>();

  constructor(config: MarketDataIngesterConfig) {
    super();
    this.config = {
      reconnectDelay: 5000,
      maxReconnectAttempts: 10,
      heartbeatInterval: 30000,
      ...config
    };
  }

  async connect(): Promise<void> {
    try {
      if (this.config.source === 'blofin') {
        await this.connectBlofin();
      } else {
        throw new Error(`Unsupported source: ${this.config.source}`);
      }
      
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.startHeartbeat();
      this.emit('connected');
    } catch (error) {
      this.logger.error({ error }, 'Failed to connect to market data source');
      await this.handleReconnect();
    }
  }

  private async connectBlofin(): Promise<void> {
    const apiKey = process.env.BLOFIN_API_KEY;
    const apiSecret = process.env.BLOFIN_API_SECRET;
    const passphrase = process.env.BLOFIN_PASSPHRASE;

    if (!apiKey || !apiSecret || !passphrase) {
      throw new Error('Blofin credentials not configured');
    }

    this.blofinClient = new BlofinWebSocketClient({
      apiKey,
      secretKey: apiSecret,
      passphrase,
      environment: process.env.BLOFIN_ENV === 'demo' ? 'demo' : 'prod'
    });

    // Set up event handlers for WebSocket lifecycle
    this.blofinClient.on('authenticated', () => {
      this.logger.info('Authenticated with Blofin WebSocket');
      this.subscribeToChannels();
    });

    this.blofinClient.on('auth_failed', (error: string) => {
      this.logger.error({ error }, 'Blofin WebSocket authentication failed');
      this.emit('error', new Error(`Auth failed: ${error}`));
    });

    this.blofinClient.on('error', (error: any) => {
      this.logger.error({ error }, 'Blofin WebSocket error');
      this.emit('error', error);
    });

    this.blofinClient.on('subscribed', (arg: any) => {
      this.logger.info({ channel: arg?.channel }, 'Subscribed to channel');
    });

    await this.blofinClient.connect();
  }

  private async subscribeToChannels(): Promise<void> {
    if (!this.blofinClient) return;

    for (const symbol of this.config.symbols) {
      // Subscribe to ticker data with handler
      this.blofinClient.subscribeTicker(symbol, (ticker) => {
        this.processTickerData(symbol, ticker);
      });
      this.subscriptions.add(`ticker:${symbol}`);

      // Subscribe to trades with handler
      this.blofinClient.subscribeTrades(symbol, (trades) => {
        for (const trade of trades) {
          this.processTradeData(symbol, trade);
        }
      });
      this.subscriptions.add(`trades:${symbol}`);

      // Subscribe to order book if needed
      this.blofinClient.subscribeOrderBook(symbol, (orderbook) => {
        // Process order book data if needed
        this.emit('orderbook', { symbol, orderbook });
      });
      this.subscriptions.add(`orderbook:${symbol}`);
    }

    // Subscribe to position and order updates for monitoring
    this.blofinClient.subscribePositions((position) => {
      this.emit('position', position);
    });

    this.blofinClient.subscribeOrders((order) => {
      this.emit('order', order);
    });

    this.logger.info({ subscriptions: Array.from(this.subscriptions) }, 'Subscribed to channels');
  }

  private handleBlofinMessage(message: any): void {
    try {
      if (message.event === 'subscribe' || message.event === 'unsubscribe') {
        this.logger.debug({ message }, 'Subscription event');
        return;
      }

      if (message.arg && message.data) {
        const { channel, instId } = message.arg;
        const data = message.data[0];

        if (channel.startsWith('candle')) {
          this.processKlineData(instId, data);
        } else if (channel === 'tickers') {
          this.processTickerData(instId, data);
        } else if (channel === 'trades') {
          this.processTradeData(instId, data);
        }
      }
    } catch (error) {
      this.logger.error({ error, message }, 'Error processing Blofin message');
    }
  }

  private processKlineData(symbol: string, data: any): void {
    const marketData: MarketData = {
      symbol,
      timestamp: parseInt(data.ts),
      open: new Decimal(data.o),
      high: new Decimal(data.h),
      low: new Decimal(data.l),
      close: new Decimal(data.c),
      volume: new Decimal(data.vol),
      trades: parseInt(data.count || '0'),
      source: 'blofin'
    };

    this.emit('data', marketData);
  }

  private processTickerData(symbol: string, data: any): void {
    const marketData: Partial<MarketData> = {
      symbol,
      timestamp: parseInt(data.ts),
      close: new Decimal(data.last),
      bid: new Decimal(data.bidPx),
      ask: new Decimal(data.askPx),
      volume: new Decimal(data.vol24h),
      source: 'blofin'
    };

    // Calculate spread
    if (marketData.bid && marketData.ask) {
      marketData.spread = marketData.ask.minus(marketData.bid);
    }

    this.emit('ticker', marketData);
  }

  private processTradeData(symbol: string, data: any): void {
    const trade = {
      symbol,
      timestamp: parseInt(data.ts),
      price: new Decimal(data.px),
      volume: new Decimal(data.sz),
      side: data.side,
      source: 'blofin'
    };

    this.emit('trade', trade);
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.blofinClient) {
        // Send ping message - the ws-client handles heartbeats internally
        this.lastHeartbeat = Date.now();
      }
    }, this.config.heartbeatInterval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
  }

  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts!) {
      this.logger.error('Max reconnection attempts reached');
      this.emit('max_reconnect_reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.config.reconnectDelay! * Math.pow(1.5, this.reconnectAttempts - 1);
    
    this.logger.info({ 
      attempt: this.reconnectAttempts, 
      delay 
    }, 'Attempting to reconnect');

    setTimeout(() => {
      this.connect();
    }, delay);
  }

  async disconnect(): Promise<void> {
    this.stopHeartbeat();
    
    if (this.blofinClient) {
      await this.blofinClient.disconnect();
      this.blofinClient = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.isConnected = false;
    this.subscriptions.clear();
    this.emit('disconnected');
  }

  async subscribe(params: { symbol: string; interval?: string }): Promise<void> {
    if (!this.isConnected || !this.blofinClient) {
      throw new Error('Not connected to market data source');
    }

    const { symbol, interval } = params;

    // Add to config if not already present
    if (!this.config.symbols.includes(symbol)) {
      this.config.symbols.push(symbol);
    }

    if (interval && !this.config.intervals.includes(interval)) {
      this.config.intervals.push(interval);
    }

    // Subscribe to channels
    await this.blofinClient.subscribe('tickers', { instId: symbol });

    if (interval) {
      await this.blofinClient.subscribe('candle' + interval, { instId: symbol });
    }
  }

  async unsubscribe(params: { symbol: string; interval?: string }): Promise<void> {
    if (!this.isConnected || !this.blofinClient) {
      return;
    }

    const { symbol, interval } = params;

    await this.blofinClient.unsubscribe('tickers', { instId: symbol });

    if (interval) {
      await this.blofinClient.unsubscribe('candle' + interval, { instId: symbol });
    }

    // Remove from subscriptions
    this.subscriptions.delete(`tickers:${symbol}`);
    if (interval) {
      this.subscriptions.delete(`candle${interval}:${symbol}`);
    }
  }

  getStatus(): { 
    connected: boolean; 
    source: string; 
    subscriptions: string[];
    lastHeartbeat?: number;
  } {
    return {
      connected: this.isConnected,
      source: this.config.source,
      subscriptions: Array.from(this.subscriptions),
      lastHeartbeat: this.lastHeartbeat
    };
  }
}