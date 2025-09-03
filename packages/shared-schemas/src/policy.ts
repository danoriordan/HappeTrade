import { z } from 'zod';
import {
  RiskLevelSchema,
  PlaybookSchema,
  PercentageSchema,
  LeverageSchema,
  BasisPointsSchema
} from './common.js';

export const PolicySchema = z.object({
  id: z.string(),
  userId: z.string(),
  riskLevel: RiskLevelSchema.default('LOW'),
  dailyLossLimitPct: PercentageSchema.default(0.02),
  perTradeCapPct: PercentageSchema.default(0.02),
  maxLeverage: LeverageSchema.default(2),
  allowedPlaybooks: z.array(PlaybookSchema),
  makerBias: z.boolean().default(true),
  fundingCeilingBp: BasisPointsSchema.default(8),
  slippageBps: BasisPointsSchema.default(10),
  requireDoubleConfirmAbovePct: PercentageSchema.default(0.05),
  isActive: z.boolean().default(true),
  createdAt: z.date(),
  updatedAt: z.date()
});

export type Policy = z.infer<typeof PolicySchema>;

export const CreatePolicySchema = PolicySchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true
});

export type CreatePolicy = z.infer<typeof CreatePolicySchema>;

export const UpdatePolicySchema = CreatePolicySchema.partial();
export type UpdatePolicy = z.infer<typeof UpdatePolicySchema>;

// Policy validation helpers
export const validateTradeAgainstPolicy = (
  policy: Policy,
  tradeSize: number,
  leverage: number,
  playbook: string,
  liquidEquity: number
) => {
  const errors: string[] = [];

  // Check leverage limit
  if (leverage > policy.maxLeverage) {
    errors.push(`Leverage ${leverage}x exceeds max ${policy.maxLeverage}x`);
  }

  // Check trade size limit
  const maxTradeSize = liquidEquity * policy.perTradeCapPct;
  if (tradeSize > maxTradeSize) {
    errors.push(
      `Trade size $${tradeSize} exceeds ${policy.perTradeCapPct * 100}% of equity ($${maxTradeSize})`
    );
  }

  // Check allowed playbooks
  if (!policy.allowedPlaybooks.includes(playbook as any)) {
    errors.push(`Playbook ${playbook} not allowed by policy`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    requiresDoubleConfirm: tradeSize / liquidEquity > policy.requireDoubleConfirmAbovePct
  };
};