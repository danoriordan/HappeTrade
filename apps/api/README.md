# HappeTrade API

Production-ready REST API for HappeTrade - Human-approved trade workflow on Blofin with Telegram approvals.

## Features

- **🔐 Authentication & Authorization**: JWT-based authentication with role-based access control (RBAC)
- **📊 REST Endpoints**: Complete CRUD operations for users, policies, trade cards, orders, and audit logs
- **🔌 WebSocket Support**: Real-time updates for trades, orders, and market data
- **🪝 Webhook Handlers**: Secure webhook processing for Telegram bot and Blofin exchange
- **📚 OpenAPI Documentation**: Auto-generated Swagger UI documentation
- **⚡ Performance**: Built with Fastify for high performance
- **🛡️ Security**: Rate limiting, CORS, helmet, and request validation
- **🔄 Idempotency**: Support for idempotent API operations
- **📝 Audit Trail**: Complete audit logging for all operations

## Architecture

```
src/
├── config/         # Configuration and environment validation
├── middleware/     # Custom middleware (idempotency, validation)
├── plugins/        # Fastify plugins (auth, prisma, redis, error handling)
├── routes/         # API route handlers
│   ├── auth/       # Authentication endpoints
│   ├── users/      # User management
│   ├── policies/   # Risk policy management
│   ├── trade-cards/# Trade card operations
│   ├── orders/     # Order management
│   ├── audit/      # Audit log queries
│   ├── webhooks/   # Webhook handlers
│   └── websocket/  # WebSocket connections
├── utils/          # Utility functions
├── types/          # TypeScript type definitions
└── test/           # Test files
```

## Quick Start

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- Redis 6+
- pnpm 8+

### Installation

```bash
# Install dependencies
pnpm install

# Copy environment variables
cp .env.example .env

# Update .env with your configuration
```

### Development

```bash
# Run in development mode with hot reload
pnpm dev

# Run tests
pnpm test

# Run tests with coverage
pnpm test:coverage

# Type checking
pnpm typecheck

# Linting
pnpm lint
```

### Production

```bash
# Build the application
pnpm build

# Start production server
pnpm start
```

## API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - Login with email/password
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - Logout and revoke tokens

### Users
- `GET /api/v1/users/me` - Get current user profile
- `PATCH /api/v1/users/me` - Update current user
- `POST /api/v1/users/me/change-password` - Change password
- `GET /api/v1/users/me/api-keys` - List API keys
- `POST /api/v1/users/me/api-keys` - Create API key
- `DELETE /api/v1/users/me/api-keys/:id` - Revoke API key

### Policies
- `GET /api/v1/policies/me` - Get user's risk policy
- `PATCH /api/v1/policies/me` - Update risk policy
- `POST /api/v1/policies/me/reset` - Reset to defaults
- `POST /api/v1/policies/validate` - Validate policy settings

### Trade Cards
- `GET /api/v1/trade-cards` - List trade cards
- `GET /api/v1/trade-cards/:id` - Get trade card details
- `POST /api/v1/trade-cards/:id/approve` - Approve trade card
- `POST /api/v1/trade-cards/:id/reject` - Reject trade card
- `POST /api/v1/trade-cards/:id/cancel` - Cancel trade card
- `GET /api/v1/trade-cards/stats/summary` - Get statistics

### Orders
- `GET /api/v1/orders` - List orders
- `GET /api/v1/orders/:id` - Get order details
- `POST /api/v1/orders` - Create order
- `POST /api/v1/orders/:id/cancel` - Cancel order
- `GET /api/v1/orders/stats/summary` - Get statistics

### Audit
- `GET /api/v1/audit` - List audit logs
- `GET /api/v1/audit/:id` - Get audit log details
- `GET /api/v1/audit/summary` - Get audit summary
- `GET /api/v1/audit/export` - Export as CSV

### Webhooks
- `POST /webhook/telegram` - Telegram bot webhook
- `POST /webhook/blofin` - Blofin exchange webhook
- `POST /webhook/test` - Test webhook endpoint

### WebSocket
- `WS /ws` - WebSocket connection for real-time updates

### Health
- `GET /health` - Basic health check
- `GET /health/ready` - Readiness probe
- `GET /health/live` - Liveness probe

## WebSocket Events

### Subscription Channels
- `orders` - Order updates
- `trade_cards` - Trade card updates
- `fills` - Order fills
- `positions` - Position updates
- `alerts` - System alerts
- `market_data` - Market data updates

### Message Format
```json
{
  "type": "subscribe",
  "channel": "orders"
}
```

## Security

### Authentication Methods
1. **Bearer Token**: JWT in Authorization header
2. **API Key**: X-API-Key header for service-to-service

### Rate Limiting
- Default: 100 requests per minute
- Configurable per endpoint and user role

### Webhook Verification
- HMAC signature verification for all webhooks
- Timestamp validation to prevent replay attacks

## Environment Variables

See `.env.example` for all configuration options.

Key variables:
- `JWT_SECRET` - Secret for JWT signing (min 32 chars)
- `DATABASE_URL` - PostgreSQL connection string
- `REDIS_URL` - Redis connection string
- `TELEGRAM_WEBHOOK_SECRET` - Secret for Telegram webhooks
- `BLOFIN_WEBHOOK_SECRET` - Secret for Blofin webhooks

## Testing

```bash
# Run unit tests
pnpm test

# Run specific test file
pnpm test src/test/server.test.ts

# Run with coverage
pnpm test:coverage

# Watch mode
pnpm test:watch
```

## Documentation

API documentation is available at:
- Swagger UI: `http://localhost:3000/documentation`
- OpenAPI JSON: `http://localhost:3000/documentation/json`

## Monitoring

### Health Checks
- `/health` - Basic health status
- `/health/ready` - Database and Redis connectivity
- `/health/live` - Process liveness

### Metrics
When `METRICS_ENABLED=true`, metrics are collected for:
- Request count and latency
- Error rates
- Database query performance
- Redis operations
- WebSocket connections

## Production Deployment

### Environment Setup
1. Set `NODE_ENV=production`
2. Use strong secrets for JWT and session
3. Configure proper CORS origins
4. Enable HTTPS termination
5. Set up monitoring and alerting

### Database Migrations
```bash
# Run migrations
cd ../../infra && pnpm db:migrate

# Generate Prisma client
pnpm db:generate
```

### Security Checklist
- [ ] Strong JWT secret (min 32 chars)
- [ ] Secure session secret
- [ ] HTTPS only in production
- [ ] Rate limiting enabled
- [ ] CORS properly configured
- [ ] Webhook secrets configured
- [ ] API keys stored securely
- [ ] Audit logging enabled
- [ ] Error messages don't leak sensitive info

## Troubleshooting

### Common Issues

1. **Database Connection Failed**
   - Check DATABASE_URL is correct
   - Ensure PostgreSQL is running
   - Verify network connectivity

2. **Redis Connection Failed**
   - Check REDIS_URL is correct
   - Ensure Redis is running
   - Check firewall rules

3. **JWT Verification Failed**
   - Ensure JWT_SECRET matches across services
   - Check token expiration
   - Verify token format

4. **Webhook Signature Invalid**
   - Verify webhook secrets match
   - Check timestamp is within tolerance
   - Ensure body parsing is raw for webhooks

## License

Proprietary - All rights reserved