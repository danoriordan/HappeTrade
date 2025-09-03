import { v4 as uuidv4 } from 'uuid';
import Decimal from 'decimal.js';
import type { Order, Signal, MarketBar, BacktestConfig, TransactionCosts } from '../types';
import { TransactionCostModel } from './transaction-cost-model';

export class OrderExecutor {
  private config: BacktestConfig;
  private costModel: TransactionCostModel;
  private orderHistory: Map<string, Order>;
  
  constructor(config: BacktestConfig) {
    this.config = config;
    this.costModel = new TransactionCostModel(config);
    this.orderHistory = new Map();
  }
  
  async executeOrder(signal: Signal, bar: MarketBar): Promise<Order | null> {
    // Validate signal
    if (!this.validateSignal(signal, bar)) {
      return null;
    }
    
    // Create order
    const order = this.createOrder(signal, bar);
    
    // Simulate order execution
    const filledOrder = await this.simulateExecution(order, bar);
    
    // Store order
    this.orderHistory.set(filledOrder.id, filledOrder);
    
    return filledOrder;
  }
  
  private validateSignal(signal: Signal, bar: MarketBar): boolean {
    // Check symbol match
    if (signal.symbol !== bar.symbol) {
      return false;
    }
    
    // Check quantity
    if (signal.quantity <= 0) {
      return false;
    }
    
    // Check price validity for limit orders
    if (signal.orderType === 'limit' && !signal.price) {
      return false;
    }
    
    return true;
  }
  
  private createOrder(signal: Signal, bar: MarketBar): Order {
    const orderId = uuidv4();
    
    return {
      id: orderId,
      symbol: signal.symbol,
      side: signal.action === 'buy' ? 'buy' : 'sell',
      type: signal.orderType === 'market' ? 'market' : 'limit',
      quantity: signal.quantity,
      price: signal.price || bar.close,
      stopPrice: signal.stopLoss,
      status: 'pending',
      filledQuantity: 0,
      filledPrice: 0,
      commission: 0,
      slippage: 0,
      timestamp: bar.timestamp,
      metadata: signal.metadata
    };
  }
  
  private async simulateExecution(order: Order, bar: MarketBar): Promise<Order> {
    // Simulate different order types
    let executionPrice: number;
    let canExecute = false;
    
    switch (order.type) {
      case 'market':
        // Market orders always execute
        canExecute = true;
        executionPrice = this.getExecutionPrice(order, bar);
        break;
        
      case 'limit':
        // Limit orders execute if price is favorable
        if (order.side === 'buy') {
          canExecute = bar.low <= order.price;
          executionPrice = Math.min(order.price, bar.close);
        } else {
          canExecute = bar.high >= order.price;
          executionPrice = Math.max(order.price, bar.close);
        }
        break;
        
      case 'stop':
        // Stop orders trigger when price crosses stop level
        if (order.stopPrice) {
          if (order.side === 'buy') {
            canExecute = bar.high >= order.stopPrice;
          } else {
            canExecute = bar.low <= order.stopPrice;
          }
          executionPrice = order.stopPrice;
        } else {
          canExecute = false;
          executionPrice = 0;
        }
        break;
        
      default:
        canExecute = false;
        executionPrice = 0;
    }
    
    if (canExecute) {
      // Calculate transaction costs
      const costs = this.costModel.calculateCosts(order, bar, executionPrice);
      
      // Apply slippage to execution price
      if (order.side === 'buy') {
        executionPrice = executionPrice * (1 + costs.slippagePct);
      } else {
        executionPrice = executionPrice * (1 - costs.slippagePct);
      }
      
      // Fill the order
      order.status = 'filled';
      order.filledQuantity = order.quantity;
      order.filledPrice = executionPrice;
      order.commission = costs.commission;
      order.slippage = costs.slippage;
    } else {
      order.status = 'rejected';
    }
    
    return order;
  }
  
  private getExecutionPrice(order: Order, bar: MarketBar): number {
    // Use bid/ask if available, otherwise use close
    if (bar.bid && bar.ask) {
      return order.side === 'buy' ? bar.ask : bar.bid;
    }
    
    // Apply spread estimate
    const spread = bar.spread || this.config.spread;
    if (order.side === 'buy') {
      return bar.close * (1 + spread / 2);
    } else {
      return bar.close * (1 - spread / 2);
    }
  }
  
  async executeBatch(signals: Signal[], bar: MarketBar): Promise<Order[]> {
    const orders: Order[] = [];
    
    for (const signal of signals) {
      const order = await this.executeOrder(signal, bar);
      if (order) {
        orders.push(order);
      }
    }
    
    return orders;
  }
  
  cancelOrder(orderId: string): void {
    const order = this.orderHistory.get(orderId);
    if (order && (order.status === 'pending' || order.status === 'submitted')) {
      order.status = 'cancelled';
    }
  }
  
  getOrder(orderId: string): Order | undefined {
    return this.orderHistory.get(orderId);
  }
  
  getOrderHistory(): Order[] {
    return Array.from(this.orderHistory.values());
  }
  
  reset(): void {
    this.orderHistory.clear();
  }
}