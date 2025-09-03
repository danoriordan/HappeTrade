import { PrismaClient } from '@prisma/client'
import { logger } from '@happetrade/shared-utils'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  log: process.env.NODE_ENV === 'development' 
    ? ['query', 'error', 'warn']
    : ['error']
})

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

// Log database connection
prisma.$connect()
  .then(() => {
    logger.info({}, 'Connected to database')
  })
  .catch((error) => {
    logger.error({ error }, 'Failed to connect to database')
    process.exit(1)
  })

// Graceful shutdown
process.on('beforeExit', async () => {
  await prisma.$disconnect()
})