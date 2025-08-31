import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../plugins/error-handler.js';

export function validateRequest(schema: {
  body?: z.ZodSchema;
  query?: z.ZodSchema;
  params?: z.ZodSchema;
  headers?: z.ZodSchema;
}) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      if (schema.body) {
        request.body = schema.body.parse(request.body);
      }
      
      if (schema.query) {
        request.query = schema.query.parse(request.query);
      }
      
      if (schema.params) {
        request.params = schema.params.parse(request.params);
      }
      
      if (schema.headers) {
        request.headers = schema.headers.parse(request.headers);
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', error.errors);
      }
      throw error;
    }
  };
}

// Pagination schema
export const paginationSchema = z.object({
  limit: z.coerce.number().min(1).max(100).default(10),
  offset: z.coerce.number().min(0).default(0),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Common query filters
export const dateRangeSchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

// UUID validation
export const uuidSchema = z.string().regex(/^[a-z]+_[a-zA-Z0-9]+$/);

// API response wrapper
export function successResponse<T>(data: T, meta?: any) {
  return {
    success: true,
    data,
    ...(meta && { meta }),
  };
}

export function errorResponse(code: string, message: string, details?: any) {
  return {
    success: false,
    error: {
      code,
      message,
      ...(details && { details }),
    },
  };
}