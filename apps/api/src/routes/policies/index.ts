import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { ApiError } from '../../plugins/error-handler.js';
import { PolicySchema } from '@happetrade/shared-schemas';

const updatePolicySchema = PolicySchema.partial();

export const policyRoutes: FastifyPluginAsync = async (fastify) => {
  // Get user's policy
  fastify.get('/me', {
    schema: {
      tags: ['policies'],
      summary: 'Get current user policy',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
                dailyLossLimitPct: { type: 'number' },
                perTradeCapPct: { type: 'number' },
                maxLeverage: { type: 'number' },
                allowedPlaybooks: {
                  type: 'array',
                  items: { type: 'string' },
                },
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
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const policy = await fastify.prisma.policy.findFirst({
      where: { userId: request.user!.id },
    });

    if (!policy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    return {
      success: true,
      data: policy,
    };
  });

  // Update user's policy
  fastify.patch('/me', {
    schema: {
      tags: ['policies'],
      summary: 'Update current user policy',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
          dailyLossLimitPct: { type: 'number', minimum: 0.01, maximum: 0.1 },
          perTradeCapPct: { type: 'number', minimum: 0.01, maximum: 0.2 },
          maxLeverage: { type: 'number', minimum: 1, maximum: 10 },
          allowedPlaybooks: {
            type: 'array',
            items: { type: 'string', enum: ['neutral_grid', 'momentum'] },
          },
          makerBias: { type: 'boolean' },
          fundingCeilingBp: { type: 'number', minimum: 0, maximum: 100 },
          slippageBps: { type: 'number', minimum: 0, maximum: 100 },
          requireDoubleConfirmAbovePct: { type: 'number', minimum: 0.01, maximum: 1 },
        },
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
    const body = updatePolicySchema.parse(request.body);

    // Get existing policy
    const existingPolicy = await fastify.prisma.policy.findFirst({
      where: { userId: request.user!.id },
    });

    if (!existingPolicy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    // Update policy
    const policy = await fastify.prisma.policy.update({
      where: { id: existingPolicy.id },
      data: body,
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'POLICY_UPDATED',
        entity: 'policy',
        entityId: policy.id,
        metadata: body,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: policy,
    };
  });

  // Get policy by user ID (admin only)
  fastify.get('/:userId', {
    schema: {
      tags: ['policies'],
      summary: 'Get user policy by user ID (admin only)',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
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
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request, reply) => {
    const { userId } = request.params as { userId: string };

    const policy = await fastify.prisma.policy.findFirst({
      where: { userId },
    });

    if (!policy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    return {
      success: true,
      data: policy,
    };
  });

  // Reset policy to defaults
  fastify.post('/me/reset', {
    schema: {
      tags: ['policies'],
      summary: 'Reset policy to default values',
      security: [{ bearerAuth: [] }],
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
    const existingPolicy = await fastify.prisma.policy.findFirst({
      where: { userId: request.user!.id },
    });

    if (!existingPolicy) {
      throw new ApiError(404, 'POLICY_NOT_FOUND', 'Policy not found');
    }

    // Reset to default values
    const defaultPolicy = {
      riskLevel: 'low' as const,
      dailyLossLimitPct: 0.02,
      perTradeCapPct: 0.02,
      maxLeverage: 2,
      allowedPlaybooks: ['neutral_grid'],
      makerBias: true,
      fundingCeilingBp: 8,
      slippageBps: 10,
      requireDoubleConfirmAbovePct: 0.05,
    };

    const policy = await fastify.prisma.policy.update({
      where: { id: existingPolicy.id },
      data: defaultPolicy,
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'POLICY_RESET',
        entity: 'policy',
        entityId: policy.id,
        metadata: { reset: true },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: policy,
    };
  });

  // Validate policy settings
  fastify.post('/validate', {
    schema: {
      tags: ['policies'],
      summary: 'Validate policy settings without saving',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
          dailyLossLimitPct: { type: 'number' },
          perTradeCapPct: { type: 'number' },
          maxLeverage: { type: 'number' },
          allowedPlaybooks: {
            type: 'array',
            items: { type: 'string' },
          },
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
                isValid: { type: 'boolean' },
                warnings: {
                  type: 'array',
                  items: { type: 'string' },
                },
                errors: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const body = request.body as any;
    
    const warnings: string[] = [];
    const errors: string[] = [];

    // Validate risk level consistency
    if (body.riskLevel === 'low') {
      if (body.maxLeverage > 3) {
        warnings.push('High leverage not recommended for low risk profile');
      }
      if (body.perTradeCapPct > 0.03) {
        warnings.push('Large position size not recommended for low risk profile');
      }
    }

    if (body.riskLevel === 'high') {
      if (body.dailyLossLimitPct < 0.05) {
        warnings.push('Consider higher daily loss limit for high risk profile');
      }
    }

    // Validate leverage
    if (body.maxLeverage > 10) {
      errors.push('Maximum leverage cannot exceed 10x');
    }

    // Validate percentages
    if (body.dailyLossLimitPct > 0.1) {
      errors.push('Daily loss limit cannot exceed 10%');
    }

    if (body.perTradeCapPct > 0.2) {
      errors.push('Per trade cap cannot exceed 20%');
    }

    // Check funding ceiling
    if (body.fundingCeilingBp > 100) {
      warnings.push('High funding ceiling may result in excessive costs');
    }

    // Check slippage
    if (body.slippageBps > 50) {
      warnings.push('High slippage tolerance may result in poor execution');
    }

    return {
      success: true,
      data: {
        isValid: errors.length === 0,
        warnings,
        errors,
      },
    };
  });
};