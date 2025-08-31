import { createLogger } from '@happetrade/shared-utils';
import http from 'http';

const logger = createLogger('MetricsCollector');

export interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

export class MetricsCollector {
  private metrics: Map<string, any> = new Map();
  private server?: http.Server;
  private port: number;

  constructor(port: number = 9090) {
    this.port = parseInt(process.env.METRICS_PORT || String(port));
  }

  /**
   * Start metrics server
   */
  async start(): Promise<void> {
    this.server = http.createServer((req, res) => {
      if (req.url === '/metrics') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(this.formatMetrics());
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    await new Promise<void>((resolve) => {
      this.server!.listen(this.port, () => {
        logger.info({
          message: 'Metrics server started',
          port: this.port
        });
        resolve();
      });
    });
  }

  /**
   * Stop metrics server
   */
  async stop(): Promise<void> {
    if (this.server) {
      await new Promise<void>((resolve) => {
        this.server!.close(() => {
          logger.info('Metrics server stopped');
          resolve();
        });
      });
    }
  }

  /**
   * Record job execution
   */
  recordJob(type: string, success: boolean, duration: number): void {
    const key = `job_${type}_${success ? 'success' : 'failure'}`;
    this.incrementCounter(key);
    
    const durationKey = `job_${type}_duration`;
    this.recordHistogram(durationKey, duration);
  }

  /**
   * Record trade card execution
   */
  recordTradeCardExecution(playbook: string, success: boolean, orderCount: number): void {
    const key = `trade_card_${playbook}_${success ? 'success' : 'failure'}`;
    this.incrementCounter(key);
    
    this.setGauge(`trade_card_${playbook}_orders`, orderCount);
  }

  /**
   * Record panic event
   */
  recordPanic(_userId: string): void {
    this.incrementCounter('panic_executions');
    this.setGauge('last_panic_timestamp', Date.now());
  }

  /**
   * Update queue statistics
   */
  updateQueueStats(stats: QueueStats): void {
    this.setGauge('queue_waiting', stats.waiting);
    this.setGauge('queue_active', stats.active);
    this.setGauge('queue_completed', stats.completed);
    this.setGauge('queue_failed', stats.failed);
  }

  /**
   * Record order execution
   */
  recordOrderExecution(symbol: string, side: string, success: boolean): void {
    const key = `order_${symbol}_${side}_${success ? 'success' : 'failure'}`;
    this.incrementCounter(key);
  }

  /**
   * Record WebSocket connection status
   */
  recordWebSocketStatus(exchange: string, connected: boolean): void {
    this.setGauge(`ws_${exchange}_connected`, connected ? 1 : 0);
  }

  /**
   * Increment counter metric
   */
  private incrementCounter(key: string, value: number = 1): void {
    const current = this.metrics.get(key) || 0;
    this.metrics.set(key, current + value);
  }

  /**
   * Set gauge metric
   */
  private setGauge(key: string, value: number): void {
    this.metrics.set(key, value);
  }

  /**
   * Record histogram metric
   */
  private recordHistogram(key: string, value: number): void {
    const histogram = this.metrics.get(key) || {
      count: 0,
      sum: 0,
      min: Infinity,
      max: -Infinity,
      buckets: []
    };

    histogram.count++;
    histogram.sum += value;
    histogram.min = Math.min(histogram.min, value);
    histogram.max = Math.max(histogram.max, value);

    this.metrics.set(key, histogram);
  }

  /**
   * Format metrics for Prometheus
   */
  private formatMetrics(): string {
    const lines: string[] = [];
    
    for (const [key, value] of this.metrics) {
      if (typeof value === 'number') {
        lines.push(`happetrade_executor_${key} ${value}`);
      } else if (typeof value === 'object' && value.count !== undefined) {
        // Histogram
        lines.push(`happetrade_executor_${key}_count ${value.count}`);
        lines.push(`happetrade_executor_${key}_sum ${value.sum}`);
        lines.push(`happetrade_executor_${key}_min ${value.min}`);
        lines.push(`happetrade_executor_${key}_max ${value.max}`);
      }
    }

    // Add process metrics
    const memUsage = process.memoryUsage();
    lines.push(`happetrade_executor_memory_heap_used ${memUsage.heapUsed}`);
    lines.push(`happetrade_executor_memory_heap_total ${memUsage.heapTotal}`);
    lines.push(`happetrade_executor_memory_rss ${memUsage.rss}`);
    lines.push(`happetrade_executor_uptime ${process.uptime()}`);

    return lines.join('\n');
  }

  /**
   * Get current metrics
   */
  getMetrics(): Map<string, any> {
    return new Map(this.metrics);
  }
}