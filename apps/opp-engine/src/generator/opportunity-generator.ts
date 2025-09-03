import { PrismaClient, TradeCardState, Playbook } from '@prisma/client';
import { BlofinClient } from '@happetrade/adapters-blofin';
import { logger } from '@happetrade/shared-utils';
import { CreateTradeCard, Policy } from '@happetrade/shared-schemas';
import { RegimeDetector } from '../analyzers/regime-detector';
import { NeutralGridStrategy } from '../strategies/neutral-grid';
import { MomentumStrategy } from '../strategies/momentum';
import { MarketRegime } from '../types';
import { config } from '../config';

interface Balance {
  available: number;
  total: number;
  inOrders: number;
}

export class OpportunityGenerator {
  private readonly prisma: PrismaClient;
  private readonly regimeDetector: RegimeDetector;
  private readonly gridStrategy: NeutralGridStrategy;
  private readonly momentumStrategy: MomentumStrategy;

  constructor(
    private readonly blofinClient: BlofinClient,
    prisma?: PrismaClient
  ) {
    this.prisma = prisma || new PrismaClient();
    this.regimeDetector = new RegimeDetector(blofinClient);
    this.gridStrategy = new NeutralGridStrategy(blofinClient);
    this.momentumStrategy = new MomentumStrategy(blofinClient);
  }

  async scanForOpportunities(
    userId: string,
    policy: Policy,
    balance: Balance
  ): Promise<CreateTradeCard[]> {
    const opportunities: CreateTradeCard[] = [];

    try {
      // Get eligible symbols
      const symbols = await this.getEligibleSymbols(policy);
      logger.info({ userId, symbols: symbols.length }, 'Scanning symbols for opportunities');

      // Process symbols in batches
      const batchSize = config.engine.maxConcurrentScans;
      for (let i = 0; i < symbols.length; i += batchSize) {
        const batch = symbols.slice(i, i + batchSize);
        const batchOpportunities = await Promise.all(
          batch.map(symbol => this.analyzeSymbol(symbol, userId, policy, balance))
        );

        opportunities.push(...batchOpportunities.filter((opp): opp is CreateTradeCard => opp !== null));
      }

      // Rank opportunities
      const rankedOpportunities = this.rankOpportunities(opportunities, policy);

      // Apply limits (max 5 opportunities per scan)
      const limitedOpportunities = rankedOpportunities.slice(0, 5);

      logger.info(
        { userId, total: opportunities.length, selected: limitedOpportunities.length },
        'Opportunity scan completed'
      );

      return limitedOpportunities;
    } catch (error) {
      logger.error({ error, userId }, 'Failed to scan for opportunities');
      throw error;
    }
  }

  private async analyzeSymbol(
    symbol: string,
    userId: string,
    policy: Policy,
    balance: Balance
  ): Promise<CreateTradeCard | null> {
    try {
      // Check if symbol passes filters
      if (!(await this.passesFilters(symbol))) {
        return null;
      }

      // Check regime
      const regime = await this.regimeDetector.detectRegime(symbol);

      // Skip if no clear opportunity
      if (regime.confidence < 0.6) {
        logger.debug({ symbol, confidence: regime.confidence }, 'Low confidence regime');
        return null;
      }

      // Check for existing active trade cards
      const existingCards = await this.prisma.tradeCard.count({
        where: {
          userId,
          symbol,
          state: {
            in: [TradeCardState.AWAITING_APPROVAL, TradeCardState.APPROVED, TradeCardState.EXECUTING],
          },
        },
      });

      if (existingCards > 0) {
        logger.debug({ symbol, userId }, 'Active trade card already exists');
        return null;
      }

      // Generate appropriate strategy
      if (regime.type === 'SIDEWAYS' && policy.allowedPlaybooks.includes(Playbook.NEUTRAL_GRID)) {
        const grid = await this.generateGridOpportunity(symbol, regime, balance, policy, userId);
        if (grid) return grid;
      }

      if (
        (regime.type === 'TRENDING_UP' || regime.type === 'TRENDING_DOWN') &&
        policy.allowedPlaybooks.includes(Playbook.MOMENTUM)
      ) {
        const momentum = await this.generateMomentumOpportunity(symbol, regime, balance, policy, userId);
        if (momentum) return momentum;
      }

      return null;
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to analyze symbol');
      return null;
    }
  }

