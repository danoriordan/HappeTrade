import { createHmac } from 'crypto'
import { randomUUID } from 'crypto'
import axios, { AxiosInstance } from 'axios'
import { prisma } from '../db.js'
import { decrypt } from '@happetrade/shared-utils'
import { logger } from '@happetrade/shared-utils'

interface BlofinCredentials {
  apiKey: string
  secretKey: string
  passphrase: string
  environment: 'DEMO' | 'PRODUCTION'
}

interface BlofinBalance {
  currency: string
  available: string  // Note: Blofin returns strings for numbers
  balance: string
  frozen: string
  uTime: string
}

interface BlofinPosition {
  instId: string
  instType: string
  margin: string
  marginMode: string
  pos: string
  posSide: string
  avgPx: string
  upl: string
  uplRatio: string
  lever: string
  liqPx: string
  markPx: string
  imr: string
  adl: string
  mgnRatio: string
  mmr: string
  uTime: string
  cTime: string
  posId: string
  ccy: string
}

interface BlofinApiResponse<T = any> {
  code: string
  msg: string
  data: T
}

export class BlofinClient {
  private client: AxiosInstance
  private credentials: BlofinCredentials | null = null
  
  constructor() {
    this.client = axios.create({
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json'
      }
    })
  }
  
  private getBaseUrl(environment: string): string {
    return environment === 'PRODUCTION' 
      ? 'https://openapi.blofin.com'
      : 'https://demo-trading-openapi.blofin.com'  // Demo has different URL
  }
  
  private generateSignature(
    path: string,
    method: string,
    timestamp: string,
    nonce: string,
    body: string = ''
  ): string {
    if (!this.credentials) throw new Error('No credentials loaded')
    
    // Method must be uppercase
    const uppercaseMethod = method.toUpperCase()
    
    // Concatenate in the exact order: path + method + timestamp + nonce + body
    const prehash = path + uppercaseMethod + timestamp + nonce + body
    
    logger.debug({
      path,
      method: uppercaseMethod,
      timestamp,
      nonce,
      bodyLength: body.length,
      prehash: prehash.substring(0, 100) + '...'
    }, 'Generating Blofin signature')
    
    // Generate HMAC-SHA256 with the secret key to get hex string
    const hexSignature = createHmac('sha256', this.credentials.secretKey)
      .update(prehash)
      .digest('hex')  // Get hex string
    
    // IMPORTANT: Blofin expects the hex string to be encoded as UTF-8 bytes, then base64
    // This matches their Python example: base64.b64encode(hex_signature.encode())
    const base64Signature = Buffer.from(hexSignature, 'utf8').toString('base64')
    
    logger.debug({
      hexSignature: hexSignature.substring(0, 20) + '...',
      base64Signature: base64Signature.substring(0, 20) + '...',
      signatureLength: base64Signature.length,
      prehashLength: prehash.length
    }, 'Signature generated')
    
    return base64Signature
  }
  
  async loadCredentials(userId: string): Promise<void> {
    const apiKey = await prisma.apiKey.findFirst({
      where: {
        userId,
        exchange: 'BLOFIN',
        isActive: true
      }
    })
    
    if (!apiKey) {
      throw new Error('No active Blofin API key found')
    }
    
    // Decrypt the credentials
    const decryptedSecretKey = decrypt(apiKey.secretKey)
    const decryptedPassphrase = apiKey.passphrase ? decrypt(apiKey.passphrase) : ''
    
    this.credentials = {
      apiKey: apiKey.apiKey,
      secretKey: decryptedSecretKey,
      passphrase: decryptedPassphrase,
      environment: apiKey.environment as 'DEMO' | 'PRODUCTION'
    }
    
    // Set the base URL based on environment
    const baseUrl = this.getBaseUrl(this.credentials.environment)
    this.client.defaults.baseURL = baseUrl
    
    logger.info({ 
      userId, 
      environment: this.credentials.environment,
      baseUrl,
      hasApiKey: !!this.credentials.apiKey,
      hasSecretKey: !!this.credentials.secretKey,
      hasPassphrase: !!this.credentials.passphrase
    }, 'Blofin credentials loaded')
  }
  
  async getAccountConfig(): Promise<any> {
    if (!this.credentials) throw new Error('No credentials loaded')
    
    const method = 'GET'
    const path = '/api/v1/account/config'
    
    try {
      const data = await this.makeAuthenticatedRequest(path, method)
      logger.info({ config: data }, 'Account config retrieved')
      return data
    } catch (error) {
      logger.error({ error }, 'Failed to get account config')
      throw error
    }
  }
  
  async getAccountBalance(): Promise<BlofinBalance[]> {
    if (!this.credentials) throw new Error('No credentials loaded')
    
    const timestamp = Date.now().toString() // Milliseconds since epoch
    const nonce = randomUUID() // Use UUID for nonce
    const method = 'GET'
    const path = '/api/v1/account/balance'
    
    // Generate signature with correct parameter order
    const signature = this.generateSignature(path, method, timestamp, nonce, '')
    
    const headers = {
      'ACCESS-KEY': this.credentials.apiKey,
      'ACCESS-SIGN': signature,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-NONCE': nonce,
      'ACCESS-PASSPHRASE': this.credentials.passphrase,
      'Content-Type': 'application/json'
    }
    
    logger.debug({
      environment: this.credentials.environment,
      baseURL: this.client.defaults.baseURL,
      path,
      headers: {
        ...headers,
        'ACCESS-KEY': headers['ACCESS-KEY'].substring(0, 8) + '...',
        'ACCESS-SIGN': headers['ACCESS-SIGN'].substring(0, 10) + '...',
        'ACCESS-PASSPHRASE': '***'
      }
    }, 'Making Blofin API request')
    
    try {
      const response = await this.client.request({
        method,
        url: path,
        headers
      })
      
      logger.debug({
        status: response.status,
        code: response.data?.code,
        msg: response.data?.msg,
        dataType: typeof response.data?.data,
        dataLength: Array.isArray(response.data?.data) ? response.data.data.length : 'not array'
      }, 'Blofin API response')
      
      if (response.data.code !== '0') {
        throw new Error(`Blofin API error: ${response.data.msg || 'Unknown error'}`)
      }
      
      // Blofin may return data as an object with details property
      const balanceData = response.data.data
      if (balanceData && balanceData.details) {
        return balanceData.details
      }
      
      return Array.isArray(balanceData) ? balanceData : []
    } catch (error: any) {
      logger.error({ 
        error: error.message,
        response: error.response?.data,
        status: error.response?.status
      }, 'Failed to get Blofin balance')
      throw error
    }
  }
  
  async getPositions(): Promise<BlofinPosition[]> {
    if (!this.credentials) throw new Error('No credentials loaded')
    
    const timestamp = Date.now().toString()
    const nonce = randomUUID()
    const method = 'GET'
    const path = '/api/v1/account/positions'
    
    const signature = this.generateSignature(path, method, timestamp, nonce, '')
    
    const headers = {
      'ACCESS-KEY': this.credentials.apiKey,
      'ACCESS-SIGN': signature,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-NONCE': nonce,
      'ACCESS-PASSPHRASE': this.credentials.passphrase,
      'Content-Type': 'application/json'
    }
    
    try {
      const response = await this.client.request({
        method,
        url: path,
        headers
      })
      
      if (response.data.code !== '0') {
        throw new Error(`Blofin API error: ${response.data.msg || 'Unknown error'}`)
      }
      
      // Positions might also be nested in a details property
      const positionData = response.data.data
      if (positionData && positionData.details) {
        return positionData.details
      }
      
      return Array.isArray(positionData) ? positionData : []
    } catch (error: any) {
      logger.error({ 
        error: error.message,
        response: error.response?.data,
        status: error.response?.status
      }, 'Failed to get Blofin positions')
      throw error
    }
  }
  
  async getTickers(): Promise<any[]> {
    // Public endpoint - no auth needed  
    const response = await this.makePublicRequest('/api/v1/market/tickers', 'GET', {
      instType: 'SWAP'  // Perpetual contracts
    })
    
    return Array.isArray(response) ? response : []
  }
  
  // Helper method for making authenticated POST requests
  private async makeAuthenticatedRequest<T = any>(
    path: string,
    method: 'GET' | 'POST' = 'GET',
    body?: any
  ): Promise<T> {
    if (!this.credentials) throw new Error('No credentials loaded')
    
    const timestamp = Date.now().toString()
    const nonce = randomUUID()
    const bodyString = body ? JSON.stringify(body) : ''
    
    // Generate signature with all parameters
    const signature = this.generateSignature(path, method, timestamp, nonce, bodyString)
    
    const headers = {
      'ACCESS-KEY': this.credentials.apiKey,
      'ACCESS-SIGN': signature,
      'ACCESS-TIMESTAMP': timestamp,
      'ACCESS-NONCE': nonce,
      'ACCESS-PASSPHRASE': this.credentials.passphrase,
      'Content-Type': 'application/json'
    }
    
    logger.debug({
      environment: this.credentials.environment,
      method,
      path,
      hasBody: !!body
    }, 'Making authenticated Blofin request')
    
    try {
      const response = await this.client.request<BlofinApiResponse<T>>({
        method,
        url: path,
        headers,
        ...(body && { data: body })
      })
      
      if (response.data.code !== '0') {
        throw new Error(`Blofin API error: ${response.data.msg || 'Unknown error'}`)
      }
      
      return response.data.data
    } catch (error: any) {
      logger.error({
        error: error.message,
        response: error.response?.data,
        status: error.response?.status,
        path,
        method
      }, 'Blofin API request failed')
      throw error
    }
  }
  
  async testConnection(): Promise<boolean> {
    try {
      logger.info({
        environment: this.credentials?.environment,
        hasApiKey: !!this.credentials?.apiKey,
        hasSecretKey: !!this.credentials?.secretKey,
        hasPassphrase: !!this.credentials?.passphrase
      }, 'Testing Blofin connection')
      
      const balances = await this.getAccountBalance()
      
      logger.info({
        success: true,
        balanceCount: balances.length
      }, 'Blofin connection test successful')
      
      return true
    } catch (error: any) {
      logger.error({ 
        error: error.message,
        response: error.response?.data
      }, 'Blofin connection test failed')
      return false
    }
  }
  
  // Helper method to get formatted account summary
  async getAccountSummary(): Promise<{
    totalBalance: number
    availableBalance: number
    frozenBalance: number
    positions: number
    balances: Array<{ currency: string; available: number; frozen: number }>
  }> {
    const [balances, positions] = await Promise.all([
      this.getAccountBalance(),
      this.getPositions()
    ])
    
    let totalBalance = 0
    let availableBalance = 0
    let frozenBalance = 0
    
    const formattedBalances = balances.map(balance => {
      const available = parseFloat(balance.available) || 0
      const frozen = parseFloat(balance.frozen) || 0
      const total = parseFloat(balance.balance) || 0
      
      // Assuming USDT as base currency for totals
      if (balance.currency === 'USDT') {
        totalBalance = total
        availableBalance = available
        frozenBalance = frozen
      }
      
      return {
        currency: balance.currency,
        available,
        frozen
      }
    })
    
    return {
      totalBalance,
      availableBalance,
      frozenBalance,
      positions: positions.length,
      balances: formattedBalances
    }
  }
  
  // Trading methods
  async placeOrder(params: {
    symbol: string
    side: 'buy' | 'sell'
    orderType: 'limit' | 'market'
    size: string
    price?: string
    clientOrderId?: string
    postOnly?: boolean
    reduceOnly?: boolean
    brokerId?: string
  }): Promise<any> {
    const method = 'POST'
    const path = '/api/v1/trade/order'
    
    const body: any = {
      instId: params.symbol,
      marginMode: 'cross', // Margin mode: cross or isolated
      positionSide: 'net', // Position side: net for one-way mode
      side: params.side,
      orderType: params.orderType, // Changed from ordType to orderType
      size: params.size, // Changed from sz to size
      clientOrderId: params.clientOrderId
    }
    
    // Only add brokerId if it's provided and not empty
    if (params.brokerId) {
      body.brokerId = params.brokerId
    }
    
    // Only add price for limit orders
    if (params.orderType === 'limit' && params.price) {
      body.price = params.price
    }
    
    logger.debug({
      orderBody: body,
      path,
      method
    }, 'Sending order request to Blofin')
    
    const data = await this.makeAuthenticatedRequest(path, method, body)
    
    logger.info({
      action: 'order_placed',
      symbol: params.symbol,
      side: params.side,
      size: params.size,
      price: params.price,
      orderId: data?.ordId,
      clientOrderId: params.clientOrderId
    }, 'Order placed successfully')
    
    return data
  }
  
  async placeBatchOrders(orders: Array<{
    symbol: string
    side: 'buy' | 'sell'
    orderType: 'limit' | 'market'
    size: string
    price?: string
    clientOrderId?: string
    postOnly?: boolean
  }>): Promise<any> {
    const method = 'POST'
    const path = '/api/v1/trade/batch-orders'
    
    // Blofin batch order format
    const batchOrders = orders.map(order => ({
      instId: order.symbol,
      tdMode: 'cross',
      side: order.side,
      ordType: order.orderType,
      sz: order.size,
      px: order.price,
      clOrdId: order.clientOrderId,
      tag: 'happetrade'
    }))
    
    const data = await this.makeAuthenticatedRequest(path, method, batchOrders)
    
    logger.info({
      action: 'batch_orders_placed',
      count: orders.length,
      symbol: orders[0]?.symbol
    }, 'Batch orders placed successfully')
    
    return data
  }
  
  async setLeverage(symbol: string, leverage: number): Promise<any> {
    const method = 'POST'
    const path = '/api/v1/account/set-leverage'
    
    const body = {
      instId: symbol,
      lever: leverage.toString(),
      mgnMode: 'cross' // Cross margin mode
    }
    
    const data = await this.makeAuthenticatedRequest(path, method, body)
    
    logger.info({
      action: 'leverage_set',
      symbol,
      leverage
    }, 'Leverage set successfully')
    
    return data
  }
  
  async cancelOrder(symbol: string, orderId?: string, clientOrderId?: string): Promise<any> {
    const method = 'POST'
    const path = '/api/v1/trade/cancel-order'
    
    const body = {
      instId: symbol,
      ordId: orderId,
      clOrdId: clientOrderId
    }
    
    const data = await this.makeAuthenticatedRequest(path, method, body)
    
    logger.info({
      action: 'order_cancelled',
      symbol,
      orderId,
      clientOrderId
    }, 'Order cancelled successfully')
    
    return data
  }
  
  async cancelAllOrders(symbol?: string): Promise<any> {
    const method = 'POST'
    const path = '/api/v1/trade/cancel-batch-orders'
    
    const body = symbol ? { instId: symbol } : {}
    
    const data = await this.makeAuthenticatedRequest(path, method, body)
    
    logger.info({
      action: 'all_orders_cancelled',
      symbol
    }, 'All orders cancelled successfully')
    
    return data
  }
  
  async getInstrumentInfo(symbol: string): Promise<any> {
    try {
      // Use correct public endpoint - no auth needed
      const response = await this.makePublicRequest('/api/v1/market/instruments', 'GET', {
        instType: 'SWAP',
        instId: symbol
      })
      
      logger.debug({ 
        response,
        symbol
      }, 'Instrument info response')
      
      return response?.[0] || null
    } catch (error: any) {
      logger.error({ 
        error: error.response?.data || error.message,
        symbol,
        url: '/api/v1/market/instruments'
      }, 'Failed to get instrument info')
      
      if (error.response?.status === 401) {
        throw new Error('Blofin API error: Unauthorized - public endpoint should not require auth')
      }
      throw error
    }
  }

  // Helper method for making public requests (no authentication)
  private async makePublicRequest<T = any>(
    path: string,
    method: 'GET' | 'POST' = 'GET',
    params?: any
  ): Promise<T> {
    try {
      const config: any = {
        method,
        url: path,
        headers: {
          'Content-Type': 'application/json'
        }
      }

      if (method === 'GET' && params) {
        config.params = params
      } else if (method === 'POST' && params) {
        config.data = params
      }

      logger.debug({
        method,
        path,
        hasParams: !!params,
        baseURL: this.client.defaults.baseURL
      }, 'Making public API request')

      const response = await this.client.request<BlofinApiResponse<T>>(config)
      
      if (response.data.code !== '0') {
        throw new Error(`Blofin API error: ${response.data.msg || 'Unknown error'}`)
      }
      
      return response.data.data
    } catch (error: any) {
      logger.error({
        error: error.message,
        response: error.response?.data,
        status: error.response?.status,
        path,
        method
      }, 'Public API request failed')
      throw error
    }
  }
  
  // Simple test order method
  async placeTestMarketOrder(symbol: string, side: 'buy' | 'sell', amountUSDT: number): Promise<any> {
    try {
      // First try to get account config to find broker ID
      let brokerId = '24605286352' // Your specific broker ID from Blofin account
      try {
        const config = await this.getAccountConfig()
        if (config && config.brokerId) {
          brokerId = config.brokerId
          logger.info({ brokerId }, 'Using broker ID from account config')
        } else {
          logger.info({ brokerId }, 'Using hardcoded broker ID')
        }
      } catch (configError) {
        logger.debug('Could not fetch account config, using hardcoded broker ID')
      }
      
      // Get current price to calculate size
      const ticker = await this.getTickers()
      const symbolTicker = ticker.find((t: any) => t.instId === symbol)
      if (!symbolTicker) {
        throw new Error(`Could not find ticker for ${symbol}`)
      }
      
      const currentPrice = parseFloat(symbolTicker.last)
      
      // Get instrument info for size precision
      const instrumentInfo = await this.getInstrumentInfo(symbol)
      const lotSize = parseFloat(instrumentInfo?.lotSize) || 0.1  // Minimum order size in contracts
      const minSize = parseFloat(instrumentInfo?.minSize) || 0.1   // Minimum size
      const contractValue = parseFloat(instrumentInfo?.contractValue) || 0.001  // BTC per contract
      
      // Calculate position size in contracts
      // For BTC-USDT: 1 contract = 0.001 BTC
      const btcAmount = amountUSDT / currentPrice  // How much BTC we want to buy
      const rawContracts = btcAmount / contractValue  // How many contracts that is
      
      // Round to lot size and ensure minimum
      const roundedContracts = Math.max(
        minSize,
        Math.round(rawContracts / lotSize) * lotSize
      )
      
      logger.info({
        symbol,
        side,
        amountUSDT,
        currentPrice,
        btcAmount,
        rawContracts,
        roundedContracts,
        contractValue,
        lotSize,
        minSize
      }, 'Placing test market order')
      
      // Place the order
      const order = await this.placeOrder({
        symbol,
        side,
        orderType: 'market',
        size: roundedContracts.toString(),
        clientOrderId: `test_market_${Date.now()}`,
        brokerId: brokerId
      })
      
      return {
        success: true,
        order,
        details: {
          symbol,
          side,
          size: roundedSize,
          estimatedCost: amountUSDT,
          currentPrice
        }
      }
    } catch (error) {
      logger.error({ error }, 'Failed to place test market order')
      throw error
    }
  }
}

// Singleton instance
export const blofinClient = new BlofinClient()