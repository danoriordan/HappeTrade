import pino from 'pino';

const isDevelopment = process.env.NODE_ENV === 'development';
const logLevel = process.env.LOG_LEVEL || 'info';

// Base logger configuration
const baseConfig: pino.LoggerOptions = {
  level: logLevel,
  formatters: {
    level: (label) => {
      return { level: label.toUpperCase() };
    }
  },
  redact: {
    paths: [
      'password',
      'apiKey',
      'secretKey',
      'passphrase',
      'token',
      'authorization',
      '*.password',
      '*.apiKey',
      '*.secretKey',
      '*.passphrase',
      '*.token'
    ],
    censor: '[REDACTED]'
  }
};

// Development transport with pretty printing
const devTransport = {
  target: 'pino-pretty',
  options: {
    colorize: true,
    translateTime: 'HH:MM:ss Z',
    ignore: 'pid,hostname'
  }
};

// Create logger with conditional transport
export const logger = isDevelopment
  ? pino({
      ...baseConfig,
      transport: devTransport
    })
  : pino(baseConfig);

// Create child loggers for different modules
export const createLogger = (name: string) => {
  return logger.child({ module: name });
};

// Structured logging helpers
export const logRequest = (
  method: string,
  url: string,
  statusCode: number,
  responseTime: number,
  userId?: string
) => {
  logger.info({
    type: 'http_request',
    method,
    url,
    statusCode,
    responseTime,
    userId
  });
};

export const logTradeAction = (
  action: string,
  userId: string,
  tradeCardId: string,
  details: Record<string, any>
) => {
  logger.info({
    type: 'trade_action',
    action,
    userId,
    tradeCardId,
    ...details
  });
};

export const logError = (
  error: Error,
  context: Record<string, any> = {}
) => {
  logger.error({
    type: 'error',
    error: {
      message: error.message,
      stack: error.stack,
      name: error.name
    },
    ...context
  });
};

export const logMetric = (
  metricName: string,
  value: number,
  tags: Record<string, string> = {}
) => {
  logger.info({
    type: 'metric',
    metric: metricName,
    value,
    tags
  });
};