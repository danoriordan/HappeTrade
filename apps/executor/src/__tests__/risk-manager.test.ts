import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PrismaClient, Playbook } from '@prisma/client';
import { RiskManager } from '../risk/risk-manager';
import { ExecutionContext } from '../types';

describe('RiskManager', () => {
  let prisma: PrismaClient;
  let riskManager: RiskManager;

  beforeEach(() => {
    prisma = new PrismaClient();
    riskManager = new RiskManager(prisma);
  });

  describe('checkRiskLimits', () => {
    it('should pass all checks for valid context', async () => {
      const context: ExecutionContext = {
        userId: 'user-123',
        tradeCardId: 'tc-123',
        symbol: 'BTCUSDT',
        playbook: Playbook.NEUTRAL_GRID,
        params: {},
        approvedAmount: 100,
        leverage: 2,
        environment: 'demo'
      };

      // Mock policy
      vi.mocked(prisma.policy.findFirst).mockResolvedValue({
        id: 'policy-123',
        userId: 'user-123',
        riskLevel: 'LOW',
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02,
        maxLeverage: 5,
        allowedPlaybooks: [Playbook.NEUTRAL_GRID, Playbook.MOMENTUM],
        makerBias: true,
        fundingCeilingBp: 8,
        slippageBps: 10,
        requireDoubleConfirmAbovePct: 0.05,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      } as any);

      // Mock orders (no losses today)
      vi.mocked(prisma.order.findMany).mockResolvedValue([]);

      // Mock user
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-123',
        telegramId: 'tg-123'
      } as any);

      const result = await riskManager.checkRiskLimits(context);

      expect(result.passed).toBe(true);
      expect(result.details.playbookAllowed).toBe(true);
      expect(result.details.leverageCheck).toBe(true);
      expect(result.details.positionSizeCheck).toBe(true);
    });

    it('should fail if leverage exceeds limit', async () => {
      const context: ExecutionContext = {
        userId: 'user-123',
        tradeCardId: 'tc-123',
        symbol: 'BTCUSDT',
        playbook: Playbook.NEUTRAL_GRID,
        params: {},
        approvedAmount: 100,
        leverage: 10, // Too high
        environment: 'demo'
      };

      vi.mocked(prisma.policy.findFirst).mockResolvedValue({
        id: 'policy-123',
        userId: 'user-123',
        maxLeverage: 5,
        allowedPlaybooks: [Playbook.NEUTRAL_GRID],
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02
      } as any);

      vi.mocked(prisma.order.findMany).mockResolvedValue([]);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 'user-123'
      } as any);

      const result = await riskManager.checkRiskLimits(context);

      expect(result.passed).toBe(false);
      expect(result.reason).toContain('Leverage 10 exceeds max 5');
      expect(result.details.leverageCheck).toBe(false);
    });

    it('should fail if playbook not allowed', async () => {
      const context: ExecutionContext = {
        userId: 'user-123',
        tradeCardId: 'tc-123',
        symbol: 'BTCUSDT',
        playbook: Playbook.MOMENTUM,
        params: {},
        approvedAmount: 100,
        leverage: 2,
        environment: 'demo'
      };

      vi.mocked(prisma.policy.findFirst).mockResolvedValue({
        id: 'policy-123',
        userId: 'user-123',
        maxLeverage: 5,
        allowedPlaybooks: [Playbook.NEUTRAL_GRID], // Momentum not allowed
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02
      } as any);

      const result = await riskManager.checkRiskLimits(context);

      expect(result.passed).toBe(false);
      expect(result.reason).toContain('Playbook MOMENTUM not allowed');
      expect(result.details.playbookAllowed).toBe(false);
    });

    it('should use defaults if no policy found', async () => {
      const context: ExecutionContext = {
        userId: 'user-123',
        tradeCardId: 'tc-123',
        symbol: 'BTCUSDT',
        playbook: Playbook.NEUTRAL_GRID,
        params: {},
        approvedAmount: 100,
        leverage: 3,
        environment: 'demo'
      };

      vi.mocked(prisma.policy.findFirst).mockResolvedValue(null);

      const result = await riskManager.checkRiskLimits(context);

      expect(result.passed).toBe(true);
      expect(result.details.maxAllowedLeverage).toBe(5);
    });
  });

  describe('Circuit Breaker', () => {
    it('should open after threshold failures', () => {
      const userId = 'user-123';

      // Record failures
      for (let i = 0; i < 5; i++) {
        riskManager.recordExecution(userId, false);
      }

      // Circuit breaker should now be open
      const context: ExecutionContext = {
        userId,
        tradeCardId: 'tc-123',
        symbol: 'BTCUSDT',
        playbook: Playbook.NEUTRAL_GRID,
        params: {},
        approvedAmount: 100,
        leverage: 2,
        environment: 'demo'
      };

      // This would normally check the circuit breaker
      // We'll need to expose a method to check this in the actual implementation
    });

    it('should reset on successes', () => {
      const userId = 'user-123';

      // Record some failures
      riskManager.recordExecution(userId, false);
      riskManager.recordExecution(userId, false);

      // Record successes
      riskManager.recordExecution(userId, true);
      riskManager.recordExecution(userId, true);

      // Circuit breaker should remain closed
    });
  });
});