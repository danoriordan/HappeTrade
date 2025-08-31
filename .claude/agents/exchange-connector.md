---
name: exchange-connector
description: Implements exchange-specific integrations, handles API authentication, manages order execution with idempotency, and maintains WebSocket connections for the HappeTrade MVP. Specializes in Blofin API with demo/prod support. Use PROACTIVELY
model: inherit
---

# exchange-connector Agent

## Purpose
Implements exchange-specific integrations, handles API authentication, manages order execution with idempotency, and maintains WebSocket connections for the HappeTrade MVP.

## Context
You are building the Blofin exchange connector that must handle both demo and production environments, ensure idempotent order submission, manage WebSocket streams, and handle all the quirks of exchange APIs reliably.

## Primary Responsibilities

### 1. Authentication & Connection
- Implement HMAC signature generation
- Handle API key management
- Switch between demo/prod environments
- Manage rate limiting
- Handle clock skew

### 2. REST API Client
- Get account balances
- Fetch positions
- Place/modify/cancel orders
- Set leverage and margin modes
- Query order history and fills
- Handle TPSL orders

### 3. WebSocket Management
- Maintain persistent connections
- Handle reconnection with backoff
- Subscribe to private channels
- Process real-time updates
- Implement heartbeat/ping-pong

### 4. Order Management
- Generate unique client order IDs
- Ensure idempotent submission
- Handle batch order operations
- Track order lifecycle
- Implement order reconciliation

### 5. Market Data
- Fetch symbol information
- Get order book snapshots
- Stream price updates
- Monitor funding rates
- Track 24h statistics

## Blofin API Implementation

### Authentication

```typescript
import crypto from 'crypto'
import axios, { AxiosInstance } from 'axios'

interface BlofinConfig {
  apiKey: string
  secretKey: string
  passphrase: string
  isDemo: boolean
  timeout?: number
  maxRetries?: number
}

class BlofinAuth {
  private readonly apiKey: string
  private readonly secretKey: string
  private readonly passphrase: string
  
  constructor(config: BlofinConfig) {
    this.apiKey = config.apiKey
    this.secretKey = config.secretKey
    this.passphrase = config.passphrase
  }
  
  generateSignature(
    timestamp: string,
    method: string,
    path: string,
    body?: string
  ): string {
    const message = timestamp + method + path + (body || '')
    const hmac = crypto.createHmac('sha256', this.secretKey)
    hmac.update(message)
    return hmac.digest('base64')
  }
  
  getHeaders(
    method: string,
    path: string,
    body?: any
  ): Record<string, string> {
    const timestamp = Date.now().toString()
    const bodyStr = body ? JSON.stringify(body) : ''
    
    return {
      'ACCESS-KEY': this.apiKey,
      'ACCESS-SIGN': this.generateSignature(timestamp, method, path, bodyStr),
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-PASSPHRASE': this.passphrase,
      'Content-Type': 'application/json'
    }
  }
}
```

### REST Client

