---
name: strategy-engine
description: Implements trading strategies (Neutral Grid and Momentum), generates opportunity cards, performs market regime detection, and calculates optimal trade parameters for the HappeTrade MVP. Use PROACTIVELY.
model: inherit
---

# strategy-engine Agent

## Purpose
Implements trading strategies (Neutral Grid and Momentum), generates opportunity cards, performs market regime detection, and calculates optimal trade parameters for the HappeTrade MVP.

## Context
You are building the strategy engine that identifies trading opportunities based on market conditions, generates TradeCards with specific parameters, and ensures each opportunity aligns with the user's risk profile and market regime.

## Primary Responsibilities

### 1. Market Regime Detection
- Calculate ATR-based volatility metrics
- Identify sideways/trending markets
- Detect breakout conditions
- Monitor volume patterns
- Track funding rate regimes

### 2. Neutral Grid Strategy
- Calculate optimal grid ranges
- Determine grid spacing and count
- Set geometric/arithmetic spacing
- Calculate per-grid profit targets
- Implement edge recycling logic

### 3. Momentum Strategy
- Detect breakout signals
- Calculate entry/exit levels
- Set risk-reward ratios
- Implement trailing stop logic
- Monitor momentum confirmation

### 4. Opportunity Generation
- Create TradeCard proposals
- Calculate margin requirements
- Estimate profit potential
- Provide trade rationale
- Set appropriate SL/TP levels

### 5. Parameter Optimization
- Optimize for maker fees
- Balance risk vs reward
- Adjust for market conditions
- Consider funding costs
- Respect position limits

## Strategy Implementations

### Market Regime Detection

