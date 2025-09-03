import { BlofinRestClient } from './rest-client.js';
import { BlofinWebSocketClient } from './ws-client.js';
import {
  BlofinConfig,
  BlofinOrder,
  BlofinOrderRequest,
  BlofinPosition,
  BlofinBalance,
  BlofinTicker,
  BlofinSymbolFilter,
  BlofinKline
} from './types.js';
import {
  generateClientOrderId,
  createLogger,
  IdempotencyError,
  roundToTickSize,
  roundToDecimals
} from '@happetrade/shared-utils';
// We'll implement validation inline to avoid cross-package imports during build

const logger = createLogger('BlofinClient');

export class BlofinClient {
  private readonly rest: BlofinRestClient;
  private readonly ws: BlofinWebSocketClient;
  private readonly config: BlofinConfig;
  private symbolFilters = new Map<string, BlofinSymbolFilter>();
  private processedOrders = new Set<string>();

  constructor(config: BlofinConfig) {
    this.config = config;
    this.rest = new BlofinRestClient(config);
    this.ws = new BlofinWebSocketClient(config);
  }

  /**
   * Initialize client
   */
  async initialize(): Promise<void> {
    // Load symbol filters
    await this.loadSymbolFilters();
    
    // Connect WebSocket
    await this.ws.connect();
    
    logger.info({
      action: 'client_initialized',
      environment: this.config.environment
    });
  }

  /**
   * Load symbol filters
   */
  private async loadSymbolFilters(): Promise<void> {
    const filters = await this.rest.getSymbolFilters();
    
    for (const filter of filters) {
      this.symbolFilters.set(filter.symbol, filter);
    }
    
    logger.info({
      action: 'symbol_filters_loaded',
      count: filters.length
    });
  }

  /**
   * Get symbol filter
   */
  getSymbolFilter(symbol: string): BlofinSymbolFilter | undefined {
    return this.symbolFilters.get(symbol);
  }

  /**
   * Place order with validation and idempotency
   */
  async placeOrder(request: BlofinOrderRequest): Promise<BlofinOrder> {
    // Check idempotency
    if (this.processedOrders.has(request.clientOrderId)) {
      throw new IdempotencyError(request.clientOrderId);
    }
    
    // Get symbol filter
    const filter = this.getSymbolFilter(request.symbol);
    if (!filter) {
      throw new Error(`Symbol ${request.symbol} not found`);
    }
    
    // Validate and adjust order parameters
    const adjustedRequest = this.adjustOrderParams(request, filter);
    
    // Place order
    try {
      const order = await this.rest.placeOrder(adjustedRequest);
      this.processedOrders.add(request.clientOrderId);
      
      logger.info({
        action: 'order_placed',
        orderId: order.orderId,
        clientOrderId: order.clientOrderId,
        symbol: order.symbol,
        side: order.side,
        type: order.type,
        quantity: order.quantity,
        price: order.price
      });
      
      return order;
    } catch (error) {
      logger.error({
        action: 'order_failed',
        clientOrderId: request.clientOrderId,
        error: (error as Error).message
      });
      throw error;
    }
  }

  /**
   * Adjust order parameters to match exchange requirements
   */
  private adjustOrderParams(
    request: BlofinOrderRequest,
    filter: BlofinSymbolFilter
  ): BlofinOrderRequest {
    const adjusted = { ...request };
    
    // Adjust price to tick size
    if (adjusted.price) {
      // Validate and adjust price to tick size
      adjusted.price = roundToTickSize(adjusted.price, filter.tickSize);
    }
    
    // Adjust quantity to step size
    adjusted.quantity = roundToTickSize(adjusted.quantity, filter.stepSize);
    
    // Ensure quantity is within limits
    adjusted.quantity = Math.max(filter.minOrderSize, Math.min(filter.maxOrderSize, adjusted.quantity));
    
    // Validate notional
    if (adjusted.price) {
      const notional = adjusted.price * adjusted.quantity;
      if (notional < filter.minNotional) {
        // Adjust quantity to meet minimum notional
        adjusted.quantity = Math.ceil(filter.minNotional / adjusted.price / filter.stepSize) * filter.stepSize;
      }
    }
    
    return adjusted;
  }

  /**
   * Place grid orders
   */
  async placeGridOrders(
    symbol: string,
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    totalInvestment: number,
    leverage: number = 1,
    userId: string
  ): Promise<{ success: BlofinOrder[]; failed: any[] }> {
    const filter = this.getSymbolFilter(symbol);
    if (!filter) {
      throw new Error(`Symbol ${symbol} not found`);
    }
    
    // Calculate grid levels
    const gridLevels = this.calculateGridLevels(
      lowerPrice,
      upperPrice,
      gridCount,
      filter.tickSize
    );
    
    // Calculate quantity per grid
    const investmentPerGrid = totalInvestment / gridCount;
    const orders: BlofinOrderRequest[] = [];
    
    for (let i = 0; i < gridLevels.length; i++) {
      const price = gridLevels[i]!;
      const quantity = roundToTickSize(
        (investmentPerGrid * leverage) / price,
        filter.stepSize
      );
      
      // Create buy order
      orders.push({
        symbol,
        side: 'buy',
        type: 'limit',
        price,
        quantity,
        clientOrderId: generateClientOrderId(userId, symbol, 'buy', `grid_${i}`),
        postOnly: true
      });
    }
    
    // Place orders in batches
    return await this.rest.placeBatchOrders(orders);
  }