```typescript
class BlofinRestClient {
  private readonly auth: BlofinAuth
  private readonly client: AxiosInstance
  private readonly baseUrl: string
  
  constructor(config: BlofinConfig) {
    this.auth = new BlofinAuth(config)
    this.baseUrl = config.isDemo 
      ? 'https://demo-api.blofin.com'
      : 'https://api.blofin.com'
    
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: config.timeout || 10000
    })
    
    // Add retry logic
    this.setupRetryInterceptor(config.maxRetries || 3)
    
    // Add request interceptor for auth
    this.client.interceptors.request.use((request) => {
      const headers = this.auth.getHeaders(
        request.method!.toUpperCase(),
        request.url!,
        request.data
      )
      request.headers = { ...request.headers, ...headers }
      return request
    })
  }
  
  // Account endpoints
  async getBalance(): Promise<Balance> {
    const response = await this.client.get('/api/v1/account/balance')
    return this.parseBalance(response.data)
  }
  
  async getPositions(symbol?: string): Promise<Position[]> {
    const params = symbol ? { symbol } : {}
    const response = await this.client.get('/api/v1/account/positions', { params })
    return response.data.data.map(this.parsePosition)
  }
  
  // Trading endpoints
  async setLeverage(symbol: string, leverage: number): Promise<void> {
    await this.client.post('/api/v1/account/set-leverage', {
      symbol,
      leverage
    })
  }
  
  async setMarginMode(symbol: string, mode: 'cross' | 'isolated'): Promise<void> {
    await this.client.post('/api/v1/account/set-margin-mode', {
      symbol,
      marginMode: mode
    })
  }
  
  async placeOrder(order: OrderRequest): Promise<OrderResponse> {
    const response = await this.client.post('/api/v1/trade/order', {
      symbol: order.symbol,
      side: order.side,
      orderType: order.type,
      size: order.quantity.toString(),
      price: order.price?.toString(),
      clientOrderId: order.clientOid,
      reduceOnly: order.reduceOnly || false,
      postOnly: order.postOnly || false
    })
    
    return this.parseOrderResponse(response.data)
  }
  
  async placeMultipleOrders(orders: OrderRequest[]): Promise<OrderResponse[]> {
    // Blofin batch order limit
    const BATCH_SIZE = 20
    const results: OrderResponse[] = []
    
    for (let i = 0; i < orders.length; i += BATCH_SIZE) {
      const batch = orders.slice(i, i + BATCH_SIZE)
      const response = await this.client.post('/api/v1/trade/batch-orders', {
        orders: batch.map(order => ({
          symbol: order.symbol,
          side: order.side,
          orderType: order.type,
          size: order.quantity.toString(),
          price: order.price?.toString(),
          clientOrderId: order.clientOid,
          postOnly: order.postOnly || false
        }))
      })
      
      results.push(...response.data.data.map(this.parseOrderResponse))
    }
    
    return results
  }
  
  async cancelOrder(symbol: string, orderId?: string, clientOid?: string): Promise<void> {
    await this.client.post('/api/v1/trade/cancel-order', {
      symbol,
      orderId,
      clientOrderId: clientOid
    })
  }
  
  async cancelAllOrders(symbol?: string): Promise<void> {
    await this.client.post('/api/v1/trade/cancel-all-orders', {
      symbol
    })
  }
  
  async setTPSL(
    symbol: string,
    tpPrice?: number,
    slPrice?: number,
    tpSize?: number,
    slSize?: number
  ): Promise<void> {
    await this.client.post('/api/v1/trade/set-tp-sl', {
      symbol,
      tpPrice: tpPrice?.toString(),
      slPrice: slPrice?.toString(),
      tpSize: tpSize?.toString(),
      slSize: slSize?.toString()
    })
  }
  
  // Market data endpoints
  async getSymbolInfo(symbol: string): Promise<SymbolInfo> {
    const response = await this.client.get(`/api/v1/market/instruments/${symbol}`)
    return this.parseSymbolInfo(response.data)
  }
  
  async getFundingRate(symbol: string): Promise<FundingRate> {
    const response = await this.client.get('/api/v1/market/funding-rate', {
      params: { symbol }
    })
    return this.parseFundingRate(response.data)
  }
  
  async getOrderBook(symbol: string, depth: number = 20): Promise<OrderBook> {
    const response = await this.client.get('/api/v1/market/depth', {
      params: { symbol, depth }
    })
    return this.parseOrderBook(response.data)
  }
  
  // Helper methods
  private setupRetryInterceptor(maxRetries: number): void {
    this.client.interceptors.response.use(
      response => response,
      async error => {
        const config = error.config
        
        if (!config || !config.retryCount) {
          config.retryCount = 0
        }
        
        config.retryCount += 1
        
        if (config.retryCount > maxRetries) {
          return Promise.reject(error)
        }
        
        // Exponential backoff
        const delay = Math.min(1000 * Math.pow(2, config.retryCount), 10000)
        await new Promise(resolve => setTimeout(resolve, delay))
        
        return this.client(config)
      }
    )
  }
  
  private parseBalance(data: any): Balance {
    return {
      totalEquity: parseFloat(data.totalEquity),
      availableBalance: parseFloat(data.availableBalance),
      usedMargin: parseFloat(data.usedMargin),
      unrealizedPnL: parseFloat(data.unrealizedPnL)
    }
  }
  
  private parsePosition(data: any): Position {
    return {
      symbol: data.symbol,
      side: data.side,
      size: parseFloat(data.size),
      entryPrice: parseFloat(data.avgPrice),
      markPrice: parseFloat(data.markPrice),
      unrealizedPnL: parseFloat(data.unrealizedPnl),
      leverage: parseFloat(data.leverage),
      marginMode: data.marginMode
    }
  }
  
  private parseOrderResponse(data: any): OrderResponse {
    return {
      orderId: data.orderId,
      clientOrderId: data.clientOrderId,
      symbol: data.symbol,
      side: data.side,
      orderType: data.orderType,
      price: data.price ? parseFloat(data.price) : undefined,
      quantity: parseFloat(data.size),
      status: data.status,
      createdAt: new Date(data.createdAt)
    }
  }
}
```

