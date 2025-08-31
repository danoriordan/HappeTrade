import { FastifyPluginAsync } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { getEnv } from '../../config/env.js';
import { ApiError } from '../../plugins/error-handler.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  telegramId: z.string().optional(),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string(),
});

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  // Register
  fastify.post('/register', {
    schema: {
      tags: ['auth'],
      summary: 'Register a new user',
      body: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
          name: { type: 'string', minLength: 1 },
          telegramId: { type: 'string' },
        },
        required: ['email', 'password', 'name'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                user: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    email: { type: 'string' },
                    name: { type: 'string' },
                    role: { type: 'string' },
                  },
                },
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const env = getEnv();

    // Check if user exists
    const existingUser = await fastify.prisma.user.findUnique({
      where: { email: body.email },
    });

    if (existingUser) {
      throw new ApiError(409, 'USER_EXISTS', 'User with this email already exists');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);

    // Create user
    const user = await fastify.prisma.user.create({
      data: {
        id: `usr_${nanoid()}`,
        email: body.email,
        passwordHash,
        name: body.name,
        telegramId: body.telegramId,
        role: 'user',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    // Create default policy for user
    await fastify.prisma.policy.create({
      data: {
        id: `pol_${nanoid()}`,
        userId: user.id,
        riskLevel: 'low',
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02,
        maxLeverage: 2,
        allowedPlaybooks: ['neutral_grid'],
        makerBias: true,
        fundingCeilingBp: 8,
        slippageBps: 10,
        requireDoubleConfirmAbovePct: 0.05,
      },
    });

    // Generate tokens
    const accessToken = await fastify.jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    const refreshToken = await fastify.jwt.sign(
      { id: user.id, type: 'refresh' },
      { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
    );

    // Store refresh token
    await fastify.prisma.refreshToken.create({
      data: {
        id: `rt_${nanoid()}`,
        token: refreshToken,
        userId: user.id,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: user.id,
        action: 'USER_REGISTERED',
        entity: 'user',
        entityId: user.id,
        metadata: { email: user.email },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return reply.status(201).send({
      success: true,
      data: {
        user,
        accessToken,
        refreshToken,
      },
    });
  });

  // Login
  fastify.post('/login', {
    schema: {
      tags: ['auth'],
      summary: 'Login with email and password',
      body: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
        },
        required: ['email', 'password'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                user: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    email: { type: 'string' },
                    name: { type: 'string' },
                    role: { type: 'string' },
                  },
                },
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const env = getEnv();

    // Find user
    const user = await fastify.prisma.user.findUnique({
      where: { email: body.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // Verify password
    const validPassword = await bcrypt.compare(body.password, user.passwordHash);
    if (!validPassword) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // Generate tokens
    const accessToken = await fastify.jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    const refreshToken = await fastify.jwt.sign(
      { id: user.id, type: 'refresh' },
      { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
    );

    // Store refresh token
    await fastify.prisma.refreshToken.create({
      data: {
        id: `rt_${nanoid()}`,
        token: refreshToken,
        userId: user.id,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    // Update last login
    await fastify.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: user.id,
        action: 'USER_LOGIN',
        entity: 'user',
        entityId: user.id,
        metadata: { email: user.email },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Remove password hash from response
    const { passwordHash, ...userWithoutPassword } = user;

    return {
      success: true,
      data: {
        user: userWithoutPassword,
        accessToken,
        refreshToken,
      },
    };
  });

  // Refresh Token
  fastify.post('/refresh', {
    schema: {
      tags: ['auth'],
      summary: 'Refresh access token',
      body: {
        type: 'object',
        properties: {
          refreshToken: { type: 'string' },
        },
        required: ['refreshToken'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
              },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const body = refreshTokenSchema.parse(request.body);
    const env = getEnv();

    try {
      const decoded = await fastify.jwt.verify(body.refreshToken) as any;
      
      if (decoded.type !== 'refresh') {
        throw new ApiError(401, 'INVALID_TOKEN', 'Invalid refresh token');
      }

      // Check if refresh token exists and is valid
      const storedToken = await fastify.prisma.refreshToken.findFirst({
        where: {
          token: body.refreshToken,
          userId: decoded.id,
          expiresAt: { gt: new Date() },
          revokedAt: null,
        },
      });

      if (!storedToken) {
        throw new ApiError(401, 'INVALID_TOKEN', 'Invalid or expired refresh token');
      }

      // Get user
      const user = await fastify.prisma.user.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      if (!user || !user.isActive) {
        throw new ApiError(401, 'USER_INACTIVE', 'User account is not active');
      }

      // Generate new tokens
      const accessToken = await fastify.jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        { expiresIn: env.JWT_EXPIRES_IN }
      );

      const newRefreshToken = await fastify.jwt.sign(
        { id: user.id, type: 'refresh' },
        { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
      );

      // Revoke old refresh token
      await fastify.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date() },
      });

      // Store new refresh token
      await fastify.prisma.refreshToken.create({
        data: {
          id: `rt_${nanoid()}`,
          token: newRefreshToken,
          userId: user.id,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      return {
        success: true,
        data: {
          accessToken,
          refreshToken: newRefreshToken,
        },
      };
    } catch (error) {
      throw new ApiError(401, 'INVALID_TOKEN', 'Invalid refresh token');
    }
  });

  // Logout
  fastify.post('/logout', {
    schema: {
      tags: ['auth'],
      summary: 'Logout and revoke refresh token',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          refreshToken: { type: 'string' },
        },
        required: ['refreshToken'],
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
    const body = refreshTokenSchema.parse(request.body);

    // Revoke refresh token
    await fastify.prisma.refreshToken.updateMany({
      where: {
        token: body.refreshToken,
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
        action: 'USER_LOGOUT',
        entity: 'user',
        entityId: request.user!.id,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    return {
      success: true,
      message: 'Logged out successfully',
    };
  });
};