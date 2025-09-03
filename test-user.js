const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function test() {
  try {
    const users = await prisma.user.findMany()
    console.log('All users:', users)
    
    const apiKeys = await prisma.apiKey.findMany()
    console.log('\nAPI Keys:', apiKeys.map(k => ({
      userId: k.userId,
      exchange: k.exchange,
      environment: k.environment,
      hasKey: !!k.apiKey
    })))
  } catch (error) {
    console.error('Error:', error)
  } finally {
    await prisma.$disconnect()
  }
}

test()