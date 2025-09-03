import { z } from 'zod';
import {
  OrderStatusSchema,
  OrderTypeSchema,
  OrderSideSchema,
  SymbolSchema
} from './common.js';

export const OrderSchema = z.object({
  id: z.string(),
  tradeCardId: z.string().optional(),
  userId: z.string(),
  clientOrderId: z.string(),
  exchangeOrderId: z.string().optional(),
  symbol: SymbolSchema,
  type: OrderTypeSchema,
  side: OrderSideSchema,
  price: z.number().optional(),
  stopPrice: z.number().optional(),
  quantity: z.number(),
  filledQuantity: z.number().default(0),
  status: OrderStatusSchema,
  timeInForce: z.enum(['GTC', 'IOC', 'FOK', 'POST_ONLY']).optional(),
  postOnly: z.boolean().default(false),
  reduceOnly: z.boolean().default(false),
  closePosition: z.boolean().default(false),
  activatePrice: z.number().optional(),
  priceRate: z.number().optional(),
  workingType: z.enum(['MARK_PRICE', 'CONTRACT_PRICE']).optional(),
  metadata: z.record(z.any()).optional(),
  createdAt: z.date(),
  updatedAt: z.date()
});

export type Order = z.infer<typeof OrderSchema>;

export const CreateOrderSchema = z.object({
  tradeCardId: z.string().optional(),
  symbol: SymbolSchema,
  type: OrderTypeSchema,
  side: OrderSideSchema,
  price: z.number().optional(),
  stopPrice: z.number().optional(),
  quantity: z.number().positive(),
  timeInForce: z.enum(['GTC', 'IOC', 'FOK', 'POST_ONLY']).optional(),
  postOnly: z.boolean().optional(),
  reduceOnly: z.boolean().optional(),
  closePosition: z.boolean().optional(),
  activatePrice: z.number().optional(),
  priceRate: z.number().optional(),
  workingType: z.enum(['MARK_PRICE', 'CONTRACT_PRICE']).optional()
});

export type CreateOrder = z.infer<typeof CreateOrderSchema>;

export const BatchOrderSchema = z.object({
  orders: z.array(CreateOrderSchema).min(1).max(10),
  symbol: SymbolSchema,
  tradeCardId: z.string().optional()
});

export type BatchOrder = z.infer<typeof BatchOrderSchema>;

export const OrderUpdateSchema = z.object({
  exchangeOrderId: z.string().optional(),
  status: OrderStatusSchema.optional(),
  filledQuantity: z.number().optional(),
  metadata: z.record(z.any()).optional()
});

export type OrderUpdate = z.infer<typeof OrderUpdateSchema>;

// Order validation helpers
export const generateClientOrderId = (
  userId: string,
  symbol: string,
  nonce?: string
): string => {
  const timestamp = Date.now();
  const random = nonce || Math.random().toString(36).substring(7);
  return `${userId.substring(0, 8)}_${symbol}_${timestamp}_${random}`;
};

export const isOrderActive = (status: z.infer<typeof OrderStatusSchema>): boolean => {
  return ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED'].includes(status);
};

export const isOrderComplete = (status: z.infer<typeof OrderStatusSchema>): boolean => {
  return ['FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(status);
};