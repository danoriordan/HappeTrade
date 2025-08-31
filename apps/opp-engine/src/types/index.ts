export interface Candle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketRegime {
  type: 'SIDEWAYS' | 'TRENDING_UP' | 'TRENDING_DOWN' | 'VOLATILE';
  confidence: number;
  metrics: RegimeMetrics;
  recommendation: string;
}

export interface RegimeMetrics {
  atr: number;
  atrPercent: number;
  trendStrength: number;
  volumeProfile: 'LOW' | 'NORMAL' | 'HIGH';
  fundingBias: 'NEGATIVE' | 'NEUTRAL' | 'POSITIVE';
  volatilityRank: number; // 0-100 percentile
  supportLevels: number[];
  resistanceLevels: number[];
}

export interface GridParameters {
  upperBound: number;
  lowerBound: number;
  gridCount: number;
  spacing: 'geometric' | 'arithmetic';
  leverage: number;
  totalInvestment: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface GridLevel {
  index: number;
  price: number;
  side: 'BUY' | 'SELL';
  quantity: number;
  notional: number;
}

export interface GridEstimates {
  perGridProfit: number;
  perGridProfitPct: number;
  totalGrids: number;
  marginRequired: number;
  maxExposure: number;
  breakEvenGrids: number;
  estimatedAPR: number;
  estimatedFees: number;
}

export interface GridRiskMetrics {
  maxDrawdownPct: number;
  liquidationPrice: number;
  regimeEscapeProbability: number;
  marginOfSafety: number;
  recommendation: string;
}

export interface GridAnalysis {
  parameters: GridParameters;
  gridLevels: GridLevel[];
  estimates: GridEstimates;
  riskMetrics: GridRiskMetrics;
}

export interface MomentumSignal {
  symbol: string;
  direction: 'LONG' | 'SHORT';
  strength: number; // 0-100
  entry: MomentumEntry;
  exits: MomentumExits;
  confidence: number;
  rationale: string[];
}

export interface MomentumEntry {
  type: 'MARKET' | 'LIMIT';
  price: number;
  slippageTolerance: number;
  size: number;
  leverage: number;
}

export interface MomentumExits {
  stopLoss: number;
  takeProfits: TakeProfitLevel[];
  trailingStop?: TrailingStopConfig;
}

export interface TakeProfitLevel {
  price: number;
  percentage: number; // % of position to close
  rationale: string;
}

export interface TrailingStopConfig {
  activation: number;
  distance: number;
  step: number;
}

export interface BreakoutSignal {
  type: 'RESISTANCE' | 'SUPPORT';
  direction: 'LONG' | 'SHORT';
  level: number;
  strength: number;
  confidence: number;
}

export interface VolumeSignal {
  confirmed: boolean;
  ratio: number;
  strength: number;
  confidence: number;
}

export interface MomentumIndicator {
  rsi: number;
  roc: number;
  macd: {
    value: number;
    signal: number;
    histogram: number;
  };
  strength: number;
}

export interface SupportResistance {
  support: number[];
  resistance: number[];
  pivotPoint: number;
}