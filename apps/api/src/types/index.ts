import { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

// Extend Fastify types
declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
    redis: Redis;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authenticateApiKey: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorize: (roles: string[]) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    ApiError: typeof ApiError;
  }
  
  interface FastifyRequest {
    user?: AuthUser;
    apiKey?: AuthApiKey;
    idempotencyKey?: string;
  }
}

// Auth types
export interface AuthUser {
  id: string;
  email: string;
  role: string;
  permissions: string[];
}

export interface AuthApiKey {
  id: string;
  name: string;
  userId: string;
  scopes: string[];
}

// JWT token payloads
export interface AccessTokenPayload {
  id: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  id: string;
  type: 'refresh';
  iat?: number;
  exp?: number;
}

// API Error class
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Response types
export interface SuccessResponse<T = any> {
  success: true;
  data: T;
  meta?: {
    pagination?: PaginationMeta;
    [key: string]: any;
  };
  requestId?: string;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface PaginationMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

// WebSocket types
export interface WSMessage {
  type: string;
  channel?: string;
  data?: any;
  timestamp: string;
}

export interface WSClient {
  id: string;
  userId: string;
  subscriptions: Set<string>;
  isAlive: boolean;
}

// Webhook types
export interface WebhookEvent {
  id: string;
  source: string;
  event: string;
  payload: any;
  signature?: string;
  timestamp: number;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface TelegramMessage {
  message_id: number;
  from: TelegramUser;
  chat: TelegramChat;
  text?: string;
  date: number;
}

export interface TelegramUser {
  id: number;
  username?: string;
  first_name: string;
  last_name?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data: string;
}

// Trading types
export interface OrderSubmission {
  tradeCardId: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit' | 'stop' | 'stop_limit';
  quantity: number;
  price?: number;
  stopPrice?: number;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY';
  clientOrderId?: string;
}

export interface OrderUpdate {
  orderId: string;
  clientOrderId?: string;
  status: string;
  filledQuantity?: number;
  avgFillPrice?: number;
  timestamp: number;
}

export interface Fill {
  orderId: string;
  price: number;
  quantity: number;
  fee: number;
  feeCurrency: string;
  timestamp: number;
}

export interface Position {
  symbol: string;
  side: 'long' | 'short';
  quantity: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  realizedPnl: number;
  margin: number;
  leverage: number;
}

// Audit types
export interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: any;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

// Rate limiting types
export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: Date;
}

// Monitoring types
export interface HealthCheck {
  status: 'healthy' | 'degraded' | 'unhealthy';
  services: {
    database: boolean;
    redis: boolean;
    exchange?: boolean;
  };
  timestamp: string;
  uptime: number;
}

export interface Metrics {
  requests: {
    total: number;
    success: number;
    error: number;
    avgResponseTime: number;
  };
  activeUsers: number;
  activeConnections: number;
  memory: {
    used: number;
    total: number;
  };
  cpu: {
    usage: number;
  };
}