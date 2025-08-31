import { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import fp from 'fastify-plugin';
import bcrypt from 'bcryptjs';
import { getEnv } from '../config/env.js';
import { ApiError } from './error-handler.js';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authenticateApiKey: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    authorize: (roles: string[]) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
  
  interface FastifyRequest {
    user?: {
      id: string;
      email: string;
      role: string;
      permissions: string[];
    };
    apiKey?: {
      id: string;
      name: string;
      userId: string;
      scopes: string[];
    };
  }
}

const authentication: FastifyPluginAsync = async (fastify) => {
  // JWT Authentication
  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const token = request.headers.authorization?.replace('Bearer ', '');
      
      if (!token) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      
      const decoded = await fastify.jwt.verify(token);
      
      // Get user from database
      const user = await fastify.prisma.user.findUnique({
        where: { id: (decoded as any).id },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
        },
      });
      
      if (!user || !user.isActive) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Invalid authentication');
      }
      
      // For now, set permissions based on role
      // TODO: Add rolePermission table if needed
      const permissions = user.role === 'admin' 
        ? ['read', 'write', 'delete', 'admin']
        : ['read', 'write'];
      
      request.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        permissions,
      };
    } catch (error) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }
  });

  // API Key Authentication
  fastify.decorate('authenticateApiKey', async (request: FastifyRequest, reply: FastifyReply) => {
    const apiKeyHeader = request.headers['x-api-key'] as string;
    
    if (!apiKeyHeader) {
      throw new ApiError(401, 'UNAUTHORIZED', 'API key required');
    }
    
    const env = getEnv();
    if (!apiKeyHeader.startsWith(env.API_KEY_PREFIX)) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid API key format');
    }
    
    // Find API key by comparing the raw key
    // In production, you should store a hash of the key
    const apiKey = await fastify.prisma.apiKey.findFirst({
      where: {
        apiKey: apiKeyHeader,
        isActive: true,
      },
    });
    
    if (!apiKey) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid API key');
    }
    
    // Check if user is active
    const user = await fastify.prisma.user.findUnique({
      where: { id: apiKey.userId },
      select: { isActive: true },
    });
    
    if (!user?.isActive) {
      throw new ApiError(401, 'UNAUTHORIZED', 'User account is not active');
    }
    
    // Update last used timestamp
    await fastify.prisma.apiKey.update({
      where: { id: apiKey.id },
      data: { lastUsedAt: new Date() },
    });
    
    request.apiKey = {
      id: apiKey.id,
      name: apiKey.exchange,
      userId: apiKey.userId,
      scopes: [apiKey.scope],
    };
  });

  // Role-Based Authorization
  fastify.decorate('authorize', (roles: string[]) => {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.user) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      
      if (!roles.includes(request.user.role)) {
        throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
      }
    };
  });
};

export default fp(authentication, {
  name: 'authentication',
  dependencies: ['jwt'],
});

export { authentication };