import { nanoid } from 'nanoid'

export class TestFactory {
  static createUser(overrides: any = {}) {
    return {
      id: nanoid(),
      email: `test-${nanoid()}@example.com`,
      telegramId: String(Math.floor(Math.random() * 1000000000)),
      telegramUsername: `testuser_${nanoid()}`,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createPolicy(userId: string, overrides: any = {}) {
    return {
      id: nanoid(),
      userId,
      riskLevel: 'MEDIUM',
      dailyLossLimitPct: 0.02,
      perTradeCapPct: 0.02,
      maxLeverage: 3,
      allowedPlaybooks: ['NEUTRAL_GRID', 'MOMENTUM'],
      makerBias: true,
      fundingCeilingBp: 10,
      slippageBps: 10,
      doubleConfirmPct: 0.05,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createTradeCard(userId: string, overrides: any = {}) {
    const id = `tc_${nanoid()}`
    return {
      id,
      userId,
      symbol: 'BTCUSDT',
      playbook: 'NEUTRAL_GRID',
      params: {
        range: [30000, 35000],
        grids: 50,
        spacing: 'geometric',
        leverage: 2,
        sl: 29000,
        tp: 36000
      },
      rationale: {
        regime: 'sideways',
        atr: 500,
        funding: 0.0001,
        confidence: 0.75
      },
      estimates: {
        per_grid_net_pct: 0.2,
        margin_needed: 1000,
        estimated_apr: 36,
        break_even_grids: 10
      },
      state: 'DRAFT',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createOrder(userId: string, overrides: any = {}) {
    return {
      id: nanoid(),
      userId,
      exchange: 'BLOFIN',
      symbol: 'BTCUSDT',
      clientOid: `happe_${nanoid()}`,
      type: 'LIMIT',
      side: 'BUY',
      price: 30000 + Math.random() * 5000,
      quantity: 0.001 + Math.random() * 0.1,
      status: 'OPEN',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createApiKey(userId: string, overrides: any = {}) {
    return {
      id: nanoid(),
      userId,
      exchange: 'BLOFIN',
      name: 'Test API Key',
      apiKey: 'test-api-key',
      encryptedSecret: 'encrypted-secret',
      passphrase: 'test-passphrase',
      isDemo: true,
      permissions: ['read', 'trade'],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    }
  }
  
  static createExecution(orderId: string, overrides: any = {}) {
    return {
      id: nanoid(),
      orderId,
      exchange: 'BLOFIN',
      symbol: 'BTCUSDT',
      side: 'BUY',
      price: 30000,
      quantity: 0.01,
      fee: 0.001,
      feeAsset: 'USDT',
      timestamp: new Date(),
      createdAt: new Date(),
      ...overrides
    }
  }
  
  static createJobData(type: string, overrides: any = {}) {
    const baseData: any = {
      userId: nanoid(),
      tradeCardId: `tc_${nanoid()}`,
      timestamp: Date.now()
    }
    
    switch (type) {
      case 'MARKET':
        return {
          ...baseData,
          type: 'MARKET',
          symbol: 'BTCUSDT',
          side: 'BUY',
          quantity: 0.01,
          leverage: 2,
          slippageBps: 10,
          ...overrides
        }
        
      case 'LIMIT':
        return {
          ...baseData,
          type: 'LIMIT',
          symbol: 'BTCUSDT',
          side: 'BUY',
          price: 30000,
          quantity: 0.01,
          postOnly: true,
          ...overrides
        }
        
      case 'GRID':
        return {
          ...baseData,
          type: 'GRID',
          symbol: 'BTCUSDT',
          range: [30000, 35000],
          grids: 10,
          spacing: 'geometric',
          leverage: 2,
          amount: 1000,
          ...overrides
        }
        
      case 'CANCEL':
        return {
          ...baseData,
          type: 'CANCEL',
          orderId: `order_${nanoid()}`,
          symbol: 'BTCUSDT',
          ...overrides
        }
        
      case 'PANIC':
        return {
          ...baseData,
          type: 'PANIC',
          reason: 'User initiated panic',
          ...overrides
        }
        
      default:
        return { ...baseData, type, ...overrides }
    }
  }
}

export class TestAssertions {
  static assertTradeCardValid(tradeCard: any): void {
    expect(tradeCard.id).toBeDefined()
    expect(tradeCard.symbol).toMatch(/^[A-Z]+USDT$/)
    expect(tradeCard.playbook).toMatch(/^(NEUTRAL_GRID|MOMENTUM)$/)
    expect(tradeCard.params).toBeDefined()
    expect(tradeCard.estimates.margin_needed).toBeGreaterThan(0)
  }
  
  static assertOrderValid(order: any): void {
    expect(order.id).toBeDefined()
    expect(order.clientOid).toMatch(/^happe_/)
    expect(order.symbol).toBeDefined()
    expect(order.side).toMatch(/^(BUY|SELL)$/)
    expect(order.type).toMatch(/^(MARKET|LIMIT)$/)
    expect(order.quantity).toBeGreaterThan(0)
  }
  
  static assertJobValid(job: any): void {
    expect(job.id).toBeDefined()
    expect(job.name).toBeDefined()
    expect(job.data).toBeDefined()
    expect(job.data.userId).toBeDefined()
    expect(job.data.type).toBeDefined()
  }
  
  static assertExecutionValid(execution: any): void {
    expect(execution.id).toBeDefined()
    expect(execution.orderId).toBeDefined()
    expect(execution.price).toBeGreaterThan(0)
    expect(execution.quantity).toBeGreaterThan(0)
    expect(execution.fee).toBeGreaterThanOrEqual(0)
  }
}