FROM node:20-alpine AS builder

# Install pnpm
RUN npm install -g pnpm

# Set working directory
WORKDIR /app

# Copy workspace files
COPY pnpm-workspace.yaml .
COPY package.json .
COPY pnpm-lock.yaml .

# Copy packages
COPY packages/ packages/

# Copy app
COPY apps/opp-engine/ apps/opp-engine/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Build packages and app
RUN pnpm --filter @happetrade/shared-utils build
RUN pnpm --filter @happetrade/shared-schemas build
RUN pnpm --filter @happetrade/core-policy build
RUN pnpm --filter @happetrade/adapters-blofin build
RUN pnpm --filter @happetrade/opp-engine build

# Production image
FROM node:20-alpine

# Install pnpm
RUN npm install -g pnpm

# Create app user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001

# Set working directory
WORKDIR /app

# Copy built application
COPY --from=builder --chown=nodejs:nodejs /app/apps/opp-engine/dist apps/opp-engine/dist
COPY --from=builder --chown=nodejs:nodejs /app/apps/opp-engine/package.json apps/opp-engine/
COPY --from=builder --chown=nodejs:nodejs /app/node_modules node_modules
COPY --from=builder --chown=nodejs:nodejs /app/packages packages

# Copy Prisma schema for runtime
COPY --from=builder --chown=nodejs:nodejs /app/infra/prisma infra/prisma

# Switch to app user
USER nodejs

# Set environment
ENV NODE_ENV=production

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3003/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1))"

# Start the application
CMD ["node", "apps/opp-engine/dist/index.js"]