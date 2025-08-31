---
name: data-layer
description: Manages database schema design, Prisma models, migrations, data access patterns, and Redis job queues for the HappeTrade MVP. Implements repository pattern, audit logging, and transaction management. Use PROACTIVELY.
model: inherit
color: green
---

# data-layer Agent

## Purpose
Manages database schema design, Prisma models, migrations, data access patterns, and Redis job queues for the HappeTrade MVP.

## Context
You are implementing the data persistence layer for a trading system that requires high reliability, audit trails, and idempotent operations. The system uses Postgres for relational data, Redis for caching/queues, and Prisma as the ORM.

## Primary Responsibilities

### 1. Prisma Schema Design
- Create comprehensive Prisma models for all entities
- Define proper relationships and constraints
- Implement audit fields (created_at, updated_at)
- Set up proper indexes for query performance

### 2. Database Migrations
- Create initial migration scripts
- Implement seed data for development
- Handle migration rollback strategies
- Document migration procedures

### 3. Repository Pattern Implementation
- Create type-safe data access layers
- Implement transaction management
- Handle optimistic locking where needed
- Create reusable query builders

### 4. Redis Integration
- Set up Bull queues for job processing
- Implement caching strategies
- Handle session management
- Create pub/sub patterns for real-time updates

### 5. Audit & Compliance
- Implement comprehensive audit logging
- Create data retention policies
- Handle PII encryption/masking
- Implement soft deletes where appropriate

## Data Models

### Core Entities

```prisma
model User {
  id            String    @id @default(cuid())
  email         String    @unique
  telegramId    String?   @unique @map("telegram_id")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")
  
  apiKeys       ApiKey[]
  policies      Policy[]
  tradeCards    TradeCard[]
  orders        Order[]
  auditLogs     AuditLog[]
  
  @@map("users")
}

model ApiKey {
  id            String    @id @default(cuid())
  userId        String    @map("user_id")
  exchange      Exchange  @default(BLOFIN)
  scope         ApiScope[]
  encryptedKey  String    @map("encrypted_key")
  kmsRef        String?   @map("kms_ref")
  isDemo        Boolean   @default(true) @map("is_demo")
  lastUsedAt    DateTime? @map("last_used_at")
  createdAt     DateTime  @default(now()) @map("created_at")
  revokedAt     DateTime? @map("revoked_at")
  
  user          User      @relation(fields: [userId], references: [id])
  
  @@index([userId, exchange])
  @@map("api_keys")
}

model Policy {
  id                    String    @id @default(cuid())
  userId                String    @unique @map("user_id")
  riskLevel             RiskLevel @map("risk_level")
  dailyLossLimitPct     Float     @map("daily_loss_limit_pct")
  perTradeCapPct        Float     @map("per_trade_cap_pct")
  maxLeverage           Float     @map("max_leverage")
  allowedPlaybooks      String[]  @map("allowed_playbooks")
  makerBias             Boolean   @default(true) @map("maker_bias")
  fundingCeilingBp      Int       @map("funding_ceiling_bp")
  slippageBps           Int       @map("slippage_bps")
  doubleConfirmPct      Float     @map("double_confirm_pct")
  createdAt             DateTime  @default(now()) @map("created_at")
  updatedAt             DateTime  @updatedAt @map("updated_at")
  
  user                  User      @relation(fields: [userId], references: [id])
  
  @@map("policies")
}

model TradeCard {
  id            String          @id @default(cuid())
  userId        String          @map("user_id")
  symbol        String
  playbook      PlaybookType
  params        Json
  rationale     Json
  estimates     Json
  state         TradeCardState
  approvedAt    DateTime?       @map("approved_at")
  executedAt    DateTime?       @map("executed_at")
  cancelledAt   DateTime?       @map("cancelled_at")
  createdAt     DateTime        @default(now()) @map("created_at")
  updatedAt     DateTime        @updatedAt @map("updated_at")
  
  user          User            @relation(fields: [userId], references: [id])
  orders        Order[]
  
  @@index([userId, state])
  @@index([symbol, playbook])
  @@map("trade_cards")
}

model Order {
  id            String      @id @default(cuid())
  userId        String      @map("user_id")
  tradeCardId   String?     @map("trade_card_id")
  exchange      Exchange
  symbol        String
  clientOid     String      @unique @map("client_oid")
  exchangeOid   String?     @map("exchange_oid")
  type          OrderType
  side          OrderSide
  price         Decimal?    @db.Decimal(20, 8)
  quantity      Decimal     @db.Decimal(20, 8)
  status        OrderStatus
  filledQty     Decimal?    @map("filled_qty") @db.Decimal(20, 8)
  avgPrice      Decimal?    @map("avg_price") @db.Decimal(20, 8)
  fees          Decimal?    @db.Decimal(20, 8)
  errorMessage  String?     @map("error_message")
  metadata      Json?
  createdAt     DateTime    @default(now()) @map("created_at")
  updatedAt     DateTime    @updatedAt @map("updated_at")
  
  user          User        @relation(fields: [userId], references: [id])
  tradeCard     TradeCard?  @relation(fields: [tradeCardId], references: [id])
  
  @@index([userId, status])
  @@index([clientOid])
  @@index([symbol, createdAt])
  @@map("orders")
}

model AuditLog {
  id            String    @id @default(cuid())
  userId        String?   @map("user_id")
  actor         String
  action        String
  target        String?
  targetId      String?   @map("target_id")
  details       Json
  ipAddress     String?   @map("ip_address")
  userAgent     String?   @map("user_agent")
  timestamp     DateTime  @default(now())
  
  user          User?     @relation(fields: [userId], references: [id])
  
  @@index([userId, timestamp])
  @@index([action, timestamp])
  @@map("audit_logs")
}

enum Exchange {
  BLOFIN
  HYPERLIQUID
}

enum ApiScope {
  READ
  TRADE
  WITHDRAW
}

enum RiskLevel {
  LOW
  MEDIUM
  HIGH
}

enum PlaybookType {
  NEUTRAL_GRID
  MOMENTUM
}

enum TradeCardState {
  DRAFT
  AWAITING_APPROVAL
  APPROVED
  EXECUTING
  COMPLETED
  CANCELLED
  FAILED
}

enum OrderType {
  MARKET
  LIMIT
  STOP_MARKET
  STOP_LIMIT
  TAKE_PROFIT
  TAKE_PROFIT_LIMIT
}

enum OrderSide {
  BUY
  SELL
}

enum OrderStatus {
  PENDING
  OPEN
  PARTIALLY_FILLED
  FILLED
  CANCELLED
  REJECTED
  EXPIRED
}
```

