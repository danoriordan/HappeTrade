# News Monitor Service

Real-time cryptocurrency news aggregation, sentiment analysis, and alert system for HappeTrade.

## Features

### MVP Implementation
- **RSS Aggregation**: Fetches news from free crypto news sources (CoinDesk, CoinTelegraph, Bitcoin Magazine, etc.)
- **Sentiment Analysis**: Analyzes news sentiment using NLP with crypto-specific vocabulary
- **Entity Extraction**: Identifies symbols, exchanges, people, and events in news
- **Deduplication**: Prevents duplicate news items using URL and content hashing
- **News Correlation**: Links news to specific trading symbols
- **Alert System**: Sends high-impact news alerts via Telegram
- **Trade Card Enrichment**: Adds news context to trading opportunities

## Quick Start

### Installation
```bash
# Install dependencies
pnpm install

# Run database migrations to add news tables
pnpm db:migrate
```

### Configuration
Add to your `.env` file:
```env
# News Monitor Config
NEWS_MONITOR_PORT=3003
ENABLE_TELEGRAM_ALERTS=true
TELEGRAM_BOT_API_URL=http://localhost:3002
```

### Running the Service

```bash
# Development mode
pnpm --filter @happetrade/news-monitor dev

# Test the news aggregation
tsx apps/news-monitor/test-news.ts

# Production build
pnpm --filter @happetrade/news-monitor build
pnpm --filter @happetrade/news-monitor start
```

## API Endpoints

### Get Latest News
```http
GET /api/news/latest?symbols=BTC,ETH&hours=24&limit=50
```
Parameters:
- `symbols`: Filter by crypto symbols (optional)
- `hours`: Time window in hours (optional, max 168)
- `sentimentMin/Max`: Sentiment range filter (optional, -1 to 1)
- `limit`: Maximum results (optional, default 50)

### Get Symbol-Specific News
```http
GET /api/news/symbol/BTC?hours=24&sentiment=positive
```
Parameters:
- `hours`: Time window (optional, default 24)
- `sentiment`: Filter by positive/negative/all (optional)

### Get Sentiment Trends
```http
GET /api/news/sentiment/trends?symbol=BTC&period=24h
```
Parameters:
- `symbol`: Crypto symbol (required)
- `period`: Time period - 1h, 24h, 7d (optional)

### Get Trending Topics
```http
GET /api/news/trending?hours=6
```

### Subscribe to Alerts
```http
POST /api/news/alerts/subscribe
{
  "userId": "user_123",
  "symbols": ["BTC", "ETH"],
  "sentimentThreshold": 0.7
}
```

### Get Alert History
```http
GET /api/news/alerts/history?userId=user_123&limit=50
```

## Architecture

### Core Components

1. **RSS Aggregator** (`src/aggregators/rss-aggregator.ts`)
   - Fetches from multiple RSS feeds
   - Handles rate limiting and error recovery
   - Filters old news (>7 days)

2. **Sentiment Analyzer** (`src/analyzers/sentiment-analyzer.ts`)
   - Uses sentiment npm package with crypto-specific vocabulary
   - Scores from -1 (negative) to +1 (positive)
   - Identifies positive/negative keywords

3. **Entity Extractor** (`src/analyzers/entity-extractor.ts`)
   - Extracts crypto symbols, exchanges, people, events
   - Uses NLP and pattern matching
   - Calculates relevance scores

4. **News Service** (`src/services/news-service.ts`)
   - Orchestrates fetching, processing, and storage
   - Manages correlations and alerts
   - Provides query interface

5. **Telegram Integration** (`src/services/telegram-integration.ts`)
   - Processes pending alerts
   - Sends formatted messages
   - Manages alert delivery tracking

### Database Schema

```prisma
model NewsItem {
  id            String   // Unique identifier
  source        String   // News source name
  title         String   // Article title
  content       String?  // Article content
  url           String   // Article URL (unique)
  publishedAt   DateTime // Publication date
  sentiment     Float    // -1 to 1
  magnitude     Float    // 0 to 1 (strength)
  confidence    Float    // 0 to 1
  entities      Json     // Extracted entities
  keywords      Json     // Sentiment keywords
  reliability   Float    // Source reliability
}

model NewsCorrelation {
  newsId        String   // Link to NewsItem
  symbol        String   // Crypto symbol
  relevance     Float    // 0 to 1
}

model NewsAlert {
  userId        String   // User to alert
  newsId        String   // Related news
  type          AlertType // Alert category
  severity      AlertSeverity // INFO/WARNING/CRITICAL
  delivered     Boolean  // Delivery status
}
```

## Scheduled Tasks

The service runs several cron jobs:

1. **News Fetch** (every 15 minutes)
   - Fetches from all RSS sources
   - Processes and stores new items
   - Checks for duplicates

2. **Alert Processing** (every 5 minutes)
   - Sends pending Telegram alerts
   - Checks for high-impact news

3. **Cleanup** (daily at 3 AM)
   - Removes news older than 7 days
   - Maintains database performance

## Integration Points

### Trade Card Enrichment
When trade cards are fetched via the API, they're automatically enriched with:
- Current sentiment score
- Recent news events
- Risk factors from news
- Summary text

### Position Monitoring
When new positions are opened:
- Monitors news for the symbol
- Sends alerts for critical events
- Tracks sentiment changes

### Telegram Alerts
High-impact news triggers immediate alerts:
- Critical: Hacks, major liquidations, crashes
- Warning: Regulatory news, high volatility
- Info: General market updates

## Testing

```bash
# Run unit tests
pnpm --filter @happetrade/news-monitor test

# Test news fetching
tsx apps/news-monitor/test-news.ts

# Test specific components
tsx -e "
import { SentimentAnalyzer } from './apps/news-monitor/src/analyzers/sentiment-analyzer';
const analyzer = new SentimentAnalyzer();
const result = analyzer.analyze('Bitcoin surges to new all-time high');
console.log(result);
"
```

## Monitoring

Key metrics to track:
- News ingestion rate
- Sentiment accuracy vs price movements
- Alert delivery success rate
- API response times
- Source availability

## Future Enhancements

### Phase 2 Features
- Twitter/X API integration
- Telegram channel scraping
- AI-powered analysis (GPT/Claude)
- Advanced correlation with price data
- Backtesting news signals
- Custom alert rules
- News-based trading strategies

### Performance Optimizations
- Implement caching layer
- Add message queue for processing
- Parallel feed fetching
- Database indexing optimization

## Troubleshooting

### No news being fetched
1. Check RSS feed URLs are accessible
2. Verify network connectivity
3. Check logs for errors: `docker logs happetrade-news-monitor`

### Alerts not being sent
1. Verify `ENABLE_TELEGRAM_ALERTS=true`
2. Check Telegram bot is running
3. Verify user has Telegram ID set

### High memory usage
1. Check deduplication cache size
2. Review cleanup schedule
3. Monitor database growth

## Support

For issues or questions:
1. Check logs in development: `pnpm --filter @happetrade/news-monitor dev`
2. Review test output: `tsx apps/news-monitor/test-news.ts`
3. Check database: `pnpm db:studio`