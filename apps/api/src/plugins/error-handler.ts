import { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { ZodError } from 'zod';
import { logger } from '@happetrade/shared-utils';

export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const errorHandler: FastifyPluginAsync = async (fastify) => {
  // Extend Fastify with ApiError class
  fastify.decorate('ApiError', ApiError);
  
  // Global error handler
  fastify.setErrorHandler(async (error, request: FastifyRequest, reply: FastifyReply) => {
    const requestId = request.id;
    
    // Log the error
    logger.error({
      requestId,
      error: {
        message: error.message,
        stack: error.stack,
        statusCode: (error as any).statusCode,
        code: (error as any).code,
      },
      request: {
        method: request.method,
        url: request.url,
        params: request.params,
        query: request.query,
        headers: {
          ...request.headers,
          authorization: request.headers.authorization ? '[REDACTED]' : undefined,
        },
      },
    }, 'Request error');

    let statusCode = 500;
    let errorCode = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    // Handle different error types
    if (error instanceof ApiError) {
      statusCode = error.statusCode;
      errorCode = error.code;
      message = error.message;
      details = error.details;
    } else if (error instanceof ZodError) {
      statusCode = 400;
      errorCode = 'VALIDATION_ERROR';
      message = 'Request validation failed';
      details = error.errors;
    } else if (error.validation) {
      // Fastify validation error
      statusCode = 400;
      errorCode = 'VALIDATION_ERROR';
      message = 'Request validation failed';
      details = error.validation;
    } else if ((error as any).statusCode) {
      statusCode = (error as any).statusCode;
      if (statusCode === 401) {
        errorCode = 'UNAUTHORIZED';
        message = error.message || 'Authentication required';
      } else if (statusCode === 403) {
        errorCode = 'FORBIDDEN';
        message = error.message || 'Insufficient permissions';
      } else if (statusCode === 404) {
        errorCode = 'NOT_FOUND';
        message = error.message || 'Resource not found';
      } else if (statusCode === 429) {
        errorCode = 'RATE_LIMITED';
        message = error.message || 'Too many requests';
      }
    }

    const response: ErrorResponse = {
      success: false,
      error: {
        code: errorCode,
        message,
        requestId,
        ...(process.env.NODE_ENV === 'development' && { details }),
      },
    };

    return reply.status(statusCode).send(response);
  });

  // Handle 404s
  fastify.setNotFoundHandler(async (request: FastifyRequest, reply: FastifyReply) => {
    const response: ErrorResponse = {
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
        requestId: request.id,
      },
    };
    
    return reply.status(404).send(response);
  });
};

export default fp(errorHandler, {
  name: 'error-handler',
});

export { errorHandler, ApiError };