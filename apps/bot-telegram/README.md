# HappeTrade Telegram Bot

The primary user interface for HappeTrade, providing trade approvals, alerts, and portfolio management through Telegram.

## Features

- **Trade Card Approvals**: Rich inline keyboards for approve/reject/simulate flows
- **Real-time Alerts**: Fill notifications, SL/TP hits, circuit breaker trips
- **Portfolio Management**: View positions, P&L, and trade history
- **Risk Policy**: Configure and manage risk parameters
- **Emergency Controls**: /panic command for immediate position closure
- **Multi-language Support**: i18n ready with language selection
- **Session Management**: Redis-backed sessions with rate limiting

## Setup

1. Create a bot with [@BotFather](https://t.me/botfather)
2. Copy `.env.example` to `.env` and add your bot token
3. Install dependencies: `pnpm install`
4. Run database migrations: `pnpm db:migrate`
5. Start the bot: `pnpm dev:bot`

## Commands

- `/start` - Begin onboarding flow
- `/connect` - Connect exchange account
- `/policy` - View/edit risk policy
- `/status` - Portfolio status
- `/opportunities` - View trade opportunities
- `/positions` - Current positions
- `/history` - Trade history
- `/panic` - Emergency close all
- `/help` - Help documentation
- `/settings` - Bot preferences

## Development

```bash
# Run in development mode (polling)
pnpm dev

# Run tests
pnpm test

# Type checking
pnpm typecheck

# Linting
pnpm lint
```

## Production

```bash
# Build
pnpm build

# Run with webhook mode
BOT_MODE=webhook pnpm start
```

## Architecture

- **Framework**: grammY with conversation support
- **Session Storage**: Redis with automatic expiry
- **Database**: PostgreSQL via Prisma
- **Rate Limiting**: Per-user request throttling
- **Alerts**: Redis pub/sub for real-time events

## Webhook Setup

For production, configure webhook mode:

1. Set `BOT_MODE=webhook` in environment
2. Configure `WEBHOOK_URL` to your API endpoint
3. Set `WEBHOOK_SECRET` for request validation
4. The API gateway will handle webhook requests

## Security

- API credentials are encrypted at rest
- Secret messages are auto-deleted
- Session-based authentication
- Rate limiting prevents abuse
- Panic codes for emergency stops

## Monitoring

The bot logs all activities with structured logging:
- User commands and interactions
- Trade approvals and executions
- Alert deliveries
- Error tracking

## Testing

```bash
# Unit tests
pnpm test:unit

# Integration tests
pnpm test:integration

# E2E tests (requires bot token)
pnpm test:e2e
```