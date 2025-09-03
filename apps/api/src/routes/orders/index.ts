import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { ApiError } from '../../plugins/error-handler.js';

const createOrderSchema = z.object({
  tradeCardId: z.string(),
  symbol: z.string(),
  side: z.enum(['buy', 'sell']),
  type: z.enum(['market', 'limit', 'stop', 'stop_limit']),
  quantity: z.number().positive(),
  price: z.number().positive().optional(),
  stopPrice: z.number().positive().optional(),
  timeInForce: z.enum(['GTC', 'IOC', 'FOK', 'POST_ONLY']).default('GTC'),
  clientOrderId: z.string().optional(),
});

const panicSchema = z.object({
  reason: z.string().min(1).max(500),
  confirmationCode: z.string().optional(),
  closePositions: z.boolean().default(true),
  cancelOrders: z.boolean().default(true),
});

export const orderRoutes: FastifyPluginAsync = async (fastify) => {
  // List orders
  fastify.get('/', {
    schema: {
      tags: ['orders'],
      summary: 'List orders',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          tradeCardId: { type: 'string' },
          symbol: { type: 'string' },
          side: { type: 'string', enum: ['buy', 'sell'] },
          status: {
            type: 'string',
            enum: ['pending', 'open', 'partially_filled', 'filled', 'cancelled', 'rejected'],
          },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          offset: { type: 'integer', minimum: 0, default: 0 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  tradeCardId: { type: 'string' },
                  orderId: { type: 'string' },
                  clientOrderId: { type: 'string' },
                  symbol: { type: 'string' },
                  side: { type: 'string' },
                  type: { type: 'string' },
                  price: { type: 'number' },
                  quantity: { type: 'number' },
                  filledQuantity: { type: 'number' },
                  avgFillPrice: { type: 'number' },
                  status: { type: 'string' },
                  timeInForce: { type: 'string' },
                  createdAt: { type: 'string' },
                  updatedAt: { type: 'string' },
                },
              },
            },
            pagination: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                limit: { type: 'integer' },
                offset: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { tradeCardId, symbol, side, status, limit = 10, offset = 0 } = request.query as any;

    const user = request.user as any;
    const where: any = { userId: user.id };
    if (tradeCardId) where.tradeCardId = tradeCardId;
    if (symbol) where.symbol = symbol;
    if (side) where.side = side;
    if (status) where.status = status;

    const [orders, total] = await Promise.all([
      fastify.prisma.order.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          tradeCardId: true,
          exchangeOrderId: true,
          clientOrderId: true,
          symbol: true,
          side: true,
          type: true,
          price: true,
          quantity: true,
          filledQuantity: true,
          averagePrice: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      fastify.prisma.order.count({ where }),
    ]);

    return {
      success: true,
      data: orders,
      pagination: {
        total,
        limit,
        offset,
      },
    };
  });

  // Get order by ID
  fastify.get('/:id', {
    schema: {
      tags: ['orders'],
      summary: 'Get order by ID',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };

    const order = await fastify.prisma.order.findFirst({
      where: {
        id,
        userId: (request.user as any).id,
      },
      include: {
        tradeCard: {
          select: {
            id: true,
            symbol: true,
            playbook: true,
            state: true,
          },
        },
      },
    });

    if (!order) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }

    return {
      success: true,
      data: order,
    };
  });

  // Create order (internal use - usually created by executor)
  fastify.post('/', {
    schema: {
      tags: ['orders'],
      summary: 'Create order (internal use)',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          tradeCardId: { type: 'string' },
          symbol: { type: 'string' },
          side: { type: 'string', enum: ['buy', 'sell'] },
          type: { type: 'string', enum: ['market', 'limit', 'stop', 'stop_limit'] },
          quantity: { type: 'number', minimum: 0 },
          price: { type: 'number', minimum: 0 },
          stopPrice: { type: 'number', minimum: 0 },
          timeInForce: { type: 'string', enum: ['GTC', 'IOC', 'FOK', 'POST_ONLY'] },
          clientOrderId: { type: 'string' },
        },
        required: ['tradeCardId', 'symbol', 'side', 'type', 'quantity'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const body = createOrderSchema.parse(request.body);

    // Verify trade card belongs to user
    const tradeCard = await fastify.prisma.tradeCard.findFirst({
      where: {
        id: body.tradeCardId,
        userId: (request.user as any).id,
        state: { in: ['APPROVED', 'EXECUTING'] },
      },
    });

    if (!tradeCard) {
      throw new ApiError(404, 'TRADE_CARD_NOT_FOUND', 'Trade card not found or not approved');
    }

    // Generate client order ID if not provided
    const clientOrderId = body.clientOrderId || `ord_${nanoid()}`;

    // Create order
    const order = await fastify.prisma.order.create({
      data: {
        id: clientOrderId,
        userId: (request.user as any).id,
        tradeCardId: body.tradeCardId,
        symbol: body.symbol,
        side: body.side === 'buy' ? 'BUY' as const : 'SELL' as const,
        type: body.type === 'market' ? 'MARKET' as const : body.type === 'limit' ? 'LIMIT' as const : body.type === 'stop' ? 'STOP_LOSS' as const : 'TAKE_PROFIT' as const,
        price: body.price || 0,
        quantity: body.quantity,
        clientOrderId,
        status: 'PENDING' as const,
        filledQuantity: 0,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'ORDER_CREATED',
        entity: 'order',
        entityId: order.id,
        metadata: body,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Submit to exchange via executor queue
    await fastify.redis.lpush(
      'orders:submit',
      JSON.stringify({
        orderId: order.id,
        userId: (request.user as any).id,
        ...body,
      })
    );

    return reply.status(201).send({
      success: true,
      data: order,
    });
  });

  // Cancel order
  fastify.post('/:id/cancel', {
    schema: {
      tags: ['orders'],
      summary: 'Cancel order',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };

    const order = await fastify.prisma.order.findFirst({
      where: {
        id,
        userId: (request.user as any).id,
        status: { in: ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED'] },
      },
    });

    if (!order) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found or cannot be cancelled');
    }

    // Update order status
    const updated = await fastify.prisma.order.update({
      where: { id },
      data: {
        status: 'CANCELLED' as const,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'ORDER_CANCELLED',
        entity: 'order',
        entityId: id,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Submit cancellation to exchange
    await fastify.redis.lpush(
      'orders:cancel',
      JSON.stringify({
        orderId: order.id,
        exchangeOrderId: order.exchangeOrderId,
        userId: (request.user as any).id,
      })
    );

    return {
      success: true,
      data: updated,
    };
  });

  // Get order statistics
  fastify.get('/stats/summary', {
    schema: {
      tags: ['orders'],
      summary: 'Get order statistics',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                byStatus: {
                  type: 'object',
                  properties: {
                    pending: { type: 'integer' },
                    open: { type: 'integer' },
                    partially_filled: { type: 'integer' },
                    filled: { type: 'integer' },
                    cancelled: { type: 'integer' },
                    rejected: { type: 'integer' },
                  },
                },
                bySide: {
                  type: 'object',
                  properties: {
                    buy: { type: 'integer' },
                    sell: { type: 'integer' },
                  },
                },
                volume: {
                  type: 'object',
                  properties: {
                    total: { type: 'number' },
                    buy: { type: 'number' },
                    sell: { type: 'number' },
                  },
                },
                fillRate: { type: 'number' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const user = request.user as any;
    const userId = user.id;

    const [
      total,
      byStatus,
      bySide,
      volumeData,
      fillData,
    ] = await Promise.all([
      fastify.prisma.order.count({ where: { userId } }),
      fastify.prisma.order.groupBy({
        by: ['status'],
        where: { userId },
        _count: true,
      }),
      fastify.prisma.order.groupBy({
        by: ['side'],
        where: { userId },
        _count: true,
      }),
      fastify.prisma.order.aggregate({
        where: { userId },
        _sum: {
          quantity: true,
          filledQuantity: true,
        },
      }),
      fastify.prisma.order.aggregate({
        where: { userId, status: 'FILLED' },
        _count: true,
      }),
    ]);

    const statusMap = byStatus.reduce((acc, item) => {
      acc[item.status] = item._count;
      return acc;
    }, {} as Record<string, number>);

    const sideMap = bySide.reduce((acc, item) => {
      acc[item.side] = item._count;
      return acc;
    }, {} as Record<string, number>);

    const fillRate = total > 0 ? ((fillData._count || 0) / total) * 100 : 0;

    // Calculate volume by side
    const buyVolume = await fastify.prisma.order.aggregate({
      where: { userId, side: 'BUY' },
      _sum: { filledQuantity: true },
    });

    const sellVolume = await fastify.prisma.order.aggregate({
      where: { userId, side: 'SELL' },
      _sum: { filledQuantity: true },
    });

    return {
      success: true,
      data: {
        total,
        byStatus: {
          pending: statusMap.pending || 0,
          open: statusMap.open || 0,
          partially_filled: statusMap.partially_filled || 0,
          filled: statusMap.filled || 0,
          cancelled: statusMap.cancelled || 0,
          rejected: statusMap.rejected || 0,
        },
        bySide: {
          buy: sideMap.buy || 0,
          sell: sideMap.sell || 0,
        },
        volume: {
          total: volumeData._sum.filledQuantity || 0,
          buy: buyVolume._sum.filledQuantity || 0,
          sell: sellVolume._sum.filledQuantity || 0,
        },
        fillRate: Math.round(fillRate * 100) / 100,
      },
    };
  });

  // Panic endpoint - emergency close all positions and cancel all orders
  fastify.post('/panic', {
    schema: {
      tags: ['orders'],
      summary: 'Emergency close all positions and cancel all orders',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          reason: { 
            type: 'string',
            minLength: 1,
            maxLength: 500,
            description: 'Reason for panic action',
          },
          confirmationCode: { 
            type: 'string',
            description: 'Required confirmation code for panic action',
          },
          closePositions: { 
            type: 'boolean',
            default: true,
            description: 'Whether to close all open positions',
          },
          cancelOrders: { 
            type: 'boolean',
            default: true,
            description: 'Whether to cancel all open orders',
          },
        },
        required: ['reason'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                jobId: { type: 'string' },
                message: { type: 'string' },
                actions: {
                  type: 'object',
                  properties: {
                    cancelOrders: { type: 'boolean' },
                    closePositions: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const body = panicSchema.parse(request.body);
    const user = request.user as any;

    // TODO: Verify confirmation code for panic action
    // This could be a special code sent via SMS/email or a pre-configured panic code
    
    // Queue the panic job with highest priority
    const jobId = await fastify.executionQueue.addPanicCloseAll({
      userId: user.id,
      reason: body.reason,
      closePositions: body.closePositions,
      cancelOrders: body.cancelOrders,
    });

    // Update all active trade cards to cancelled
    await fastify.prisma.tradeCard.updateMany({
      where: {
        userId: user.id,
        state: { in: ['APPROVED', 'EXECUTING'] },
      },
      data: {
        state: 'CANCELLED',
        rejectionReason: `Panic: ${body.reason}`,
      },
    });

    // Update all pending/open orders to cancelled
    if (body.cancelOrders) {
      await fastify.prisma.order.updateMany({
        where: {
          userId: user.id,
          status: { in: ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED'] },
        },
        data: {
          status: 'CANCELLED',
        },
      });
    }

    // Create audit log for panic action
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: user.id,
        action: 'PANIC_CLOSE_ALL',
        entity: 'system',
        metadata: {
          reason: body.reason,
          jobId,
          closePositions: body.closePositions,
          cancelOrders: body.cancelOrders,
        },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Send alert notification (if configured)
    // TODO: Send SMS/email/Telegram alert about panic action

    return {
      success: true,
      data: {
        jobId,
        message: 'Emergency panic action initiated',
        actions: {
          cancelOrders: body.cancelOrders,
          closePositions: body.closePositions,
        },
      },
    };
  });

  // Cancel all orders for a specific symbol
  fastify.post('/cancel-all', {
    schema: {
      tags: ['orders'],
      summary: 'Cancel all orders for a specific symbol',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          symbol: { 
            type: 'string',
            description: 'Symbol to cancel orders for (optional, cancels all if not provided)',
          },
          side: { 
            type: 'string',
            enum: ['buy', 'sell'],
            description: 'Side to cancel orders for (optional)',
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                jobId: { type: 'string' },
                cancelledCount: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { symbol, side } = request.body as { symbol?: string; side?: 'buy' | 'sell' };
    const user = request.user as any;

    // Queue the cancel all orders job
    const jobId = await fastify.executionQueue.addCancelAllOrders({
      userId: user.id,
      symbol,
      side,
    });

    // Update orders in database
    const where: any = {
      userId: user.id,
      status: { in: ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED'] },
    };
    if (symbol) where.symbol = symbol;
    if (side) where.side = side === 'buy' ? 'BUY' : 'SELL';

    const result = await fastify.prisma.order.updateMany({
      where,
      data: {
        status: 'CANCELLED',
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: user.id,
        action: 'CANCEL_ALL_ORDERS',
        entity: 'order',
        metadata: {
          symbol,
          side,
          cancelledCount: result.count,
          jobId,
        },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: {
        jobId,
        cancelledCount: result.count,
      },
    };
  });
};