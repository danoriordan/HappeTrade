import { z } from 'zod';

// Common enums that match Prisma schema
export const RiskLevelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const PlaybookSchema = z.enum(['NEUTRAL_GRID', 'MOMENTUM']);
export type Playbook = z.infer<typeof PlaybookSchema>;

export const ExchangeSchema = z.enum(['BLOFIN']);
export type Exchange = z.infer<typeof ExchangeSchema>;

export const EnvironmentSchema = z.enum(['DEMO', 'PROD']);
export type Environment = z.infer<typeof EnvironmentSchema>;

export const TradeCardStateSchema = z.enum([
  'DRAFT',
  'AWAITING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXECUTING',
  'EXECUTED',
  'CANCELLED',
  'EXPIRED'
]);
export type TradeCardState = z.infer<typeof TradeCardStateSchema>;

export const OrderStatusSchema = z.enum([
  'PENDING',
  'SUBMITTED',
  'PARTIALLY_FILLED',
  'FILLED',
  'CANCELLED',
  'REJECTED',
  'EXPIRED'
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const OrderTypeSchema = z.enum([
  'LIMIT',
  'MARKET',
  'STOP_LOSS',
  'TAKE_PROFIT',
  'STOP_LIMIT',
  'TAKE_PROFIT_LIMIT'
]);
export type OrderType = z.infer<typeof OrderTypeSchema>;

export const OrderSideSchema = z.enum(['BUY', 'SELL']);
export type OrderSide = z.infer<typeof OrderSideSchema>;

export const AuditActionSchema = z.enum([
  'USER_CREATED',
  'USER_UPDATED',
  'API_KEY_CREATED',
  'API_KEY_DELETED',
  'POLICY_UPDATED',
  'TRADE_CARD_CREATED',
  'TRADE_CARD_APPROVED',
  'TRADE_CARD_REJECTED',
  'ORDER_PLACED',
  'ORDER_CANCELLED',
  'PANIC_TRIGGERED'
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

// Common validation patterns
export const TelegramIdSchema = z.string().regex(/^\d+$/);
export const CuidSchema = z.string().regex(/^c[a-z0-9]{24}$/);
export const SymbolSchema = z.string().regex(/^[A-Z]+USDT$/);
export const PercentageSchema = z.number().min(0).max(1);
export const LeverageSchema = z.number().int().min(1).max(100);
export const BasisPointsSchema = z.number().int().min(0).max(10000);