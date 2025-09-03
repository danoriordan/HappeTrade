#!/bin/bash

# HappeTrade Database Restore Script
# Version: 1.0.0
# Usage: ./scripts/restore-database.sh <backup-file> [environment]

set -e

# Configuration
BACKUP_FILE=$1
ENVIRONMENT=${2:-development}
BACKUP_DIR="./backups"
TEMP_DIR="/tmp/happetrade_restore_$$"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if backup file provided
if [ -z "$BACKUP_FILE" ]; then
    echo -e "${RED}Error: No backup file specified${NC}"
    echo "Usage: $0 <backup-file> [environment]"
    echo "Example: $0 ./backups/happetrade_dev_v1.0.0-alpha.1_20250903_120000.tar.gz development"
    exit 1
fi

# Check if backup file exists
if [ ! -f "$BACKUP_FILE" ]; then
    echo -e "${RED}Error: Backup file not found: $BACKUP_FILE${NC}"
    exit 1
fi

echo -e "${GREEN}=== HappeTrade Database Restore ===${NC}"
echo "Backup file: $BACKUP_FILE"
echo "Environment: $ENVIRONMENT"
echo ""

# Load environment-specific configuration
if [ "$ENVIRONMENT" == "production" ]; then
    echo -e "${RED}WARNING: You are about to restore to PRODUCTION!${NC}"
    read -p "Are you absolutely sure? Type 'yes' to continue: " confirmation
    if [ "$confirmation" != "yes" ]; then
        echo "Restore cancelled."
        exit 1
    fi
    
    DB_HOST=${PROD_DB_HOST:-localhost}
    DB_PORT=${PROD_DB_PORT:-5432}
    DB_NAME=${PROD_DB_NAME:-happetrade}
    DB_USER=${PROD_DB_USER:-postgres}
elif [ "$ENVIRONMENT" == "staging" ]; then
    DB_HOST=${STAGING_DB_HOST:-localhost}
    DB_PORT=${STAGING_DB_PORT:-5432}
    DB_NAME=${STAGING_DB_NAME:-happetrade_staging}
    DB_USER=${STAGING_DB_USER:-postgres}
else
    # Development
    DB_HOST=${DEV_DB_HOST:-localhost}
    DB_PORT=${DEV_DB_PORT:-5433}
    DB_NAME=${DEV_DB_NAME:-happetrade_dev}
    DB_USER=${DEV_DB_USER:-happetrade}
fi

# Create temp directory
mkdir -p "$TEMP_DIR"

echo -e "${YELLOW}Extracting backup...${NC}"

# Extract backup
tar -xzf "$BACKUP_FILE" -C "$TEMP_DIR"

# Find SQL file
SQL_FILE=$(find "$TEMP_DIR" -name "*.sql" -type f | head -1)
METADATA_FILE=$(find "$TEMP_DIR" -name "*_metadata.json" -type f | head -1)

if [ -z "$SQL_FILE" ]; then
    echo -e "${RED}Error: No SQL file found in backup${NC}"
    rm -rf "$TEMP_DIR"
    exit 1
fi

echo -e "${GREEN}✓ Backup extracted${NC}"

# Display metadata if available
if [ -f "$METADATA_FILE" ]; then
    echo ""
    echo "Backup metadata:"
    cat "$METADATA_FILE" | python3 -m json.tool 2>/dev/null || cat "$METADATA_FILE"
    echo ""
fi

# Create backup of current database before restore
echo -e "${YELLOW}Creating safety backup of current database...${NC}"
SAFETY_BACKUP="./backups/pre_restore_${ENVIRONMENT}_$(date +%Y%m%d_%H%M%S).sql"
mkdir -p "$(dirname "$SAFETY_BACKUP")"

if command -v pg_dump &> /dev/null; then
    PGPASSWORD=${DB_PASSWORD:-happetrade123} pg_dump \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        --clean \
        --if-exists \
        --no-owner \
        --no-privileges \
        > "$SAFETY_BACKUP" 2>/dev/null || true
else
    docker exec -t happetrade-postgres pg_dump \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        --clean \
        --if-exists \
        --no-owner \
        --no-privileges \
        > "$SAFETY_BACKUP" 2>/dev/null || true
fi

if [ -f "$SAFETY_BACKUP" ]; then
    echo -e "${GREEN}✓ Safety backup created: $SAFETY_BACKUP${NC}"
else
    echo -e "${YELLOW}Warning: Could not create safety backup${NC}"
fi

# Confirm restore
echo ""
echo -e "${YELLOW}Ready to restore database${NC}"
echo "This will DROP and RECREATE all tables in $DB_NAME"
read -p "Continue? (y/n): " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Restore cancelled."
    rm -rf "$TEMP_DIR"
    exit 1
fi

echo -e "${YELLOW}Restoring database...${NC}"

# Perform restore
if command -v psql &> /dev/null; then
    PGPASSWORD=${DB_PASSWORD:-happetrade123} psql \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        -f "$SQL_FILE" \
        > /dev/null 2>&1
    
    RESTORE_EXIT_CODE=$?
else
    # Use Docker for restore
    cat "$SQL_FILE" | docker exec -i happetrade-postgres psql \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        > /dev/null 2>&1
    
    RESTORE_EXIT_CODE=$?
fi

if [ $RESTORE_EXIT_CODE -eq 0 ]; then
    echo -e "${GREEN}✓ Database restored successfully${NC}"
else
    echo -e "${RED}Error during restore (exit code: $RESTORE_EXIT_CODE)${NC}"
    echo "You may need to manually inspect and fix the database"
    echo "Safety backup available at: $SAFETY_BACKUP"
fi

# Clean up temp directory
rm -rf "$TEMP_DIR"

# Run Prisma migrations to ensure schema is up to date
echo ""
echo -e "${YELLOW}Running Prisma migrations...${NC}"
cd "$(dirname "$0")/.."
pnpm db:migrate || true
pnpm db:generate || true

echo ""
echo -e "${GREEN}=== Restore Complete ===${NC}"
echo ""
echo "Next steps:"
echo "1. Verify data integrity"
echo "2. Check application connectivity"
echo "3. Test critical functions"

if [ "$ENVIRONMENT" == "production" ]; then
    echo ""
    echo -e "${YELLOW}PRODUCTION RESTORE CHECKLIST:${NC}"
    echo "[ ] Verify user authentication works"
    echo "[ ] Check API endpoints respond correctly"
    echo "[ ] Confirm admin panel loads"
    echo "[ ] Test critical business flows"
    echo "[ ] Monitor error logs"
fi