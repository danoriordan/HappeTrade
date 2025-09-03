# HappeTrade API Integration Tests

## Overview

Comprehensive test suite for the HappeTrade trading execution pipeline, ensuring reliability from trade approval through execution on Blofin exchange.

## Test Structure

```
tests/
├── setup.ts                    # Global test setup and utilities
├── utils/
│   └── factories.ts           # Test data factories
├── fixtures/
│   └── blofin-mock.ts        # Mock Blofin exchange API
├── integration/
│   ├── execution-pipeline.test.ts  # End-to-end execution flow
│   ├── queue-processing.test.ts    # Queue job processing
│   └── error-scenarios.test.ts     # Error handling & recovery
└── performance/
    └── load.test.ts          # Performance & load testing
```

## Running Tests

### Prerequisites

1. Start test environment:
```bash
docker-compose -f docker-compose.test.yml up -d
```

2. Run database migrations:
```bash
DATABASE_URL="postgresql://test:test@localhost:5432/happe_test" pnpm db:migrate
```

### Test Commands

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Run specific test suites
pnpm test:unit              # Unit tests only
pnpm test:integration       # Integration tests
pnpm test:e2e              # End-to-end tests
pnpm test:performance      # Performance tests

# Watch mode for development
pnpm test:watch

# CI mode with coverage report
pnpm test:ci
```

### Using the Test Script

```bash
# Run all tests with Docker setup
./scripts/test.sh all

# Run integration tests with coverage
./scripts/test.sh integration coverage

# Run specific test type
./scripts/test.sh unit|integration|e2e|performance [coverage]
```

## Test Coverage

### Critical Paths Tested

1. **Trade Approval Flow**
   - Trade card creation
   - Risk validation
   - Queue job creation
   - Order execution
   - Status updates

2. **Queue Processing**
   - MARKET orders
   - LIMIT orders
   - GRID strategies
   - CANCEL operations
   - PANIC procedures

3. **Error Scenarios**
   - Exchange API failures
   - Network timeouts
   - Insufficient balance
   - Database failures
   - Redis disconnection

4. **Idempotency**
   - Duplicate request prevention
   - Client order ID deduplication
   - Job retry safety

### Coverage Requirements

- Lines: 80%
- Functions: 80%
- Branches: 75%
- Statements: 80%

## Mock Exchange API

The `BlofinMock` class provides:
- Simulated order placement
- Partial/full fill simulation
- Balance tracking
- Position management
- Error scenario simulation
- Market condition simulation

## Test Utilities

### Factory Functions
```typescript
// Create test user
const user = TestFactory.createUser()

// Create trade card
const tradeCard = TestFactory.createTradeCard(userId, {
  state: 'AWAITING_APPROVAL'
})

// Create policy
const policy = TestFactory.createPolicy(userId, {
  riskLevel: 'LOW'
})
```

### Assertions
```typescript
TestAssertions.assertTradeCardValid(tradeCard)
TestAssertions.assertOrderValid(order)
TestAssertions.assertJobValid(job)
TestAssertions.assertExecutionValid(execution)
```

## CI/CD Integration

Tests run automatically on:
- Push to main/develop branches
- Pull requests to main
- Manual workflow dispatch

GitHub Actions workflow:
- Runs unit and integration tests in parallel
- Generates coverage reports
- Archives test results
- Runs E2E tests after unit/integration pass

## Debugging Tests

### Enable Debug Logging
```bash
DEBUG=true pnpm test
```

### Run Single Test File
```bash
pnpm test tests/integration/execution-pipeline.test.ts
```

### Run Specific Test
```bash
pnpm test -t "should execute complete approval flow"
```

### View Coverage Report
```bash
pnpm test:coverage
open coverage/index.html
```

## Best Practices

1. **Test Isolation**: Each test runs in isolation with clean database/Redis state
2. **Deterministic**: Tests use fixed seeds and mocks for reproducibility
3. **Fast Execution**: Target < 2 minutes for full suite
4. **Clear Assertions**: Use descriptive test names and specific assertions
5. **Error Testing**: Always test both success and failure paths

## Troubleshooting

### Tests Failing Locally

1. Ensure Docker services are running:
```bash
docker-compose -f docker-compose.test.yml ps
```

2. Reset test database:
```bash
docker-compose -f docker-compose.test.yml down -v
docker-compose -f docker-compose.test.yml up -d
```

3. Check environment variables:
```bash
cat .env.test
```

### Flaky Tests

- Increase timeouts in `vitest.config.ts`
- Check for race conditions in async code
- Ensure proper test cleanup in `afterEach`
- Use `waitFor` helpers for async assertions

### Coverage Issues

- Check excluded paths in `vitest.config.ts`
- Ensure all source files are imported
- Run `pnpm test:coverage -- --ui` for visual coverage browser