FROM node:20-alpine AS builder

WORKDIR /app

# Copy workspace files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/data-pipeline ./apps/data-pipeline

# Install dependencies
RUN npm install -g pnpm
RUN pnpm install --frozen-lockfile

# Build the application
WORKDIR /app/apps/data-pipeline
RUN pnpm build

# Production image
FROM node:20-alpine

WORKDIR /app

# Install production dependencies only
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/data-pipeline/package.json ./apps/data-pipeline/
COPY --from=builder /app/apps/data-pipeline/dist ./apps/data-pipeline/dist

RUN npm install -g pnpm
RUN pnpm install --prod --frozen-lockfile

WORKDIR /app/apps/data-pipeline

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3002/health', (r) => {r.statusCode === 200 ? process.exit(0) : process.exit(1)})"

# Run the application
CMD ["node", "dist/index.js"]