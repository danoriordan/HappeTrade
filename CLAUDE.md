# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**HappeTrade MVP** - A minimal, safe-by-default, human-approved trade workflow on Blofin with Telegram approvals and simple opportunity generation.

### MVP Scope

**Included:**
- Onboarding: Connect Blofin (read-only → trading), set Guardrails (risk policy), link Telegram
- Opportunity Cards: Two playbooks - Neutral Grid and Directional Momentum
- Approvals: Telegram inline (Simulate → Pick Amount → Confirm)
- Execution: Blofin demo → prod; idempotent order flow; SL/TP
- Monitoring: Fills, SL/TP, breaker trips; `/panic` command

**Excluded (v0):** Multi-venue routing, backtesting UI, voice, screenshot parsing, copy trading

## Repository Structure

```
repo/
  apps/
    api/                # Fastify REST + webhooks + OpenAPI
    bot-telegram/       # Telegram webhook worker (grammY/Telegraf)
    opp-engine/         # Simple signal generator (cron/stream)
    executor/           # Submits orders via adapters + tracks status
  packages/
    core-policy/        # Guardrails: policy schema + checks + fee math
    adapters-blofin/    # Blofin REST/WS client + demo/prod switch
    shared-schemas/     # zod/openapi schemas for TradeCard, Policy, Orders
    shared-utils/       # idempotency keys, logger, errors, retries
  infra/
    docker-compose.yml
    prisma/             # Postgres models + migrations
```

## Development Commands

```bash
# Initial setup
pnpm install

# Development
pnpm dev                # Run all services in dev mode
pnpm dev:api           # Run API service only
pnpm dev:bot           # Run Telegram bot only
pnpm dev:engine        # Run opportunity engine only
pnpm dev:executor      # Run executor only

# Database
pnpm db:migrate        # Run Prisma migrations
pnpm db:generate       # Generate Prisma client
pnpm db:studio         # Open Prisma Studio

# Testing
pnpm test              # Run all tests
pnpm test:unit         # Run unit tests only
pnpm test:e2e          # Run E2E tests
pnpm test:coverage     # Generate coverage report

# Code quality
pnpm lint              # Run ESLint
pnpm format            # Run Prettier
pnpm typecheck         # Run TypeScript type checking

# Build
pnpm build             # Build all packages
pnpm build:api         # Build API only

# Docker
docker-compose up      # Start Postgres + Redis
docker-compose down    # Stop services
```

## System Architecture

### Core Components

1. **API Gateway (Node + Fastify)** - REST + Webhooks, RBAC, OpenAPI
2. **Risk Manager (TS lib)** - Enforce Guardrails, fee math, leverage/size checks
3. **Blofin Adapter (TS)** - REST/WS client, demo+prod envs, idempotent order submit, TPSL support
4. **Opportunity Engine (TS worker)** - Rules engine for Neutral Grid and Momentum strategies
5. **HITL Service (Telegram)** - Inline keyboards for approve/decline/edit/confirm/panic
6. **Storage** - Postgres (metadata, audit), Redis (jobs/state)

### Core Flows

1. Opportunity → Risk Check → TradeCard(state=awaiting_approval) → Telegram
2. Approval → Order Plan → Execute (Blofin) → Feedback → Monitor
3. `/panic` → Cancel open + market close residuals

## Data Models

### Database Tables (Prisma)
- `users` - User accounts with Telegram integration
- `api_keys` - Exchange API keys with scope and KMS references
- `policy` - Risk policy rules per user
- `trade_cards` - Trade opportunities and their states
- `orders` - Order history and status tracking
- `audit` - Complete audit trail

### Key Schemas

**Policy Schema:**
```json
{
  "risk_level": "low|medium|high",
  "daily_loss_limit_pct": 0.02,
  "per_trade_cap_pct": 0.02,
  "max_leverage": 2,
  "allowed_playbooks": ["neutral_grid", "momentum"],
  "maker_bias": true,
  "funding_ceiling_bp": 8,
  "slippage_bps": 10,
  "require_double_confirm_above_pct": 0.05
}
```

**TradeCard Schema:**
```json
{
  "id": "tc_x",
  "symbol": "JUPUSDT",
  "playbook": "neutral_grid|momentum",
  "params": {
    "range": [0.42, 0.75],
    "grids": 60,
    "spacing": "geometric",
    "leverage": 2.5,
    "sl": 0.38,
    "tp": 0.78
  },
  "rationale": {
    "regime": "sideways",
    "atr": 0.012,
    "funding": 0.0
  },
  "estimates": {
    "per_grid_net_pct": 0.35,
    "margin_needed": 220
  },
  "state": "awaiting_approval"
}
```

## Implementation Guidelines

### Blofin Adapter Requirements
- HMAC authentication with clock skew tolerance
- Demo/prod environment switching
- Idempotent order submission using client OIDs
- WebSocket connection with automatic reconnection
- Symbol filter enforcement (precision, minNotional)
- Batch order support with venue caps

### Risk Management
- Size validation: `size ≤ per_trade_cap_pct * liquid_equity`
- Leverage caps: `leverage ≤ max_leverage`
- Fee analysis: Ensure `per_grid_pct > maker_fee + buffer`
- Funding rate monitoring with ceiling alerts
- Circuit breakers for spread/slippage limits

### Telegram Bot Flow
1. Opportunity Card presentation with inline keyboards
2. Amount selection with quick picks (1%, 2%, 3%, Custom)
3. Oversize warnings for positions > 5% of portfolio
4. Final confirmation with panic code
5. Real-time alerts for SL/TP hits and regime changes

### Order Execution

**Neutral Grid Strategy:**
1. Set isolated margin mode with appropriate leverage
2. Build geometric grid levels with proper spacing
3. Submit post-only limit orders in batches
4. Place SL/TP orders (exchange-native preferred)
5. Recycle edge orders on fills

**Momentum Strategy:**
- Entry: Limit-to-market with slippage cap
- Exit: TP ladder with hard stop loss

## Security & Best Practices

- Store API keys in KMS or dotenv-vault (dev only)
- Server-side request signing only
- IP binding for API keys when possible
- Audit trail for all actions
- No secrets in logs or commits
- Explicit demo/prod toggle per user
- Double confirmation for high-risk trades

## Testing Strategy

- Unit tests with Jest/Vitest
- E2E tests with Playwright for Telegram flows
- Contract tests using recorded fixtures for exchange APIs
- Idempotency testing for order submission
- Rollback tests for failure scenarios

## Definition of Done (v0)

- End-to-end flow: Opportunity → Telegram approve → Blofin demo order → Feedback → `/panic` works
- Guardrails enforced by default with explicit override flow
- Idempotent execution with retry safety
- Complete audit trail
- Minimal metrics: maker ratio, slippage, P&L snapshots

## Risk Mitigations

- **API quirks/rate limits**: Record/replay tests, batch size clamping
- **Precision errors**: Always read filters, consistent rounding
- **Duplicate execution**: Idempotency keys + deduplication
- **User overrides**: Gated with typed confirmation, full logging
- **Key security**: KMS in production, least-privilege access

## Launch Checklist

- [ ] Production keys stored in KMS
- [ ] Demo/prod flag explicit per user
- [ ] Logs exclude secrets; minimal PII
- [ ] Runbook for exchange outages and cancel-all procedures
- [ ] Legal disclaimers and user approval requirements