import { logger } from '@happetrade/shared-utils';
import { config } from '../config';

interface Metric {
  name: string;
  value: number;
  tags?: Record<string, string>;
  timestamp?: Date;
}

interface Alert {
  level: 'info' | 'warning' | 'error' | 'critical';
  title: string;
  message: string;
  data?: any;
}

export class MetricsCollector {
  private metrics: Map<string, Metric[]> = new Map();
  private alertHistory: Alert[] = [];

  // Counter metrics
  incrementCounter(name: string, tags?: Record<string, string>): void {
    const key = this.getMetricKey(name, tags);
    const current = this.metrics.get(key) || [];
    const lastEntry = current[current.length - 1];
    const lastValue = lastEntry ? lastEntry.value : 0;
    
    this.addMetric({
      name,
      value: lastValue + 1,
      tags,
      timestamp: new Date(),
    });
  }

  // Gauge metrics
  setGauge(name: string, value: number, tags?: Record<string, string>): void {
    this.addMetric({
      name,
      value,
      tags,
      timestamp: new Date(),
    });
  }

  // Histogram metrics
  recordHistogram(name: string, value: number, tags?: Record<string, string>): void {
    this.addMetric({
      name,
      value,
      tags,
      timestamp: new Date(),
    });
  }

  // Timer metrics
  async recordTimer<T>(
    name: string,
    fn: () => Promise<T>,
    tags?: Record<string, string>
  ): Promise<T> {
    const start = Date.now();
    try {
      const result = await fn();
      const duration = Date.now() - start;
      this.recordHistogram(name, duration, { ...tags, status: 'success' });
      return result;
    } catch (error) {
      const duration = Date.now() - start;
      this.recordHistogram(name, duration, { ...tags, status: 'error' });
      throw error;
    }
  }

  private addMetric(metric: Metric): void {
    const key = this.getMetricKey(metric.name, metric.tags);
    const metrics = this.metrics.get(key) || [];
    metrics.push(metric);
    
    // Keep only last 1000 metrics per key
    if (metrics.length > 1000) {
      metrics.shift();
    }
    
    this.metrics.set(key, metrics);
    
    if (config.monitoring.metricsEnabled) {
      logger.debug({ metric }, 'Metric recorded');
    }
  }

  private getMetricKey(name: string, tags?: Record<string, string>): string {
    if (!tags) return name;
    const tagString = Object.entries(tags)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    return `${name}[${tagString}]`;
  }

  getMetrics(name: string, tags?: Record<string, string>): Metric[] {
    const key = this.getMetricKey(name, tags);
    return this.metrics.get(key) || [];
  }

  getAllMetrics(): Map<string, Metric[]> {
    return new Map(this.metrics);
  }

  clearMetrics(): void {
    this.metrics.clear();
  }

  // Alerting
  async sendAlert(alert: Alert): Promise<void> {
    this.alertHistory.push(alert);
    
    // Keep only last 100 alerts
    if (this.alertHistory.length > 100) {
      this.alertHistory.shift();
    }
    
    // Log the alert
    const logLevel = this.mapAlertLevelToLogLevel(alert.level);
    logger[logLevel]({ alert }, `Alert: ${alert.title}`);
    
    // Send to webhook if configured
    if (config.monitoring.alertWebhookUrl) {
      await this.sendWebhookAlert(alert);
    }
  }

  private mapAlertLevelToLogLevel(level: Alert['level']): 'info' | 'warn' | 'error' | 'fatal' {
    switch (level) {
      case 'info':
        return 'info';
      case 'warning':
        return 'warn';
      case 'error':
        return 'error';
      case 'critical':
        return 'fatal';
    }
  }

  private async sendWebhookAlert(alert: Alert): Promise<void> {
    try {
      const response = await fetch(config.monitoring.alertWebhookUrl!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...alert,
          timestamp: new Date().toISOString(),
          service: 'opportunity-engine',
        }),
      });
      
      if (!response.ok) {
        logger.error({ status: response.status }, 'Failed to send webhook alert');
      }
    } catch (error) {
      logger.error({ error }, 'Failed to send webhook alert');
    }
  }

  getAlertHistory(): Alert[] {
    return [...this.alertHistory];
  }
}

// Singleton instance
export const metrics = new MetricsCollector();

// Common metrics helpers
export const OpportunityMetrics = {
  // Opportunity generation
  recordOpportunityScan: (userId: string, count: number) => {
    metrics.incrementCounter('opportunity.scan', { userId });
    metrics.setGauge('opportunity.generated', count, { userId });
  },

  recordOpportunityCreated: (playbook: string, symbol: string) => {
    metrics.incrementCounter('opportunity.created', { playbook, symbol });
  },

  recordOpportunityExpired: (playbook: string) => {
    metrics.incrementCounter('opportunity.expired', { playbook });
  },

  // Strategy performance
  recordStrategyExecution: (strategy: string, duration: number, success: boolean) => {
    metrics.recordHistogram('strategy.execution.duration', duration, { 
      strategy, 
      status: success ? 'success' : 'failure' 
    });
  },

  recordRegimeDetection: (symbol: string, regime: string, confidence: number) => {
    metrics.setGauge('regime.confidence', confidence, { symbol, regime });
  },

  // Queue metrics
  recordQueueJob: (jobType: string, status: 'started' | 'completed' | 'failed') => {
    metrics.incrementCounter('queue.job', { type: jobType, status });
  },

  recordQueueSize: (waiting: number, active: number) => {
    metrics.setGauge('queue.size.waiting', waiting);
    metrics.setGauge('queue.size.active', active);
  },

  // System metrics
  recordMemoryUsage: () => {
    const usage = process.memoryUsage();
    metrics.setGauge('system.memory.heap.used', usage.heapUsed);
    metrics.setGauge('system.memory.heap.total', usage.heapTotal);
    metrics.setGauge('system.memory.rss', usage.rss);
  },

  recordCPUUsage: () => {
    const usage = process.cpuUsage();
    metrics.setGauge('system.cpu.user', usage.user);
    metrics.setGauge('system.cpu.system', usage.system);
  },
};

// Alert helpers
export const OpportunityAlerts = {
  alertHighFailureRate: async (failureRate: number) => {
    if (failureRate > 0.5) {
      await metrics.sendAlert({
        level: 'critical',
        title: 'High Job Failure Rate',
        message: `Job failure rate is ${(failureRate * 100).toFixed(1)}%`,
        data: { failureRate },
      });
    } else if (failureRate > 0.3) {
      await metrics.sendAlert({
        level: 'warning',
        title: 'Elevated Job Failure Rate',
        message: `Job failure rate is ${(failureRate * 100).toFixed(1)}%`,
        data: { failureRate },
      });
    }
  },

  alertRegimeChange: async (symbol: string, oldRegime: string, newRegime: string) => {
    await metrics.sendAlert({
      level: 'info',
      title: 'Market Regime Change',
      message: `${symbol} regime changed from ${oldRegime} to ${newRegime}`,
      data: { symbol, oldRegime, newRegime },
    });
  },

  alertLowLiquidity: async (symbol: string, volume: number) => {
    await metrics.sendAlert({
      level: 'warning',
      title: 'Low Market Liquidity',
      message: `${symbol} has low 24h volume: $${volume.toLocaleString()}`,
      data: { symbol, volume },
    });
  },

  alertSystemError: async (error: Error, context: string) => {
    await metrics.sendAlert({
      level: 'error',
      title: 'System Error',
      message: `Error in ${context}: ${error.message}`,
      data: { error: error.stack, context },
    });
  },
};