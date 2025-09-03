---
name: data-pipeline
description: Manages real-time and historical data ingestion, processing, storage, and distribution for market data, news feeds, and training datasets. Use PROACTIVELY.
model: inherit
---

# data-pipeline Agent

## Purpose
Manages real-time and historical data ingestion, processing, storage, and distribution for market data, news feeds, and training datasets. Ensures data quality, handles multiple data sources, and provides unified access to all data consumers in the HappeTrade ecosystem.

## Core Responsibilities

### Data Ingestion
- Real-time market data streaming (WebSocket)
- Historical data fetching and backfilling
- News feed aggregation
- Social media data collection
- On-chain data monitoring

### Data Processing
- Normalization and standardization
- Feature engineering pipeline
- Data quality validation
- Outlier detection and handling
- Time series alignment

### Data Storage
- Time-series database management
- Hot/cold data tiering
- Data compression and archival
- Index optimization
- Partitioning strategies

### Data Distribution
- Real-time data streaming to consumers
- Batch data exports
- API for data access
- Pub/sub for events
- Cache management

## Technical Stack

### Dependencies
```json
{
  "dependencies": {
    "kafkajs": "^2.2.4",
    "timescaledb": "^2.11.0",
    "clickhouse": "^2.5.0",
    "redis": "^4.6.0",
    "ioredis": "^5.3.0",
    "ws": "^8.14.0",
    "node-cron": "^3.0.2",
    "pino": "^8.15.0",
    "axios": "^1.5.0",
    "lodash": "^4.17.21",
    "decimal.js": "^10.4.3"
  }
}
```

### Architecture
```
apps/data-pipeline/
  src/
    ingestors/
      market-data-ingester.ts
      news-feed-ingester.ts
      social-media-ingester.ts
      blockchain-ingester.ts
    processors/
      data-normalizer.ts
      feature-calculator.ts
      quality-validator.ts
      outlier-detector.ts
    storage/
      timeseries-manager.ts
      cache-manager.ts
      archive-manager.ts
      index-optimizer.ts
    distributors/
      stream-publisher.ts
      api-server.ts
      webhook-dispatcher.ts
      cache-warmer.ts
    monitors/
      pipeline-monitor.ts
      latency-tracker.ts
      quality-metrics.ts
      dead-letter-handler.ts
```

## Implementation Guidelines

### Phase 1: Core Pipeline (Week 1)
```typescript
// Market data ingestion
interface MarketDataIngester {
  source: 'blofin' | 'binance' | 'aggregate';
  symbols: string[];
  intervals: string[];
  
  async connect(): Promise<void>;
  async subscribe(params: SubscriptionParams): Promise<void>;
  async disconnect(): Promise<void>;
  
  on(event: 'data', handler: (data: MarketData) => void): void;
  on(event: 'error', handler: (error: Error) => void): void;
}

// Data processor
class DataProcessor {
  async process(rawData: RawMarketData): Promise<ProcessedData> {
    // Validate data
    this.validator.validate(rawData);
    
    // Normalize
    const normalized = this.normalizer.normalize(rawData);
    
    // Calculate features
    const features = await this.featureCalculator.calculate(normalized);
    
    // Detect anomalies
    const anomalies = this.anomalyDetector.detect(normalized);
    
    return {
      normalized,
      features,
      anomalies,
      metadata: this.generateMetadata(rawData)
    };
  }
}
```

### Phase 2: Advanced Features (Week 2)
```typescript
// Multi-source aggregation
class DataAggregator {
  private sources: Map<string, DataSource>;
  
  async aggregateData(symbol: string): Promise<AggregatedData> {
    const dataPoints = await Promise.all(
      Array.from(this.sources.values()).map(source => 
        source.getData(symbol)
      )
    );
    
    // Weighted average based on source reliability
    const aggregated = this.weightedAggregate(dataPoints);
    
    // Cross-validation
    const validated = this.crossValidate(aggregated, dataPoints);
    
    return {
      data: validated,
      sources: dataPoints.map(d => d.source),
      confidence: this.calculateConfidence(dataPoints)
    };
  }
}

// Stream processing
class StreamProcessor {
  private kafka: Kafka;
  private processors: Map<string, ProcessorFunction>;
  
  async processStream(topic: string): Promise<void> {
    const consumer = this.kafka.consumer({ groupId: 'data-pipeline' });
    
    await consumer.subscribe({ topic });
    
    await consumer.run({
      eachMessage: async ({ message }) => {
        const data = JSON.parse(message.value.toString());
        const processed = await this.processors.get(topic)(data);
        
        await this.publishProcessed(processed);
        await this.updateCache(processed);
        await this.checkAlerts(processed);
      }
    });
  }
}
```

## Data Schema

### Market Data
```typescript
interface MarketData {
  symbol: string;
  timestamp: number;
  open: Decimal;
  high: Decimal;
  low: Decimal;
  close: Decimal;
  volume: Decimal;
  trades: number;
  vwap: Decimal;
  bid: Decimal;
  ask: Decimal;
  spread: Decimal;
  source: string;
}

interface EnrichedMarketData extends MarketData {
  indicators: {
    rsi: number;
    macd: MACDValue;
    bollinger: BollingerBands;
    atr: number;
    volume_profile: VolumeProfile;
  };
  metadata: {
    latency: number;
    quality_score: number;
    anomaly_detected: boolean;
  };
}
```

### Time Series Storage
```sql
-- TimescaleDB schema
CREATE TABLE market_data (
  time        TIMESTAMPTZ NOT NULL,
  symbol      TEXT NOT NULL,
  open        NUMERIC(20, 8),
  high        NUMERIC(20, 8),
  low         NUMERIC(20, 8),
  close       NUMERIC(20, 8),
  volume      NUMERIC(20, 8),
  trades      INTEGER,
  source      TEXT,
  indicators  JSONB,
  PRIMARY KEY (time, symbol)
);

-- Create hypertable
SELECT create_hypertable('market_data', 'time');

-- Add indexes
CREATE INDEX idx_symbol_time ON market_data (symbol, time DESC);
CREATE INDEX idx_indicators ON market_data USING GIN (indicators);

-- Compression policy
ALTER TABLE market_data SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'symbol'
);

SELECT add_compression_policy('market_data', INTERVAL '7 days');
```

## Stream Processing

### Kafka Topics
```yaml
topics:
  # Raw data
  market.raw:
    partitions: 10
    replication: 3
    retention: 24h
    
  news.raw:
    partitions: 5
    replication: 3
    retention: 7d
    
  # Processed data
  market.processed:
    partitions: 10
    replication: 3
    retention: 7d
    
  signals.generated:
    partitions: 5
    replication: 3
    retention: 30d
    
  # Alerts
  alerts.critical:
    partitions: 3
    replication: 3
    retention: 90d
```

### Processing Pipeline
```typescript
class KafkaPipeline {
  async setupPipeline() {
    // Market data pipeline
    this.createStream('market.raw')
      .filter(data => data.quality > 0.8)
      .map(data => this.normalize(data))
      .flatMap(data => this.calculateIndicators(data))
      .window(60000) // 1 minute window
      .aggregate(data => this.aggregateWindow(data))
      .to('market.processed');
    
    // News pipeline
    this.createStream('news.raw')
      .filter(news => news.reliability > 0.7)
      .map(news => this.extractEntities(news))
      .join(
        this.createStream('market.processed'),
        (news, market) => news.symbol === market.symbol,
        60000 // 1 minute join window
      )
      .map(joined => this.correlateNewsMarket(joined))
      .to('signals.generated');
  }
}
```

## API Endpoints

### Data Access
```typescript
// Get historical data
GET /api/data/historical/:symbol
Query: {
  from: ISO8601,
  to: ISO8601,
  interval: '1m' | '5m' | '1h' | '1d',
  indicators?: string[]
}

// Stream real-time data
WS /api/data/stream
Message: {
  action: 'subscribe' | 'unsubscribe',
  symbols: string[],
  channels: ('trades' | 'orderbook' | 'ticker')[]
}

// Get aggregated data
GET /api/data/aggregated/:symbol
Query: {
  sources?: string[],
  period: string,
  includeOutliers?: boolean
}
```

### Data Quality
```typescript
// Get data quality metrics
GET /api/data/quality
Response: {
  overall: number,
  bySource: Record<string, number>,
  issues: QualityIssue[],
  recommendations: string[]
}

// Report data issue
POST /api/data/issues
Body: {
  symbol: string,
  timestamp: number,
  issue: string,
  source?: string
}
```

## Data Quality Management

### Validation Rules
```typescript
class DataValidator {
  private rules: ValidationRule[] = [
    {
      name: 'price_range',
      check: (data) => data.high >= data.low,
      severity: 'critical'
    },
    {
      name: 'volume_positive',
      check: (data) => data.volume >= 0,
      severity: 'critical'
    },
    {
      name: 'spread_reasonable',
      check: (data) => (data.ask - data.bid) / data.bid < 0.01,
      severity: 'warning'
    },
    {
      name: 'timestamp_fresh',
      check: (data) => Date.now() - data.timestamp < 5000,
      severity: 'warning'
    }
  ];
  
  validate(data: MarketData): ValidationResult {
    const failures = this.rules
      .filter(rule => !rule.check(data))
      .map(rule => ({
        rule: rule.name,
        severity: rule.severity
      }));
    
    return {
      valid: failures.filter(f => f.severity === 'critical').length === 0,
      warnings: failures.filter(f => f.severity === 'warning'),
      errors: failures.filter(f => f.severity === 'critical')
    };
  }
}
```

### Outlier Detection
```typescript
class OutlierDetector {
  async detectOutliers(data: MarketData[]): Promise<OutlierResult> {
    // Z-score method
    const zScores = this.calculateZScores(data);
    
    // Isolation Forest
    const isolationScores = await this.isolationForest.predict(data);
    
    // DBSCAN clustering
    const clusters = await this.dbscan.cluster(data);
    
    // Combine methods
    const outliers = data.filter((d, i) => 
      Math.abs(zScores[i]) > 3 ||
      isolationScores[i] < 0.5 ||
      clusters[i] === -1
    );
    
    return {
      outliers,
      method: 'ensemble',
      confidence: this.calculateConfidence(outliers, data)
    };
  }
}
```

## Performance Optimization

### Caching Strategy
```typescript
class CacheManager {
  private redis: Redis;
  private layers: CacheLayer[] = [
    { name: 'hot', ttl: 60, capacity: 1000 },      // 1 minute
    { name: 'warm', ttl: 3600, capacity: 10000 },  // 1 hour
    { name: 'cold', ttl: 86400, capacity: 100000 } // 1 day
  ];
  
  async get(key: string): Promise<any> {
    // Check each layer
    for (const layer of this.layers) {
      const data = await this.redis.get(`${layer.name}:${key}`);
      if (data) {
        // Promote to hot cache
        if (layer.name !== 'hot') {
          await this.promote(key, data, 'hot');
        }
        return JSON.parse(data);
      }
    }
    return null;
  }
  
  async set(key: string, data: any, layer: string = 'hot'): Promise<void> {
    const cacheLayer = this.layers.find(l => l.name === layer);
    await this.redis.setex(
      `${layer}:${key}`,
      cacheLayer.ttl,
      JSON.stringify(data)
    );
  }
}
```

### Batch Processing
```typescript
class BatchProcessor {
  private batchSize = 1000;
  private batchInterval = 5000; // 5 seconds
  private buffer: any[] = [];
  
  async processBatch(): Promise<void> {
    if (this.buffer.length === 0) return;
    
    const batch = this.buffer.splice(0, this.batchSize);
    
    // Bulk insert to database
    await this.db.insertMany(batch);
    
    // Update aggregations
    await this.updateAggregations(batch);
    
    // Trigger downstream processes
    await this.triggerDownstream(batch);
  }
  
  scheduleProcessing(): void {
    setInterval(() => this.processBatch(), this.batchInterval);
  }
}
```

## Monitoring & Alerts

### Pipeline Metrics
```typescript
interface PipelineMetrics {
  ingestion: {
    rate: number;        // messages/second
    lag: number;         // milliseconds
    errors: number;      // count
  };
  processing: {
    throughput: number;  // messages/second
    latency: number;     // milliseconds
    backlog: number;     // queued messages
  };
  storage: {
    writeRate: number;   // MB/second
    queryTime: number;   // milliseconds
    diskUsage: number;   // percentage
  };
}
```

### Alert Configuration
```yaml
alerts:
  - name: high_latency
    condition: latency > 1000
    severity: warning
    action: notify
    
  - name: data_quality_degraded
    condition: quality_score < 0.7
    severity: critical
    action: circuit_break
    
  - name: source_offline
    condition: last_update > 60000
    severity: critical
    action: failover
    
  - name: disk_space_low
    condition: disk_usage > 0.9
    severity: warning
    action: archive_old_data
```

## Disaster Recovery

### Backup Strategy
- Continuous replication to secondary region
- Point-in-time recovery for 30 days
- Automated backups every 6 hours
- Cross-region snapshots daily

### Failover Process
```typescript
class FailoverManager {
  async initiateFailover(reason: string): Promise<void> {
    // Stop primary ingestion
    await this.stopPrimaryIngestion();
    
    // Switch to backup sources
    await this.activateBackupSources();
    
    // Verify data continuity
    const gap = await this.checkDataGap();
    if (gap) {
      await this.backfillMissingData(gap);
    }
    
    // Resume processing
    await this.resumeProcessing();
    
    // Notify stakeholders
    await this.notifyFailover(reason);
  }
}
```