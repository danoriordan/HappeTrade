import { z } from 'zod';
import {
  PlaybookSchema,
  TradeCardStateSchema,
  SymbolSchema,
  PercentageSchema,
  LeverageSchema
} from './common.js';

// Grid parameters for NEUTRAL_GRID playbook
export const GridParamsSchema = z.object({
  range: z.tuple([z.number(), z.number()]),
  grids: z.number().int().min(2).max(200),
  spacing: z.enum(['geometric', 'arithmetic']),
  leverage: LeverageSchema,
  sl: z.number().optional(),
  tp: z.number().optional()
});

// Momentum parameters for MOMENTUM playbook
export const MomentumParamsSchema = z.object({
  entryPrice: z.number(),
  direction: z.enum(['LONG', 'SHORT']),
  leverage: LeverageSchema,
  sl: z.number(),
  tp: z.array(z.object({
    price: z.number(),
    percentage: PercentageSchema
  }))
});

// Union of all possible params
export const TradeCardParamsSchema = z.union([
  GridParamsSchema,
  MomentumParamsSchema
]);

// Market rationale
export const RationaleSchema = z.object({
  regime: z.enum(['trending', 'sideways', 'volatile']),
  atr: z.number(),
  funding: z.number(),
  volume24h: z.number().optional(),
  signals: z.array(z.string()).optional()
});

// Trade estimates
export const EstimatesSchema = z.object({
  perGridNetPct: PercentageSchema.optional(),
  marginNeeded: z.number(),
  expectedPnl: z.number().optional(),
  maxDrawdown: z.number().optional(),
  estimatedFees: z.number().optional()
});

export const TradeCardSchema = z.object({
  id: z.string(),
  userId: z.string(),
  symbol: SymbolSchema,
  playbook: PlaybookSchema,
  params: TradeCardParamsSchema,
  rationale: RationaleSchema,
  estimates: EstimatesSchema,
  state: TradeCardStateSchema,
  approvalMessageId: z.string().optional(),
  approvedAmount: z.number().optional(),
  rejectionReason: z.string().optional(),
  expiresAt: z.date().optional(),
  createdAt: z.date(),
  updatedAt: z.date()
});

export type TradeCard = z.infer<typeof TradeCardSchema>;

export const CreateTradeCardSchema = TradeCardSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  state: true
});

export type CreateTradeCard = z.infer<typeof CreateTradeCardSchema>;

export const ApproveTradeCardSchema = z.object({
  approvedAmount: z.number().positive(),
  approvalMessageId: z.string()
});

export type ApproveTradeCard = z.infer<typeof ApproveTradeCardSchema>;

export const RejectTradeCardSchema = z.object({
  rejectionReason: z.string().min(1)
});

export type RejectTradeCard = z.infer<typeof RejectTradeCardSchema>;