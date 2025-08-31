import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { ApiError } from '../../plugins/error-handler.js';
import { TradeCardSchema, TradeCardState } from '@happetrade/shared-schemas';
import { validateTradeCard } from '@happetrade/core-policy';

const approveTradeCardSchema = z.object({
  amount: z.number().positive(),
  confirmationCode: z.string().optional(),
});

const rejectTradeCardSchema = z.object({
  reason: z.string(),
});

export const tradeCardRoutes: FastifyPluginAsync = async (fastify) => {
  // List trade cards
  fastify.get('/', {
    schema: {
      tags: ['trade-cards'],
      summary: 'List trade cards',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          state: {
            type: 'string',
            enum: ['awaiting_approval', 'approved', 'rejected', 'executing', 'executed', 'cancelled'],
          },
          playbook: {
            type: 'string',
            enum: ['neutral_grid', 'momentum'],
          },
          symbol: { type: 'string' },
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
    const { state, playbook, symbol, limit = 10, offset = 0 } = request.query as any;

    const where: any = { userId: request.user!.id };
    if (state) where.state = state;
    if (playbook) where.playbook = playbook;
    if (symbol) where.symbol = symbol;

    const [tradeCards, total] = await Promise.all([
      fastify.prisma.tradeCard.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
      }),
      fastify.prisma.tradeCard.count({ where }),
    ]);

    return {
      success: true,
      data: tradeCards,
      pagination: {
        total,
        limit,
        offset,
      },
    };
  });

  // Get trade card by ID
  fastify.get('/:id', {
    schema: {
      tags: ['trade-cards'],
      summary: 'Get trade card by ID',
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

    const tradeCard = await fastify.prisma.tradeCard.findFirst({
      where: {
        id,
        userId: request.user!.id,
      },
      include: {
        orders: {
          select: {
            id: true,
            orderId: true,
            side: true,
            type: true,
            price: true,
            quantity: true,
            status: true,
            filledQuantity: true,
            avgFillPrice: true,
            createdAt: true,
          },
        },
      },
    });

    if (!tradeCard) {
      throw new ApiError(404, 'TRADE_CARD_NOT_FOUND', 'Trade card not found');
    }

    return {
      success: true,
      data: tradeCard,
    };
  });

  // Approve trade card
  fastify.post('/:id/approve', {
    schema: {
      tags: ['trade-cards'],
      summary: 'Approve trade card',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: {
        type: 'object',
        properties: {
          amount: { type: 'number', minimum: 0 },
          confirmationCode: { type: 'string' },
        },
        required: ['amount'],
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
    const body = approveTradeCardSchema.parse(request.body);

    // Get trade card
    const tradeCard = await fastify.prisma.tradeCard.findFirst({
      where: {
        id,
        userId: request.user!.id,
        state: 'awaiting_approval',
      },
    });

    if (!tradeCard) {
      throw new ApiError(404, 'TRADE_CARD_NOT_FOUND', 'Trade card not found or not awaiting approval');
    }

    // Get user's policy
    const policy = await fastify.prisma.policy.findFirst({
      where: { userId: request.user!.id },
    });

    if (!policy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'User policy not found');
    }

    // Check if double confirmation is required
    const portfolioValue = 10000; // TODO: Get actual portfolio value
    const tradeValuePct = body.amount / portfolioValue;
    
    if (tradeValuePct > policy.requireDoubleConfirmAbovePct) {
      if (!body.confirmationCode) {
        throw new ApiError(400, 'CONFIRMATION_REQUIRED', 'Double confirmation required for large trades');
      }
      // TODO: Verify confirmation code
    }

    // Validate against policy
    const validation = await validateTradeCard(tradeCard as any, policy as any, {
      portfolioValue,
      dailyLoss: 0, // TODO: Calculate actual daily loss
    });

    if (!validation.isValid) {
      throw new ApiError(400, 'POLICY_VIOLATION', validation.errors.join(', '));
    }

    // Update trade card
    const updated = await fastify.prisma.tradeCard.update({
      where: { id },
      data: {
        state: 'approved',
        approvedAt: new Date(),
        approvedAmount: body.amount,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'TRADE_CARD_APPROVED',
        entity: 'trade_card',
        entityId: id,
        metadata: { amount: body.amount },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Publish to executor queue
    await fastify.redis.lpush(
      'trade_cards:approved',
      JSON.stringify({
        tradeCardId: id,
        userId: request.user!.id,
        amount: body.amount,
        approvedAt: new Date().toISOString(),
      })
    );

    return {
      success: true,
      data: updated,
    };
  });

  // Reject trade card
  fastify.post('/:id/reject', {
    schema: {
      tags: ['trade-cards'],
      summary: 'Reject trade card',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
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
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = rejectTradeCardSchema.parse(request.body);

    // Get trade card
    const tradeCard = await fastify.prisma.tradeCard.findFirst({
      where: {
        id,
        userId: request.user!.id,
        state: 'awaiting_approval',
      },
    });

    if (!tradeCard) {
      throw new ApiError(404, 'TRADE_CARD_NOT_FOUND', 'Trade card not found or not awaiting approval');
    }

    // Update trade card
    const updated = await fastify.prisma.tradeCard.update({
      where: { id },
      data: {
        state: 'rejected',
        rejectedAt: new Date(),
        rejectionReason: body.reason,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'TRADE_CARD_REJECTED',
        entity: 'trade_card',
        entityId: id,
        metadata: { reason: body.reason },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: updated,
    };
  });

  // Cancel trade card
  fastify.post('/:id/cancel', {
    schema: {
      tags: ['trade-cards'],
      summary: 'Cancel trade card',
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

    // Get trade card
    const tradeCard = await fastify.prisma.tradeCard.findFirst({
      where: {
        id,
        userId: request.user!.id,
        state: { in: ['approved', 'executing'] },
      },
    });

    if (!tradeCard) {
      throw new ApiError(404, 'TRADE_CARD_NOT_FOUND', 'Trade card not found or cannot be cancelled');
    }

    // Update trade card
    const updated = await fastify.prisma.tradeCard.update({
      where: { id },
      data: {
        state: 'cancelled',
        cancelledAt: new Date(),
      },
    });

    // Cancel all pending orders
    await fastify.prisma.order.updateMany({
      where: {
        tradeCardId: id,
        status: { in: ['pending', 'open'] },
      },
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
        action: 'TRADE_CARD_CANCELLED',
        entity: 'trade_card',
        entityId: id,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Publish cancellation to executor
    await fastify.redis.lpush(
      'trade_cards:cancelled',
      JSON.stringify({
        tradeCardId: id,
        userId: request.user!.id,
        cancelledAt: new Date().toISOString(),
      })
    );

    return {
      success: true,
      data: updated,
    };
  });

  // Get trade card statistics
  fastify.get('/stats/summary', {
    schema: {
      tags: ['trade-cards'],
      summary: 'Get trade card statistics',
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
                byState: {
                  type: 'object',
                  properties: {
                    awaiting_approval: { type: 'integer' },
                    approved: { type: 'integer' },
                    rejected: { type: 'integer' },
                    executing: { type: 'integer' },
                    executed: { type: 'integer' },
                    cancelled: { type: 'integer' },
                  },
                },
                byPlaybook: {
                  type: 'object',
                  properties: {
                    neutral_grid: { type: 'integer' },
                    momentum: { type: 'integer' },
                  },
                },
                recentActivity: {
                  type: 'object',
                  properties: {
                    last24h: { type: 'integer' },
                    last7d: { type: 'integer' },
                    last30d: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const userId = request.user!.id;
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      total,
      byState,
      byPlaybook,
      activity24h,
      activity7d,
      activity30d,
    ] = await Promise.all([
      fastify.prisma.tradeCard.count({ where: { userId } }),
      fastify.prisma.tradeCard.groupBy({
        by: ['state'],
        where: { userId },
        _count: true,
      }),
      fastify.prisma.tradeCard.groupBy({
        by: ['playbook'],
        where: { userId },
        _count: true,
      }),
      fastify.prisma.tradeCard.count({
        where: { userId, createdAt: { gte: last24h } },
      }),
      fastify.prisma.tradeCard.count({
        where: { userId, createdAt: { gte: last7d } },
      }),
      fastify.prisma.tradeCard.count({
        where: { userId, createdAt: { gte: last30d } },
      }),
    ]);

    const stateMap = byState.reduce((acc, item) => {
      acc[item.state] = item._count;
      return acc;
    }, {} as Record<string, number>);

    const playbookMap = byPlaybook.reduce((acc, item) => {
      acc[item.playbook] = item._count;
      return acc;
    }, {} as Record<string, number>);

    return {
      success: true,
      data: {
        total,
        byState: {
          awaiting_approval: stateMap.awaiting_approval || 0,
          approved: stateMap.approved || 0,
          rejected: stateMap.rejected || 0,
          executing: stateMap.executing || 0,
          executed: stateMap.executed || 0,
          cancelled: stateMap.cancelled || 0,
        },
        byPlaybook: {
          neutral_grid: playbookMap.neutral_grid || 0,
          momentum: playbookMap.momentum || 0,
        },
        recentActivity: {
          last24h: activity24h,
          last7d: activity7d,
          last30d: activity30d,
        },
      },
    };
  });
};