import { vi } from 'vitest'
import { nanoid } from 'nanoid'

export class BlofinMock {
  private orders: Map<string, any> = new Map()
  private positions: Map<string, any> = new Map()
  private balances: any = {
    USDT: {
      available: 10000,
      locked: 0,
      total: 10000
    }
  }
  
  // Recorded API responses
  private fixtures = {
    placeOrder: {
      success: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          status: 'OPEN'
        }
      },
      insufficientBalance: {
        code: '31001',
        msg: 'Insufficient balance'
      },
      systemBusy: {
        code: '50001',
        msg: 'System busy'
      },
      duplicateOrder: {
        code: '31002',
        msg: 'Duplicate client order ID'
      }
    },
    
    getOrder: {
      open: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          symbol: 'BTCUSDT',
          side: 'BUY',
          price: '30000',
          quantity: '0.01',
          executedQty: '0',
          status: 'OPEN',
          type: 'LIMIT',
          createTime: Date.now()
        }
      },
      partialFilled: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          symbol: 'BTCUSDT',
          side: 'BUY',
          price: '30000',
          quantity: '0.01',
          executedQty: '0.005',
          status: 'PARTIALLY_FILLED',
          type: 'LIMIT',
          createTime: Date.now()
        }
      },
      filled: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          symbol: 'BTCUSDT',
          side: 'BUY',
          price: '30000',
          quantity: '0.01',
          executedQty: '0.01',
          avgPrice: '29995',
          status: 'FILLED',
          type: 'LIMIT',
          createTime: Date.now(),
          updateTime: Date.now()
        }
      },
      cancelled: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          symbol: 'BTCUSDT',
          status: 'CANCELLED',
          createTime: Date.now(),
          cancelTime: Date.now()
        }
      }
    },
    
    cancelOrder: {
      success: {
        code: '0',
        data: {
          orderId: 'mock-order-id',
          clientOrderId: 'mock-client-oid',
          status: 'CANCELLED'
        }
      },
      notFound: {
        code: '31003',
        msg: 'Order not found'
      }
    },
    
    getBalance: {
      success: {
        code: '0',
        data: {
          details: [
            {
              currency: 'USDT',
              available: '10000',
              locked: '0',
              total: '10000'
            },
            {
              currency: 'BTC',
              available: '0',
              locked: '0',
              total: '0'
            }
          ]
        }
      }
    },
    
    getPositions: {
      empty: {
        code: '0',
        data: []
      },
      withPositions: {
        code: '0',
        data: [
          {
            symbol: 'BTCUSDT',
            side: 'LONG',
            contracts: '0.01',
            avgPrice: '30000',
            markPrice: '30100',
            unrealizedPnl: '1.00',
            margin: '100',
            leverage: '3'
          }
        ]
      }
    },
    
    symbolInfo: {
      success: {
        code: '0',
        data: [
          {
            symbol: 'BTCUSDT',
            baseCurrency: 'BTC',
            quoteCurrency: 'USDT',
            minSize: '0.001',
            maxSize: '100',
            tickSize: '0.1',
            minNotional: '10',
            maxLeverage: '125',
            contractValue: '1'
          }
        ]
      }
    }
  }
  
  // Mock REST client
  createRestClient() {
    return {
      placeOrder: vi.fn(async (params: any) => {
        const clientOid = params.clientOid || `happe_${nanoid()}`
        
        // Check for duplicate
        if (this.orders.has(clientOid)) {
          throw new Error(this.fixtures.placeOrder.duplicateOrder.msg)
        }
        
        // Check balance
        const cost = params.quantity * (params.price || 30000)
        if (cost > this.balances.USDT.available) {
          throw new Error(this.fixtures.placeOrder.insufficientBalance.msg)
        }
        
        // Create order
        const order = {
          orderId: `order_${nanoid()}`,
          clientOrderId: clientOid,
          symbol: params.symbol,
          side: params.side,
          type: params.type,
          price: params.price,
          quantity: params.quantity,
          status: 'OPEN',
          executedQty: 0,
          createTime: Date.now()
        }
        
        this.orders.set(clientOid, order)
        
        // Update balance
        this.balances.USDT.available -= cost
        this.balances.USDT.locked += cost
        
        return {
          ...this.fixtures.placeOrder.success,
          data: {
            ...this.fixtures.placeOrder.success.data,
            orderId: order.orderId,
            clientOrderId: order.clientOrderId
          }
        }
      }),
      
      getOrder: vi.fn(async (params: any) => {
        const order = this.orders.get(params.clientOid) || 
                     Array.from(this.orders.values()).find(o => o.orderId === params.orderId)
        
        if (!order) {
          throw new Error('Order not found')
        }
        
        return {
          code: '0',
          data: order
        }
      }),
      
      cancelOrder: vi.fn(async (params: any) => {
        const order = this.orders.get(params.clientOid) || 
                     Array.from(this.orders.values()).find(o => o.orderId === params.orderId)
        
        if (!order) {
          throw new Error(this.fixtures.cancelOrder.notFound.msg)
        }
        
        order.status = 'CANCELLED'
        order.cancelTime = Date.now()
        
        // Release locked balance
        const cost = order.quantity * order.price
        this.balances.USDT.available += cost
        this.balances.USDT.locked -= cost
        
        return this.fixtures.cancelOrder.success
      }),
      
      getBalance: vi.fn(async () => {
        return this.fixtures.getBalance.success
      }),
      
      getPositions: vi.fn(async () => {
        const positions = Array.from(this.positions.values())
        return {
          code: '0',
          data: positions
        }
      }),
      
      getSymbolInfo: vi.fn(async () => {
        return this.fixtures.symbolInfo.success
      })
    }
  }
  
  // Mock WebSocket client
  createWsClient() {
    const listeners = new Map<string, Set<Function>>()
    
    return {
      connect: vi.fn(async () => {
        // Simulate connection
        await new Promise(resolve => setTimeout(resolve, 100))
      }),
      
      disconnect: vi.fn(async () => {
        // Simulate disconnection
        listeners.clear()
      }),
      
      subscribe: vi.fn(async (channel: string) => {
        if (!listeners.has(channel)) {
          listeners.set(channel, new Set())
        }
      }),
      
      on: vi.fn((event: string, callback: Function) => {
        if (!listeners.has(event)) {
          listeners.set(event, new Set())
        }
        listeners.get(event)?.add(callback)
      }),
      
      emit: vi.fn((event: string, data: any) => {
        listeners.get(event)?.forEach(cb => cb(data))
      })
    }
  }
  
  // Simulate order fill
  async fillOrder(clientOid: string, fillPercent = 1.0) {
    const order = this.orders.get(clientOid)
    if (!order) return
    
    const fillQty = order.quantity * fillPercent
    order.executedQty = fillQty
    
    if (fillPercent >= 1.0) {
      order.status = 'FILLED'
      order.avgPrice = order.price
      
      // Release locked and create position
      const cost = order.quantity * order.price
      this.balances.USDT.locked -= cost
      
      // Create or update position
      const position = this.positions.get(order.symbol) || {
        symbol: order.symbol,
        side: order.side === 'BUY' ? 'LONG' : 'SHORT',
        contracts: 0,
        avgPrice: order.price
      }
      
      position.contracts += order.quantity
      this.positions.set(order.symbol, position)
    } else {
      order.status = 'PARTIALLY_FILLED'
    }
    
    return order
  }
  
  // Simulate market conditions
  setMarketCondition(condition: 'normal' | 'volatile' | 'illiquid') {
    // Adjust mock responses based on market condition
    switch (condition) {
      case 'volatile':
        // Increase slippage in responses
        break
      case 'illiquid':
        // Reduce available liquidity
        break
      default:
        // Normal conditions
        break
    }
  }
  
  // Reset mock state
  reset() {
    this.orders.clear()
    this.positions.clear()
    this.balances = {
      USDT: {
        available: 10000,
        locked: 0,
        total: 10000
      }
    }
  }
  
  // Get current state for assertions
  getState() {
    return {
      orders: Array.from(this.orders.values()),
      positions: Array.from(this.positions.values()),
      balances: this.balances
    }
  }
}

// Singleton instance
let mockInstance: BlofinMock | null = null

export function getBlofinMock(): BlofinMock {
  if (!mockInstance) {
    mockInstance = new BlofinMock()
  }
  return mockInstance
}

export function resetBlofinMock() {
  if (mockInstance) {
    mockInstance.reset()
  }
}