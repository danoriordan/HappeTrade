import * as ss from 'simple-statistics';
import type { Trade, EquityPoint, BacktestMetrics } from '../types';

export class PerformanceCalculator {
  calculate(
    trades: Trade[],
    equityCurve: EquityPoint[],
    initialCapital: number
  ): BacktestMetrics {
    // Basic checks
    if (equityCurve.length === 0) {
      return this.getEmptyMetrics();
    }
    
    const finalEquity = equityCurve[equityCurve.length - 1].equity;
    
    // Calculate returns
    const totalReturn = finalEquity - initialCapital;
    const totalReturnPct = (totalReturn / initialCapital) * 100;
    
    // Calculate daily returns
    const dailyReturns = this.calculateDailyReturns(equityCurve);
    const annualizedReturn = this.annualizeReturn(dailyReturns);
    const cagr = this.calculateCAGR(initialCapital, finalEquity, equityCurve);
    
    // Risk metrics
    const volatility = this.calculateVolatility(dailyReturns);
    const sharpeRatio = this.calculateSharpeRatio(dailyReturns, volatility);
    const sortinoRatio = this.calculateSortinoRatio(dailyReturns);
    const calmarRatio = this.calculateCalmarRatio(annualizedReturn, equityCurve);
    const informationRatio = this.calculateInformationRatio(dailyReturns);
    
    // Drawdown metrics
    const drawdownMetrics = this.calculateDrawdownMetrics(equityCurve);
    
    // Trade statistics
    const tradeStats = this.calculateTradeStatistics(trades);
    
    // VaR metrics
    const valueAtRisk95 = this.calculateVaR(dailyReturns, 0.95);
    const conditionalVaR95 = this.calculateCVaR(dailyReturns, 0.95);
    
    // Other metrics
    const beta = this.calculateBeta(dailyReturns);
    const alpha = annualizedReturn - (beta * 0.08); // Assume 8% market return
    
    return {
      totalReturn,
      totalReturnPct,
      annualizedReturn,
      cagr,
      volatility,
      sharpeRatio,
      sortinoRatio,
      calmarRatio,
      informationRatio,
      ...drawdownMetrics,
      ...tradeStats,
      valueAtRisk95,
      conditionalVaR95,
      beta,
      alpha
    };
  }
  
  private getEmptyMetrics(): BacktestMetrics {
    return {
      totalReturn: 0,
      totalReturnPct: 0,
      annualizedReturn: 0,
      cagr: 0,
      volatility: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      calmarRatio: 0,
      informationRatio: 0,
      maxDrawdown: 0,
      maxDrawdownDuration: 0,
      averageDrawdown: 0,
      drawdownRecoveryTime: 0,
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      avgWin: 0,
      avgLoss: 0,
      profitFactor: 0,
      expectancy: 0,
      payoffRatio: 0,
      valueAtRisk95: 0,
      conditionalVaR95: 0,
      beta: 0,
      alpha: 0,
      tradesPerDay: 0,
      exposureTime: 0,
      turnover: 0,
      maxConsecutiveWins: 0,
      maxConsecutiveLosses: 0
    };
  }
  
  private calculateDailyReturns(equityCurve: EquityPoint[]): number[] {
    const returns: number[] = [];
    
    for (let i = 1; i < equityCurve.length; i++) {
      const prevEquity = equityCurve[i - 1].equity;
      const currEquity = equityCurve[i].equity;
      
      if (prevEquity > 0) {
        returns.push((currEquity - prevEquity) / prevEquity);
      }
    }
    
    return returns;
  }
  
  private annualizeReturn(dailyReturns: number[]): number {
    if (dailyReturns.length === 0) return 0;
    
    const avgDailyReturn = ss.mean(dailyReturns);
    return avgDailyReturn * 252 * 100; // 252 trading days per year
  }
  
  private calculateCAGR(
    initialCapital: number,
    finalEquity: number,
    equityCurve: EquityPoint[]
  ): number {
    if (equityCurve.length < 2) return 0;
    
    const years = this.getYearsBetween(
      equityCurve[0].timestamp,
      equityCurve[equityCurve.length - 1].timestamp
    );
    
    if (years === 0) return 0;
    
    return (Math.pow(finalEquity / initialCapital, 1 / years) - 1) * 100;
  }
  