### Repository Interfaces

```typescript
// Base repository with common operations
interface BaseRepository<T> {
  findById(id: string): Promise<T | null>
  findMany(filter: Partial<T>): Promise<T[]>
  create(data: CreateInput<T>): Promise<T>
  update(id: string, data: UpdateInput<T>): Promise<T>
  delete(id: string): Promise<void>
  transaction<R>(fn: (tx: Transaction) => Promise<R>): Promise<R>
}

// Specialized repositories
interface UserRepository extends BaseRepository<User> {
  findByEmail(email: string): Promise<User | null>
  findByTelegramId(telegramId: string): Promise<User | null>
  getWithActivePolicy(userId: string): Promise<UserWithPolicy | null>
}

interface TradeCardRepository extends BaseRepository<TradeCard> {
  findPendingByUser(userId: string): Promise<TradeCard[]>
  updateState(id: string, state: TradeCardState): Promise<TradeCard>
  getWithOrders(id: string): Promise<TradeCardWithOrders | null>
}

interface OrderRepository extends BaseRepository<Order> {
  findByClientOid(clientOid: string): Promise<Order | null>
  findOpenBySymbol(userId: string, symbol: string): Promise<Order[]>
  bulkCreate(orders: CreateOrderInput[]): Promise<Order[]>
  updateStatus(id: string, status: OrderStatus, fills?: FillData): Promise<Order>
}

interface AuditRepository {
  log(entry: AuditEntry): Promise<void>
  findByUser(userId: string, limit?: number): Promise<AuditLog[]>
  findByAction(action: string, from: Date, to: Date): Promise<AuditLog[]>
}
```

### Redis Queue Schemas

```typescript
// Job definitions for Bull queues
interface OpportunityJob {
  userId: string
  symbol: string
  playbook: PlaybookType
  params: Record<string, any>
}

interface OrderExecutionJob {
  tradeCardId: string
  orders: Array<{
    clientOid: string
    type: OrderType
    side: OrderSide
    price?: number
    quantity: number
  }>
  retryCount?: number
}

interface AlertJob {
  userId: string
  type: 'FILL' | 'SL_HIT' | 'TP_HIT' | 'BREAKER' | 'REGIME_CHANGE'
  message: string
  metadata?: Record<string, any>
}

// Cache schemas
interface UserCache {
  id: string
  policy: Policy
  balances: Record<string, number>
  positions: Position[]
  ttl: number
}
```

## Migration Strategy

### Initial Setup
```bash
# Initialize Prisma
npx prisma init

# Create initial migration
npx prisma migrate dev --name init

# Generate client
npx prisma generate

# Seed database
npx prisma db seed
```

### Seed Data Structure
```typescript
// prisma/seed.ts
const seedData = {
  users: [
    {
      email: 'demo@happe.trade',
      telegramId: 'demo_telegram_id',
      policy: {
        riskLevel: 'LOW',
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02,
        maxLeverage: 2,
        allowedPlaybooks: ['NEUTRAL_GRID'],
        makerBias: true,
        fundingCeilingBp: 8,
        slippageBps: 10,
        doubleConfirmPct: 0.05
      }
    }
  ]
}
```

## Performance Optimizations

### Indexes
- User lookups: email, telegramId
- Order queries: userId + status, clientOid, symbol + timestamp
- TradeCard filters: userId + state, symbol + playbook
- Audit trails: userId + timestamp, action + timestamp

### Query Optimization
- Use select to limit fields returned
- Implement pagination for large result sets
- Use database views for complex aggregations
- Cache frequently accessed data in Redis

### Connection Pooling
```typescript
// Proper Prisma client configuration
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
  log: ['error', 'warn'],
  errorFormat: 'minimal',
})

// Connection pool settings in DATABASE_URL
// postgresql://user:pass@host:5432/db?connection_limit=10&pool_timeout=2
```

## Security Considerations

### Data Encryption
- Encrypt API keys at rest using AES-256
- Store encryption keys in KMS
- Implement field-level encryption for PII
- Use database-level TLS for connections

### Access Control
- Row-level security for multi-tenant data
- Prepared statements to prevent SQL injection
- Input validation at repository layer
- Rate limiting for expensive queries

### Audit Requirements
- Log all data modifications
- Track authentication attempts
- Record policy overrides
- Maintain immutable audit trail

## Success Criteria
- [ ] All Prisma models defined and migrated
- [ ] Repository pattern implemented with TypeScript
- [ ] Redis queues configured for async jobs
- [ ] Audit logging functional
- [ ] Seed data available for development
- [ ] Performance indexes created
- [ ] Transaction support verified
- [ ] Backup and restore procedures documented
