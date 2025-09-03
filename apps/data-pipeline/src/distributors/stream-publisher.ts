import { EventEmitter } from 'events';
import { WebSocket, WebSocketServer } from 'ws';
import { MarketData, EnrichedMarketData, DataSubscription } from '../types';
import pino from 'pino';

export class StreamPublisher extends EventEmitter {
  private logger = pino({ name: 'StreamPublisher' });
  private subscriptions = new Map<string, DataSubscription>();
  private wsServer?: WebSocketServer;
  private clients = new Map<WebSocket, Set<string>>();
  private dataBuffer = new Map<string, EnrichedMarketData[]>();
  private bufferSize = 100;
  private flushInterval = 100; // 100ms
  private flushTimer?: NodeJS.Timeout;

  constructor() {
    super();
    this.startFlushTimer();
  }

  startWebSocketServer(port: number = 8080): void {
    this.wsServer = new WebSocketServer({ port });
    
    this.wsServer.on('connection', (ws) => {
      this.handleNewConnection(ws);
    });

    this.logger.info({ port }, 'WebSocket server started');
  }

  private handleNewConnection(ws: WebSocket): void {
    const clientId = this.generateClientId();
    this.clients.set(ws, new Set());

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        this.handleClientMessage(ws, data);
      } catch (error) {
        this.logger.error({ error }, 'Invalid client message');
        ws.send(JSON.stringify({ 
          type: 'error', 
          message: 'Invalid message format' 
        }));
      }
    });

    ws.on('close', () => {
      this.handleClientDisconnect(ws);
    });

    ws.on('error', (error) => {
      this.logger.error({ error, clientId }, 'WebSocket client error');
    });

    // Send welcome message
    ws.send(JSON.stringify({
      type: 'connected',
      clientId,
      timestamp: Date.now()
    }));
  }

  private handleClientMessage(ws: WebSocket, message: any): void {
    const { action, symbols, channels } = message;

    switch (action) {
      case 'subscribe':
        this.handleSubscribe(ws, symbols, channels);
        break;
      case 'unsubscribe':
        this.handleUnsubscribe(ws, symbols);
        break;
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
        break;
      default:
        ws.send(JSON.stringify({ 
          type: 'error', 
          message: `Unknown action: ${action}` 
        }));
    }
  }

  private handleSubscribe(ws: WebSocket, symbols: string[], channels?: string[]): void {
    const clientSubs = this.clients.get(ws);
    if (!clientSubs) return;

    for (const symbol of symbols) {
      clientSubs.add(symbol);
      
      // Send initial snapshot
      const snapshot = this.getSnapshot(symbol);
      if (snapshot) {
        ws.send(JSON.stringify({
          type: 'snapshot',
          symbol,
          data: snapshot,
          timestamp: Date.now()
        }));
      }
    }

    ws.send(JSON.stringify({
      type: 'subscribed',
      symbols,
      channels,
      timestamp: Date.now()
    }));

    this.logger.info({ symbols, channels }, 'Client subscribed');
  }

  private handleUnsubscribe(ws: WebSocket, symbols: string[]): void {
    const clientSubs = this.clients.get(ws);
    if (!clientSubs) return;

    for (const symbol of symbols) {
      clientSubs.delete(symbol);
    }

    ws.send(JSON.stringify({
      type: 'unsubscribed',
      symbols,
      timestamp: Date.now()
    }));
  }

  private handleClientDisconnect(ws: WebSocket): void {
    this.clients.delete(ws);
    this.logger.info('Client disconnected');
  }

  publish(data: EnrichedMarketData): void {
    // Add to buffer
    if (!this.dataBuffer.has(data.symbol)) {
      this.dataBuffer.set(data.symbol, []);
    }
    
    const buffer = this.dataBuffer.get(data.symbol)!;
    buffer.push(data);
    
    // Limit buffer size
    if (buffer.length > this.bufferSize) {
      buffer.shift();
    }

    // Emit for local subscribers
    this.emit('data', data);
    
    // Call subscription callbacks
    for (const subscription of this.subscriptions.values()) {
      if (subscription.symbols.includes(data.symbol)) {
        if (this.matchesFilters(data, subscription.filters)) {
          subscription.callback(data);
        }
      }
    }
  }

  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => {
      this.flushToClients();
    }, this.flushInterval);
  }

  private flushToClients(): void {
    if (!this.wsServer || this.clients.size === 0) return;

    for (const [ws, symbols] of this.clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;

      const updates: any[] = [];
      
      for (const symbol of symbols) {
        const buffer = this.dataBuffer.get(symbol);
        if (buffer && buffer.length > 0) {
          // Send the latest data point
          const latest = buffer[buffer.length - 1];
          updates.push({
            symbol,
            data: this.formatDataForClient(latest)
          });
        }
      }

      if (updates.length > 0) {
        try {
          ws.send(JSON.stringify({
            type: 'update',
            updates,
            timestamp: Date.now()
          }));
        } catch (error) {
          this.logger.error({ error }, 'Failed to send update to client');
        }
      }
    }

    // Clear sent data from buffers
    for (const buffer of this.dataBuffer.values()) {
      buffer.length = 0;
    }
  }

  private formatDataForClient(data: EnrichedMarketData): any {
    return {
      timestamp: data.timestamp,
      open: data.open.toString(),
      high: data.high.toString(),
      low: data.low.toString(),
      close: data.close.toString(),
      volume: data.volume.toString(),
      trades: data.trades,
      vwap: data.vwap?.toString(),
      bid: data.bid?.toString(),
      ask: data.ask?.toString(),
      spread: data.spread?.toString(),
      indicators: data.indicators,
      metadata: data.metadata
    };
  }

  subscribe(subscription: DataSubscription): void {
    this.subscriptions.set(subscription.id, subscription);
    this.logger.info({ id: subscription.id, symbols: subscription.symbols }, 'Added subscription');
  }

  unsubscribe(subscriptionId: string): void {
    this.subscriptions.delete(subscriptionId);
    this.logger.info({ id: subscriptionId }, 'Removed subscription');
  }

  private matchesFilters(data: EnrichedMarketData, filters?: any): boolean {
    if (!filters) return true;

    if (filters.minVolume && data.volume.lt(filters.minVolume)) {
      return false;
    }

    if (filters.minPrice && data.close.lt(filters.minPrice)) {
      return false;
    }

    if (filters.sources && !filters.sources.includes(data.source)) {
      return false;
    }

    return true;
  }

  private getSnapshot(symbol: string): any | null {
    const buffer = this.dataBuffer.get(symbol);
    if (!buffer || buffer.length === 0) return null;

    const latest = buffer[buffer.length - 1];
    return this.formatDataForClient(latest);
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  broadcast(message: any): void {
    if (!this.wsServer) return;

    const payload = JSON.stringify(message);
    
    for (const ws of this.clients.keys()) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch (error) {
          this.logger.error({ error }, 'Failed to broadcast to client');
        }
      }
    }
  }

  getStats(): {
    connectedClients: number;
    totalSubscriptions: number;
    symbolsTracked: number;
    bufferSizes: Map<string, number>;
  } {
    const symbolsTracked = new Set<string>();
    
    for (const symbols of this.clients.values()) {
      for (const symbol of symbols) {
        symbolsTracked.add(symbol);
      }
    }

    const bufferSizes = new Map<string, number>();
    for (const [symbol, buffer] of this.dataBuffer) {
      bufferSizes.set(symbol, buffer.length);
    }

    return {
      connectedClients: this.clients.size,
      totalSubscriptions: this.subscriptions.size,
      symbolsTracked: symbolsTracked.size,
      bufferSizes
    };
  }

  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    if (this.wsServer) {
      // Close all client connections
      for (const ws of this.clients.keys()) {
        ws.close();
      }
      
      this.wsServer.close();
      this.wsServer = undefined;
    }

    this.clients.clear();
    this.subscriptions.clear();
    this.dataBuffer.clear();
  }
}