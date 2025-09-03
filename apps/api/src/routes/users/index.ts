import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import bcrypt from 'bcryptjs';
import { ApiError } from '../../plugins/error-handler.js';
import { getEnv } from '../../config/env.js';

const updateUserSchema = z.object({
  telegramId: z.string().optional(),
  telegramUsername: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string().min(8),
});

const createApiKeySchema = z.object({
  exchange: z.string().default('blofin'),
  environment: z.enum(['DEMO', 'PRODUCTION']),
  scope: z.enum(['READ_ONLY', 'TRADING']),
  apiKey: z.string(),
  secretKey: z.string(),
  passphrase: z.string().optional(),
});

export const userRoutes: FastifyPluginAsync = async (fastify) => {
  // Get current user
  fastify.get('/me', {
    schema: {
      tags: ['users'],
      summary: 'Get current user profile',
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
                email: { type: 'string' },
                role: { type: 'string' },
                telegramId: { type: 'string' },
                telegramUsername: { type: 'string' },
                isActive: { type: 'boolean' },
                createdAt: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: (request.user as any).id },
      select: {
        id: true,
        email: true,
        role: true,
        telegramId: true,
        telegramUsername: true,
        isActive: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    return {
      success: true,
      data: user,
    };
  });

  // Update current user
  fastify.patch('/me', {
    schema: {
      tags: ['users'],
      summary: 'Update current user profile',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          telegramId: { type: 'string' },
          telegramUsername: { type: 'string' },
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
                email: { type: 'string' },
                role: { type: 'string' },
                telegramId: { type: 'string' },
                telegramUsername: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const body = updateUserSchema.parse(request.body);

    const user = await fastify.prisma.user.update({
      where: { id: (request.user as any).id },
      data: body,
      select: {
        id: true,
        email: true,
        role: true,
        telegramId: true,
        telegramUsername: true,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'USER_UPDATED',
        entity: 'user',
        entityId: user.id,
        metadata: body,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      data: user,
    };
  });

  // Change password
  fastify.post('/me/change-password', {
    schema: {
      tags: ['users'],
      summary: 'Change user password',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          currentPassword: { type: 'string' },
          newPassword: { type: 'string', minLength: 8 },
        },
        required: ['currentPassword', 'newPassword'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const body = changePasswordSchema.parse(request.body);
    const env = getEnv();

    // Get user with password hash
    const user = await fastify.prisma.user.findUnique({
      where: { id: (request.user as any).id },
      select: { id: true },
    });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    // Verify current password
    // Get password from Redis
    const storedHash = await fastify.redis.get(`user:password:${(request.user as any).email}`);
    if (!storedHash) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Password not found');
    }
    const validPassword = await bcrypt.compare(body.currentPassword, storedHash);
    if (!validPassword) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(body.newPassword, env.BCRYPT_ROUNDS);
    
    // Store new password in Redis
    await fastify.redis.set(`user:password:${(request.user as any).email}`, newPasswordHash);

    // Update user timestamp
    await fastify.prisma.user.update({
      where: { id: (request.user as any).id },
      data: { updatedAt: new Date() },
    });

    // Revoke all refresh tokens in Redis (delete all tokens for this user)
    const keys = await fastify.redis.keys(`refresh:${(request.user as any).id}:*`);
    if (keys.length > 0) {
      await fastify.redis.del(...keys);
    }

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'PASSWORD_CHANGED',
        entity: 'user',
        entityId: (request.user as any).id,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      message: 'Password changed successfully',
    };
  });

  // List API keys
  fastify.get('/me/api-keys', {
    schema: {
      tags: ['users'],
      summary: 'List user API keys',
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
                    scopes: { type: 'array', items: { type: 'string' } },
                  isActive: { type: 'boolean' },
                  lastUsedAt: { type: 'string' },
                  expiresAt: { type: 'string' },
                  createdAt: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const apiKeys = await fastify.prisma.apiKey.findMany({
      where: { userId: (request.user as any).id },
      select: {
        id: true,
        scope: true,
        isActive: true,
        lastUsedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      success: true,
      data: apiKeys,
    };
  });

  // Create API key
  fastify.post('/me/api-keys', {
    schema: {
      tags: ['users'],
      summary: 'Create new API key',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          scopes: { type: 'array', items: { type: 'string' } },
          expiresIn: { type: 'number', minimum: 1, maximum: 365 },
        },
        required: ['name'],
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
                key: { type: 'string' },
                scopes: { type: 'array', items: { type: 'string' } },
                expiresAt: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const body = createApiKeySchema.parse(request.body);
    
    // Import encrypt function from shared-utils
    const { encrypt } = await import('@happetrade/shared-utils');

    // Create API key
    const created = await fastify.prisma.apiKey.create({
      data: {
        id: `ak_${nanoid()}`,
        userId: (request.user as any).id,
        exchange: body.exchange,
        environment: body.environment,
        scope: body.scope,
        apiKey: encrypt(body.apiKey),
        secretKey: encrypt(body.secretKey),
        passphrase: body.passphrase ? encrypt(body.passphrase) : null,
        isActive: true,
      },
      select: {
        id: true,
        exchange: true,
        environment: true,
        scope: true,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'API_KEY_CREATED',
        entity: 'api_key',
        entityId: created.id,
        metadata: { exchange: body.exchange, environment: body.environment, scope: body.scope },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return reply.status(201).send({
      success: true,
      data: created,
    });
  });

  // Revoke API key
  fastify.delete('/me/api-keys/:keyId', {
    schema: {
      tags: ['users'],
      summary: 'Revoke API key',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          keyId: { type: 'string' },
        },
        required: ['keyId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { keyId } = request.params as { keyId: string };

    const apiKey = await fastify.prisma.apiKey.findFirst({
      where: {
        id: keyId,
        userId: (request.user as any).id,
      },
    });

    if (!apiKey) {
      throw new ApiError(404, 'API_KEY_NOT_FOUND', 'API key not found');
    }

    // Deactivate API key
    await fastify.prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: false },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: (request.user as any).id,
        action: 'API_KEY_REVOKED',
        entity: 'api_key',
        entityId: keyId,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      message: 'API key revoked successfully',
    };
  });

  // Admin: List all users (admin only)
  fastify.get('/', {
    schema: {
      tags: ['users'],
      summary: 'List all users (admin only)',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          offset: { type: 'integer', minimum: 0, default: 0 },
          role: { type: 'string', enum: ['admin', 'user'] },
          isActive: { type: 'boolean' },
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
                  email: { type: 'string' },
                    role: { type: 'string' },
                  isActive: { type: 'boolean' },
                  createdAt: { type: 'string' },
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
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request) => {
    const { limit = 10, offset = 0, role, isActive } = request.query as any;

    const where: any = {};
    if (role) where.role = role;
    if (isActive !== undefined) where.isActive = isActive;

    const [users, total] = await Promise.all([
      fastify.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
            role: true,
          isActive: true,
          createdAt: true,
          },
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
      }),
      fastify.prisma.user.count({ where }),
    ]);

    return {
      success: true,
      data: users,
      pagination: {
        total,
        limit,
        offset,
      },
    };
  });
};