export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly context?: Record<string, any>;

  constructor(
    message: string,
    statusCode: number = 500,
    isOperational: boolean = true,
    context?: Record<string, any>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.context = context;

    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, context?: Record<string, any>) {
    super(message, 400, true, context);
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication failed', context?: Record<string, any>) {
    super(message, 401, true, context);
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string = 'Insufficient permissions', context?: Record<string, any>) {
    super(message, 403, true, context);
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    const message = id
      ? `${resource} with id ${id} not found`
      : `${resource} not found`;
    super(message, 404, true, { resource, id });
  }
}

export class ConflictError extends AppError {
  constructor(message: string, context?: Record<string, any>) {
    super(message, 409, true, context);
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfter?: number) {
    super('Rate limit exceeded', 429, true, { retryAfter });
  }
}

export class ExchangeError extends AppError {
  public readonly exchange: string;
  public readonly originalError?: any;

  constructor(
    exchange: string,
    message: string,
    originalError?: any,
    context?: Record<string, any>
  ) {
    super(message, 503, true, { ...context, exchange });
    this.exchange = exchange;
    this.originalError = originalError;
  }
}

export class PolicyViolationError extends AppError {
  public readonly violations: string[];

  constructor(violations: string[], context?: Record<string, any>) {
    const message = `Policy violation: ${violations.join(', ')}`;
    super(message, 422, true, context);
    this.violations = violations;
  }
}

export class IdempotencyError extends AppError {
  constructor(idempotencyKey: string) {
    super(
      'Request with this idempotency key already processed',
      409,
      true,
      { idempotencyKey }
    );
  }
}

export class CircuitBreakerError extends AppError {
  constructor(service: string, reason: string) {
    super(
      `Circuit breaker open for ${service}: ${reason}`,
      503,
      true,
      { service, reason }
    );
  }
}

// Error handler utility
export const isOperationalError = (error: Error): boolean => {
  if (error instanceof AppError) {
    return error.isOperational;
  }
  return false;
};

export const formatErrorResponse = (error: Error) => {
  if (error instanceof AppError) {
    return {
      error: {
        message: error.message,
        statusCode: error.statusCode,
        context: error.context
      }
    };
  }

  // Don't expose internal errors in production
  const isDevelopment = process.env.NODE_ENV === 'development';
  return {
    error: {
      message: isDevelopment ? error.message : 'Internal server error',
      statusCode: 500
    }
  };
};