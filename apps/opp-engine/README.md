# Opportunity Engine

The Opportunity Engine is responsible for scanning markets, detecting trading opportunities, and generating TradeCards for user approval.

## Features

- **Market Regime Detection**: Identifies sideways, trending, and volatile market conditions
- **Strategy Implementation**: 
  - Neutral Grid strategy for range-bound markets
  - Momentum strategy for trending markets
- **Automated Scanning**: Periodic market analysis for configured symbols
- **Risk Management**: Respects user policies and risk limits
- **Job Queue**: Redis-based job processing for scalability
- **Monitoring**: Comprehensive metrics and alerting

## Architecture

```
opp-engine/
├── src/
│   ├── analyzers/       # Market analysis components
│   │   └── regime-detector.ts
│   ├── strategies/      # Trading strategy implementations
│   │   ├── neutral-grid.ts
│   │   └── momentum.ts
│   ├── generator/       # Opportunity generation
│   │   └── opportunity-generator.ts
│   ├── queue/          # Job queue processing
│   │   └── jobs.ts
│   ├── monitoring/     # Metrics and alerting
│   │   └── metrics.ts
│   ├── config/         # Configuration
│   │   └── index.ts
│   ├── types/          # TypeScript types
│   │   └── index.ts
│   ├── worker.ts       # Main worker process
│   └── index.ts        # Entry point
```

## Configuration

Create a `.env` file based on `.env.example`:

```bash
# Redis
REDIS_URL=redis://localhost:6379

# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/happetrade

# Blofin API
BLOFIN_API_KEY=your_api_key
BLOFIN_SECRET_KEY=your_secret_key
BLOFIN_PASSPHRASE=your_passphrase
BLOFIN_ENV=demo

# Engine Settings
SCAN_INTERVAL_MINUTES=5
SYMBOLS=BTCUSDT,ETHUSDT,SOLUSDT
MAX_CONCURRENT_SCANS=3
OPPORTUNITY_EXPIRY_MINUTES=30

# Strategy Thresholds
MIN_VOLUME_24H=1000000
MAX_SPREAD_BPS=10
GRID_MIN_PROFIT_BPS=30
MOMENTUM_MIN_RR_RATIO=2
```

## Running the Engine

### Development

```bash
# Install dependencies
pnpm install

# Run in development mode with hot reload
pnpm dev
```

### Production

```bash
# Build the application
pnpm build

# Start the engine
pnpm start
```

### Docker

```bash
# Build image
docker build -t happetrade-opp-engine .

# Run container
docker run -d \
  --env-file .env \
  --network happetrade_network \
  happetrade-opp-engine
```

## How It Works

### 1. Market Regime Detection

The engine analyzes market conditions using multiple indicators:

- **ATR (Average True Range)**: Measures volatility
- **ADX (Average Directional Index)**: Determines trend strength
- **Support/Resistance Levels**: Identifies key price levels
- **Volume Analysis**: Confirms price movements
- **Funding Rate**: Assesses market sentiment

### 2. Strategy Selection

Based on the detected regime:

- **SIDEWAYS** → Neutral Grid Strategy
  - Generates buy/sell grid orders within a range
  - Optimizes grid spacing for profitability
  - Calculates safe leverage based on volatility

- **TRENDING** → Momentum Strategy
  - Identifies breakout opportunities
  - Sets multiple take-profit levels
  - Implements trailing stops for strong trends

### 3. Opportunity Generation

For each opportunity:

1. Validates against user risk policy
2. Calculates position sizing
3. Estimates fees and returns
4. Creates TradeCard with expiry
5. Stores in database for approval

### 4. Job Processing

The engine uses BullMQ for job management:

- **SCAN_OPPORTUNITIES**: Periodic market scanning
- **UPDATE_TRADE_CARD**: Update or expire cards
- **MONITOR_POSITIONS**: Track active trades
- **ALERT_REGIME_CHANGE**: Notify regime changes

## Monitoring

### Metrics

The engine tracks:

- Opportunities generated/expired
- Strategy execution times
- Queue job statistics
- System resources (memory, CPU)

### Alerts

Automatic alerts for:

- High job failure rates
- Market regime changes
- Low liquidity conditions
- System errors

## API Integration

The engine integrates with:

- **Blofin API**: Market data and trading
- **PostgreSQL**: Persistent storage
- **Redis**: Job queue and caching
- **Telegram Bot**: Notifications (via pub/sub)

## Testing

```bash
# Run unit tests
pnpm test

# Run with coverage
pnpm test:coverage

# Run specific test file
pnpm test src/strategies/neutral-grid.test.ts
```

## Troubleshooting

### Common Issues

1. **Connection Errors**
   - Verify Redis and PostgreSQL are running
   - Check connection strings in `.env`

2. **API Rate Limits**
   - Adjust `MAX_CONCURRENT_SCANS`
   - Increase `SCAN_INTERVAL_MINUTES`

3. **Memory Issues**
   - Reduce number of symbols
   - Decrease concurrent job processing

### Debug Mode

Enable debug logging:

```bash
LOG_LEVEL=debug pnpm dev
```

## Performance Tuning

### Optimization Tips

1. **Symbol Selection**
   - Focus on high-volume pairs
   - Limit to 10-20 symbols

2. **Scan Frequency**
   - 5-minute intervals for active markets
   - 15-minute intervals for slower markets

3. **Job Concurrency**
   - Set based on available CPU cores
   - Monitor queue depths

4. **Database Queries**
   - Use indexes on frequently queried fields
   - Implement query result caching

## Contributing

See the main repository CONTRIBUTING.md for guidelines.

## License

MIT