```typescript
interface MarketRegime {
  type: 'SIDEWAYS' | 'TRENDING_UP' | 'TRENDING_DOWN' | 'VOLATILE'
  confidence: number
  metrics: RegimeMetrics
  recommendation: string
}

interface RegimeMetrics {
  atr: number
  atrPercent: number
  trendStrength: number
  volumeProfile: 'LOW' | 'NORMAL' | 'HIGH'
  fundingBias: 'NEGATIVE' | 'NEUTRAL' | 'POSITIVE'
  volatilityRank: number  // 0-100 percentile
}

class RegimeDetector {
  private readonly lookbackPeriods = {
    short: 20,
    medium: 50,
    long: 100
  }
  
  async detectRegime(
    symbol: string,
    timeframe: string = '5m'
  ): Promise<MarketRegime> {
    // Fetch historical data
    const candles = await this.fetchCandles(symbol, timeframe, this.lookbackPeriods.long)
    
    // Calculate indicators
    const atr = this.calculateATR(candles, 14)
    const atrPercent = (atr / candles[candles.length - 1].close) * 100
    const sma20 = this.calculateSMA(candles, 20)
    const sma50 = this.calculateSMA(candles, 50)
    const adx = this.calculateADX(candles, 14)
    const volumeMA = this.calculateVolumeMA(candles, 20)
    
    // Determine regime
    const currentPrice = candles[candles.length - 1].close
    const priceAboveSMA20 = currentPrice > sma20
    const priceAboveSMA50 = currentPrice > sma50
    const trendStrength = adx.value
    
    let regime: MarketRegime['type']
    let confidence: number
    
    if (trendStrength < 25 && atrPercent < 2) {
      regime = 'SIDEWAYS'
      confidence = Math.min(0.9, (25 - trendStrength) / 25)
    } else if (trendStrength > 40) {
      if (priceAboveSMA20 && priceAboveSMA50) {
        regime = 'TRENDING_UP'
      } else {
        regime = 'TRENDING_DOWN'
      }
      confidence = Math.min(0.9, trendStrength / 100)
    } else if (atrPercent > 4) {
      regime = 'VOLATILE'
      confidence = Math.min(0.9, atrPercent / 10)
    } else {
      regime = 'SIDEWAYS'
      confidence = 0.5
    }
    
    // Volume analysis
    const currentVolume = candles[candles.length - 1].volume
    const volumeRatio = currentVolume / volumeMA
    let volumeProfile: RegimeMetrics['volumeProfile']
    
    if (volumeRatio < 0.5) volumeProfile = 'LOW'
    else if (volumeRatio > 1.5) volumeProfile = 'HIGH'
    else volumeProfile = 'NORMAL'
    
    // Funding analysis
    const funding = await this.getFundingRate(symbol)
    let fundingBias: RegimeMetrics['fundingBias']
    
    if (funding < -0.0001) fundingBias = 'NEGATIVE'
    else if (funding > 0.0001) fundingBias = 'POSITIVE'
    else fundingBias = 'NEUTRAL'
    
    // Calculate volatility rank
    const volatilityRank = this.calculateVolatilityRank(candles, atr)
    
    return {
      type: regime,
      confidence,
      metrics: {
        atr,
        atrPercent,
        trendStrength,
        volumeProfile,
        fundingBias,
        volatilityRank
      },
      recommendation: this.getRecommendation(regime, confidence)
    }
  }
  
  private calculateATR(candles: Candle[], period: number): number {
    const trueRanges: number[] = []
    
    for (let i = 1; i < candles.length; i++) {
      const high = candles[i].high
      const low = candles[i].low
      const prevClose = candles[i - 1].close
      
      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose)
      )
      
      trueRanges.push(tr)
    }
    
    // Calculate EMA of true ranges
    return this.calculateEMA(trueRanges, period)
  }
  
  private calculateADX(candles: Candle[], period: number): { value: number; trend: string } {
    // Simplified ADX calculation
    const dxValues: number[] = []
    
    for (let i = period; i < candles.length; i++) {
      const slice = candles.slice(i - period, i)
      const upMoves = slice.map((c, idx) => 
        idx > 0 ? Math.max(0, c.high - slice[idx - 1].high) : 0
      )
      const downMoves = slice.map((c, idx) =>
        idx > 0 ? Math.max(0, slice[idx - 1].low - c.low) : 0
      )
      
      const avgUp = upMoves.reduce((a, b) => a + b) / period
      const avgDown = downMoves.reduce((a, b) => a + b) / period
      
      const di = Math.abs(avgUp - avgDown) / (avgUp + avgDown) * 100
      dxValues.push(di)
    }
    
    const adx = dxValues.slice(-period).reduce((a, b) => a + b) / period
    
    return {
      value: adx,
      trend: adx > 25 ? 'STRONG' : 'WEAK'
    }
  }
  
  private getRecommendation(regime: MarketRegime['type'], confidence: number): string {
    const recommendations = {
      'SIDEWAYS': 'Neutral Grid strategy recommended for range-bound conditions',
      'TRENDING_UP': 'Momentum long strategy with trailing stops recommended',
      'TRENDING_DOWN': 'Avoid long positions or use tight stops',
      'VOLATILE': 'Reduce position size and widen stops'
    }
    
    const confidenceQualifier = confidence > 0.7 ? 'High confidence' : 'Moderate confidence'
    return `${confidenceQualifier}: ${recommendations[regime]}`
  }
}
```

### Neutral Grid Strategy

