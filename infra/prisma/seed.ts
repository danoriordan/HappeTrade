import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

async function main() {
  console.log('🌱 Starting database seed...');

  // Test users with different roles
  const users = [
    {
      id: `usr_admin_${nanoid()}`,
      email: 'admin@happetrade.com',
      password: 'Admin123!',
      telegramId: '1000001',
      telegramUsername: 'admin_user',
      role: 'ADMIN' as const,
    },
    {
      id: `usr_trader_${nanoid()}`,
      email: 'trader@happetrade.com',
      password: 'Trader123!',
      telegramId: '1000002',
      telegramUsername: 'trader_user',
      role: 'USER' as const,
    },
    {
      id: `usr_demo_${nanoid()}`,
      email: 'demo@happetrade.com',
      password: 'Demo1234!',
      telegramId: '1000003',
      telegramUsername: 'demo_user',
      role: 'USER' as const,
    },
  ];

  // Create users and store passwords in Redis
  for (const userData of users) {
    const { password, ...userDataWithoutPassword } = userData;
    
    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: userData.email },
    });

    if (existingUser) {
      console.log(`✓ User ${userData.email} already exists, skipping...`);
      continue;
    }

    // Hash password and store in Redis
    const passwordHash = await bcrypt.hash(password, 10);
    await redis.set(`user:password:${userData.email}`, passwordHash);
    console.log(`✓ Stored password for ${userData.email} in Redis`);

    // Create user
    const user = await prisma.user.create({
      data: {
        ...userDataWithoutPassword,
        isActive: true,
      },
    });
    console.log(`✓ Created user: ${user.email} (${user.role})`);

    // Create default policy for each user
    const policyData = {
      id: `pol_${nanoid()}`,
      userId: user.id,
      riskLevel: userData.role === 'ADMIN' ? 'HIGH' : 'MEDIUM',
      dailyLossLimitPct: userData.role === 'ADMIN' ? 0.05 : 0.02,
      perTradeCapPct: userData.role === 'ADMIN' ? 0.05 : 0.02,
      maxLeverage: userData.role === 'ADMIN' ? 10 : 5,
      allowedPlaybooks: ['NEUTRAL_GRID', 'MOMENTUM'],
      makerBias: true,
      fundingCeilingBp: 8,
      slippageBps: 10,
      requireDoubleConfirmAbovePct: userData.role === 'ADMIN' ? 0.1 : 0.05,
    };

    await prisma.policy.create({
      data: policyData,
    });
    console.log(`✓ Created policy for ${user.email}`);

    // Create sample API keys for admin and trader
    if (userData.role === 'ADMIN' || userData.role === 'USER') {
      const apiKey = await prisma.apiKey.create({
        data: {
          id: `key_${nanoid()}`,
          userId: user.id,
          apiKey: `hpt_${nanoid(32)}`,
          exchange: 'blofin',
          environment: 'DEMO',
          scope: userData.role === 'ADMIN' ? 'TRADING' : 'READ_ONLY',
          secretKey: 'demo_secret_key', // In production, properly encrypt
          passphrase: 'demo_passphrase', // In production, properly encrypt
          isActive: true,
        },
      });
      console.log(`✓ Created API key for ${user.email}: ${apiKey.apiKey.substring(0, 10)}...`);
    }
  }

  // Create sample trade cards for testing
  const adminUser = await prisma.user.findFirst({
    where: { email: 'admin@happetrade.com' },
  });

  const traderUser = await prisma.user.findFirst({
    where: { email: 'trader@happetrade.com' },
  });

  if (adminUser) {
    // Create sample trade cards
    const tradeCards = [
      {
        id: `tc_${nanoid()}`,
        userId: adminUser.id,
        symbol: 'BTCUSDT',
        playbook: 'NEUTRAL_GRID',
        params: {
          range: [60000, 70000],
          grids: 50,
          spacing: 'geometric',
          leverage: 2,
          sl: 58000,
          tp: 72000,
        },
        rationale: {
          regime: 'sideways',
          atr: 1200,
          funding: 0.01,
        },
        estimates: {
          per_grid_net_pct: 0.35,
          margin_needed: 5000,
        },
        state: 'AWAITING_APPROVAL',
      },
      {
        id: `tc_${nanoid()}`,
        userId: traderUser?.id || adminUser.id,
        symbol: 'ETHUSDT',
        playbook: 'MOMENTUM',
        params: {
          entry: 3200,
          targets: [3300, 3400, 3500],
          leverage: 3,
          sl: 3100,
        },
        rationale: {
          regime: 'trending',
          momentum: 'strong',
          rsi: 65,
        },
        estimates: {
          expected_return_pct: 3.5,
          risk_reward_ratio: 2.5,
          margin_needed: 1000,
        },
        state: 'AWAITING_APPROVAL',
      },
    ];

    for (const cardData of tradeCards) {
      const existingCard = await prisma.tradeCard.findFirst({
        where: {
          userId: cardData.userId,
          symbol: cardData.symbol,
          state: 'AWAITING_APPROVAL',
        },
      });

      if (!existingCard) {
        const card = await prisma.tradeCard.create({
          data: cardData as any,
        });
        console.log(`✓ Created trade card ${card.id} for ${card.symbol}`);
      }
    }
  }

  console.log('\n✅ Database seed completed successfully!');
  console.log('\n📝 Test credentials:');
  console.log('  Admin:    admin@happetrade.com / Admin123!');
  console.log('  Trader:   trader@happetrade.com / Trader123!');
  console.log('  Demo:     demo@happetrade.com / Demo1234!');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });