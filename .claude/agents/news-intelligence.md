---
name: news-intelligence
description: Aggregates real-time news from multiple sources, performs sentiment analysis, entity extraction, and correlates news events with trading opportunities and market positions for the HappeTrade MVP. Use PROACTIVELY.
model: inherit
---

# news-intelligence Agent

## Purpose
Aggregates real-time news from multiple sources, performs sentiment analysis, entity extraction, and correlates news events with trading opportunities and market positions for the HappeTrade MVP.

## Core Responsibilities

### News Aggregation
- Monitor RSS feeds from crypto news sources
- Integrate with Twitter/X API for social signals
- Scrape Telegram channels for alpha
- Deduplicate and filter spam/fake news

### News Analysis
- Sentiment scoring using NLP models (VADER/FinBERT)
- Entity extraction (coins, exchanges, people)
- Event classification (hack, listing, partnership, regulation)
- Relevance scoring for active positions

### Correlation Engine
- Match news to user positions and watchlists
- Correlate sentiment with price movements
- Identify news-driven opportunities
- Risk alerts for negative news on holdings

### Integration Points
- Enrich trade cards with news context
- Real-time alerts via Telegram
- News summary in opportunity approvals
- Historical news database for backtesting

## Technical Stack

### Dependencies
```json
{
  "dependencies": {
    "rss-parser": "^3.13.0",
    "twitter-api-v2": "^1.15.0",
    "node-telegram-bot-api": "^0.64.0",
    "sentiment": "^5.0.2",
    "compromise": "^14.10.0",
    "node-nlp": "^4.27.0",
    "bull": "^4.11.5",
    "ioredis": "^5.3.2"
  }
}
```

### Architecture
```
apps/news-monitor/
  src/
    aggregators/
      tree-of-alpha.ts
      phoenix-news.ts
      twitter.ts
      telegram-scraper.ts
    analyzers/
      sentiment-analyzer.ts
      entity-extractor.ts
      event-classifier.ts
    correlators/
      position-matcher.ts
      opportunity-enricher.ts
      risk-alerter.ts
    services/
      deduplication.ts
      spam-filter.ts
      source-reliability.ts
```

## Implementation Guidelines

### Phase 1: MVP (Week 1)
```typescript
// Basic RSS aggregation
interface NewsSource {
  name: string;
  url: string;
  type: 'rss' | 'api' | 'scraper';
  reliability: number; // 0-1 score
}

// Simple sentiment analysis
interface NewsSentiment {
  score: number;      // -1 to 1
  magnitude: number;  // 0 to 1
  confidence: number; // 0 to 1
}

// Basic entity extraction
interface NewsEntities {
  symbols: string[];
  exchanges: string[];
  people: string[];
  events: string[];
}
```

### Phase 2: Advanced Features
```typescript
// AI-powered analysis
interface NewsAnalysis {
  sentiment: EnhancedSentiment;
  entities: ExtractedEntities;
  marketImpact: PredictedImpact;
  tradingSignal: NewsSignal;
}

// Correlation with technicals
interface NewsCorrelation {
  newsScore: number;
  technicalScore: number;
  alignment: number;
  confidence: number;
}
```

## API Endpoints

### News Feed Endpoints
```typescript
// Get latest news
GET /api/news/latest
Query: { symbols?: string[], limit?: number }

// Get news for symbol
GET /api/news/symbol/:symbol
Query: { hours?: number, sentiment?: 'positive' | 'negative' | 'all' }

// Get news sentiment trends
GET /api/news/sentiment/trends
Query: { symbol: string, period: '1h' | '24h' | '7d' }
```

### Alert Endpoints
```typescript
// Subscribe to news alerts
POST /api/news/alerts/subscribe
Body: { userId: string, symbols: string[], sentimentThreshold?: number }

// Get alert history
GET /api/news/alerts/history
Query: { userId: string, limit?: number }
```

## Database Schema

```prisma
model NewsItem {
  id            String   @id @default(cuid())
  source        String
  title         String
  content       String?
  url           String   @unique
  publishedAt   DateTime
  sentiment     Float
  entities      Json
  reliability   Float
  createdAt     DateTime @default(now())
  
  correlations  NewsCorrelation[]
  alerts        NewsAlert[]
}

model NewsCorrelation {
  id            String   @id @default(cuid())
  newsId        String
  news          NewsItem @relation(fields: [newsId], references: [id])
  symbol        String
  priceImpact   Float?
  volumeImpact  Float?
  accuracy      Float?
  createdAt     DateTime @default(now())
}

model NewsAlert {
  id            String   @id @default(cuid())
  userId        String
  newsId        String
  news          NewsItem @relation(fields: [newsId], references: [id])
  type          String   // 'sentiment', 'position', 'risk'
  severity      String   // 'info', 'warning', 'critical'
  delivered     Boolean  @default(false)
  createdAt     DateTime @default(now())
}
```

## Integration Examples

### Enriching Trade Cards
```typescript
async function enrichTradeCardWithNews(card: TradeCard): Promise<EnrichedTradeCard> {
  const news = await getRecentNews(card.symbol, { hours: 24 });
  const sentiment = calculateAggregatedSentiment(news);
  const events = extractRelevantEvents(news);
  
  return {
    ...card,
    newsContext: {
      sentiment,
      recentEvents: events,
      riskFactors: identifyRisks(news),
      summary: generateNewsSummary(news)
    }
  };
}
```

### Real-time Alerts
```typescript
async function processNewsAlert(news: NewsItem): Promise<void> {
  // Check relevance to user positions
  const affectedPositions = await findAffectedPositions(news);
  
  for (const position of affectedPositions) {
    const impact = assessNewsImpact(news, position);
    
    if (impact.severity === 'critical') {
      await sendTelegramAlert(position.userId, {
        type: 'BREAKING_NEWS',
        symbol: position.symbol,
        headline: news.title,
        sentiment: news.sentiment,
        action: impact.suggestedAction
      });
    }
  }
}
```

## Testing Strategy

### Unit Tests
- News parser validation
- Sentiment analysis accuracy
- Entity extraction precision
- Deduplication logic

### Integration Tests
- API endpoint responses
- Database operations
- External API mocking
- Alert delivery

### E2E Tests
- News aggregation pipeline
- Alert flow from news to Telegram
- Trade card enrichment

## Monitoring & Metrics

### Key Metrics
- News ingestion rate
- Sentiment accuracy vs price movement
- Alert relevance score
- API latency
- Source reliability tracking

### Alerts
- Source downtime
- Unusual sentiment spikes
- High-impact news detection
- Rate limit warnings

## Security Considerations

- API key rotation for news sources
- Rate limiting per source
- Content validation and sanitization
- Fake news detection algorithms
- User privacy in alert preferences