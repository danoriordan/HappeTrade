import { v4 as uuidv4 } from 'uuid';
import type { Position, Trade } from '../types';

interface PositionEntry {
  symbol: string;
  side: 'long' | 'short';
  quantity: number;
  entryPrice: number;
  timestamp: Date;
  stopLoss?: number;
  takeProfit?: number;
}

export class PositionTracker {
  private positions: Map<string, Position>;
  private trades: Trade[];
  private tradeIdCounter: number;
  
  constructor() {
    this.positions = new Map();
    this.trades = [];
    this.tradeIdCounter = 1;
  }
  
  openPosition(entry: PositionEntry): Position {
    const existingPosition = this.positions.get(entry.symbol);
    
    if (existingPosition) {
      // Add to existing position (pyramid)
      const totalQuantity = existingPosition.quantity + entry.quantity;
      const avgPrice = (
        (existingPosition.entryPrice * existingPosition.quantity) +
        (entry.entryPrice * entry.quantity)
      ) / totalQuantity;
      
      existingPosition.quantity = totalQuantity;
      existingPosition.entryPrice = avgPrice;
      
      // Update stops if provided
      if (entry.stopLoss) {
        existingPosition.stopLoss = entry.stopLoss;
      }
      if (entry.takeProfit) {
        existingPosition.takeProfit = entry.takeProfit;
      }
      
      return existingPosition;
    }
    
    // Create new position
    const position: Position = {
      symbol: entry.symbol,
      side: entry.side,
      quantity: entry.quantity,
      entryPrice: entry.entryPrice,
      currentPrice: entry.entryPrice,
      marketValue: entry.quantity * entry.entryPrice,
      unrealizedPnL: 0,
      realizedPnL: 0,
      openTime: entry.timestamp,
      stopLoss: entry.stopLoss,
      takeProfit: entry.takeProfit
    };
    
    this.positions.set(entry.symbol, position);
    return position;
  }
  
  closePosition(
    symbol: string,
    exitPrice: number,
    timestamp: Date,
    partial: boolean = false,
    quantity?: number
  ): Trade | null {
    const position = this.positions.get(symbol);
    if (!position) {
      return null;
    }
    
    const closeQuantity = partial && quantity ? quantity : position.quantity;
    
    // Calculate P&L
    let pnl: number;
    if (position.side === 'long') {
      pnl = (exitPrice - position.entryPrice) * closeQuantity;
    } else {
      pnl = (position.entryPrice - exitPrice) * closeQuantity;
    }
    
    const pnlPct = pnl / (position.entryPrice * closeQuantity);
    
    // Create trade record
    const trade: Trade = {
      id: `trade_${this.tradeIdCounter++}`,
      symbol: position.symbol,
      entryTime: position.openTime,
      exitTime: timestamp,
      side: position.side,
      entryPrice: position.entryPrice,
      exitPrice,
      quantity: closeQuantity,
      pnl,
      pnlPct,
      commission: 0, // Will be updated by executor
      slippage: 0, // Will be updated by executor
      duration: (timestamp.getTime() - position.openTime.getTime()) / (1000 * 60), // minutes
      mae: 0, // Will be calculated separately
      mfe: 0  // Will be calculated separately
    };
    
    this.trades.push(trade);
    
    // Update or remove position
    if (partial && quantity && quantity < position.quantity) {
      position.quantity -= quantity;
      position.realizedPnL += pnl;
    } else {
      position.closeTime = timestamp;
      position.realizedPnL = pnl;
      this.positions.delete(symbol);
    }
    
    return trade;
  }
  
  updatePrice(symbol: string, price: number): void {
    const position = this.positions.get(symbol);
    if (!position) return;
    
    position.currentPrice = price;
    position.marketValue = position.quantity * price;
    
    // Update unrealized P&L
    if (position.side === 'long') {
      position.unrealizedPnL = (price - position.entryPrice) * position.quantity;
    } else {
      position.unrealizedPnL = (position.entryPrice - price) * position.quantity;
    }
  }
  
  setStopLoss(symbol: string, stopLoss: number): void {
    const position = this.positions.get(symbol);
    if (position) {
      position.stopLoss = stopLoss;
    }
  }
  
  setTakeProfit(symbol: string, takeProfit: number): void {
    const position = this.positions.get(symbol);
    if (position) {
      position.takeProfit = takeProfit;
    }
  }
  
  getPosition(symbol: string): Position | undefined {
    return this.positions.get(symbol);
  }
  
  getAllPositions(): Position[] {
    return Array.from(this.positions.values());
  }
  
  getTrades(): Trade[] {
    return this.trades;
  }
  
  getOpenPositionCount(): number {
    return this.positions.size;
  }
  
  getTotalExposure(): number {
    let exposure = 0;
    for (const position of this.positions.values()) {
      exposure += Math.abs(position.marketValue);
    }
    return exposure;
  }
  
  getUnrealizedPnL(): number {
    let pnl = 0;
    for (const position of this.positions.values()) {
      pnl += position.unrealizedPnL;
    }
    return pnl;
  }
  
  getRealizedPnL(): number {
    return this.trades.reduce((sum, trade) => sum + trade.pnl, 0);
  }
  
  reset(): void {
    this.positions.clear();
    this.trades = [];
    this.tradeIdCounter = 1;
  }
  
  // Calculate Maximum Adverse/Favorable Excursion for trades
  updateTradeExcursions(priceHistory: Map<string, number[]>): void {
    for (const trade of this.trades) {
      const prices = priceHistory.get(trade.symbol);
      if (!prices) continue;
      
      // Find price range during trade
      let minPrice = trade.entryPrice;
      let maxPrice = trade.entryPrice;
      
      for (const price of prices) {
        minPrice = Math.min(minPrice, price);
        maxPrice = Math.max(maxPrice, price);
      }
      
      if (trade.side === 'long') {
        trade.mae = (trade.entryPrice - minPrice) * trade.quantity;
        trade.mfe = (maxPrice - trade.entryPrice) * trade.quantity;
      } else {
        trade.mae = (maxPrice - trade.entryPrice) * trade.quantity;
        trade.mfe = (trade.entryPrice - minPrice) * trade.quantity;
      }
    }
  }
}