"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FeeCalculator = void 0;
const shared_utils_1 = require("@happetrade/shared-utils");
class FeeCalculator {
    feeStructure;
    constructor(feeStructure) {
        this.feeStructure = feeStructure;
    }
    /**
     * Calculate fees for a single trade
     */
    calculateTradeFees(notionalValue, isMaker) {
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
    calculateGridFees(lowerPrice, upperPrice, gridCount, investmentPerGrid, leverage = 1) {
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
            feePerGrid: (0, shared_utils_1.roundToDecimals)(feePerGrid, 4),
            totalFees: (0, shared_utils_1.roundToDecimals)(totalFees, 2),
            breakEvenPriceMove: (0, shared_utils_1.roundToDecimals)(breakEvenPriceMove * 100, 4),
            netProfitPerGrid: (0, shared_utils_1.roundToDecimals)(netProfitPerGrid, 4),
            isProfitable: netProfitPerGrid > 0
        };
    }
    /**
     * Calculate funding fees
     */
    calculateFundingFee(notionalValue, fundingRate, hoursHeld = 8) {
        // Funding typically paid every 8 hours
        const fundingPeriods = hoursHeld / 8;
        const fundingFee = notionalValue * fundingRate * fundingPeriods;
        return (0, shared_utils_1.roundToDecimals)(fundingFee, 4);
    }
    /**
     * Calculate slippage cost
     */
    calculateSlippage(expectedPrice, executedPrice, quantity) {
        const slippageCost = quantity * Math.abs(executedPrice - expectedPrice);
        return (0, shared_utils_1.roundToDecimals)(slippageCost, 2);
    }
    /**
     * Estimate total trading costs
     */
    estimateTotalCosts(notionalValue, isMaker, fundingRate = 0, hoursHeld = 0, expectedSlippageBps = 0) {
        const tradingFee = this.calculateTradeFees(notionalValue, isMaker).totalFee;
        const fundingFee = this.calculateFundingFee(notionalValue, fundingRate, hoursHeld);
        const slippageCost = notionalValue * (expectedSlippageBps / 10000);
        const totalCost = tradingFee + fundingFee + slippageCost;
        const totalCostPct = (totalCost / notionalValue) * 100;
        return {
            tradingFee: (0, shared_utils_1.roundToDecimals)(tradingFee, 4),
            fundingFee: (0, shared_utils_1.roundToDecimals)(fundingFee, 4),
            slippageCost: (0, shared_utils_1.roundToDecimals)(slippageCost, 4),
            totalCost: (0, shared_utils_1.roundToDecimals)(totalCost, 2),
            totalCostPct: (0, shared_utils_1.roundToDecimals)(totalCostPct, 4)
        };
    }
    /**
     * Calculate optimal grid spacing to ensure profitability
     */
    calculateOptimalGridSpacing(midPrice, leverage = 1) {
        // Minimum spacing to cover fees (round trip)
        const totalFeeRate = this.feeStructure.makerFee * 2;
        const minSpacingPct = totalFeeRate / leverage;
        // Recommended spacing (2-3x minimum for safety)
        const recommendedSpacingPct = minSpacingPct * 2.5;
        return {
            minSpacingPct: (0, shared_utils_1.roundToDecimals)(minSpacingPct * 100, 4),
            minSpacingPrice: (0, shared_utils_1.roundToDecimals)(midPrice * minSpacingPct, 4),
            recommendedSpacingPct: (0, shared_utils_1.roundToDecimals)(recommendedSpacingPct * 100, 4),
            recommendedSpacingPrice: (0, shared_utils_1.roundToDecimals)(midPrice * recommendedSpacingPct, 4)
        };
    }
    /**
     * Update fee structure
     */
    updateFeeStructure(newFees) {
        Object.assign(this.feeStructure, newFees);
    }
    /**
     * Get current fee structure
     */
    getFeeStructure() {
        return { ...this.feeStructure };
    }
}
exports.FeeCalculator = FeeCalculator;
//# sourceMappingURL=fee-calculator.js.map