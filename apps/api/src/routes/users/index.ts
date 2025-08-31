import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import bcrypt from 'bcryptjs';
import { ApiError } from '../../plugins/error-handler.js';
import { getEnv } from '../../config/env.js';

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  telegramId: z.string().optional(),
  telegramUsername: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string().min(8),
});

const createApiKeySchema = z.object({
  name: z.string().min(1),
  scopes: z.array(z.string()).default(['read']),
  expiresIn: z.number().default(90), // days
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
                name: { type: 'string' },
                role: { type: 'string' },
                telegramId: { type: 'string' },
                telegramUsername: { type: 'string' },
                isActive: { type: 'boolean' },
                createdAt: { type: 'string' },
                lastLoginAt: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        telegramId: true,
        telegramUsername: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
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
          name: { type: 'string', minLength: 1 },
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
                name: { type: 'string' },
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
  }, async (request, reply) => {
    const body = updateUserSchema.parse(request.body);

    const user = await fastify.prisma.user.update({
      where: { id: request.user!.id },
      data: body,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        telegramId: true,
        telegramUsername: true,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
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
  }, async (request, reply) => {
    const body = changePasswordSchema.parse(request.body);
    const env = getEnv();

    // Get user with password hash
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user!.id },
      select: { passwordHash: true },
    });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    // Verify current password
    const validPassword = await bcrypt.compare(body.currentPassword, user.passwordHash);
    if (!validPassword) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(body.newPassword, env.BCRYPT_ROUNDS);

    // Update password
    await fastify.prisma.user.update({
      where: { id: request.user!.id },
      data: { passwordHash: newPasswordHash },
    });

    // Revoke all refresh tokens
    await fastify.prisma.refreshToken.updateMany({
      where: {
        userId: request.user!.id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'PASSWORD_CHANGED',
        entity: 'user',
        entityId: request.user!.id,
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
                  name: { type: 'string' },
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
  }, async (request, reply) => {
    const apiKeys = await fastify.prisma.apiKey.findMany({
      where: { userId: request.user!.id },
      select: {
        id: true,
        name: true,
        scopes: true,
        isActive: true,
        lastUsedAt: true,
        expiresAt: true,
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
          name: { type: 'string', minLength: 1 },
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
                name: { type: 'string' },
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
    const env = getEnv();

    // Generate API key
    const keyId = nanoid();
    const keySecret = nanoid(32);
    const apiKey = `${env.API_KEY_PREFIX}${keyId}_${keySecret}`;
    
    // Hash the key for storage
    const keyHash = await bcrypt.hash(apiKey, env.BCRYPT_ROUNDS);

    // Calculate expiration
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + body.expiresIn);

    // Create API key
    const created = await fastify.prisma.apiKey.create({
      data: {
        id: `ak_${keyId}`,
        userId: request.user!.id,
        name: body.name,
        keyHash,
        scopes: body.scopes,
        isActive: true,
        expiresAt,
      },
      select: {
        id: true,
        name: true,
        scopes: true,
        expiresAt: true,
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: request.user!.id,
        action: 'API_KEY_CREATED',
        entity: 'api_key',
        entityId: created.id,
        metadata: { name: body.name, scopes: body.scopes },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return reply.status(201).send({
      success: true,
      data: {
        ...created,
        key: apiKey, // Only shown once
      },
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
  }, async (request, reply) => {
    const { keyId } = request.params as { keyId: string };

    const apiKey = await fastify.prisma.apiKey.findFirst({
      where: {
        id: keyId,
        userId: request.user!.id,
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
        userId: request.user!.id,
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
                  name: { type: 'string' },
                  role: { type: 'string' },
                  isActive: { type: 'boolean' },
                  createdAt: { type: 'string' },
                  lastLoginAt: { type: 'string' },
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
  }, async (request, reply) => {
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
          name: true,
          role: true,
          isActive: true,
          createdAt: true,
          lastLoginAt: true,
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