  private async passesFilters(symbol: string): Promise<boolean> {
    try {
      // Check if symbol is in allowed list
      if (!config.engine.symbols.includes(symbol)) {
        return false;
      }

      // Get ticker info
      const marketData = await this.blofinClient.getMarketData(symbol);
      const ticker = marketData.ticker;
      const volume24h = ticker.volume24h;
      const spread = Math.abs(ticker.askPrice - ticker.bidPrice);
      const midPrice = (ticker.askPrice + ticker.bidPrice) / 2;
      const spreadBps = (spread / midPrice) * 10000;

      // Check volume
      if (volume24h < config.strategy.minVolume24h) {
        logger.debug({ symbol, volume24h }, 'Volume too low');
        return false;
      }

      // Check spread
      if (spreadBps > config.strategy.maxSpreadBps) {
        logger.debug({ symbol, spreadBps }, 'Spread too wide');
        return false;
      }

      return true;
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to check filters');
      return false;
    }
  }

  private async getEligibleSymbols(_policy: Policy): Promise<string[]> {
    // Start with configured symbols
    let symbols = [...config.engine.symbols];

    // Filter based on policy if needed
    // In production, this could query exchange for all active symbols
    // and filter based on volume, liquidity, etc.

    return symbols;
  }

  private async generateGridOpportunity(
    symbol: string,
    regime: MarketRegime,
    balance: Balance,
    policy: Policy,
    userId: string
  ): Promise<CreateTradeCard | null> {
    // Get current market price
    const marketData = await this.blofinClient.getMarketData(symbol);
    const currentPrice = marketData.ticker.lastPrice;
    
    // Calculate investment size
    const maxInvestment = balance.available * policy.perTradeCapPct;

    // Generate grid plan
    const gridPlan = await this.gridStrategy.generateGridPlan(symbol, regime, maxInvestment, policy);

    if (!gridPlan) {
      return null;
    }

    // Check if profitable after fees
    if (gridPlan.estimates.perGridProfitPct < config.strategy.gridMinProfitBps / 100) {
      logger.debug({ symbol, profit: gridPlan.estimates.perGridProfitPct }, 'Grid not profitable enough');
      return null;
    }

    // Get funding rate
    const funding = await this.getFundingRate(symbol);
    const fundingImpact = Math.abs(funding) * 24 * 100; // Daily funding %

    // Check if funding eats profits
    if (fundingImpact > gridPlan.estimates.perGridProfitPct) {
      logger.debug({ symbol, fundingImpact }, 'Funding rate too high');
      return null;
    }

    // Calculate expiry (30 minutes from now)
    const expiresAt = new Date(Date.now() + config.engine.opportunityExpiryMinutes * 60 * 1000);

    return {
      userId,
      symbol,
      playbook: Playbook.NEUTRAL_GRID,
      params: {
        range: [gridPlan.parameters.lowerBound, gridPlan.parameters.upperBound],
        grids: gridPlan.parameters.gridCount,
        spacing: gridPlan.parameters.spacing,
        leverage: gridPlan.parameters.leverage,
        sl: gridPlan.parameters.stopLoss,
        tp: gridPlan.parameters.takeProfit,
      },
      rationale: {
        regime: regime.type.toLowerCase() as 'trending' | 'sideways' | 'volatile',
        atr: regime.metrics.atr,
        funding,
        volume24h: marketData.ticker.volume24h,
        signals: [
          `Market regime: ${regime.type}`,
          `Confidence: ${(regime.confidence * 100).toFixed(0)}%`,
          regime.recommendation,
          `Current price: ${currentPrice}`,
        ],
      },
      estimates: {
        perGridNetPct: gridPlan.estimates.perGridProfitPct,
        marginNeeded: gridPlan.estimates.marginRequired,
        expectedPnl: gridPlan.estimates.perGridProfit * gridPlan.estimates.breakEvenGrids,
        maxDrawdown: gridPlan.riskMetrics.maxDrawdownPct,
        estimatedFees: gridPlan.estimates.estimatedFees,
      },
      expiresAt,
    };
  }

