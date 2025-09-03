# HappeTrade Deployment Runbook

**Version:** v1.0.0-alpha.1
**Last Updated:** 2025-09-03
**Purpose:** Standard operating procedures for deploying HappeTrade

## Table of Contents
1. [Pre-Deployment Checklist](#pre-deployment-checklist)
2. [Development Deployment](#development-deployment)
3. [Staging Deployment](#staging-deployment)
4. [Production Deployment](#production-deployment)
5. [Rollback Procedures](#rollback-procedures)
6. [Troubleshooting](#troubleshooting)
7. [Emergency Contacts](#emergency-contacts)

---

## Pre-Deployment Checklist

### Code Readiness
- [ ] All tests passing (`pnpm test`)
- [ ] No TypeScript errors (`pnpm typecheck`)
- [ ] Linting passes (`pnpm lint`)
- [ ] Code reviewed and approved
- [ ] Version tag created (`git tag -a vX.X.X`)
- [ ] Changelog updated

### Infrastructure
- [ ] Database backup created
- [ ] Redis cache cleared if needed
- [ ] Docker images built and tagged
- [ ] Environment variables verified
- [ ] SSL certificates valid (production)
- [ ] Monitoring alerts configured

### Documentation
- [ ] Deployment snapshot created
- [ ] API documentation updated
- [ ] Known issues documented
- [ ] Rollback plan prepared

---

## Development Deployment

### 1. Initial Setup
```bash
# Clone repository
git clone https://github.com/happetrade/happetrade.git
cd happetrade

# Checkout specific version
git checkout v1.0.0-alpha.1

# Install dependencies
pnpm install
```

### 2. Environment Configuration
```bash
# Copy environment templates
cp apps/api/.env.example apps/api/.env
cp apps/admin-ui/.env.example apps/admin-ui/.env
cp apps/bot-telegram/.env.example apps/bot-telegram/.env

# Edit environment files with appropriate values
# Key variables to configure:
# - DATABASE_URL
# - REDIS_URL
# - JWT_SECRET
# - NEXTAUTH_SECRET
```

### 3. Database Setup
```bash
# Start Docker services
docker-compose up -d postgres redis

# Wait for services to be ready
sleep 5

# Run migrations
pnpm db:migrate

# Seed database (development only)
pnpm db:seed
```

### 4. Start Services
```bash
# Start all services in development mode
pnpm dev

# Or start individually:
pnpm dev:api      # API on port 4000
pnpm dev:admin    # Admin UI on port 3001
pnpm dev:bot      # Telegram bot
pnpm dev:engine   # Opportunity engine
pnpm dev:executor # Order executor
```

### 5. Verify Deployment
```bash
# Check API health
curl http://localhost:4000/api/health

# Test authentication
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@happetrade.com","password":"Admin123!"}'

# Access Admin UI
open http://localhost:3001
```

---

## Staging Deployment

### 1. Pre-Deployment
```bash
# Create database backup
./scripts/backup-database.sh staging

# Tag Docker images
docker tag happetrade/api:latest happetrade/api:staging-v1.0.0-alpha.1
docker tag happetrade/admin-ui:latest happetrade/admin-ui:staging-v1.0.0-alpha.1
```

### 2. Deploy via Docker Compose
```bash
# Set environment
export ENVIRONMENT=staging

# Update docker-compose with staging config
docker-compose -f docker-compose.staging.yml down
docker-compose -f docker-compose.staging.yml pull
docker-compose -f docker-compose.staging.yml up -d

# Run migrations
docker-compose -f docker-compose.staging.yml exec api pnpm db:migrate
```

### 3. Health Checks
```bash
# Wait for services to start
sleep 30

# Check all services
./scripts/health-check.sh staging
```

### 4. Smoke Tests
```bash
# Run staging smoke tests
pnpm test:staging

# Verify critical paths
- Admin login
- Dashboard metrics loading
- Risk policy CRUD
- Order submission flow
```

---

## Production Deployment

### CRITICAL: Production deployments require approval from:
- [ ] Technical Lead
- [ ] Product Manager
- [ ] DevOps Lead

### 1. Pre-Production Checklist
```bash
# Create comprehensive backup
./scripts/backup-database.sh production
./scripts/backup-redis.sh production

# Verify staging deployment successful
./scripts/verify-staging.sh

# Check system resources
df -h
free -m
docker system df
```

### 2. Blue-Green Deployment

#### Phase 1: Deploy to Blue Environment
```bash
# Deploy new version to blue environment
kubectl apply -f k8s/blue/deployment.yaml

# Wait for pods to be ready
kubectl wait --for=condition=ready pod -l app=happetrade,env=blue --timeout=300s

# Run health checks on blue
./scripts/health-check.sh blue
```

#### Phase 2: Switch Traffic
```bash
# Update load balancer to point to blue
kubectl patch service happetrade-lb -p '{"spec":{"selector":{"env":"blue"}}}'

# Monitor for 5 minutes
./scripts/monitor-deployment.sh 300
```

#### Phase 3: Cleanup Green
```bash
# After successful validation, scale down green
kubectl scale deployment happetrade-green --replicas=0
```

### 3. Post-Deployment Verification

#### Automated Checks
```bash
# Run production test suite
pnpm test:production

# Verify metrics
curl https://api.happetrade.com/metrics/health
```

#### Manual Verification Checklist
- [ ] Admin panel loads correctly
- [ ] Authentication works
- [ ] Dashboard metrics accurate
- [ ] Risk policies functional
- [ ] Orders processing correctly
- [ ] Telegram bot responding
- [ ] WebSocket connections stable

### 4. Monitor and Alert
```bash
# Set up monitoring dashboard
./scripts/setup-monitoring.sh production

# Enable alerting
./scripts/enable-alerts.sh production
```

---

## Rollback Procedures

### Immediate Rollback (< 5 minutes)
```bash
# Quick rollback to previous version
git checkout v0.9.9  # Previous stable version
docker-compose down
docker-compose up -d

# Or in Kubernetes:
kubectl set image deployment/happetrade-api api=happetrade/api:v0.9.9
kubectl rollout status deployment/happetrade-api
```

### Database Rollback
```bash
# Restore from backup
./scripts/restore-database.sh ./backups/happetrade_prod_v0.9.9_20250903_100000.tar.gz production

# Verify data integrity
pnpm db:validate
```

### Complete Rollback
```bash
# Full system rollback
./scripts/rollback-complete.sh v0.9.9

This will:
1. Stop all services
2. Restore database
3. Clear Redis cache
4. Deploy previous version
5. Run health checks
```

---

## Troubleshooting

### Common Issues

#### 1. Database Connection Failed
```bash
# Check PostgreSQL status
docker-compose ps postgres
docker-compose logs postgres

# Verify connection string
echo $DATABASE_URL

# Test connection
psql $DATABASE_URL -c "SELECT 1"
```

#### 2. Admin UI Not Loading
```bash
# Check Next.js build
cd apps/admin-ui
pnpm build

# Check for port conflicts
lsof -i :3001

# Review logs
pnpm dev:admin 2>&1 | tee admin.log
```

#### 3. Authentication Issues
```bash
# Verify JWT secret
echo $JWT_SECRET | wc -c  # Should be > 32

# Check token expiry
curl http://localhost:4000/api/auth/verify

# Reset admin password
pnpm db:reset-admin-password
```

#### 4. High Memory Usage
```bash
# Check memory consumption
docker stats

# Restart services with memory limits
docker-compose down
docker-compose up -d --memory="2g"
```

### Debug Commands
```bash
# Full system diagnostic
./scripts/diagnose.sh

# Service-specific logs
docker-compose logs -f api
docker-compose logs -f postgres
docker-compose logs -f redis

# Database queries
pnpm db:studio

# API request tracing
curl -H "X-Debug: true" http://localhost:4000/api/health
```

---

## Emergency Contacts

### On-Call Rotation
- **Primary:** DevOps Lead - [PHONE/SLACK]
- **Secondary:** Backend Lead - [PHONE/SLACK]
- **Escalation:** CTO - [PHONE/SLACK]

### External Services
- **AWS Support:** [CASE_URL]
- **Database Admin:** [CONTACT]
- **Security Team:** [CONTACT]

### Incident Response
1. Acknowledge alert within 5 minutes
2. Join incident Slack channel #incident-YYYY-MM-DD
3. Follow incident commander instructions
4. Document all actions taken

---

## Appendix

### Environment Variables Reference
```env
# Core Settings
NODE_ENV=production
PORT=4000
LOG_LEVEL=info

# Database
DATABASE_URL=postgresql://user:pass@host:5432/db
DB_POOL_MIN=2
DB_POOL_MAX=10

# Redis
REDIS_URL=redis://host:6379
REDIS_PASSWORD=secret

# Authentication
JWT_SECRET=minimum-32-characters
JWT_EXPIRES_IN=7d
NEXTAUTH_URL=https://admin.happetrade.com
NEXTAUTH_SECRET=minimum-32-characters

# External Services
TELEGRAM_BOT_TOKEN=bot-token
BLOFIN_API_KEY=api-key
BLOFIN_SECRET_KEY=secret-key

# Monitoring
DATADOG_API_KEY=dd-api-key
SENTRY_DSN=https://sentry.io/dsn
```

### Useful Scripts
```bash
# Create production build
./scripts/build-production.sh

# Run security scan
./scripts/security-scan.sh

# Generate deployment report
./scripts/deployment-report.sh

# Backup everything
./scripts/backup-all.sh
```

### Version History
- v1.0.0-alpha.1 - Initial stable baseline with Admin UI
- v0.9.9 - Pre-release beta
- v0.9.0 - MVP feature complete

---

**Document maintained by:** DevOps Team
**Review cycle:** After each deployment
**Last incident:** None recorded