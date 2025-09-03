const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function test() {
  try {
    // Find the user
    const user = await prisma.user.findFirst({
      where: { isActive: true }
    })
    
    if (!user) {
      console.log('No active user found')
      return
    }
    
    console.log('Found user:', user.id, user.telegramUsername)
    
    // Check for existing trade cards
    const cards = await prisma.tradeCard.findMany({
      where: {
        userId: user.id,
        state: 'AWAITING_APPROVAL'
      }
    })
    
    console.log('Existing cards:', cards.length)
    
    // Try to create a sample card
    const currentBTCPrice = 107000
    const rangePercent = 0.08
    const lowerBound = Math.round(currentBTCPrice * (1 - rangePercent / 2))
    const upperBound = Math.round(currentBTCPrice * (1 + rangePercent / 2))
    const stopLoss = Math.round(lowerBound * 0.95)
    const takeProfit = Math.round(upperBound * 1.05)
    
    console.log('Creating sample card with price range:', lowerBound, '-', upperBound)
    
    const sampleCard = await prisma.tradeCard.create({
      data: {
        userId: user.id,
        symbol: 'BTCUSDT',
        playbook: 'NEUTRAL_GRID',
        state: 'AWAITING_APPROVAL',
        params: {
          range: [lowerBound, upperBound],
          grids: 50,
          spacing: 'geometric',
          leverage: 2,
          sl: stopLoss,
          tp: takeProfit,
          currentPrice: currentBTCPrice
        },
        rationale: {
          regime: 'sideways',
          atr: Math.round(currentBTCPrice * 0.015),
          funding: 0.01,
          volatility: 'medium',
          marketPrice: currentBTCPrice
        },
        estimates: {
          per_grid_net_pct: 0.35,
          margin_needed: 500,
          expected_return_pct: 8.5,
          max_loss_pct: 2.0
        },
        expiresAt: new Date(Date.now() + 5 * 60 * 1000)
      }
    })
    
    console.log('Created card:', sampleCard.id)
    console.log('Card details:', JSON.stringify(sampleCard, null, 2))
  } catch (error) {
    console.error('Error:', error)
  } finally {
    await prisma.$disconnect()
  }
}

test()