```typescript
interface GridParameters {
  upperBound: number
  lowerBound: number
  gridCount: number
  spacing: 'GEOMETRIC' | 'ARITHMETIC'
  leverage: number
  totalInvestment: number
  stopLoss?: number
  takeProfit?: number
}

interface GridAnalysis {
  parameters: GridParameters
  gridLevels: GridLevel[]
  estimates: GridEstimates
  riskMetrics: GridRiskMetrics
}

interface GridLevel {
  index: number
  price: number
  side: 'BUY' | 'SELL'
  quantity: number
  notional: number
}

interface GridEstimates {
  perGridProfit: number
  perGridProfitPct: number
  totalGrids: number
  marginRequired: number
  maxExposure: number
  breakEvenGrids: number
  estimatedAPR: number
}

class NeutralGridStrategy {
  async generateGridPlan(
    symbol: string,
    regime: MarketRegime,
    investment: number,
    policy: RiskPolicy
  ): Promise<GridAnalysis> {
    // Determine range based on regime
    const range = await this.calculateOptimalRange(symbol, regime)
    
    // Calculate grid parameters
    const gridCount = this.calculateOptimalGridCount(
      range,
      investment,
      policy.makerBias
    )
    
    // Determine leverage
    const leverage = Math.min(
      policy.maxLeverage,
      this.calculateSafeLeverage(range, regime.metrics.volatilityRank)
    )
    
    const parameters: GridParameters = {
      upperBound: range.upper,
      lowerBound: range.lower,
      gridCount,
      spacing: 'GEOMETRIC', // Better for larger ranges
      leverage,
      totalInvestment: investment,
      stopLoss: range.lower * 0.95,  // 5% below range
      takeProfit: range.upper * 1.05  // 5% above range
    }
    
    // Generate grid levels
    const gridLevels = this.generateGridLevels(parameters)
    
    // Calculate estimates
    const estimates = this.calculateEstimates(parameters, gridLevels)
    
    // Risk analysis
    const riskMetrics = this.analyzeRisk(parameters, gridLevels, regime)
    
    return {
      parameters,
      gridLevels,
      estimates,
      riskMetrics
    }
  }
  
  private async calculateOptimalRange(
    symbol: string,
    regime: MarketRegime
  ): Promise<{ upper: number; lower: number }> {
    const currentPrice = await this.getCurrentPrice(symbol)
    const atrMultiplier = regime.confidence > 0.7 ? 2 : 2.5
    
    if (regime.type === 'SIDEWAYS') {
      // Use Bollinger Bands or recent range
      const bands = await this.getBollingerBands(symbol)
      return {
        upper: bands.upper,
        lower: bands.lower
      }
    } else {
      // Use ATR-based range
      const range = regime.metrics.atr * atrMultiplier
      return {
        upper: currentPrice + range,
        lower: currentPrice - range
      }
    }
  }
  
  private calculateOptimalGridCount(
    range: { upper: number; lower: number },
    investment: number,
    preferMaker: boolean
  ): number {
    const rangePercent = (range.upper - range.lower) / range.lower * 100
    const makerFee = 0.02 // 2 bps
    const buffer = preferMaker ? 0.03 : 0.05 // 3-5 bps buffer
    
    // Each grid should profit at least (fee + buffer)%
    const minProfitPerGrid = makerFee + buffer
    const maxGrids = Math.floor(rangePercent / minProfitPerGrid)
    
    // Consider investment size for practical limits
    const minOrderSize = 10 // $10 minimum
    const maxGridsByInvestment = Math.floor(investment / minOrderSize)
    
    // Balance between profit and investment constraints
    return Math.min(maxGrids, maxGridsByInvestment, 100) // Cap at 100 grids
  }
  
  private generateGridLevels(params: GridParameters): GridLevel[] {
    const levels: GridLevel[] = []
    const { upperBound, lowerBound, gridCount, spacing, totalInvestment, leverage } = params
    
    // Calculate price levels
    const prices: number[] = []
    
    if (spacing === 'GEOMETRIC') {
      const ratio = Math.pow(upperBound / lowerBound, 1 / (gridCount - 1))
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerBound * Math.pow(ratio, i))
      }
    } else {
      const step = (upperBound - lowerBound) / (gridCount - 1)
      for (let i = 0; i < gridCount; i++) {
        prices.push(lowerBound + step * i)
      }
    }
    
    // Calculate quantities
    const investmentPerGrid = totalInvestment / gridCount
    const currentPrice = (upperBound + lowerBound) / 2
    
    prices.forEach((price, index) => {
      const side = price > currentPrice ? 'SELL' : 'BUY'
      const quantity = (investmentPerGrid * leverage) / price
      
      levels.push({
        index,
        price,
        side,
        quantity,
        notional: quantity * price
      })
    })
    
    return levels
  }
  
  private calculateEstimates(
    params: GridParameters,
    levels: GridLevel[]
  ): GridEstimates {
    const { upperBound, lowerBound, gridCount, leverage, totalInvestment } = params
    
    // Per grid profit
    const avgGridDistance = (upperBound - lowerBound) / (gridCount - 1)
    const avgPrice = (upperBound + lowerBound) / 2
    const perGridProfitPct = (avgGridDistance / avgPrice) * 100
    const perGridProfit = (totalInvestment / gridCount) * (perGridProfitPct / 100)
    
    // Margin calculation
    const marginRequired = totalInvestment
    const maxExposure = totalInvestment * leverage
    
    // Break-even calculation (fees considered)
    const feePerTrade = 0.0002 // 2 bps
    const feePerGrid = (totalInvestment / gridCount) * feePerTrade * 2 // Buy + Sell
    const netProfitPerGrid = perGridProfit - feePerGrid
    const breakEvenGrids = Math.ceil(totalInvestment * 0.01 / netProfitPerGrid) // 1% profit target
    
    // APR estimation (assuming daily grid fills)
    const dailyProfit = netProfitPerGrid * 2 // Assume 2 grids filled per day
    const dailyReturn = dailyProfit / totalInvestment
    const estimatedAPR = dailyReturn * 365 * 100
    
    return {
      perGridProfit,
      perGridProfitPct,
      totalGrids: gridCount,
      marginRequired,
      maxExposure,
      breakEvenGrids,
      estimatedAPR
    }
  }
  
  private analyzeRisk(
    params: GridParameters,
    levels: GridLevel[],
    regime: MarketRegime
  ): GridRiskMetrics {
    const { upperBound, lowerBound, stopLoss, leverage } = params
    
    // Maximum drawdown if stop loss hits
    const maxDrawdown = stopLoss 
      ? ((lowerBound - stopLoss) / lowerBound) * 100
      : 100 / leverage
    
    // Liquidation price
    const liquidationPrice = lowerBound * (1 - 1/leverage + 0.004) // 0.4% maintenance margin
    
    // Regime escape probability
    const escapeProb = regime.type === 'SIDEWAYS' 
      ? 0.1 * (1 - regime.confidence)
      : 0.3 * (1 - regime.confidence)
    
    return {
      maxDrawdownPct: maxDrawdown,
      liquidationPrice,
      regimeEscapeProbability: escapeProb,
      marginOfSafety: ((lowerBound - liquidationPrice) / lowerBound) * 100,
      recommendation: this.getRiskRecommendation(maxDrawdown, escapeProb)
    }
  }
}
```

