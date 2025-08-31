import { roundToDecimals } from '@happetrade/shared-utils';

export interface FeeStructure {
  makerFee: number;
  takerFee: number;
  settlementFee?: number;
}

export interface TradeFees {
  makerFee: number;
  takerFee: number;
  totalFee: number;
  netAmount: number;
}

export interface GridFeeAnalysis {
  feePerGrid: number;
  totalFees: number;
  breakEvenPriceMove: number;
  netProfitPerGrid: number;
  isProfitable: boolean;
}

export class FeeCalculator {
  constructor(private readonly feeStructure: FeeStructure) {}

  /**
   * Calculate fees for a single trade
   */
  calculateTradeFees(
    notionalValue: number,
    isMaker: boolean
  ): TradeFees {
    const feeRate = isMaker ? this.feeStructure.makerFee : this.feeStructure.takerFee;
    const fee = notionalValue * feeRate;
    
    return {
      makerFee: isMaker ? fee : 0,
      takerFee: isMaker ? 0 : fee,
      totalFee: fee,
      netAmount: notionalValue - fee
    };
  }

  /**
   * Calculate fees for a grid strategy
   */
  calculateGridFees(
    lowerPrice: number,
    upperPrice: number,
    gridCount: number,
    investmentPerGrid: number,
    leverage: number = 1
  ): GridFeeAnalysis {
    const midPrice = (upperPrice + lowerPrice) / 2;
    const priceRange = upperPrice - lowerPrice;
    const gridSpacing = priceRange / (gridCount - 1);
    const gridSpacingPct = gridSpacing / midPrice;
    
    // Calculate notional per grid
    const notionalPerGrid = investmentPerGrid * leverage;
    
    // Fees for both buy and sell (round trip)
    const buyFee = notionalPerGrid * this.feeStructure.makerFee;
    const sellFee = notionalPerGrid * this.feeStructure.makerFee;
    const feePerGrid = buyFee + sellFee;
    
    // Total fees for all grids
    const totalFees = feePerGrid * gridCount;
    
    // Break-even price move (percentage)
    const breakEvenPriceMove = (buyFee + sellFee) / notionalPerGrid;
    
    // Net profit per grid (assuming price moves one grid spacing)
    const grossProfitPerGrid = notionalPerGrid * gridSpacingPct;
    const netProfitPerGrid = grossProfitPerGrid - feePerGrid;
    
    return {
      feePerGrid: roundToDecimals(feePerGrid, 4),
      totalFees: roundToDecimals(totalFees, 2),
      breakEvenPriceMove: roundToDecimals(breakEvenPriceMove * 100, 4),
      netProfitPerGrid: roundToDecimals(netProfitPerGrid, 4),
      isProfitable: netProfitPerGrid > 0
    };
  }

  /**
   * Calculate funding fees
   */
  calculateFundingFee(
    notionalValue: number,
    fundingRate: number,
    hoursHeld: number = 8
  ): number {
    // Funding typically paid every 8 hours
    const fundingPeriods = hoursHeld / 8;
    const fundingFee = notionalValue * fundingRate * fundingPeriods;
    return roundToDecimals(fundingFee, 4);
  }

  /**
   * Calculate slippage cost
   */
  calculateSlippage(
    expectedPrice: number,
    executedPrice: number,
    quantity: number
  ): number {
    const slippageCost = quantity * Math.abs(executedPrice - expectedPrice);
    
    return roundToDecimals(slippageCost, 2);
  }

  /**
   * Estimate total trading costs
   */
  estimateTotalCosts(
    notionalValue: number,
    isMaker: boolean,
    fundingRate: number = 0,
    hoursHeld: number = 0,
    expectedSlippageBps: number = 0
  ): {
    tradingFee: number;
    fundingFee: number;
    slippageCost: number;
    totalCost: number;
    totalCostPct: number;
  } {
    const tradingFee = this.calculateTradeFees(notionalValue, isMaker).totalFee;
    const fundingFee = this.calculateFundingFee(notionalValue, fundingRate, hoursHeld);
    const slippageCost = notionalValue * (expectedSlippageBps / 10000);
    const totalCost = tradingFee + fundingFee + slippageCost;
    const totalCostPct = (totalCost / notionalValue) * 100;
    
    return {
      tradingFee: roundToDecimals(tradingFee, 4),
      fundingFee: roundToDecimals(fundingFee, 4),
      slippageCost: roundToDecimals(slippageCost, 4),
      totalCost: roundToDecimals(totalCost, 2),
      totalCostPct: roundToDecimals(totalCostPct, 4)
    };
  }

  /**
   * Calculate optimal grid spacing to ensure profitability
   */
  calculateOptimalGridSpacing(
    midPrice: number,
    leverage: number = 1
  ): {
    minSpacingPct: number;
    minSpacingPrice: number;
    recommendedSpacingPct: number;
    recommendedSpacingPrice: number;
  } {
    // Minimum spacing to cover fees (round trip)
    const totalFeeRate = this.feeStructure.makerFee * 2;
    const minSpacingPct = totalFeeRate / leverage;
    
    // Recommended spacing (2-3x minimum for safety)
    const recommendedSpacingPct = minSpacingPct * 2.5;
    
    return {
      minSpacingPct: roundToDecimals(minSpacingPct * 100, 4),
      minSpacingPrice: roundToDecimals(midPrice * minSpacingPct, 4),
      recommendedSpacingPct: roundToDecimals(recommendedSpacingPct * 100, 4),
      recommendedSpacingPrice: roundToDecimals(midPrice * recommendedSpacingPct, 4)
    };
  }

  /**
   * Update fee structure
   */
  updateFeeStructure(newFees: Partial<FeeStructure>): void {
    Object.assign(this.feeStructure, newFees);
  }

  /**
   * Get current fee structure
   */
  getFeeStructure(): FeeStructure {
    return { ...this.feeStructure };
  }
}