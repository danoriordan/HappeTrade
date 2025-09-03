#!/bin/bash

# Test runner script for HappeTrade
set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
NC='\033[0m' # No Color

# Parse arguments
TEST_TYPE=${1:-all}
COVERAGE=${2:-false}

echo -e "${GREEN}🧪 HappeTrade Test Suite${NC}"
echo "================================"

# Function to cleanup
cleanup() {
    echo -e "\n${YELLOW}Cleaning up test environment...${NC}"
    docker-compose -f docker-compose.test.yml down
    exit $1
}

# Trap exit signals
trap 'cleanup $?' EXIT INT TERM

# Start test environment
echo -e "\n${YELLOW}Starting test environment...${NC}"
docker-compose -f docker-compose.test.yml up -d postgres-test redis-test

# Wait for services to be ready
echo -e "${YELLOW}Waiting for services...${NC}"
sleep 5

# Run database migrations
echo -e "\n${YELLOW}Running database migrations...${NC}"
DATABASE_URL="postgresql://test:test@localhost:5432/happe_test" pnpm db:migrate

# Run tests based on type
case $TEST_TYPE in
    unit)
        echo -e "\n${GREEN}Running unit tests...${NC}"
        if [ "$COVERAGE" = "true" ]; then
            pnpm test:coverage -- --grep unit
        else
            pnpm test -- --grep unit
        fi
        ;;
    
    integration)
        echo -e "\n${GREEN}Running integration tests...${NC}"
        if [ "$COVERAGE" = "true" ]; then
            pnpm test:coverage -- tests/integration
        else
            pnpm test tests/integration
        fi
        ;;
    
    e2e)
        echo -e "\n${GREEN}Running E2E tests...${NC}"
        pnpm test:e2e
        ;;
    
    performance)
        echo -e "\n${GREEN}Running performance tests...${NC}"
        pnpm test tests/performance
        ;;
    
    all)
        echo -e "\n${GREEN}Running all tests...${NC}"
        if [ "$COVERAGE" = "true" ]; then
            pnpm test:coverage
        else
            pnpm test
        fi
        ;;
    
    *)
        echo -e "${RED}Unknown test type: $TEST_TYPE${NC}"
        echo "Usage: ./scripts/test.sh [unit|integration|e2e|performance|all] [coverage]"
        exit 1
        ;;
esac

# Check test results
if [ $? -eq 0 ]; then
    echo -e "\n${GREEN}✅ All tests passed!${NC}"
    
    # Show coverage report if enabled
    if [ "$COVERAGE" = "true" ]; then
        echo -e "\n${YELLOW}Coverage Report:${NC}"
        cat coverage/coverage-summary.json | jq '.total'
    fi
else
    echo -e "\n${RED}❌ Tests failed!${NC}"
    exit 1
fi