  private calculateVolatility(dailyReturns: number[]): number {
    if (dailyReturns.length < 2) return 0;
    
    const stdDev = ss.standardDeviation(dailyReturns);
    return stdDev * Math.sqrt(252) * 100; // Annualized volatility
  }
  
  private calculateSharpeRatio(dailyReturns: number[], volatility: number): number {
    if (dailyReturns.length === 0 || volatility === 0) return 0;
    
    const avgReturn = ss.mean(dailyReturns) * 252; // Annualized
    const riskFreeRate = 0.02; // 2% risk-free rate
    
    return (avgReturn - riskFreeRate) / (volatility / 100);
  }
  
  private calculateSortinoRatio(dailyReturns: number[]): number {
    if (dailyReturns.length === 0) return 0;
    
    const avgReturn = ss.mean(dailyReturns) * 252;
    const riskFreeRate = 0.02;
    
    // Calculate downside deviation
    const negativeReturns = dailyReturns.filter(r => r < 0);
    if (negativeReturns.length === 0) return 0;
    
    const downsideDeviation = ss.standardDeviation(negativeReturns) * Math.sqrt(252);
    
    if (downsideDeviation === 0) return 0;
    
    return (avgReturn - riskFreeRate) / downsideDeviation;
  }
  
  private calculateCalmarRatio(
    annualizedReturn: number,
    equityCurve: EquityPoint[]
  ): number {
    const maxDrawdown = this.calculateMaxDrawdown(equityCurve);
    
    if (maxDrawdown === 0) return 0;
    
    return annualizedReturn / Math.abs(maxDrawdown);
  }
  
  private calculateInformationRatio(dailyReturns: number[]): number {
    // Simplified: using returns vs zero benchmark
    if (dailyReturns.length < 2) return 0;
    
    const avgReturn = ss.mean(dailyReturns);
    const trackingError = ss.standardDeviation(dailyReturns);
    
    if (trackingError === 0) return 0;
    
    return (avgReturn * 252) / (trackingError * Math.sqrt(252));
  }
  
  private calculateDrawdownMetrics(equityCurve: EquityPoint[]): any {
    let maxDrawdown = 0;
    let maxDrawdownDuration = 0;
    let currentDrawdown = 0;
    let drawdownStart: Date | null = null;
    let highWaterMark = 0;
    const drawdowns: number[] = [];
    const durations: number[] = [];
    
    for (const point of equityCurve) {
      if (point.equity > highWaterMark) {
        if (drawdownStart) {
          const duration = this.getDaysBetween(drawdownStart, point.timestamp);
          durations.push(duration);
        }
        
        highWaterMark = point.equity;
        drawdownStart = null;
        currentDrawdown = 0;
      } else {
        if (!drawdownStart) {
          drawdownStart = point.timestamp;
        }
        
        currentDrawdown = (highWaterMark - point.equity) / highWaterMark * 100;
        drawdowns.push(currentDrawdown);
        
        if (currentDrawdown > maxDrawdown) {
          maxDrawdown = currentDrawdown;
        }
        
        if (drawdownStart) {
          const duration = this.getDaysBetween(drawdownStart, point.timestamp);
          if (duration > maxDrawdownDuration) {
            maxDrawdownDuration = duration;
          }
        }
      }
    }
    
    return {
      maxDrawdown,
      maxDrawdownDuration,
      averageDrawdown: drawdowns.length > 0 ? ss.mean(drawdowns) : 0,
      drawdownRecoveryTime: durations.length > 0 ? ss.mean(durations) : 0
    };
  }
  
  private calculateMaxDrawdown(equityCurve: EquityPoint[]): number {
    let maxDrawdown = 0;
    let highWaterMark = 0;
    
    for (const point of equityCurve) {
      if (point.equity > highWaterMark) {
        highWaterMark = point.equity;
      }
      
      const drawdown = (highWaterMark - point.equity) / highWaterMark * 100;
      if (drawdown > maxDrawdown) {
        maxDrawdown = drawdown;
      }
    }
    
    return maxDrawdown;
  }
  
