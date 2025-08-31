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
  }, async (request, reply) => {
    const { tradeCardId, symbol, side, status, limit = 10, offset = 0 } = request.query as any;

    const where: any = { userId: request.user!.id };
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
          orderId: true,
          clientOrderId: true,
          symbol: true,
          side: true,
          type: true,
          price: true,
          quantity: true,
          filledQuantity: true,
          avgFillPrice: true,
          status: true,
          timeInForce: true,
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
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const order = await fastify.prisma.order.findFirst({
      where: {
        id,
        userId: request.user!.id,
      },
      include: {
        fills: {
          select: {
            id: true,
            price: true,
            quantity: true,
            fee: true,
            feeCurrency: true,
            filledAt: true,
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
        userId: request.user!.id,
        state: { in: ['approved', 'executing'] },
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
        userId: request.user!.id,
        tradeCardId: body.tradeCardId,
        symbol: body.symbol,
        side: body.side,
        type: body.type,
        price: body.price || 0,
        stopPrice: body.stopPrice,
        quantity: body.quantity,
        timeInForce: body.timeInForce,
        clientOrderId,
        status: 'pending',
        filledQuantity: 0,
        avgFillPrice: 0,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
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
        userId: request.user!.id,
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
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const order = await fastify.prisma.order.findFirst({
      where: {
        id,
        userId: request.user!.id,
        status: { in: ['pending', 'open', 'partially_filled'] },
      },
    });

    if (!order) {
      throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found or cannot be cancelled');
    }

    // Update order status
    const updated = await fastify.prisma.order.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelledAt: new Date(),
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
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
        exchangeOrderId: order.orderId,
        userId: request.user!.id,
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
  }, async (request, reply) => {
    const userId = request.user!.id;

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
        where: { userId, status: 'filled' },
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

    const fillRate = total > 0 ? (fillData._count / total) * 100 : 0;

    // Calculate volume by side
    const buyVolume = await fastify.prisma.order.aggregate({
      where: { userId, side: 'buy' },
      _sum: { filledQuantity: true },
    });

    const sellVolume = await fastify.prisma.order.aggregate({
      where: { userId, side: 'sell' },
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
};