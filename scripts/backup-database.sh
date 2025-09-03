#!/bin/bash

# HappeTrade Database Backup Script
# Version: 1.0.0
# Usage: ./scripts/backup-database.sh [environment]

set -e

# Configuration
ENVIRONMENT=${1:-development}
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="./backups"
VERSION_TAG="v1.0.0-alpha.1"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

echo -e "${GREEN}=== HappeTrade Database Backup ===${NC}"
echo "Environment: $ENVIRONMENT"
echo "Version: $VERSION_TAG"
echo "Timestamp: $TIMESTAMP"
echo ""

# Load environment-specific configuration
if [ "$ENVIRONMENT" == "production" ]; then
    DB_HOST=${PROD_DB_HOST:-localhost}
    DB_PORT=${PROD_DB_PORT:-5432}
    DB_NAME=${PROD_DB_NAME:-happetrade}
    DB_USER=${PROD_DB_USER:-postgres}
    BACKUP_NAME="happetrade_prod_${VERSION_TAG}_${TIMESTAMP}"
elif [ "$ENVIRONMENT" == "staging" ]; then
    DB_HOST=${STAGING_DB_HOST:-localhost}
    DB_PORT=${STAGING_DB_PORT:-5432}
    DB_NAME=${STAGING_DB_NAME:-happetrade_staging}
    DB_USER=${STAGING_DB_USER:-postgres}
    BACKUP_NAME="happetrade_staging_${VERSION_TAG}_${TIMESTAMP}"
else
    # Development
    DB_HOST=${DEV_DB_HOST:-localhost}
    DB_PORT=${DEV_DB_PORT:-5433}
    DB_NAME=${DEV_DB_NAME:-happetrade_dev}
    DB_USER=${DEV_DB_USER:-happetrade}
    BACKUP_NAME="happetrade_dev_${VERSION_TAG}_${TIMESTAMP}"
fi

# Backup file paths
SQL_FILE="${BACKUP_DIR}/${BACKUP_NAME}.sql"
TAR_FILE="${BACKUP_DIR}/${BACKUP_NAME}.tar.gz"
METADATA_FILE="${BACKUP_DIR}/${BACKUP_NAME}_metadata.json"

echo -e "${YELLOW}Creating backup...${NC}"

# Create SQL dump
if command -v pg_dump &> /dev/null; then
    PGPASSWORD=${DB_PASSWORD:-happetrade123} pg_dump \
        -h "$DB_HOST" \
        -p "$DB_PORT" \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        --clean \
        --if-exists \
        --verbose \
        --no-owner \
        --no-privileges \
        > "$SQL_FILE"
    
    echo -e "${GREEN}✓ SQL dump created${NC}"
else
    # Fallback to Docker if pg_dump not available
    echo -e "${YELLOW}Using Docker for backup...${NC}"
    docker exec -t happetrade-postgres pg_dump \
        -U "$DB_USER" \
        -d "$DB_NAME" \
        --clean \
        --if-exists \
        --no-owner \
        --no-privileges \
        > "$SQL_FILE"
    
    echo -e "${GREEN}✓ SQL dump created via Docker${NC}"
fi

# Get database statistics
if [ "$ENVIRONMENT" == "development" ] && command -v docker &> /dev/null; then
    TABLE_COUNT=$(docker exec happetrade-postgres psql -U happetrade -d happetrade_dev -t -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';" | xargs)
    TOTAL_SIZE=$(docker exec happetrade-postgres psql -U happetrade -d happetrade_dev -t -c "SELECT pg_size_pretty(pg_database_size('happetrade_dev'));" | xargs)
else
    TABLE_COUNT="N/A"
    TOTAL_SIZE="N/A"
fi

# Create metadata file
cat > "$METADATA_FILE" << EOF
{
  "backup_version": "1.0.0",
  "environment": "$ENVIRONMENT",
  "version_tag": "$VERSION_TAG",
  "timestamp": "$TIMESTAMP",
  "database": {
    "host": "$DB_HOST",
    "port": $DB_PORT,
    "name": "$DB_NAME",
    "table_count": "$TABLE_COUNT",
    "total_size": "$TOTAL_SIZE"
  },
  "files": {
    "sql": "$SQL_FILE",
    "archive": "$TAR_FILE"
  },
  "created_at": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo -e "${GREEN}✓ Metadata file created${NC}"

# Compress the backup
tar -czf "$TAR_FILE" -C "$BACKUP_DIR" \
    "$(basename "$SQL_FILE")" \
    "$(basename "$METADATA_FILE")"

echo -e "${GREEN}✓ Backup compressed${NC}"

# Clean up uncompressed files (keep only the tar.gz)
rm -f "$SQL_FILE"

# Calculate backup size
BACKUP_SIZE=$(du -h "$TAR_FILE" | cut -f1)

echo ""
echo -e "${GREEN}=== Backup Complete ===${NC}"
echo "Backup file: $TAR_FILE"
echo "Size: $BACKUP_SIZE"
echo "Metadata: $METADATA_FILE"

# Cleanup old backups (keep last 10)
echo ""
echo -e "${YELLOW}Cleaning up old backups...${NC}"
BACKUP_COUNT=$(ls -1 "$BACKUP_DIR"/*.tar.gz 2>/dev/null | wc -l)
if [ "$BACKUP_COUNT" -gt 10 ]; then
    ls -t1 "$BACKUP_DIR"/*.tar.gz | tail -n +11 | xargs rm -f
    echo -e "${GREEN}✓ Old backups removed (kept last 10)${NC}"
else
    echo "No cleanup needed ($BACKUP_COUNT backups exist)"
fi

echo ""
echo -e "${GREEN}Backup completed successfully!${NC}"