  private calculateTradeStatistics(trades: Trade[]): any {
    if (trades.length === 0) {
      return {
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        avgWin: 0,
        avgLoss: 0,
        profitFactor: 0,
        expectancy: 0,
        payoffRatio: 0,
        tradesPerDay: 0,
        exposureTime: 0,
        turnover: 0,
        maxConsecutiveWins: 0,
        maxConsecutiveLosses: 0
      };
    }
    
    const winningTrades = trades.filter(t => t.pnl > 0);
    const losingTrades = trades.filter(t => t.pnl <= 0);
    
    const grossProfit = winningTrades.reduce((sum, t) => sum + t.pnl, 0);
    const grossLoss = Math.abs(losingTrades.reduce((sum, t) => sum + t.pnl, 0));
    
    const avgWin = winningTrades.length > 0 
      ? grossProfit / winningTrades.length 
      : 0;
    
    const avgLoss = losingTrades.length > 0 
      ? grossLoss / losingTrades.length 
      : 0;
    
    // Calculate consecutive wins/losses
    let maxConsecutiveWins = 0;
    let maxConsecutiveLosses = 0;
    let currentWins = 0;
    let currentLosses = 0;
    
    for (const trade of trades) {
      if (trade.pnl > 0) {
        currentWins++;
        currentLosses = 0;
        maxConsecutiveWins = Math.max(maxConsecutiveWins, currentWins);
      } else {
        currentLosses++;
        currentWins = 0;
        maxConsecutiveLosses = Math.max(maxConsecutiveLosses, currentLosses);
      }
    }
    
    // Calculate exposure time
    const totalDuration = trades.reduce((sum, t) => sum + t.duration, 0);
    const firstTrade = trades[0];
    const lastTrade = trades[trades.length - 1];
    const totalTime = lastTrade && firstTrade
      ? this.getDaysBetween(firstTrade.entryTime, lastTrade.exitTime) * 24 * 60
      : 1;
    
    const exposureTime = totalTime > 0 ? (totalDuration / totalTime) * 100 : 0;
    
    return {
      totalTrades: trades.length,
      winningTrades: winningTrades.length,
      losingTrades: losingTrades.length,
      winRate: (winningTrades.length / trades.length) * 100,
      avgWin,
      avgLoss,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : 0,
      expectancy: trades.reduce((sum, t) => sum + t.pnl, 0) / trades.length,
      payoffRatio: avgLoss > 0 ? avgWin / avgLoss : 0,
      tradesPerDay: totalTime > 0 ? trades.length / (totalTime / 1440) : 0,
      exposureTime,
      turnover: trades.reduce((sum, t) => sum + t.quantity * t.entryPrice, 0),
      maxConsecutiveWins,
      maxConsecutiveLosses
    };
  }
  
  private calculateVaR(returns: number[], confidence: number): number {
    if (returns.length === 0) return 0;
    
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const index = Math.floor((1 - confidence) * sortedReturns.length);
    
    return Math.abs(sortedReturns[index] || 0) * 100;
  }
  
  private calculateCVaR(returns: number[], confidence: number): number {
    if (returns.length === 0) return 0;
    
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const index = Math.floor((1 - confidence) * sortedReturns.length);
    
    const tailReturns = sortedReturns.slice(0, index + 1);
    
    return Math.abs(ss.mean(tailReturns) || 0) * 100;
  }
  
  private calculateBeta(returns: number[]): number {
    // Simplified: assume market returns are similar with some correlation
    // In production, would use actual market returns
    if (returns.length < 2) return 0;
    
    const correlation = 0.6; // Assumed correlation with market
    const returnVolatility = ss.standardDeviation(returns);
    const marketVolatility = 0.01; // Assumed 1% daily market volatility
    
    return correlation * (returnVolatility / marketVolatility);
  }
  
  private getYearsBetween(start: Date, end: Date): number {
    const days = this.getDaysBetween(start, end);
    return days / 365;
  }
  
  private getDaysBetween(start: Date, end: Date): number {
    return (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
  }
}