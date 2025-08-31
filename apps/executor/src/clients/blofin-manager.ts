import { PrismaClient, ApiKey, ExchangeEnv } from '@prisma/client';
import { BlofinClient, BlofinConfig } from '@happetrade/adapters-blofin';
import { createLogger } from '@happetrade/shared-utils';

// Simple decrypt function for demo - in production use KMS
const decrypt = (encrypted: string): string => {
  // For demo/development, just return as-is
  // In production, this would decrypt from KMS
  return encrypted;
};

const logger = createLogger('BlofinClientManager');

export class BlofinClientManager {
  private clients = new Map<string, BlofinClient>();
  private prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  /**
   * Get or create a Blofin client for a user
   */
  async getClient(userId: string, environment?: ExchangeEnv): Promise<BlofinClient> {
    const key = `${userId}_${environment || 'DEFAULT'}`;
    
    // Check if client already exists
    if (this.clients.has(key)) {
      return this.clients.get(key)!;
    }

    // Fetch API key from database
    const apiKey = await this.getApiKey(userId, environment);
    if (!apiKey) {
      throw new Error(`No API key found for user ${userId} in ${environment || 'default'} environment`);
    }

    // Create client config
    const config: BlofinConfig = {
      apiKey: decrypt(apiKey.apiKey),
      secretKey: decrypt(apiKey.secretKey),
      passphrase: apiKey.passphrase ? decrypt(apiKey.passphrase) : '',
      environment: apiKey.environment.toLowerCase() === 'production' ? 'prod' : 'demo' as 'demo' | 'prod'
    };

    // Create and initialize client
    const client = new BlofinClient(config);
    await client.initialize();

    // Store client
    this.clients.set(key, client);

    // Update last used timestamp
    await this.updateLastUsed(apiKey.id);

    logger.info({
      message: 'Blofin client created',
      userId,
      environment: apiKey.environment
    });

    return client;
  }

  /**
   * Get API key for user
   */
  private async getApiKey(userId: string, environment?: ExchangeEnv): Promise<ApiKey | null> {
    // If environment specified, get that specific key
    if (environment) {
      return await this.prisma.apiKey.findFirst({
        where: {
          userId,
          exchange: 'blofin',
          environment,
          isActive: true
        }
      });
    }

    // Otherwise, get user's default environment
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { defaultExchangeEnv: true }
    });

    if (!user) {
      throw new Error(`User ${userId} not found`);
    }

    return await this.prisma.apiKey.findFirst({
      where: {
        userId,
        exchange: 'blofin',
        environment: user.defaultExchangeEnv,
        isActive: true
      }
    });
  }

  /**
   * Update last used timestamp for API key
   */
  private async updateLastUsed(apiKeyId: string): Promise<void> {
    await this.prisma.apiKey.update({
      where: { id: apiKeyId },
      data: { lastUsedAt: new Date() }
    });
  }

  /**
   * Remove a client from cache
   */
  removeClient(userId: string, environment?: ExchangeEnv): void {
    const key = `${userId}_${environment || 'DEFAULT'}`;
    const client = this.clients.get(key);
    
    if (client) {
      client.disconnect();
      this.clients.delete(key);
      
      logger.info({
        message: 'Blofin client removed',
        userId,
        environment
      });
    }
  }

  /**
   * Cleanup all clients
   */
  async cleanup(): Promise<void> {
    logger.info('Cleaning up all Blofin clients...');
    
    for (const [key, client] of this.clients) {
      try {
        client.disconnect();
      } catch (error) {
        logger.error({
          message: 'Error disconnecting client',
          key,
          error: (error as Error).message
        });
      }
    }
    
    this.clients.clear();
  }

  /**
   * Get client stats
   */
  getStats(): { totalClients: number; clientKeys: string[] } {
    return {
      totalClients: this.clients.size,
      clientKeys: Array.from(this.clients.keys())
    };
  }
}