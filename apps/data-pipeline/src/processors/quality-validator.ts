import { MarketData, ValidationRule, ValidationResult } from '../types';
import { Decimal } from 'decimal.js';
import pino from 'pino';

export class QualityValidator {
  private logger = pino({ name: 'QualityValidator' });
  private rules: ValidationRule[] = [];
  private historicalData: Map<string, MarketData[]> = new Map();
  private maxHistorySize = 100;

  constructor() {
    this.initializeRules();
  }

  private initializeRules(): void {
    // Critical rules - data is invalid if these fail
    this.rules.push({
      name: 'price_range_valid',
      check: (data) => data.high.gte(data.low),
      severity: 'critical'
    });

    this.rules.push({
      name: 'volume_positive',
      check: (data) => data.volume.gte(0),
      severity: 'critical'
    });

    this.rules.push({
      name: 'timestamp_valid',
      check: (data) => data.timestamp > 0 && data.timestamp <= Date.now(),
      severity: 'critical'
    });

    this.rules.push({
      name: 'prices_positive',
      check: (data) => 
        data.open.gt(0) && 
        data.high.gt(0) && 
        data.low.gt(0) && 
        data.close.gt(0),
      severity: 'critical'
    });

    // Warning rules - data is questionable but usable
    this.rules.push({
      name: 'spread_reasonable',
      check: (data) => {
        if (!data.bid || !data.ask) return true;
        const spreadPct = data.spread!.div(data.ask).toNumber();
        return spreadPct < 0.01; // Less than 1%
      },
      severity: 'warning'
    });

    this.rules.push({
      name: 'timestamp_fresh',
      check: (data) => Date.now() - data.timestamp < 5000, // Less than 5 seconds old
      severity: 'warning'
    });

    this.rules.push({
      name: 'high_low_consistency',
      check: (data) => 
        data.high.gte(data.open) && 
        data.high.gte(data.close) &&
        data.low.lte(data.open) && 
        data.low.lte(data.close),
      severity: 'warning'
    });

    // Info rules - for monitoring
    this.rules.push({
      name: 'volume_spike',
      check: (data) => {
        const history = this.historicalData.get(data.symbol);
        if (!history || history.length < 10) return true;
        
        const avgVolume = history
          .slice(-10)
          .reduce((sum, d) => sum.plus(d.volume), new Decimal(0))
          .div(10);
        
        return data.volume.lte(avgVolume.mul(5)); // Not more than 5x average
      },
      severity: 'info'
    });

    this.rules.push({
      name: 'price_movement',
      check: (data) => {
        const history = this.historicalData.get(data.symbol);
        if (!history || history.length === 0) return true;
        
        const lastPrice = history[history.length - 1].close;
        const changePercent = data.close.minus(lastPrice).div(lastPrice).abs().toNumber();
        
        return changePercent < 0.1; // Less than 10% change
      },
      severity: 'info'
    });
  }

  validate(data: MarketData): ValidationResult {
    const failures = this.rules
      .filter(rule => !this.runRule(rule, data))
      .map(rule => ({
        rule: rule.name,
        severity: rule.severity
      }));

    // Update historical data for context-aware validation
    this.updateHistory(data);

    const result: ValidationResult = {
      valid: failures.filter(f => f.severity === 'critical').length === 0,
      warnings: failures.filter(f => f.severity === 'warning'),
      errors: failures.filter(f => f.severity === 'critical')
    };

    if (!result.valid) {
      this.logger.warn({ 
        symbol: data.symbol, 
        errors: result.errors 
      }, 'Data validation failed');
    }

    return result;
  }

  private runRule(rule: ValidationRule, data: MarketData): boolean {
    try {
      return rule.check(data);
    } catch (error) {
      this.logger.error({ 
        error, 
        rule: rule.name 
      }, 'Error running validation rule');
      return rule.severity !== 'critical'; // Fail open for non-critical rules
    }
  }

  private updateHistory(data: MarketData): void {
    if (!this.historicalData.has(data.symbol)) {
      this.historicalData.set(data.symbol, []);
    }

    const history = this.historicalData.get(data.symbol)!;
    history.push(data);

    // Keep only recent history
    if (history.length > this.maxHistorySize) {
      history.shift();
    }
  }

  detectOutliers(data: MarketData): boolean {
    const history = this.historicalData.get(data.symbol);
    if (!history || history.length < 20) {
      return false; // Not enough data
    }

    // Calculate z-score for price
    const prices = history.map(d => d.close.toNumber());
    const mean = prices.reduce((sum, p) => sum + p, 0) / prices.length;
    const variance = prices.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / prices.length;
    const stdDev = Math.sqrt(variance);
    
    const zScore = Math.abs((data.close.toNumber() - mean) / stdDev);
    
    // Outlier if z-score > 3
    if (zScore > 3) {
      this.logger.warn({ 
        symbol: data.symbol, 
        zScore,
        price: data.close.toString(),
        mean,
        stdDev
      }, 'Outlier detected');
      return true;
    }

    return false;
  }

  validateBatch(dataPoints: MarketData[]): {
    valid: MarketData[];
    invalid: Array<{ data: MarketData; result: ValidationResult }>;
  } {
    const valid: MarketData[] = [];
    const invalid: Array<{ data: MarketData; result: ValidationResult }> = [];

    for (const data of dataPoints) {
      const result = this.validate(data);
      if (result.valid) {
        valid.push(data);
      } else {
        invalid.push({ data, result });
      }
    }

    return { valid, invalid };
  }

  getQualityMetrics(symbol?: string): {
    totalValidated: number;
    validCount: number;
    invalidCount: number;
    validationRate: number;
    commonIssues: Map<string, number>;
  } {
    // This would typically query from a metrics store
    // For now, return mock metrics
    return {
      totalValidated: 10000,
      validCount: 9500,
      invalidCount: 500,
      validationRate: 0.95,
      commonIssues: new Map([
        ['timestamp_fresh', 300],
        ['spread_reasonable', 150],
        ['volume_spike', 50]
      ])
    };
  }

  clearHistory(symbol?: string): void {
    if (symbol) {
      this.historicalData.delete(symbol);
    } else {
      this.historicalData.clear();
    }
  }
}