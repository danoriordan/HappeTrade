import Decimal from 'decimal.js';
import type { Position, Order, MarketBar } from '../types';

export class Portfolio {
  private initialCapital: number;
  private cash: Decimal;
  private leverage: number;
  
  public positions: Map<string, Position>;
  public openOrders: Order[];
  public closedPositions: Position[];
  public transactions: Order[];
  
  constructor(initialCapital: number, leverage: number = 1) {
    this.initialCapital = initialCapital;
    this.cash = new Decimal(initialCapital);
    this.leverage = leverage;
    this.positions = new Map();
    this.openOrders = [];
    this.closedPositions = [];
    this.transactions = [];
  }
  
  getInitialCapital(): number {
    return this.initialCapital;
  }
  
  getCash(): number {
    return this.cash.toNumber();
  }
  
  getEquity(): number {
    let equity = this.cash.toNumber();
    
    for (const position of this.positions.values()) {
      equity += position.marketValue;
    }
    
    return equity;
  }
  
  getValue(): number {
    return this.getEquity();
  }
  
  getExposure(): number {
    let exposure = 0;
    
    for (const position of this.positions.values()) {
      exposure += Math.abs(position.marketValue);
    }
    
    return exposure;
  }
  
  getMargin(): number {
    return this.getExposure() / this.leverage;
  }
  
  getAvailableMargin(): number {
    const usedMargin = this.getMargin();
    const totalMargin = this.getEquity();
    return Math.max(0, totalMargin - usedMargin);
  }
  
  getPosition(symbol: string): Position | undefined {
    return this.positions.get(symbol);
  }
  
  addPosition(position: Position): void {
    this.positions.set(position.symbol, position);
  }
  
  removePosition(symbol: string): void {
    const position = this.positions.get(symbol);
    if (position) {
      this.closedPositions.push({
        ...position,
        closeTime: new Date()
      });
      this.positions.delete(symbol);
    }
  }
  
  updatePrices(bar: MarketBar): void {
    const position = this.positions.get(bar.symbol);
    if (position) {
      position.currentPrice = bar.close;
      position.marketValue = position.quantity * bar.close;
      
      if (position.side === 'long') {
        position.unrealizedPnL = (bar.close - position.entryPrice) * position.quantity;
      } else {
        position.unrealizedPnL = (position.entryPrice - bar.close) * position.quantity;
      }
    }
  }
  
  addOrder(order: Order): void {
    this.transactions.push(order);
    
    if (order.status === 'filled') {
      // Update cash
      const totalCost = new Decimal(order.filledQuantity)
        .mul(order.filledPrice)
        .plus(order.commission)
        .plus(order.slippage);
      
      if (order.side === 'buy') {
        this.cash = this.cash.minus(totalCost);
      } else {
        this.cash = this.cash.plus(totalCost);
      }
    } else if (order.status === 'pending' || order.status === 'submitted') {
      this.openOrders.push(order);
    }
  }
  
  cancelOrder(orderId: string): void {
    this.openOrders = this.openOrders.filter(o => o.id !== orderId);
  }
  
  realizePnL(amount: number): void {
    this.cash = this.cash.plus(amount);
  }
  
  getUnrealizedPnL(): number {
    let unrealizedPnL = 0;
    
    for (const position of this.positions.values()) {
      unrealizedPnL += position.unrealizedPnL;
    }
    
    return unrealizedPnL;
  }
  
  getRealizedPnL(): number {
    let realizedPnL = 0;
    
    for (const position of this.closedPositions) {
      realizedPnL += position.realizedPnL;
    }
    
    return realizedPnL;
  }
  
  getTotalPnL(): number {
    return this.getRealizedPnL() + this.getUnrealizedPnL();
  }
  
  getReturnPct(): number {
    const currentValue = this.getEquity();
    return ((currentValue - this.initialCapital) / this.initialCapital) * 100;
  }
  
  reset(): void {
    this.cash = new Decimal(this.initialCapital);
    this.positions.clear();
    this.openOrders = [];
    this.closedPositions = [];
    this.transactions = [];
  }
  
  clone(): Portfolio {
    const clone = new Portfolio(this.initialCapital, this.leverage);
    clone.cash = new Decimal(this.cash);
    
    // Deep copy positions
    for (const [symbol, position] of this.positions) {
      clone.positions.set(symbol, { ...position });
    }
    
    clone.openOrders = [...this.openOrders];
    clone.closedPositions = [...this.closedPositions];
    clone.transactions = [...this.transactions];
    
    return clone;
  }
  
  toJSON(): any {
    return {
      initialCapital: this.initialCapital,
      cash: this.cash.toNumber(),
      equity: this.getEquity(),
      leverage: this.leverage,
      positions: Array.from(this.positions.entries()),
      unrealizedPnL: this.getUnrealizedPnL(),
      realizedPnL: this.getRealizedPnL(),
      totalPnL: this.getTotalPnL(),
      returnPct: this.getReturnPct(),
      exposure: this.getExposure(),
      margin: this.getMargin(),
      availableMargin: this.getAvailableMargin()
    };
  }
}