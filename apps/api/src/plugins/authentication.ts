import { FastifyPluginAsync, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { getEnv } from '../config/env.js';
import { ApiError } from './error-handler.js';


const authentication: FastifyPluginAsync = async (fastify) => {
  // JWT Authentication
  fastify.decorate('authenticate', async (request: FastifyRequest) => {
    try {
      const token = request.headers.authorization?.replace('Bearer ', '');
      
      if (!token) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      
      // Debug logging
      fastify.log.debug({ tokenLength: token.length, tokenPrefix: token.substring(0, 20) }, 'Verifying token');
      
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
      const permissions = user.role === 'ADMIN' 
        ? ['read', 'write', 'delete', 'admin']
        : ['read', 'write'];
      
      (request as any).user = {
        id: user.id,
        email: user.email || '',
        role: user.role,
        permissions,
      };
    } catch (error) {
      fastify.log.error({ error: error instanceof Error ? error.message : error }, 'JWT verification failed');
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }
  });

  // API Key Authentication
  fastify.decorate('authenticateApiKey', async (request: FastifyRequest) => {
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
    return async (request: FastifyRequest) => {
      if (!request.user) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      
      const user = request.user as any;
      // Case-insensitive role comparison
      const userRole = user.role?.toLowerCase();
      const allowedRoles = roles.map(r => r.toLowerCase());
      
      if (!userRole || !allowedRoles.includes(userRole)) {
        throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
      }
    };
  });

  // Admin-only authorization
  fastify.decorate('requireAdmin', async (request: FastifyRequest) => {
    if (!request.user) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    
    const user = request.user as any;
    if (user.role !== 'ADMIN') {
      throw new ApiError(403, 'FORBIDDEN', 'Admin access required');
    }
  });
};

export default fp(authentication, {
  name: 'authentication',
  dependencies: ['@fastify/jwt'],
});

export { authentication };