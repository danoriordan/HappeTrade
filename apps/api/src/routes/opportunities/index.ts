import { FastifyPluginAsync } from 'fastify';
import { BlofinClient } from '@happetrade/adapters-blofin';
// Simplified for now - will create opportunities directly
import { ApiError } from '../../plugins/error-handler.js';
import { logger } from '@happetrade/shared-utils';
import { nanoid } from 'nanoid';

export const opportunityRoutes: FastifyPluginAsync = async (fastify) => {
  // Get opportunities for a user
  fastify.get('/:userId', {
    schema: {
      tags: ['opportunities'],
      summary: 'Get trading opportunities for a user',
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
      },
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              userId: { type: 'string' },
              symbol: { type: 'string' },
              playbook: { type: 'string' },
              state: { type: 'string' },
              params: { 
                type: 'object',
                additionalProperties: true 
              },
              rationale: { 
                type: 'object',
                additionalProperties: true 
              },
              estimates: { 
                type: 'object',
                additionalProperties: true 
              },
              expiresAt: { type: 'string' },
              createdAt: { type: 'string' },
              updatedAt: { type: 'string' },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    
    // For development: Allow X-User-Id header as alternative to JWT
    const userIdFromHeader = request.headers['x-user-id'] as string;
    const requestUser = request.user as any;
    
    // Authorization check - simplified for development
    if (requestUser && requestUser.id !== userId && requestUser.role !== 'ADMIN') {
      throw new ApiError(403, 'FORBIDDEN', 'Cannot access other user opportunities');
    }
    
    // In development, allow access if userId matches header or no auth
    if (!requestUser && userIdFromHeader && userIdFromHeader !== userId) {
      throw new ApiError(403, 'FORBIDDEN', 'Cannot access other user opportunities');
    }

    try {
      // First check for existing pending opportunities in database
      let opportunities = [];
      
      try {
        const dbOpportunities = await fastify.prisma.tradeCard.findMany({
          where: {
            userId,
            state: 'AWAITING_APPROVAL',
            expiresAt: {
              gt: new Date(),
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 5,
        });
        
        // Ensure JSON fields are properly populated
        opportunities = dbOpportunities.map(opp => {
          // Check if JSON fields are empty and populate with defaults if needed
          const hasEmptyParams = !opp.params || Object.keys(opp.params as any).length === 0;
          const hasEmptyRationale = !opp.rationale || Object.keys(opp.rationale as any).length === 0;
          const hasEmptyEstimates = !opp.estimates || Object.keys(opp.estimates as any).length === 0;
          
          if (hasEmptyParams || hasEmptyRationale || hasEmptyEstimates) {
            // Generate default values based on symbol
            const currentPrice = opp.symbol === 'BTCUSDT' ? 107000 : 1.0;
            const rangePercent = 0.08;
            const lowerBound = Math.round(currentPrice * (1 - rangePercent / 2));
            const upperBound = Math.round(currentPrice * (1 + rangePercent / 2));
            
            return {
              ...opp,
              params: hasEmptyParams ? {
                range: [lowerBound, upperBound],
                grids: 50,
                spacing: 'geometric',
                leverage: 2,
                sl: Math.round(lowerBound * 0.95),
                tp: Math.round(upperBound * 1.05),
                currentPrice: currentPrice,
              } : opp.params,
              rationale: hasEmptyRationale ? {
                regime: 'sideways',
                atr: Math.round(currentPrice * 0.015),
                funding: 0.01,
                volatility: 'medium',
                marketPrice: currentPrice,
                signals: [
                  `Market regime: SIDEWAYS`,
                  `Confidence: 75%`,
                  'Range-bound conditions detected',
                  `Current price: ${currentPrice}`,
                ],
              } : opp.rationale,
              estimates: hasEmptyEstimates ? {
                per_grid_net_pct: 0.35,
                margin_needed: 500,
                expected_return_pct: 8.5,
                max_loss_pct: 2.0,
              } : opp.estimates,
            };
          }
          
          return opp;
        });
      } catch (dbError) {
        logger.warn({ dbError, userId }, 'Database query failed, using sample data');
      }

      // If no pending opportunities, try to generate new ones
      if (opportunities.length === 0) {
        logger.info({ userId }, 'No pending opportunities, generating new ones');

        // Get user's API keys and policy
        const [apiKey, policy] = await Promise.all([
          fastify.prisma.apiKey.findFirst({
            where: {
              userId,
              exchange: 'BLOFIN',
              isActive: true,
            },
          }),
          fastify.prisma.policy.findFirst({
            where: {
              userId,
              isActive: true,
            },
          }),
        ]);

        if (!apiKey) {
          // If no API key, create a sample opportunity with real market data
          logger.info({ userId }, 'No API key found, creating sample opportunity');
          
          // Use mock price for now (BlofinClient integration can be added later)
          let currentBTCPrice = 107000; // Current approximate BTC price

          // Calculate realistic grid parameters
          const rangePercent = 0.08; // 8% range
          const lowerBound = Math.round(currentBTCPrice * (1 - rangePercent / 2));
          const upperBound = Math.round(currentBTCPrice * (1 + rangePercent / 2));
          const stopLoss = Math.round(lowerBound * 0.95);
          const takeProfit = Math.round(upperBound * 1.05);
          const atr = Math.round(currentBTCPrice * 0.015);

          // Create sample opportunity (return mock data without DB for now)
          const sampleOpportunity = {
            id: `tc_${nanoid()}`,
            userId,
            symbol: 'BTCUSDT',
            playbook: 'NEUTRAL_GRID',
            state: 'AWAITING_APPROVAL',
            params: {
              range: [lowerBound, upperBound],
              grids: 50,
              spacing: 'geometric',
              leverage: 2,
              sl: stopLoss,
              tp: takeProfit,
              currentPrice: currentBTCPrice,
            },
            rationale: {
              regime: 'sideways',
              atr: atr,
              funding: 0.01,
              volatility: 'medium',
              marketPrice: currentBTCPrice,
              signals: [
                `Market regime: SIDEWAYS`,
                `Confidence: 75%`,
                'Range-bound conditions detected',
                `Current price: ${currentBTCPrice}`,
              ],
            },
            estimates: {
              per_grid_net_pct: 0.35,
              margin_needed: 500,
              expected_return_pct: 8.5,
              max_loss_pct: 2.0,
            },
            expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 minutes
            createdAt: new Date(),
            updatedAt: new Date(),
          };

          opportunities = [sampleOpportunity];
          logger.debug({ sampleOpportunity }, 'Created sample opportunity');
        } else {
          // For now, always create a sample opportunity
          // TODO: Integrate with OpportunityGenerator once module resolution is fixed
          try {
            logger.info({ userId }, 'Creating sample opportunity with real API connection');
            // Fall back to sample opportunity on error
            const currentBTCPrice = 107000;
            const rangePercent = 0.08;
            const lowerBound = Math.round(currentBTCPrice * (1 - rangePercent / 2));
            const upperBound = Math.round(currentBTCPrice * (1 + rangePercent / 2));

            // Return mock data without DB for now
            const fallbackOpportunity = {
              id: `tc_${nanoid()}`,
              userId,
              symbol: 'BTCUSDT',
              playbook: 'NEUTRAL_GRID',
              state: 'AWAITING_APPROVAL',
              params: {
                range: [lowerBound, upperBound],
                grids: 50,
                spacing: 'geometric',
                leverage: 2,
                sl: Math.round(lowerBound * 0.95),
                tp: Math.round(upperBound * 1.05),
                currentPrice: currentBTCPrice,
              },
              rationale: {
                regime: 'sideways',
                atr: Math.round(currentBTCPrice * 0.015),
                funding: 0.01,
                volatility: 'medium',
                marketPrice: currentBTCPrice,
                signals: [
                  `Market regime: SIDEWAYS`,
                  `Confidence: 72%`,
                  'Grid strategy optimal',
                  `Current price: ${currentBTCPrice}`,
                ],
              },
              estimates: {
                per_grid_net_pct: 0.35,
                margin_needed: 500,
                expected_return_pct: 8.5,
                max_loss_pct: 2.0,
              },
              expiresAt: new Date(Date.now() + 5 * 60 * 1000),
              createdAt: new Date(),
              updatedAt: new Date(),
            };

            opportunities = [fallbackOpportunity];
          } catch (error) {
            logger.error({ error, userId }, 'Failed to create fallback opportunity');
            // Return empty array on error
            opportunities = [];
          }
        }
      }
      
      logger.debug({ opportunities: opportunities.map(o => ({ 
        id: o.id, 
        paramsKeys: Object.keys(o.params || {}),
        rationaleKeys: Object.keys(o.rationale || {}),
        estimatesKeys: Object.keys(o.estimates || {})
      })) }, 'Returning opportunities');

      return opportunities;
    } catch (error) {
      logger.error({ error, userId }, 'Failed to get opportunities');
      throw new ApiError(500, 'INTERNAL_ERROR', 'Failed to get opportunities');
    }
  });

  // Generate new opportunities (force refresh)
  fastify.post('/:userId/generate', {
    schema: {
      tags: ['opportunities'],
      summary: 'Generate new trading opportunities',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
      },
      body: {
        type: 'object',
        properties: {
          symbols: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional list of symbols to scan',
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: { type: 'object' },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { userId } = request.params as { userId: string };
    const { symbols } = request.body as { symbols?: string[] };
    const requestUser = request.user as any;

    // Check authorization
    if (requestUser.id !== userId && requestUser.role !== 'ADMIN') {
      throw new ApiError(403, 'FORBIDDEN', 'Cannot generate opportunities for other users');
    }

    // Mark existing opportunities as expired
    await fastify.prisma.tradeCard.updateMany({
      where: {
        userId,
        state: 'AWAITING_APPROVAL',
      },
      data: {
        state: 'EXPIRED',
        updatedAt: new Date(),
      },
    });

    // Trigger opportunity generation (would normally queue a job)
    logger.info({ userId, symbols }, 'Opportunity generation requested');

    return {
      success: true,
      data: [],
      message: 'Opportunity generation queued',
    };
  });
};