  private async generateMomentumOpportunity(
    symbol: string,
    regime: MarketRegime,
    balance: Balance,
    policy: Policy,
    userId: string
  ): Promise<CreateTradeCard | null> {
    // Get current market price
    const marketData = await this.blofinClient.getMarketData(symbol);
    const currentPrice = marketData.ticker.lastPrice;
    
    const signal = await this.momentumStrategy.detectMomentum(symbol, regime);

    if (!signal || signal.confidence < 0.7) {
      return null;
    }

    // Calculate position size based on risk
    const riskAmount = balance.available * policy.perTradeCapPct;
    const stopDistance = Math.abs(signal.entry.price - signal.exits.stopLoss);
    const positionSize = riskAmount / stopDistance;

    // Update entry size
    signal.entry.size = positionSize;

    // Calculate margin needed
    const marginNeeded = (positionSize * signal.entry.price) / signal.entry.leverage;

    // Calculate expected PnL (average of take profits)
    const avgTpDistance = signal.exits.takeProfits.reduce(
      (sum, tp) => sum + Math.abs(tp.price - signal.entry.price) * (tp.percentage / 100),
      0
    );
    const expectedPnl = positionSize * avgTpDistance;

    // Calculate max drawdown
    const maxDrawdown = (stopDistance / signal.entry.price) * 100;

    // Calculate expiry (30 minutes from now)
    const expiresAt = new Date(Date.now() + config.engine.opportunityExpiryMinutes * 60 * 1000);

    return {
      userId,
      symbol,
      playbook: Playbook.MOMENTUM,
      params: {
        entryPrice: signal.entry.price,
        direction: signal.direction,
        leverage: signal.entry.leverage,
        sl: signal.exits.stopLoss,
        tp: signal.exits.takeProfits.map(tp => ({
          price: tp.price,
          percentage: tp.percentage,
        })),
      },
      rationale: {
        regime: regime.type.toLowerCase() as 'trending' | 'sideways' | 'volatile',
        atr: regime.metrics.atr,
        funding: await this.getFundingRate(symbol),
        volume24h: marketData.ticker.volume24h,
        signals: [...signal.rationale, `Current price: ${currentPrice}`],
      },
      estimates: {
        perGridNetPct: undefined,
        marginNeeded,
        expectedPnl,
        maxDrawdown,
        estimatedFees: positionSize * signal.entry.price * 0.0004, // Rough estimate
      },
      expiresAt,
    };
  }

  private async getFundingRate(symbol: string): Promise<number> {
    try {
      const fundingRate = await this.blofinClient.getFundingRate(symbol);
      return fundingRate;
    } catch (error) {
      logger.error({ error, symbol }, 'Failed to fetch funding rate');
      return 0; // Default to 0 if unable to fetch
    }
  }

  private rankOpportunities(opportunities: CreateTradeCard[], policy: Policy): CreateTradeCard[] {
    return opportunities.sort((a, b) => {
      // Scoring factors
      let scoreA = 0,
        scoreB = 0;

      // Confidence score (from rationale)
      const confidenceA = this.extractConfidence(a.rationale);
      const confidenceB = this.extractConfidence(b.rationale);
      scoreA += confidenceA * 30;
      scoreB += confidenceB * 30;

      // Expected return
      if (a.playbook === Playbook.NEUTRAL_GRID) {
        // Use APR estimate (assuming 50% APR = score of 30)
        const aprEstimate = (a.estimates.perGridNetPct || 0) * 365 * 2; // Rough APR
        scoreA += Math.min(30, aprEstimate * 0.6);
      } else {
        // Use risk-reward ratio
        const rrRatio = a.estimates.expectedPnl ? a.estimates.expectedPnl / (a.estimates.marginNeeded || 1) : 0;
        scoreA += Math.min(30, rrRatio * 10);
      }

      if (b.playbook === Playbook.NEUTRAL_GRID) {
        const aprEstimate = (b.estimates.perGridNetPct || 0) * 365 * 2;
        scoreB += Math.min(30, aprEstimate * 0.6);
      } else {
        const rrRatio = b.estimates.expectedPnl ? b.estimates.expectedPnl / (b.estimates.marginNeeded || 1) : 0;
        scoreB += Math.min(30, rrRatio * 10);
      }

      // Maker bias preference
      if (policy.makerBias) {
        if (a.playbook === Playbook.NEUTRAL_GRID) scoreA += 20;
        if (b.playbook === Playbook.NEUTRAL_GRID) scoreB += 20;
      }

      // Funding consideration
      const fundingA = Math.abs(a.rationale.funding || 0);
      const fundingB = Math.abs(b.rationale.funding || 0);
      scoreA -= fundingA * 1000;
      scoreB -= fundingB * 1000;

      // Lower drawdown is better
      scoreA -= (a.estimates.maxDrawdown || 0) * 0.5;
      scoreB -= (b.estimates.maxDrawdown || 0) * 0.5;

      return scoreB - scoreA;
    });
  }

  private extractConfidence(rationale: any): number {
    // Extract confidence from rationale signals if present
    if (rationale.signals && Array.isArray(rationale.signals)) {
      const confidenceSignal = rationale.signals.find((s: string) => s.includes('Confidence:'));
      if (confidenceSignal) {
        const match = confidenceSignal.match(/(\d+)%/);
        if (match) {
          return parseFloat(match[1]) / 100;
        }
      }
    }
    return 0.5; // Default confidence
  }

  async cleanup(): Promise<void> {
    await this.prisma.$disconnect();
  }
}