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
  telegramId: z.string().optional(), // Make optional for dev/admin users
  telegramUsername: z.string().optional(),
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
          telegramUsername: { type: 'string' },
          telegramId: { type: 'string' },
        },
        required: ['email', 'password'],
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
                    telegramUsername: { type: 'string' },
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

    // For MVP, store hashed password in Redis (in production, use a proper auth system)
    const passwordHash = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
    await fastify.redis.set(`user:password:${body.email}`, passwordHash);

    // Create user
    const user = await fastify.prisma.user.create({
      data: {
        id: `usr_${nanoid()}`,
        email: body.email,
        telegramId: body.telegramId || `temp_${nanoid()}`, // Temporary ID for non-Telegram users
        telegramUsername: body.telegramUsername,
        role: 'USER',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        telegramUsername: true,
        role: true,
      },
    });

    // Create default policy for user
    await fastify.prisma.policy.create({
      data: {
        id: `pol_${nanoid()}`,
        userId: user.id,
        riskLevel: 'LOW',
        dailyLossLimitPct: 0.02,
        perTradeCapPct: 0.02,
        maxLeverage: 2,
        allowedPlaybooks: ['NEUTRAL_GRID'],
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

    // Store refresh token in Redis
    await fastify.redis.setex(
      `refresh:${user.id}:${refreshToken}`,
      7 * 24 * 60 * 60, // 7 days in seconds
      JSON.stringify({ userId: user.id, createdAt: new Date().toISOString() })
    );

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
                    telegramUsername: { type: 'string' },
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
  }, async (request) => {
    const body = loginSchema.parse(request.body);
    const env = getEnv();

    // Find user
    const user = await fastify.prisma.user.findUnique({
      where: { email: body.email },
      select: {
        id: true,
        email: true,
        telegramUsername: true,
        role: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // Verify password from Redis (in production, use a proper auth system)
    const storedHash = await fastify.redis.get(`user:password:${body.email}`);
    if (!storedHash) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    
    const validPassword = await bcrypt.compare(body.password, storedHash);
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

    // Store refresh token in Redis
    await fastify.redis.setex(
      `refresh:${user.id}:${refreshToken}`,
      7 * 24 * 60 * 60, // 7 days in seconds
      JSON.stringify({ userId: user.id, createdAt: new Date().toISOString() })
    );

    // Store last login in Redis
    await fastify.redis.set(
      `user:lastLogin:${user.id}`,
      new Date().toISOString()
    );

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
    const userWithoutPassword = user;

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
  }, async (request) => {
    const body = refreshTokenSchema.parse(request.body);
    const env = getEnv();

    try {
      const decoded = await fastify.jwt.verify(body.refreshToken) as any;
      
      if (decoded.type !== 'refresh') {
        throw new ApiError(401, 'INVALID_TOKEN', 'Invalid refresh token');
      }

      // Check if refresh token exists in Redis
      const tokenKey = `refresh:${decoded.id}:${body.refreshToken}`;
      const storedToken = await fastify.redis.get(tokenKey);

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
      await fastify.redis.del(tokenKey);

      // Store new refresh token in Redis
      await fastify.redis.setex(
        `refresh:${user.id}:${newRefreshToken}`,
        7 * 24 * 60 * 60, // 7 days in seconds
        JSON.stringify({ userId: user.id, createdAt: new Date().toISOString() })
      );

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

  // Get current user
  fastify.get('/me', {
    schema: {
      tags: ['auth'],
      summary: 'Get current user from token',
      security: [{ bearerAuth: [] }],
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
                    telegramUsername: { type: 'string', nullable: true },
                    telegramId: { type: 'string', nullable: true },
                    role: { type: 'string' },
                    name: { type: 'string', nullable: true },
                    isActive: { type: 'boolean' },
                    createdAt: { type: 'string' },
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
    const userFromToken = request.user as any;

    // Get full user details from database
    const user = await fastify.prisma.user.findUnique({
      where: { id: userFromToken.id },
      select: {
        id: true,
        email: true,
        telegramUsername: true,
        telegramId: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
    }

    return {
      success: true,
      data: {
        user: {
          ...user,
          name: user.telegramUsername || user.email, // Provide a name field for frontend compatibility
        },
      },
    };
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
  }, async (request) => {
    const body = refreshTokenSchema.parse(request.body);

    // Revoke refresh token from Redis
    const user = request.user as any;
    const tokenKey = `refresh:${user.id}:${body.refreshToken}`;
    await fastify.redis.del(tokenKey);

    // Audit log
    await fastify.prisma.audit.create({
      data: {
        id: `aud_${nanoid()}`,
        userId: user.id,
        action: 'USER_LOGOUT',
        entity: 'user',
        entityId: user.id,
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