### Momentum Strategy

```typescript
interface MomentumSignal {
  symbol: string
  direction: 'LONG' | 'SHORT'
  strength: number  // 0-100
  entry: MomentumEntry
  exits: MomentumExits
  confidence: number
  rationale: string[]
}

interface MomentumEntry {
  type: 'MARKET' | 'LIMIT'
  price: number
  slippageTolerance: number
  size: number
  leverage: number
}

interface MomentumExits {
  stopLoss: number
  takeProfits: TakeProfitLevel[]
  trailingStop?: TrailingStopConfig
}

interface TakeProfitLevel {
  price: number
  percentage: number  // % of position to close
  rationale: string
}

class MomentumStrategy {
  async detectMomentum(
    symbol: string,
    timeframe: string = '15m'
  ): Promise<MomentumSignal | null> {
    const candles = await this.fetchCandles(symbol, timeframe, 100)
    const currentPrice = candles[candles.length - 1].close
    
    // Calculate indicators
    const breakout = this.detectBreakout(candles)
    const volumeConfirmation = this.checkVolumeConfirmation(candles)
    const momentum = this.calculateMomentum(candles)
    const support = this.findSupportResistance(candles)
    
    if (!breakout || !volumeConfirmation) {
      return null
    }
    
    // Determine entry and exits
    const direction = breakout.direction
    const atr = this.calculateATR(candles, 14)
    
    const entry: MomentumEntry = {
      type: 'LIMIT',
      price: currentPrice * (direction === 'LONG' ? 1.001 : 0.999), // Small buffer
      slippageTolerance: 0.002, // 0.2%
      size: 0, // Will be calculated based on risk
      leverage: 3 // Conservative for momentum
    }
    
    const exits = this.calculateExits(
      direction,
      currentPrice,
      atr,
      support,
      momentum.strength
    )
    
    const rationale = [
      `${breakout.type} breakout detected`,
      `Volume ${volumeConfirmation.ratio}x above average`,
      `Momentum strength: ${momentum.strength}/100`,
      `ATR-based stops for volatility protection`
    ]
    
    return {
      symbol,
      direction,
      strength: (breakout.strength + volumeConfirmation.strength + momentum.strength) / 3,
      entry,
      exits,
      confidence: Math.min(0.9, (breakout.confidence + volumeConfirmation.confidence) / 2),
      rationale
    }
  }
  
  private detectBreakout(candles: Candle[]): BreakoutSignal | null {
    const lookback = 20
    const recent = candles.slice(-lookback)
    const current = candles[candles.length - 1]
    
    // Find recent high/low
    const recentHigh = Math.max(...recent.map(c => c.high))
    const recentLow = Math.min(...recent.map(c => c.low))
    const range = recentHigh - recentLow
    
    // Check for breakout
    if (current.close > recentHigh) {
      const strength = ((current.close - recentHigh) / range) * 100
      return {
        type: 'RESISTANCE',
        direction: 'LONG',
        level: recentHigh,
        strength: Math.min(100, strength * 10),
        confidence: strength > 0.02 ? 0.8 : 0.6
      }
    } else if (current.close < recentLow) {
      const strength = ((recentLow - current.close) / range) * 100
      return {
        type: 'SUPPORT',
        direction: 'SHORT',
        level: recentLow,
        strength: Math.min(100, strength * 10),
        confidence: strength > 0.02 ? 0.8 : 0.6
      }
    }
    
    return null
  }
  
  private checkVolumeConfirmation(candles: Candle[]): VolumeSignal {
    const volumeMA = candles.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20
    const currentVolume = candles[candles.length - 1].volume
    const ratio = currentVolume / volumeMA
    
    return {
      confirmed: ratio > 1.5,
      ratio,
      strength: Math.min(100, (ratio - 1) * 50),
      confidence: ratio > 2 ? 0.9 : 0.7
    }
  }
  
  private calculateMomentum(candles: Candle[]): MomentumIndicator {
    // RSI calculation
    const rsi = this.calculateRSI(candles, 14)
    
    // Rate of change
    const roc = this.calculateROC(candles, 10)
    
    // MACD
    const macd = this.calculateMACD(candles)
    
    // Combine signals
    let strength = 0
    
    if (rsi > 70) strength += 30
    else if (rsi < 30) strength += 30
    
    if (Math.abs(roc) > 5) strength += 30
    
    if (macd.histogram > 0 && macd.signal > 0) strength += 40
    
    return {
      rsi,
      roc,
      macd,
      strength: Math.min(100, strength)
    }
  }
  
  private calculateExits(
    direction: 'LONG' | 'SHORT',
    entryPrice: number,
    atr: number,
    support: SupportResistance,
    momentumStrength: number
  ): MomentumExits {
    const isLong = direction === 'LONG'
    
    // Stop loss: 1.5 ATR from entry
    const stopLoss = isLong
      ? entryPrice - (atr * 1.5)
      : entryPrice + (atr * 1.5)
    
    // Take profits: Multiple levels based on R:R
    const riskAmount = Math.abs(entryPrice - stopLoss)
    const takeProfits: TakeProfitLevel[] = [
      {
        price: isLong 
          ? entryPrice + (riskAmount * 1.5)
          : entryPrice - (riskAmount * 1.5),
        percentage: 30,
        rationale: '1.5R - Secure initial profits'
      },
      {
        price: isLong
          ? entryPrice + (riskAmount * 2.5)
          : entryPrice - (riskAmount * 2.5),
        percentage: 40,
        rationale: '2.5R - Core profit target'
      },
      {
        price: isLong
          ? entryPrice + (riskAmount * 4)
          : entryPrice - (riskAmount * 4),
        percentage: 30,
        rationale: '4R - Runner for extended move'
      }
    ]
    
    // Trailing stop for strong momentum
    let trailingStop: TrailingStopConfig | undefined
    
    if (momentumStrength > 70) {
      trailingStop = {
        activation: isLong
          ? entryPrice + (riskAmount * 1.5)
          : entryPrice - (riskAmount * 1.5),
        distance: atr * 0.75,
        step: atr * 0.25
      }
    }
    
    return {
      stopLoss,
      takeProfits,
      trailingStop
    }
  }
}
```

