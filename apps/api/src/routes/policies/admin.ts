import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { ApiError } from '../../plugins/error-handler.js';

const updatePolicySchema = z.object({
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  dailyLossLimitPct: z.number().min(0).max(1).optional(),
  perTradeCapPct: z.number().min(0).max(1).optional(),
  maxLeverage: z.number().min(1).max(100).optional(),
  allowedPlaybooks: z.array(z.string()).optional(),
  makerBias: z.boolean().optional(),
  fundingCeilingBp: z.number().min(0).optional(),
  slippageBps: z.number().min(0).optional(),
  requireDoubleConfirmAbovePct: z.number().min(0).max(1).optional(),
});

export const adminPolicyRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all policies (admin only)
  fastify.get('/', {
    schema: {
      tags: ['policies'],
      summary: 'Get all user policies (admin only)',
      security: [{ bearerAuth: [] }],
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
                  userId: { type: 'string' },
                  riskLevel: { type: 'string' },
                  dailyLossLimitPct: { type: 'number' },
                  perTradeCapPct: { type: 'number' },
                  maxLeverage: { type: 'number' },
                  allowedPlaybooks: { type: 'array', items: { type: 'string' } },
                  makerBias: { type: 'boolean' },
                  fundingCeilingBp: { type: 'number' },
                  slippageBps: { type: 'number' },
                  requireDoubleConfirmAbovePct: { type: 'number' },
                  createdAt: { type: 'string' },
                  updatedAt: { type: 'string' },
                  user: {
                    type: 'object',
                    properties: {
                      email: { type: 'string' },
                      telegramUsername: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async () => {
    const policies = await fastify.prisma.policy.findMany({
      include: {
        user: {
          select: {
            email: true,
            telegramUsername: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      success: true,
      data: policies,
    };
  });

  // Get policy by ID (admin only)
  fastify.get('/:policyId', {
    schema: {
      tags: ['policies'],
      summary: 'Get policy by ID (admin only)',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          policyId: { type: 'string' },
        },
        required: ['policyId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                userId: { type: 'string' },
                riskLevel: { type: 'string' },
                dailyLossLimitPct: { type: 'number' },
                perTradeCapPct: { type: 'number' },
                maxLeverage: { type: 'number' },
                allowedPlaybooks: { type: 'array', items: { type: 'string' } },
                makerBias: { type: 'boolean' },
                fundingCeilingBp: { type: 'number' },
                slippageBps: { type: 'number' },
                requireDoubleConfirmAbovePct: { type: 'number' },
                createdAt: { type: 'string' },
                updatedAt: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request) => {
    const { policyId } = request.params as { policyId: string };

    const policy = await fastify.prisma.policy.findUnique({
      where: { id: policyId },
    });

    if (!policy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    return {
      success: true,
      data: policy,
    };
  });

  // Update policy (admin only)
  fastify.patch('/:policyId', {
    schema: {
      tags: ['policies'],
      summary: 'Update policy (admin only)',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          policyId: { type: 'string' },
        },
        required: ['policyId'],
      },
      body: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          dailyLossLimitPct: { type: 'number' },
          perTradeCapPct: { type: 'number' },
          maxLeverage: { type: 'number' },
          allowedPlaybooks: { type: 'array', items: { type: 'string' } },
          makerBias: { type: 'boolean' },
          fundingCeilingBp: { type: 'number' },
          slippageBps: { type: 'number' },
          requireDoubleConfirmAbovePct: { type: 'number' },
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
                id: { type: 'string' },
                userId: { type: 'string' },
                riskLevel: { type: 'string' },
                dailyLossLimitPct: { type: 'number' },
                perTradeCapPct: { type: 'number' },
                maxLeverage: { type: 'number' },
                allowedPlaybooks: { type: 'array', items: { type: 'string' } },
                makerBias: { type: 'boolean' },
                fundingCeilingBp: { type: 'number' },
                slippageBps: { type: 'number' },
                requireDoubleConfirmAbovePct: { type: 'number' },
                updatedAt: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request) => {
    const { policyId } = request.params as { policyId: string };
    const body = updatePolicySchema.parse(request.body);

    // Check if policy exists
    const existingPolicy = await fastify.prisma.policy.findUnique({
      where: { id: policyId },
    });

    if (!existingPolicy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    // Update policy
    const updatedPolicy = await fastify.prisma.policy.update({
      where: { id: policyId },
      data: body,
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'POLICY_UPDATED',
        entity: 'policy',
        entityId: policyId,
        metadata: {
          changes: body,
          adminId: (request.user as any).id,
        },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: updatedPolicy,
    };
  });

  // Create policy for user (admin only)
  fastify.post('/user/:userId', {
    schema: {
      tags: ['policies'],
      summary: 'Create policy for user (admin only)',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
      },
      body: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          dailyLossLimitPct: { type: 'number' },
          perTradeCapPct: { type: 'number' },
          maxLeverage: { type: 'number' },
          allowedPlaybooks: { type: 'array', items: { type: 'string' } },
          makerBias: { type: 'boolean' },
          fundingCeilingBp: { type: 'number' },
          slippageBps: { type: 'number' },
          requireDoubleConfirmAbovePct: { type: 'number' },
        },
        required: ['riskLevel'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                userId: { type: 'string' },
                riskLevel: { type: 'string' },
                dailyLossLimitPct: { type: 'number' },
                perTradeCapPct: { type: 'number' },
                maxLeverage: { type: 'number' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    const body = updatePolicySchema.parse(request.body);

    // Check if user exists
    const user = await fastify.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    // Check if user already has a policy
    const existingPolicy = await fastify.prisma.policy.findUnique({
      where: { userId },
    });

    if (existingPolicy) {
      throw new ApiError(409, 'POLICY_EXISTS', 'User already has a policy');
    }

    // Create policy with defaults
    const policy = await fastify.prisma.policy.create({
      data: {
        id: `pol_${nanoid()}`,
        userId,
        riskLevel: body.riskLevel || 'LOW',
        dailyLossLimitPct: body.dailyLossLimitPct ?? 0.02,
        perTradeCapPct: body.perTradeCapPct ?? 0.02,
        maxLeverage: body.maxLeverage ?? 2,
        allowedPlaybooks: body.allowedPlaybooks || ['NEUTRAL_GRID'],
        makerBias: body.makerBias ?? true,
        fundingCeilingBp: body.fundingCeilingBp ?? 8,
        slippageBps: body.slippageBps ?? 10,
        requireDoubleConfirmAbovePct: body.requireDoubleConfirmAbovePct ?? 0.05,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'POLICY_CREATED',
        entity: 'policy',
        entityId: policy.id,
        metadata: {
          userId,
          adminId: (request.user as any).id,
        },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return reply.status(201).send({
      success: true,
      data: policy,
    });
  });
};