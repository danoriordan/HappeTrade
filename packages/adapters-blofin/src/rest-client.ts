import axios, { AxiosInstance } from 'axios';
import {
  generateHmacSignature,
  generateTimestamp,
  ExchangeError,
  createLogger,
  retry,
  withTimeout
} from '@happetrade/shared-utils';
import {
  BlofinConfig,
  BlofinApiResponse,
  BlofinBalance,
  BlofinPosition,
  BlofinOrder,
  BlofinOrderRequest,
  BlofinTicker,
  BlofinOrderBook,
  BlofinTrade,
  BlofinKline,
  BlofinSymbolFilter
} from './types';
import {
  BLOFIN_ENDPOINTS,
  BLOFIN_API_VERSION,
  BLOFIN_REST_ENDPOINTS,
  BLOFIN_DEFAULT_SETTINGS
} from './constants';

const logger = createLogger('BlofinRestClient');

export class BlofinRestClient {
  private readonly client: AxiosInstance;
  private readonly config: BlofinConfig;

  constructor(config: BlofinConfig) {
    this.config = config;
    
    const baseURL = config.baseUrl || BLOFIN_ENDPOINTS[config.environment].rest;
    
    this.client = axios.create({
      baseURL: baseURL + BLOFIN_API_VERSION,
      timeout: BLOFIN_DEFAULT_SETTINGS.requestTimeout,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    // Add request interceptor for authentication
    this.client.interceptors.request.use((config) => {
      return this.signRequest(config);
    });

    // Add response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      (error) => this.handleError(error)
    );
  }

  /**
   * Sign request with HMAC
   */
  private signRequest(config: any): any {
    const timestamp = generateTimestamp();
    const method = config.method?.toUpperCase() || 'GET';
    const path = config.url || '';
    
    // Build sign string
    const params = config.params || {};
    const body = config.data ? JSON.stringify(config.data) : '';
    const queryString = new URLSearchParams(params).toString();
    const signString = `${timestamp}${method}${path}${queryString}${body}`;
    
    // Generate signature
    const signature = generateHmacSignature(this.config.secretKey, signString);
    
    // Add headers
    config.headers = {
      ...config.headers,
      'ACCESS-KEY': this.config.apiKey,
      'ACCESS-SIGN': signature,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-PASSPHRASE': this.config.passphrase
    };
    
    return config;
  }

  /**
   * Handle API errors
   */
  private handleError(error: any): never {
    if (error.response?.data) {
      const apiError = error.response.data;
      const message = apiError.msg || 'Unknown error';
      const code = apiError.code;
      
      logger.error({
        action: 'api_error',
        code,
        message,
        endpoint: error.config?.url
      });
      
      throw new ExchangeError('Blofin', message, error, { code });
    }
    
    throw new ExchangeError('Blofin', error.message, error);
  }

  /**
   * Get account balance
   */
  async getBalance(): Promise<BlofinBalance[]> {
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinBalance[]>>(
        BLOFIN_REST_ENDPOINTS.balance
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get positions
   */
  async getPositions(symbol?: string): Promise<BlofinPosition[]> {
    const params = symbol ? { symbol } : {};
    
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinPosition[]>>(
        BLOFIN_REST_ENDPOINTS.positions,
        { params }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Place an order
   */
  async placeOrder(order: BlofinOrderRequest): Promise<BlofinOrder> {
    const response = await withTimeout(
      this.client.post<BlofinApiResponse<BlofinOrder>>(
        BLOFIN_REST_ENDPOINTS.placeOrder,
        order
      ),
      BLOFIN_DEFAULT_SETTINGS.requestTimeout
    );
    
    logger.info({
      action: 'order_placed',
      orderId: response.data.data.orderId,
      clientOrderId: order.clientOrderId,
      symbol: order.symbol
    });
    
    return response.data.data;
  }

  /**
   * Cancel an order
   */
  async cancelOrder(
    orderId: string,
    clientOrderId?: string
  ): Promise<BlofinOrder> {
    const data = clientOrderId
      ? { clientOrderId }
      : { orderId };
    
    const response = await this.client.post<BlofinApiResponse<BlofinOrder>>(
      BLOFIN_REST_ENDPOINTS.cancelOrder,
      data
    );
    
    logger.info({
      action: 'order_cancelled',
      orderId,
      clientOrderId
    });
    
    return response.data.data;
  }

  /**
   * Cancel all orders
   */
  async cancelAllOrders(symbol?: string): Promise<BlofinOrder[]> {
    const data = symbol ? { symbol } : {};
    
    const response = await this.client.post<BlofinApiResponse<BlofinOrder[]>>(
      BLOFIN_REST_ENDPOINTS.cancelAllOrders,
      data
    );
    
    logger.info({
      action: 'all_orders_cancelled',
      symbol,
      count: response.data.data.length
    });
    
    return response.data.data;
  }

  /**
   * Place batch orders
   */
  async placeBatchOrders(
    orders: BlofinOrderRequest[]
  ): Promise<{ success: BlofinOrder[]; failed: any[] }> {
    // Split into batches if needed
    const batchSize = BLOFIN_DEFAULT_SETTINGS.maxOrdersPerBatch;
    const batches = [];
    
    for (let i = 0; i < orders.length; i += batchSize) {
      batches.push(orders.slice(i, i + batchSize));
    }
    
    const results = await Promise.all(
      batches.map(batch =>
        this.client.post<BlofinApiResponse<any>>(
          BLOFIN_REST_ENDPOINTS.batchOrders,
          { orders: batch }
        )
      )
    );
    
    // Combine results
    const success: BlofinOrder[] = [];
    const failed: any[] = [];
    
    for (const result of results) {
      if (result.data.data.success) {
        success.push(...result.data.data.success);
      }
      if (result.data.data.failed) {
        failed.push(...result.data.data.failed);
      }
    }
    
    logger.info({
      action: 'batch_orders_placed',
      success: success.length,
      failed: failed.length
    });
    
    return { success, failed };
  }

  /**
   * Get open orders
   */
  async getOpenOrders(symbol?: string): Promise<BlofinOrder[]> {
    const params = symbol ? { symbol } : {};
    
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinOrder[]>>(
        BLOFIN_REST_ENDPOINTS.openOrders,
        { params }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get order history
   */
  async getOrderHistory(
    symbol?: string,
    startTime?: number,
    endTime?: number,
    limit: number = 100
  ): Promise<BlofinOrder[]> {
    const params = {
      symbol,
      startTime,
      endTime,
      limit
    };
    
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinOrder[]>>(
        BLOFIN_REST_ENDPOINTS.orderHistory,
        { params }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get ticker
   */
  async getTicker(symbol: string): Promise<BlofinTicker> {
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinTicker>>(
        BLOFIN_REST_ENDPOINTS.ticker,
        { params: { symbol } }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get order book
   */
  async getOrderBook(
    symbol: string,
    limit: number = 20
  ): Promise<BlofinOrderBook> {
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinOrderBook>>(
        BLOFIN_REST_ENDPOINTS.orderbook,
        { params: { symbol, limit } }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get recent trades
   */
  async getRecentTrades(
    symbol: string,
    limit: number = 100
  ): Promise<BlofinTrade[]> {
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinTrade[]>>(
        BLOFIN_REST_ENDPOINTS.trades,
        { params: { symbol, limit } }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get klines
   */
  async getKlines(
    symbol: string,
    interval: string,
    startTime?: number,
    endTime?: number,
    limit: number = 100
  ): Promise<BlofinKline[]> {
    const params = {
      symbol,
      interval,
      startTime,
      endTime,
      limit
    };
    
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinKline[]>>(
        BLOFIN_REST_ENDPOINTS.klines,
        { params }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get symbol filters
   */
  async getSymbolFilters(): Promise<BlofinSymbolFilter[]> {
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinSymbolFilter[]>>(
        BLOFIN_REST_ENDPOINTS.symbols
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }

  /**
   * Get trade history
   */
  async getTradeHistory(
    symbol?: string,
    startTime?: number,
    endTime?: number,
    limit: number = 100
  ): Promise<BlofinTrade[]> {
    const params = {
      symbol,
      startTime,
      endTime,
      limit
    };
    
    const response = await retry(
      () => this.client.get<BlofinApiResponse<BlofinTrade[]>>(
        BLOFIN_REST_ENDPOINTS.tradeHistory,
        { params }
      ),
      { maxAttempts: BLOFIN_DEFAULT_SETTINGS.maxRetries }
    );
    
    return response.data.data;
  }
}