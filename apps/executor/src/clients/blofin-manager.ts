import { PrismaClient, ApiKey } from '@prisma/client';
import { BlofinClient, BlofinConfig } from '@happetrade/adapters-blofin';
import { createLogger, decrypt } from '@happetrade/shared-utils';

const logger = createLogger('executor:blofin-manager');

interface ClientCacheEntry {
  client: BlofinClient;
  lastUsed: Date;
  environment: 'demo' | 'production';
}

export class BlofinClientManager {
  private clients: Map<string, ClientCacheEntry> = new Map();
  private symbolFilters: Map<string, any> = new Map();
  private prisma: PrismaClient;
  private cleanupInterval?: NodeJS.Timeout;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
    
    // Cleanup unused clients every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupUnusedClients();
    }, 5 * 60 * 1000);
  }

  async initialize(): Promise<void> {
    logger.info('Initializing Blofin client manager');
    
    // Load symbol filters for all symbols we might trade
    // This is done once at startup to avoid repeated API calls
    try {
      // Use a demo client to fetch instrument info
      const demoConfig: BlofinConfig = {
        apiKey: process.env.BLOFIN_DEMO_API_KEY || '',
        apiSecret: process.env.BLOFIN_DEMO_SECRET || '',
        passphrase: process.env.BLOFIN_DEMO_PASSPHRASE || '',
        isDemo: true,
        timeout: 10000,
        maxRetries: 3
      };

      if (demoConfig.apiKey) {
        const demoClient = new BlofinClient(demoConfig);
        const instruments = await demoClient.getInstruments();
        
        for (const instrument of instruments) {
          this.symbolFilters.set(instrument.symbol, {
            symbol: instrument.symbol,
            baseCurrency: instrument.baseCurrency,
            quoteCurrency: instrument.quoteCurrency,
            minOrderSize: parseFloat(instrument.minOrderSize),
            maxOrderSize: parseFloat(instrument.maxOrderSize),
            tickSize: parseFloat(instrument.tickSize),
            lotSize: parseFloat(instrument.lotSize),
            minNotional: parseFloat(instrument.minNotional || '10'),
            maxLeverage: parseFloat(instrument.maxLeverage),
            makerFee: parseFloat(instrument.makerFee || '0.0002'),
            takerFee: parseFloat(instrument.takerFee || '0.0005')
          });
        }

        logger.info({
          message: 'Loaded symbol filters',
          count: this.symbolFilters.size
        });
      }
    } catch (error) {
      logger.error({
        message: 'Failed to load symbol filters',
        error: (error as Error).message
      });
    }
  }

  async getClient(userId: string, preferDemo: boolean = false): Promise<BlofinClient> {
    const cacheKey = `${userId}_${preferDemo ? 'demo' : 'prod'}`;
    
    // Check cache first
    const cached = this.clients.get(cacheKey);
    if (cached) {
      cached.lastUsed = new Date();
      return cached.client;
    }

    // Load API keys from database
    const apiKey = await this.loadApiKey(userId, preferDemo);
    if (!apiKey) {
      throw new Error(`No API key found for user ${userId} (${preferDemo ? 'demo' : 'production'})`);
    }

    // Decrypt credentials
    const decryptedSecret = await decrypt(apiKey.encryptedSecret);
    const decryptedPassphrase = await decrypt(apiKey.encryptedPassphrase);

    // Create client config
    const config: BlofinConfig = {
      apiKey: apiKey.apiKey,
      apiSecret: decryptedSecret,
      passphrase: decryptedPassphrase,
      isDemo: apiKey.environment === 'DEMO',
      timeout: parseInt(process.env.BLOFIN_TIMEOUT || '10000'),
      maxRetries: parseInt(process.env.BLOFIN_MAX_RETRIES || '3')
    };

    // Create and cache client
    const client = new BlofinClient(config);
    
    this.clients.set(cacheKey, {
      client,
      lastUsed: new Date(),
      environment: apiKey.environment === 'DEMO' ? 'demo' : 'production'
    });

    logger.info({
      message: 'Created Blofin client',
      userId,
      environment: apiKey.environment,
      exchange: apiKey.exchange
    });

    return client;
  }

  private async loadApiKey(userId: string, preferDemo: boolean): Promise<ApiKey | null> {
    // First try to get the preferred environment
    let apiKey = await this.prisma.apiKey.findFirst({
      where: {
        userId,
        exchange: 'BLOFIN',
        environment: preferDemo ? 'DEMO' : 'PRODUCTION',
        isActive: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    // If not found and we prefer demo, try production as fallback
    if (!apiKey && preferDemo) {
      apiKey = await this.prisma.apiKey.findFirst({
        where: {
          userId,
          exchange: 'BLOFIN',
          environment: 'PRODUCTION',
          isActive: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      });
    }

    // If not found and we prefer production, try demo as fallback
    if (!apiKey && !preferDemo) {
      apiKey = await this.prisma.apiKey.findFirst({
        where: {
          userId,
          exchange: 'BLOFIN',
          environment: 'DEMO',
          isActive: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      });
    }

    return apiKey;
  }

  async validateApiKey(userId: string, environment: 'demo' | 'production'): Promise<boolean> {
    try {
      const client = await this.getClient(userId, environment === 'demo');
      const account = await client.getAccountBalance();
      
      return account !== null && account !== undefined;
    } catch (error) {
      logger.error({
        message: 'API key validation failed',
        userId,
        environment,
        error: (error as Error).message
      });
      return false;
    }
  }

  getSymbolFilter(symbol: string): any {
    return this.symbolFilters.get(symbol);
  }

  roundPrice(symbol: string, price: number): number {
    const filter = this.symbolFilters.get(symbol);
    if (!filter) {
      logger.warn({ message: 'No filter for symbol', symbol });
      return price;
    }
    
    const tickSize = filter.tickSize;
    return Math.round(price / tickSize) * tickSize;
  }

  roundQuantity(symbol: string, quantity: number): number {
    const filter = this.symbolFilters.get(symbol);
    if (!filter) {
      logger.warn({ message: 'No filter for symbol', symbol });
      return quantity;
    }
    
    const lotSize = filter.lotSize;
    return Math.floor(quantity / lotSize) * lotSize;
  }

  validateOrderParams(symbol: string, price: number | undefined, quantity: number): { valid: boolean; error?: string } {
    const filter = this.symbolFilters.get(symbol);
    if (!filter) {
      return { valid: false, error: `No filter for symbol ${symbol}` };
    }

    // Check quantity bounds
    if (quantity < filter.minOrderSize) {
      return {
        valid: false,
        error: `Quantity ${quantity} below minimum ${filter.minOrderSize}`
      };
    }

    if (quantity > filter.maxOrderSize) {
      return {
        valid: false,
        error: `Quantity ${quantity} above maximum ${filter.maxOrderSize}`
      };
    }

    // Check notional value for limit orders
    if (price) {
      const notional = quantity * price;
      if (notional < filter.minNotional) {
        return {
          valid: false,
          error: `Notional ${notional} below minimum ${filter.minNotional}`
        };
      }
    }

    // Validate precision
    const roundedQty = this.roundQuantity(symbol, quantity);
    if (Math.abs(roundedQty - quantity) > 0.00000001) {
      return {
        valid: false,
        error: `Quantity precision invalid. Use ${roundedQty}`
      };
    }

    if (price) {
      const roundedPrice = this.roundPrice(symbol, price);
      if (Math.abs(roundedPrice - price) > 0.00000001) {
        return {
          valid: false,
          error: `Price precision invalid. Use ${roundedPrice}`
        };
      }
    }

    return { valid: true };
  }

  private cleanupUnusedClients(): void {
    const now = new Date();
    const maxAge = 10 * 60 * 1000; // 10 minutes

    for (const [key, entry] of this.clients.entries()) {
      const age = now.getTime() - entry.lastUsed.getTime();
      if (age > maxAge) {
        logger.debug({
          message: 'Removing unused client from cache',
          key,
          age
        });
        this.clients.delete(key);
      }
    }
  }

  async cleanup(): Promise<void> {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // Close all WebSocket connections
    for (const [key, entry] of this.clients.entries()) {
      try {
        if (entry.client.ws) {
          await entry.client.ws.disconnect();
        }
      } catch (error) {
        logger.error({
          message: 'Error closing WebSocket connection',
          key,
          error: (error as Error).message
        });
      }
    }

    this.clients.clear();
    this.symbolFilters.clear();
  }

  // Get all active clients (for monitoring)
  getActiveClients(): Array<{ userId: string; environment: string; lastUsed: Date }> {
    const result = [];
    for (const [key, entry] of this.clients.entries()) {
      const [userId] = key.split('_');
      result.push({
        userId,
        environment: entry.environment,
        lastUsed: entry.lastUsed
      });
    }
    return result;
  }

  // Force refresh a client (useful after credential update)
  async refreshClient(userId: string, environment: 'demo' | 'production'): Promise<void> {
    const cacheKey = `${userId}_${environment === 'demo' ? 'demo' : 'prod'}`;
    
    const existing = this.clients.get(cacheKey);
    if (existing && existing.client.ws) {
      await existing.client.ws.disconnect();
    }
    
    this.clients.delete(cacheKey);
    
    logger.info({
      message: 'Client refreshed',
      userId,
      environment
    });
  }
}