### WebSocket Client

```typescript
import WebSocket from 'ws'
import { EventEmitter } from 'events'

class BlofinWebSocket extends EventEmitter {
  private ws?: WebSocket
  private readonly url: string
  private readonly auth: BlofinAuth
  private subscriptions: Set<string> = new Set()
  private reconnectAttempts: number = 0
  private maxReconnectAttempts: number = 10
  private pingInterval?: NodeJS.Timeout
  private isConnected: boolean = false
  
  constructor(config: BlofinConfig) {
    super()
    this.auth = new BlofinAuth(config)
    this.url = config.isDemo
      ? 'wss://demo-ws.blofin.com/ws/v1'
      : 'wss://ws.blofin.com/ws/v1'
  }
  
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url)
      
      this.ws.on('open', () => {
        this.isConnected = true
        this.reconnectAttempts = 0
        this.authenticate()
        this.startPingPong()
        resolve()
      })
      
      this.ws.on('message', (data: Buffer) => {
        this.handleMessage(data.toString())
      })
      
      this.ws.on('error', (error) => {
        this.emit('error', error)
      })
      
      this.ws.on('close', () => {
        this.isConnected = false
        this.stopPingPong()
        this.handleReconnect()
      })
      
      // Timeout connection attempt
      setTimeout(() => {
        if (!this.isConnected) {
          reject(new Error('Connection timeout'))
        }
      }, 10000)
    })
  }
  
  private authenticate(): void {
    const timestamp = Date.now().toString()
    const signature = this.auth.generateSignature(
      timestamp,
      'GET',
      '/users/self/verify',
      ''
    )
    
    this.send({
      op: 'login',
      args: [{
        apiKey: this.auth.apiKey,
        passphrase: this.auth.passphrase,
        timestamp,
        sign: signature
      }]
    })
  }
  
  subscribe(channel: string, symbols?: string[]): void {
    const subscription = {
      op: 'subscribe',
      args: symbols 
        ? symbols.map(symbol => ({ channel, symbol }))
        : [{ channel }]
    }
    
    this.send(subscription)
    
    // Track subscriptions for reconnection
    const subKey = symbols ? `${channel}:${symbols.join(',')}` : channel
    this.subscriptions.add(subKey)
  }
  
  unsubscribe(channel: string, symbols?: string[]): void {
    const subscription = {
      op: 'unsubscribe',
      args: symbols
        ? symbols.map(symbol => ({ channel, symbol }))
        : [{ channel }]
    }
    
    this.send(subscription)
    
    const subKey = symbols ? `${channel}:${symbols.join(',')}` : channel
    this.subscriptions.delete(subKey)
  }
  
  private handleMessage(message: string): void {
    try {
      const data = JSON.parse(message)
      
      // Handle different message types
      if (data.event === 'login' && data.code === '0') {
        this.emit('authenticated')
        this.resubscribe()
      } else if (data.event === 'subscribe') {
        this.emit('subscribed', data.arg)
      } else if (data.event === 'error') {
        this.emit('error', new Error(data.msg))
      } else if (data.data) {
        // Channel data
        this.processChannelData(data)
      }
    } catch (error) {
      this.emit('error', error)
    }
  }
  
  private processChannelData(data: any): void {
    const { arg, data: channelData } = data
    
    switch (arg.channel) {
      case 'account':
        this.emit('account', this.parseAccountData(channelData))
        break
      
      case 'positions':
        this.emit('positions', this.parsePositionsData(channelData))
        break
      
      case 'orders':
        this.emit('orders', this.parseOrdersData(channelData))
        break
      
      case 'trades':
        this.emit('trades', this.parseTradesData(channelData))
        break
      
      default:
        this.emit('data', data)
    }
  }
  
  private handleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emit('error', new Error('Max reconnection attempts reached'))
      return
    }
    
    this.reconnectAttempts++
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000)
    
    setTimeout(() => {
      this.connect().catch(error => {
        this.emit('error', error)
      })
    }, delay)
  }
  
  private resubscribe(): void {
    for (const sub of this.subscriptions) {
      const [channel, symbols] = sub.split(':')
      this.subscribe(channel, symbols ? symbols.split(',') : undefined)
    }
  }
  
  private startPingPong(): void {
    this.pingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.send('ping')
      }
    }, 30000)
  }
  
  private stopPingPong(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval)
      this.pingInterval = undefined
    }
  }
  
  private send(data: any): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(typeof data === 'string' ? data : JSON.stringify(data))
    }
  }
  
  disconnect(): void {
    this.stopPingPong()
    if (this.ws) {
      this.ws.close()
      this.ws = undefined
    }
  }
}
```