  /**
   * Calculate grid levels
   */
  private calculateGridLevels(
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    tickSize: number
  ): number[] {
    const levels: number[] = [];
    const priceRange = upperPrice - lowerPrice;
    const gridSpacing = priceRange / (gridCount - 1);
    
    for (let i = 0; i < gridCount; i++) {
      const price = lowerPrice + (gridSpacing * i);
      const adjustedPrice = roundToTickSize(price, tickSize);
      levels.push(adjustedPrice);
    }
    
    return levels;
  }

  /**
   * Cancel all orders (panic)
   */
  async cancelAllOrders(symbol?: string): Promise<BlofinOrder[]> {
    const cancelled = await this.rest.cancelAllOrders(symbol);
    
    logger.info({
      action: 'all_orders_cancelled',
      symbol,
      count: cancelled.length
    });
    
    return cancelled;
  }

  /**
   * Close all positions (panic)
   */
  async closeAllPositions(): Promise<BlofinOrder[]> {
    const positions = await this.rest.getPositions();
    const orders: BlofinOrder[] = [];
    
    for (const position of positions) {
      if (position.quantity > 0) {
        const side = position.side === 'long' ? 'sell' : 'buy';
        
        const order = await this.rest.placeOrder({
          symbol: position.symbol,
          side,
          type: 'market',
          quantity: Math.abs(position.quantity),
          clientOrderId: generateClientOrderId('panic', position.symbol, side),
          reduceOnly: true
        });
        
        orders.push(order);
      }
    }
    
    logger.info({
      action: 'all_positions_closed',
      count: orders.length
    });
    
    return orders;
  }

  /**
   * Get account info
   */
  async getAccountInfo(): Promise<{
    balances: BlofinBalance[];
    positions: BlofinPosition[];
    liquidEquity: number;
    availableBalance: number;
    marginUsed: number;
  }> {
    const [balances, positions] = await Promise.all([
      this.rest.getBalance(),
      this.rest.getPositions()
    ]);
    
    // Calculate totals
    const liquidEquity = balances.reduce(
      (sum, b) => sum + b.total + b.unrealizedPnL,
      0
    );
    
    const availableBalance = balances.reduce(
      (sum, b) => sum + b.available,
      0
    );
    
    const marginUsed = positions.reduce(
      (sum, p) => sum + p.marginUsed,
      0
    );
    
    return {
      balances,
      positions,
      liquidEquity: roundToDecimals(liquidEquity, 2),
      availableBalance: roundToDecimals(availableBalance, 2),
      marginUsed: roundToDecimals(marginUsed, 2)
    };
  }

  /**
   * Subscribe to real-time updates
   */
  subscribeToUpdates(
    onOrder: (order: BlofinOrder) => void,
    onPosition: (position: BlofinPosition) => void,
    onBalance: (balance: BlofinBalance) => void
  ): void {
    this.ws.subscribeOrders(onOrder);
    this.ws.subscribePositions(onPosition);
    this.ws.subscribeAccount(onBalance);
  }

  /**
   * Get market data
   */
  async getMarketData(symbol: string): Promise<{
    ticker: BlofinTicker;
    spread: number;
    spreadBps: number;
  }> {
    const ticker = await this.rest.getTicker(symbol);
    const spread = ticker.askPrice - ticker.bidPrice;
    const midPrice = (ticker.askPrice + ticker.bidPrice) / 2;
    const spreadBps = (spread / midPrice) * 10000;
    
    return {
      ticker,
      spread: roundToDecimals(spread, 6),
      spreadBps: roundToDecimals(spreadBps, 2)
    };
  }

  /**
   * Get funding rate for a symbol
   */
  async getFundingRate(symbol: string): Promise<number> {
    const fundingData = await this.rest.getFundingRate(symbol);
    return fundingData.fundingRate;
  }

  /**
   * Get kline/candle data
   */
  async getKlines(
    symbol: string,
    interval: string,
    startTime?: number,
    endTime?: number,
    limit: number = 100
  ): Promise<BlofinKline[]> {
    return this.rest.getKlines(symbol, interval, startTime, endTime, limit);
  }

  /**
   * Get instruments (public endpoint - no auth required)
   */
  async getInstruments(instType?: string, instId?: string): Promise<any[]> {
    return this.rest.getInstruments(instType, instId);
  }

  /**
   * Disconnect client
   */
  disconnect(): void {
    this.ws.disconnect();
    logger.info({ action: 'client_disconnected' });
  }
}