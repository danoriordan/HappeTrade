import WebSocket from 'ws';
import {
  createLogger,
  sleep,
  generateHmacSignature
} from '@happetrade/shared-utils';
import {
  BlofinConfig,
  BlofinTicker,
  BlofinOrderBook,
  BlofinTrade,
  BlofinOrder,
  BlofinPosition,
  BlofinBalance
} from './types.js';
import {
  BLOFIN_ENDPOINTS,
  BLOFIN_WS_CHANNELS,
  BLOFIN_DEFAULT_SETTINGS
} from './constants.js';

const logger = createLogger('BlofinWebSocketClient');

export type MessageHandler = (data: any) => void;

export class BlofinWebSocketClient {
  private ws?: WebSocket;
  private readonly config: BlofinConfig;
  private readonly handlers = new Map<string, Set<MessageHandler>>();
  private reconnectAttempts = 0;
  private pingInterval?: NodeJS.Timeout;
  private isConnected = false;
  private subscriptions = new Set<string>();

  constructor(config: BlofinConfig) {
    this.config = config;
  }

  /**
   * Connect to WebSocket
   */
  async connect(): Promise<void> {
    const wsUrl = this.config.wsUrl || BLOFIN_ENDPOINTS[this.config.environment].ws;
    
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(wsUrl);
      
      this.ws.on('open', () => {
        logger.info({ action: 'websocket_connected', url: wsUrl });
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.startPing();
        
        // Set up one-time authentication handler
        const authHandler = () => {
          // Resubscribe to channels after authentication
          for (const channel of this.subscriptions) {
            const [channelName, paramsStr] = channel.split(':');
            if (channelName) {
              const params = paramsStr ? JSON.parse(paramsStr) : undefined;
              this.subscribe(channelName, params);
            }
          }
          // Remove the handler after use
          this.off('authenticated', authHandler);
        };
        
        this.on('authenticated', authHandler);
        this.authenticate();
        
        resolve();
      });
      
      this.ws.on('message', (data: WebSocket.Data) => {
        this.handleMessage(data.toString());
      });
      
      this.ws.on('error', (error) => {
        logger.error({ action: 'websocket_error', error: error.message });
        reject(error);
      });
      
      this.ws.on('close', () => {
        logger.info({ action: 'websocket_closed' });
        this.isConnected = false;
        this.stopPing();
        this.handleReconnect();
      });
    });
  }

  /**
   * Disconnect from WebSocket
   */
  disconnect(): void {
    this.isConnected = false;
    this.stopPing();
    
    if (this.ws) {
      this.ws.close();
      this.ws = undefined;
    }
    
    logger.info({ action: 'websocket_disconnected' });
  }

  /**
   * Authenticate WebSocket connection
   */
  private authenticate(): void {
    const timestamp = Date.now().toString();
    const signString = `${timestamp}websocket_login`;
    const signature = generateHmacSignature(
      this.config.secretKey,
      signString,
      'sha256'
    );
    
    this.send({
      op: 'login',
      args: [{
        apiKey: this.config.apiKey,
        passphrase: this.config.passphrase,
        timestamp,
        sign: signature
      }]
    });
    
    logger.info({ action: 'websocket_auth_sent' });
  }

  /**
   * Subscribe to a channel
   */
  subscribe(channel: string, params?: any): void {
    const subscription = params
      ? `${channel}:${JSON.stringify(params)}`
      : channel;
    
    this.subscriptions.add(subscription);
    
    if (this.isConnected) {
      this.send({
        op: 'subscribe',
        args: [{ channel, ...params }]
      });
    }
  }

  /**
   * Unsubscribe from a channel
   */
  unsubscribe(channel: string, params?: any): void {
    const subscription = params
      ? `${channel}:${JSON.stringify(params)}`
      : channel;
    
    this.subscriptions.delete(subscription);
    
    if (this.isConnected) {
      this.send({
        op: 'unsubscribe',
        args: [{ channel, ...params }]
      });
    }
  }

  /**
   * Send message to WebSocket
   */
  private send(message: any): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  /**
   * Handle incoming message
   */
  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data) as any;
      
      // Handle pong
      if (message.event === 'pong') {
        return;
      }
      
      // Handle login response
      if (message.event === 'login') {
        if (message.code === '0') {
          logger.info({ action: 'websocket_authenticated' });
          this.emit('authenticated');
        } else {
          logger.error({
            action: 'websocket_auth_failed',
            code: message.code,
            msg: message.msg
          });
          this.emit('auth_failed', message.msg);
        }
        return;
      }
      
      // Handle subscription response
      if (message.event === 'subscribe') {
        logger.info({
          action: 'websocket_subscribed',
          channel: message.arg?.channel
        });
        this.emit('subscribed', message.arg);
        return;
      }
      
      // Handle unsubscription response
      if (message.event === 'unsubscribe') {
        logger.info({
          action: 'websocket_unsubscribed',
          channel: message.arg?.channel
        });
        this.emit('unsubscribed', message.arg);
        return;
      }
      
      // Handle errors
      if (message.event === 'error') {
        logger.error({
          action: 'websocket_message_error',
          code: message.code,
          msg: message.msg
        });
        this.emit('error', { code: message.code, msg: message.msg });
        return;
      }
      
      // Handle data messages
      if (message.arg && message.data) {
        const channel = message.arg.channel;
        const handlers = this.handlers.get(channel);
        if (handlers) {
          for (const handler of handlers) {
            try {
              handler(message.data);
            } catch (error) {
              logger.error({
                action: 'handler_error',
                channel,
                error: (error as Error).message
              });
            }
          }
        }
      }
    } catch (error) {
      logger.error({
        action: 'message_parse_error',
        data,
        error: (error as Error).message
      });
    }
  }

  /**
   * Start ping interval
   */
  private startPing(): void {
    this.pingInterval = setInterval(() => {
      if (this.isConnected) {
        this.send({ op: 'ping' });
      }
    }, BLOFIN_DEFAULT_SETTINGS.wsPingInterval);
  }

  /**
   * Stop ping interval
   */
  private stopPing(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = undefined;
    }
  }

  /**
   * Handle reconnection
   */
  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts >= BLOFIN_DEFAULT_SETTINGS.maxRetries) {
      logger.error({ action: 'max_reconnect_attempts_reached' });
      return;
    }
    
    this.reconnectAttempts++;
    const delay = BLOFIN_DEFAULT_SETTINGS.wsReconnectDelay * this.reconnectAttempts;
    
    logger.info({
      action: 'reconnecting',
      attempt: this.reconnectAttempts,
      delay
    });
    
    await sleep(delay);
    
    try {
      await this.connect();
    } catch (error) {
      logger.error({
        action: 'reconnect_failed',
        error: (error as Error).message
      });
    }
  }

  /**
   * Register handler for a channel
   */
  on(channel: string, handler: MessageHandler): void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
    }
    this.handlers.get(channel)!.add(handler);
  }

  /**
   * Remove handler for a channel
   */
  off(channel: string, handler: MessageHandler): void {
    const handlers = this.handlers.get(channel);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.handlers.delete(channel);
      }
    }
  }

  /**
   * Subscribe to ticker updates
   */
  subscribeTicker(symbol: string, handler: (ticker: BlofinTicker) => void): void {
    this.on(BLOFIN_WS_CHANNELS.ticker, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.ticker, { symbol });
  }

  /**
   * Subscribe to order book updates
   */
  subscribeOrderBook(
    symbol: string,
    handler: (orderbook: BlofinOrderBook) => void
  ): void {
    this.on(BLOFIN_WS_CHANNELS.orderbook, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.orderbook, { symbol });
  }

  /**
   * Subscribe to trade updates
   */
  subscribeTrades(
    symbol: string,
    handler: (trades: BlofinTrade[]) => void
  ): void {
    this.on(BLOFIN_WS_CHANNELS.trades, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.trades, { symbol });
  }

  /**
   * Subscribe to order updates
   */
  subscribeOrders(handler: (order: BlofinOrder) => void): void {
    this.on(BLOFIN_WS_CHANNELS.orders, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.orders);
  }

  /**
   * Subscribe to position updates
   */
  subscribePositions(handler: (position: BlofinPosition) => void): void {
    this.on(BLOFIN_WS_CHANNELS.positions, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.positions);
  }

  /**
   * Subscribe to account updates
   */
  subscribeAccount(handler: (balance: BlofinBalance) => void): void {
    this.on(BLOFIN_WS_CHANNELS.account, handler);
    this.subscribe(BLOFIN_WS_CHANNELS.account);
  }

  /**
   * Get connection status
   */
  getConnectionStatus(): boolean {
    return this.isConnected;
  }
  
  /**
   * Emit events to external listeners
   */
  private emit(event: string, data?: any): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(data);
        } catch (error) {
          logger.error({
            action: 'event_handler_error',
            event,
            error: (error as Error).message
          });
        }
      }
    }
  }
}