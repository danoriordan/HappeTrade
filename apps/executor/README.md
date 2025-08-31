# Order Executor Service

The Order Executor is a critical component of the HappeTrade system responsible for executing trading strategies on exchanges with high reliability, idempotency, and risk management.

## Features

### Core Capabilities
- **Asynchronous Job Processing**: BullMQ-based queue system for reliable order execution
- **Strategy Execution**: Support for Neutral Grid and Momentum strategies
- **Risk Management**: Pre-flight checks, circuit breakers, and position limits
- **Order Reconciliation**: Automatic detection and correction of discrepancies
- **Panic Mode**: Emergency stop with instant order cancellation and position closure
- **Monitoring**: Health checks, metrics collection, and detailed logging

### Exchange Integration
- **Blofin Support**: Full integration with demo and production environments
- **Idempotent Orders**: Prevents duplicate submissions with client order IDs
- **WebSocket Monitoring**: Real-time order and position updates
- **Precision Handling**: Automatic price and quantity adjustments
- **Batch Operations**: Efficient bulk order placement respecting rate limits

## Architecture

```
┌─────────────────┐     ┌──────────────┐     ┌──────────────┐
│   API Gateway   │────▶│ Redis Queue  │────▶│   Executor   │
└─────────────────┘     └──────────────┘     └──────────────┘
                                                     │
                                    ┌────────────────┼────────────────┐
                                    │                │                │
                              ┌─────▼─────┐   ┌─────▼─────┐   ┌─────▼─────┐
                              │ Pre-flight│   │   Risk    │   │ Strategy  │
                              │  Checker  │   │  Manager  │   │ Executors │
                              └───────────┘   └───────────┘   └───────────┘
                                                     │
                                              ┌──────▼──────┐
                                              │   Blofin    │
                                              │   Client    │
                                              └─────────────┘
```

## Job Types

### EXECUTE_TRADE_CARD
Executes an approved trade card with full strategy implementation:
- Pre-flight validation
- Risk limit checks
- Order placement
- Protection setup (SL/TP)
- Status tracking

### CANCEL_ORDERS
Cancels open orders for a user:
- Symbol-specific or all symbols
- Database synchronization
- Audit logging

### CLOSE_POSITIONS
Market closes all or specific positions:
- Reduce-only orders
- Immediate execution
- P&L tracking

### RECONCILE_ORDERS
Synchronizes database with exchange state:
- Detects missing orders
- Identifies extra orders
- Automatic correction

### PANIC
Emergency stop for user:
- Cancel all orders
- Close all positions
- High priority execution
- Full audit trail

## Configuration

### Environment Variables

```bash
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/happetrade

# Redis
REDIS_URL=redis://localhost:6379

# Worker Configuration
WORKER_CONCURRENCY=5          # Number of parallel jobs
MAX_RETRIES=3                 # Retry attempts per job
JOB_TIMEOUT_MS=60000         # Job timeout in milliseconds

# Exchange
DEFAULT_EXCHANGE_ENV=demo     # Default to demo for safety

# Monitoring
METRICS_PORT=9090            # Prometheus metrics endpoint
HEALTH_CHECK_PORT=3001       # Health check endpoint

# Logging
LOG_LEVEL=info               # Log verbosity
```

## API Endpoints

### Health Check
```bash
GET http://localhost:3001/health
```

Response:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00Z",
  "checks": {
    "database": true,
    "redis": true,
    "queue": true
  }
}
```

### Metrics
```bash
GET http://localhost:9090/metrics
```

Prometheus-format metrics for monitoring.

## Strategy Implementations

### Neutral Grid Strategy
1. **Setup Phase**
   - Set isolated margin mode
   - Configure leverage
   - Calculate grid levels (linear/geometric)

2. **Execution Phase**
   - Place limit orders at grid levels
   - Batch submission (20 orders max)
   - Post-only for maker fees

3. **Protection Phase**
   - Set stop loss below range
   - Set take profit above range
   - Monitor fills for recycling

### Momentum Strategy
1. **Entry Phase**
   - Limit order with IOC for price protection
   - Slippage tolerance application
   - Position size calculation

2. **Risk Management**
   - Stop loss order placement
   - Multiple take profit levels
   - Reduce-only flags

3. **Monitoring**
   - Fill tracking
   - P&L calculation
   - Alert generation

## Risk Management

### Pre-flight Checks
- Balance verification
- Margin requirements
- Symbol validity
- Leverage limits
- Daily loss tracking

### Circuit Breaker
- Opens after 5 consecutive failures
- 5-minute cooldown period
- Requires 3 successes to fully close
- Per-user isolation

### Position Limits
- Per-trade cap percentage
- Daily loss limit percentage
- Leverage restrictions
- Playbook permissions

## Error Handling

### Retry Strategy
- Exponential backoff: 2s, 4s, 8s
- Maximum 3 attempts
- Dead letter queue for failures
- Detailed error logging

### Recovery Mechanisms
- Automatic reconnection
- Order resubmission
- State reconciliation
- Graceful degradation

## Monitoring

### Key Metrics
- `happetrade_executor_job_*`: Job execution stats
- `happetrade_executor_order_*`: Order placement metrics
- `happetrade_executor_queue_*`: Queue depth and throughput
- `happetrade_executor_panic_executions`: Emergency stops

### Logging
Structured JSON logging with:
- Correlation IDs
- User context
- Execution timings
- Error stack traces

## Development

### Running Locally
```bash
# Install dependencies
pnpm install

# Start dependencies
docker-compose up -d

# Run in development mode
pnpm dev

# Run tests
pnpm test

# Build for production
pnpm build
```

### Testing
```bash
# Unit tests
pnpm test

# Coverage report
pnpm test:coverage

# Type checking
pnpm typecheck

# Linting
pnpm lint
```

## Production Deployment

### Prerequisites
- PostgreSQL database
- Redis instance
- Exchange API keys (encrypted)

### Deployment Steps
1. Set environment variables
2. Run database migrations
3. Build application
4. Start with process manager (PM2/systemd)
5. Configure monitoring/alerting

### Scaling Considerations
- Horizontal scaling via worker concurrency
- Redis cluster for high availability
- Database connection pooling
- Rate limit awareness

## Security

### API Key Management
- Encrypted storage in database
- Least privilege scope
- Regular rotation
- Audit logging

### Order Security
- Idempotency keys prevent duplicates
- Client order ID validation
- Signature verification
- IP whitelisting support

## Troubleshooting

### Common Issues

**Orders not executing**
- Check pre-flight logs
- Verify API key permissions
- Review risk limits
- Check circuit breaker state

**WebSocket disconnections**
- Review network logs
- Check rate limits
- Verify authentication
- Monitor reconnection attempts

**Reconciliation failures**
- Check exchange status
- Review order mappings
- Verify client order IDs
- Check timestamp windows

## Support

For issues or questions:
1. Check logs in `/var/log/happetrade/executor`
2. Review metrics dashboard
3. Consult runbook documentation
4. Contact DevOps team