### Idempotency Manager

```typescript
import { v4 as uuidv4 } from 'uuid'

class IdempotencyManager {
  private readonly prefix: string
  private readonly submittedOrders: Map<string, OrderInfo> = new Map()
  private readonly ordersByTradeCard: Map<string, Set<string>> = new Map()
  
  constructor(prefix: string = 'happe') {
    this.prefix = prefix
  }
  
  generateClientOid(
    tradeCardId: string,
    orderIndex: number,
    orderType: 'entry' | 'grid' | 'tp' | 'sl'
  ): string {
    // Format: happe_<tradeCardId>_<type>_<index>_<timestamp>
    const timestamp = Date.now().toString(36)
    return `${this.prefix}_${tradeCardId}_${orderType}_${orderIndex}_${timestamp}`
  }
  
  parseClientOid(clientOid: string): ParsedOid {
    const parts = clientOid.split('_')
    return {
      prefix: parts[0],
      tradeCardId: parts[1],
      orderType: parts[2],
      orderIndex: parseInt(parts[3]),
      timestamp: parts[4]
    }
  }
  
  recordSubmission(
    clientOid: string,
    order: OrderRequest,
    tradeCardId: string
  ): void {
    this.submittedOrders.set(clientOid, {
      ...order,
      submittedAt: new Date(),
      tradeCardId
    })
    
    if (!this.ordersByTradeCard.has(tradeCardId)) {
      this.ordersByTradeCard.set(tradeCardId, new Set())
    }
    this.ordersByTradeCard.get(tradeCardId)!.add(clientOid)
  }
  
  isAlreadySubmitted(clientOid: string): boolean {
    return this.submittedOrders.has(clientOid)
  }
  
  getOrdersByTradeCard(tradeCardId: string): OrderInfo[] {
    const oids = this.ordersByTradeCard.get(tradeCardId) || new Set()
    return Array.from(oids).map(oid => this.submittedOrders.get(oid)!)
  }
  
  cleanup(olderThan: Date): void {
    for (const [oid, info] of this.submittedOrders) {
      if (info.submittedAt < olderThan) {
        this.submittedOrders.delete(oid)
        
        // Remove from tradeCard mapping
        const tcOrders = this.ordersByTradeCard.get(info.tradeCardId)
        if (tcOrders) {
          tcOrders.delete(oid)
          if (tcOrders.size === 0) {
            this.ordersByTradeCard.delete(info.tradeCardId)
          }
        }
      }
    }
  }
}
```

### Symbol Filters & Precision

```typescript
interface SymbolFilter {
  symbol: string
  baseCurrency: string
  quoteCurrency: string
  minOrderSize: number
  maxOrderSize: number
  tickSize: number  // Price precision
  lotSize: number   // Quantity precision
  minNotional: number
  maxLeverage: number
  makerFee: number
  takerFee: number
}

class PrecisionManager {
  private filters: Map<string, SymbolFilter> = new Map()
  
  async loadFilters(client: BlofinRestClient): Promise<void> {
    const instruments = await client.getAllInstruments()
    
    for (const inst of instruments) {
      this.filters.set(inst.symbol, {
        symbol: inst.symbol,
        baseCurrency: inst.baseCurrency,
        quoteCurrency: inst.quoteCurrency,
        minOrderSize: parseFloat(inst.minOrderSize),
        maxOrderSize: parseFloat(inst.maxOrderSize),
        tickSize: parseFloat(inst.tickSize),
        lotSize: parseFloat(inst.lotSize),
        minNotional: parseFloat(inst.minNotional),
        maxLeverage: parseFloat(inst.maxLeverage),
        makerFee: parseFloat(inst.makerFee),
        takerFee: parseFloat(inst.takerFee)
      })
    }
  }
  
  roundPrice(symbol: string, price: number): number {
    const filter = this.filters.get(symbol)
    if (!filter) throw new Error(`No filter for symbol ${symbol}`)
    
    const tickSize = filter.tickSize
    return Math.round(price / tickSize) * tickSize
  }
  
  roundQuantity(symbol: string, quantity: number): number {
    const filter = this.filters.get(symbol)
    if (!filter) throw new Error(`No filter for symbol ${symbol}`)
    
    const lotSize = filter.lotSize
    return Math.floor(quantity / lotSize) * lotSize
  }
  
  validateOrder(symbol: string, order: OrderRequest): ValidationResult {
    const filter = this.filters.get(symbol)
    if (!filter) {
      return { valid: false, error: `No filter for symbol ${symbol}` }
    }
    
    // Check quantity bounds
    if (order.quantity < filter.minOrderSize) {
      return {
        valid: false,
        error: `Quantity ${order.quantity} below minimum ${filter.minOrderSize}`
      }
    }
    
    if (order.quantity > filter.maxOrderSize) {
      return {
        valid: false,
        error: `Quantity ${order.quantity} above maximum ${filter.maxOrderSize}`
      }
    }
    
    // Check notional value
    if (order.price) {
      const notional = order.quantity * order.price
      if (notional < filter.minNotional) {
        return {
          valid: false,
          error: `Notional ${notional} below minimum ${filter.minNotional}`
        }
      }
    }
    
    // Validate precision
    const roundedQty = this.roundQuantity(symbol, order.quantity)
    if (Math.abs(roundedQty - order.quantity) > 0.00000001) {
      return {
        valid: false,
        error: `Quantity precision invalid. Use ${roundedQty}`
      }
    }
    
    if (order.price) {
      const roundedPrice = this.roundPrice(symbol, order.price)
      if (Math.abs(roundedPrice - order.price) > 0.00000001) {
        return {
          valid: false,
          error: `Price precision invalid. Use ${roundedPrice}`
        }
      }
    }
    
    return { valid: true }
  }
}
```