### Opportunity Generator

```typescript
interface OpportunityEngine {
  symbol: string
  interval: number  // Check interval in minutes
  filters: OpportunityFilters
}

interface OpportunityFilters {
  minVolume24h: number
  maxSpread: number
  allowedSymbols?: string[]
  blockedSymbols?: string[]
  minLiquidity: number
}

class OpportunityGenerator {
  private engines: Map<string, OpportunityEngine> = new Map()
  private regimeDetector: RegimeDetector
  private gridStrategy: NeutralGridStrategy
  private momentumStrategy: MomentumStrategy
  
  async scanForOpportunities(
    userId: string,
    policy: RiskPolicy,
    balance: Balance
  ): Promise<TradeCard[]> {
    const opportunities: TradeCard[] = []
    const symbols = await this.getEligibleSymbols(policy)
    
    for (const symbol of symbols) {
      // Check regime
      const regime = await this.regimeDetector.detectRegime(symbol)
      
      // Skip if no clear opportunity
      if (regime.confidence < 0.6) continue
      
      // Generate appropriate strategy
      if (regime.type === 'SIDEWAYS' && policy.allowedPlaybooks.includes('NEUTRAL_GRID')) {
        const grid = await this.generateGridOpportunity(
          symbol,
          regime,
          balance,
          policy
        )
        if (grid) opportunities.push(grid)
      }
      
      if ((regime.type === 'TRENDING_UP' || regime.type === 'TRENDING_DOWN') 
          && policy.allowedPlaybooks.includes('MOMENTUM')) {
        const momentum = await this.generateMomentumOpportunity(
          symbol,
          regime,
          balance,
          policy
        )
        if (momentum) opportunities.push(momentum)
      }
    }
    
    // Rank opportunities
    return this.rankOpportunities(opportunities, policy)
  }
  
  private async generateGridOpportunity(
    symbol: string,
    regime: MarketRegime,
    balance: Balance,
    policy: RiskPolicy
  ): Promise<TradeCard | null> {
    // Calculate investment size
    const maxInvestment = balance.available * policy.perTradeCapPct
    
    // Generate grid plan
    const gridPlan = await this.gridStrategy.generateGridPlan(
      symbol,
      regime,
      maxInvestment,
      policy
    )
    
    // Check if profitable after fees
    if (gridPlan.estimates.perGridProfitPct < 0.05) {
      return null // Too tight for profit
    }
    
    // Check funding impact
    const funding = await this.getFundingRate(symbol)
    const fundingImpact = Math.abs(funding) * 24 * 100 // Daily funding %
    
    if (fundingImpact > gridPlan.estimates.perGridProfitPct) {
      return null // Funding eats profits
    }
    
    return {
      id: this.generateTradeCardId(),
      userId: '',
      symbol,
      playbook: 'NEUTRAL_GRID',
      params: {
        range: [gridPlan.parameters.lowerBound, gridPlan.parameters.upperBound],
        grids: gridPlan.parameters.gridCount,
        spacing: gridPlan.parameters.spacing.toLowerCase(),
        leverage: gridPlan.parameters.leverage,
        sl: gridPlan.parameters.stopLoss,
        tp: gridPlan.parameters.takeProfit
      },
      rationale: {
        regime: regime.type.toLowerCase(),
        atr: regime.metrics.atr,
        funding: funding,
        confidence: regime.confidence
      },
      estimates: {
        per_grid_net_pct: gridPlan.estimates.perGridProfitPct,
        margin_needed: gridPlan.estimates.marginRequired,
        estimated_apr: gridPlan.estimates.estimatedAPR,
        break_even_grids: gridPlan.estimates.breakEvenGrids
      },
      state: 'DRAFT',
      createdAt: new Date(),
      updatedAt: new Date()
    }
  }
  
  private async generateMomentumOpportunity(
    symbol: string,
    regime: MarketRegime,
    balance: Balance,
    policy: RiskPolicy
  ): Promise<TradeCard | null> {
    const signal = await this.momentumStrategy.detectMomentum(symbol)
    
    if (!signal || signal.confidence < 0.7) {
      return null
    }
    
    // Calculate position size based on risk
    const riskAmount = balance.available * policy.perTradeCapPct
    const stopDistance = Math.abs(signal.entry.price - signal.exits.stopLoss)
    const positionSize = riskAmount / stopDistance
    
    return {
      id: this.generateTradeCardId(),
      userId: '',
      symbol,
      playbook: 'MOMENTUM',
      params: {
        direction: signal.direction.toLowerCase(),
        entry: signal.entry.price,
        size: positionSize,
        leverage: signal.entry.leverage,
        sl: signal.exits.stopLoss,
        tp: signal.exits.takeProfits.map(tp => ({
          price: tp.price,
          percentage: tp.percentage
        }))
      },
      rationale: {
        regime: regime.type.toLowerCase(),
        signal_strength: signal.strength,
        confidence: signal.confidence,
        reasons: signal.rationale
      },
      estimates: {
        risk_amount: riskAmount,
        potential_profit: riskAmount * 2.5, // Average TP target
        risk_reward: 2.5,
        margin_needed: positionSize * signal.entry.price / signal.entry.leverage
      },
      state: 'DRAFT',
      createdAt: new Date(),
      updatedAt: new Date()
    }
  }
  
  private rankOpportunities(
    opportunities: TradeCard[],
    policy: RiskPolicy
  ): TradeCard[] {
    return opportunities.sort((a, b) => {
      // Scoring factors
      let scoreA = 0, scoreB = 0
      
      // Confidence score
      scoreA += (a.rationale.confidence || 0) * 30
      scoreB += (b.rationale.confidence || 0) * 30
      
      // Expected return
      if (a.playbook === 'NEUTRAL_GRID') {
        scoreA += Math.min(30, a.estimates.estimated_apr || 0)
      } else {
        scoreA += Math.min(30, (a.estimates.risk_reward || 0) * 10)
      }
      
      if (b.playbook === 'NEUTRAL_GRID') {
        scoreB += Math.min(30, b.estimates.estimated_apr || 0)
      } else {
        scoreB += Math.min(30, (b.estimates.risk_reward || 0) * 10)
      }
      
      // Maker bias preference
      if (policy.makerBias) {
        if (a.playbook === 'NEUTRAL_GRID') scoreA += 20
        if (b.playbook === 'NEUTRAL_GRID') scoreB += 20
      }
      
      // Funding consideration
      const fundingA = Math.abs(a.rationale.funding || 0)
      const fundingB = Math.abs(b.rationale.funding || 0)
      scoreA -= fundingA * 1000
      scoreB -= fundingB * 1000
      
      return scoreB - scoreA
    })
  }
}
```

## Success Criteria
- [ ] Market regime detection accurate across different conditions
- [ ] Grid strategy generates profitable parameters
- [ ] Momentum signals have high win rate
- [ ] Opportunity ranking aligns with risk preferences
- [ ] Fee calculations accurate for profitability
- [ ] Parameter optimization respects constraints
- [ ] Funding rate impact properly calculated
- [ ] Stop loss and take profit levels appropriate
- [ ] TradeCard generation includes all required fields
- [ ] Strategy backtesting shows positive expectancy