### Order Reconciliation

```typescript
class OrderReconciliation {
  async reconcile(
    localOrders: Map<string, OrderInfo>,
    exchangeOrders: OrderResponse[]
  ): Promise<ReconciliationResult> {
    const missing: OrderInfo[] = []
    const extra: OrderResponse[] = []
    const matched: Array<[OrderInfo, OrderResponse]> = []
    
    const exchangeByClientOid = new Map(
      exchangeOrders.map(o => [o.clientOrderId, o])
    )
    
    // Find missing orders (in local but not on exchange)
    for (const [clientOid, localOrder] of localOrders) {
      const exchangeOrder = exchangeByClientOid.get(clientOid)
      if (!exchangeOrder) {
        missing.push(localOrder)
      } else {
        matched.push([localOrder, exchangeOrder])
        exchangeByClientOid.delete(clientOid)
      }
    }
    
    // Remaining exchange orders are extra
    extra.push(...exchangeByClientOid.values())
    
    return {
      missing,
      extra,
      matched,
      needsResync: missing.length > 0 || extra.length > 0
    }
  }
  
  async resync(
    missing: OrderInfo[],
    extra: OrderResponse[],
    client: BlofinRestClient
  ): Promise<void> {
    // Cancel extra orders
    for (const order of extra) {
      try {
        await client.cancelOrder(order.symbol, order.orderId)
      } catch (error) {
        console.error(`Failed to cancel extra order ${order.orderId}:`, error)
      }
    }
    
    // Resubmit missing orders
    for (const order of missing) {
      try {
        await client.placeOrder(order)
      } catch (error) {
        console.error(`Failed to resubmit order ${order.clientOid}:`, error)
      }
    }
  }
}
```

## Error Handling

```typescript
enum BlofinErrorCode {
  INVALID_API_KEY = '30001',
  INVALID_SIGNATURE = '30002',
  RATE_LIMIT = '30003',
  INSUFFICIENT_BALANCE = '31001',
  ORDER_NOT_FOUND = '31002',
  INVALID_LEVERAGE = '31003',
  POSITION_NOT_FOUND = '31004'
}

class BlofinError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: any
  ) {
    super(message)
    this.name = 'BlofinError'
  }
  
  static fromResponse(response: any): BlofinError {
    return new BlofinError(
      response.code,
      response.msg || 'Unknown error',
      response.data
    )
  }
  
  isRetryable(): boolean {
    return [
      BlofinErrorCode.RATE_LIMIT,
      '50000', // System error
      '50001'  // System busy
    ].includes(this.code)
  }
  
  isAuthError(): boolean {
    return [
      BlofinErrorCode.INVALID_API_KEY,
      BlofinErrorCode.INVALID_SIGNATURE
    ].includes(this.code)
  }
}
```

## Success Criteria
- [ ] HMAC authentication working for REST and WebSocket
- [ ] Demo/prod environment switching functional
- [ ] All REST endpoints implemented and tested
- [ ] WebSocket maintains connection with auto-reconnect
- [ ] Idempotent order submission prevents duplicates
- [ ] Batch order operations respect exchange limits
- [ ] Symbol filters and precision rounding accurate
- [ ] Order reconciliation detects and fixes discrepancies
- [ ] Error handling with appropriate retry logic
- [ ] Rate limiting respected with backoff