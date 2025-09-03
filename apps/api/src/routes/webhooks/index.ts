import { FastifyPluginAsync } from 'fastify';
import crypto from 'crypto';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { getEnv } from '../../config/env.js';
import { ApiError } from '../../plugins/error-handler.js';
import { logger } from '@happetrade/shared-utils';

// Telegram webhook types
const telegramUpdateSchema = z.object({
  update_id: z.number(),
  message: z.object({
    message_id: z.number(),
    from: z.object({
      id: z.number(),
      username: z.string().optional(),
      first_name: z.string(),
      last_name: z.string().optional(),
    }),
    chat: z.object({
      id: z.number(),
      type: z.string(),
    }),
    text: z.string().optional(),
    date: z.number(),
  }).optional(),
  callback_query: z.object({
    id: z.string(),
    from: z.object({
      id: z.number(),
      username: z.string().optional(),
    }),
    message: z.object({
      message_id: z.number(),
      chat: z.object({
        id: z.number(),
      }),
    }).optional(),
    data: z.string(),
  }).optional(),
});

// Blofin webhook types
const blofinWebhookSchema = z.object({
  event: z.enum(['order_update', 'position_update', 'fill']),
  timestamp: z.number(),
  data: z.object({
    orderId: z.string(),
    clientOrderId: z.string().optional(),
    symbol: z.string(),
    side: z.enum(['buy', 'sell']),
    status: z.string(),
    price: z.number().optional(),
    quantity: z.number(),
    filledQuantity: z.number().optional(),
    avgFillPrice: z.number().optional(),
  }),
});

export const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  const env = getEnv();

  // Telegram webhook
  fastify.post('/telegram', {
    schema: {
      tags: ['webhooks'],
      summary: 'Telegram bot webhook',
      description: 'Receives updates from Telegram Bot API',
      body: {
        type: 'object',
      },
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
        },
      },
    },
  }, async (request) => {
    try {
      // Verify webhook secret token
      const token = request.headers['x-telegram-bot-api-secret-token'] as string;
      if (token !== env.TELEGRAM_WEBHOOK_SECRET) {
        logger.warn('Invalid Telegram webhook secret token');
        throw new ApiError(401, 'UNAUTHORIZED', 'Invalid webhook secret');
      }

      const update = telegramUpdateSchema.parse(request.body);

      // Process message
      if (update.message) {
        const { from, chat, text } = update.message;
        
        // Find user by Telegram ID
        const user = await fastify.prisma.user.findFirst({
          where: { telegramId: from.id.toString() },
        });

        if (!user) {
          // Send message to link account
          await fastify.redis.lpush(
            'telegram:outgoing',
            JSON.stringify({
              chatId: chat.id,
              text: 'Please link your HappeTrade account first. Visit the web app to connect your Telegram.',
            })
          );
          return { ok: true };
        }

        // Process commands
        if (text?.startsWith('/')) {
          const parts = text.split(' ');
          const command = parts[0]?.substring(1);
          const args = parts.slice(1);
          
          if (!command) return { ok: true };

          await processCommand(fastify, user.id, chat.id, command, args);
        }
      }

      // Process callback query (inline keyboard)
      if (update.callback_query) {
        const { from, data, message } = update.callback_query;
        
        // Find user by Telegram ID
        const user = await fastify.prisma.user.findFirst({
          where: { telegramId: from.id.toString() },
        });

        if (!user) {
          await fastify.redis.lpush(
            'telegram:callback_answer',
            JSON.stringify({
              callbackQueryId: update.callback_query.id,
              text: 'Please link your account first',
              showAlert: true,
            })
          );
          return { ok: true };
        }

        // Process callback data
        await processCallbackQuery(fastify, user.id, update.callback_query.id, data, message?.chat.id);
      }

      return { ok: true };
    } catch (error) {
      logger.error({ error }, 'Telegram webhook error');
      return { ok: false };
    }
  });

  // Blofin webhook
  fastify.post('/blofin', {
    schema: {
      tags: ['webhooks'],
      summary: 'Blofin exchange webhook',
      description: 'Receives order and position updates from Blofin',
      headers: {
        type: 'object',
        properties: {
          'x-blofin-signature': { type: 'string' },
          'x-blofin-timestamp': { type: 'string' },
        },
        required: ['x-blofin-signature', 'x-blofin-timestamp'],
      },
      body: {
        type: 'object',
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
          },
        },
      },
    },
  }, async (request) => {
    try {
      // Verify webhook signature
      const signature = request.headers['x-blofin-signature'] as string;
      const timestamp = request.headers['x-blofin-timestamp'] as string;
      
      if (!verifyBlofinSignature(request.body, signature, timestamp, env.BLOFIN_WEBHOOK_SECRET!)) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Invalid webhook signature');
      }

      // Verify timestamp to prevent replay attacks (within 5 minutes)
      const timestampMs = parseInt(timestamp) * 1000;
      const now = Date.now();
      if (Math.abs(now - timestampMs) > 5 * 60 * 1000) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Webhook timestamp too old');
      }

      const webhook = blofinWebhookSchema.parse(request.body);

      // Process webhook based on event type
      switch (webhook.event) {
        case 'order_update':
          await processOrderUpdate(fastify, webhook.data);
          break;
        case 'fill':
          await processFill(fastify, webhook.data);
          break;
        case 'position_update':
          await processPositionUpdate(fastify, webhook.data);
          break;
      }

      // Store webhook in audit log for debugging
      await fastify.prisma.audit.create({
        data: {
          action: 'webhook_received',
          entity: 'webhook',
          metadata: {
            source: 'blofin',
            event: webhook.event,
            payload: webhook,
          },
        },
      });

      return { success: true };
    } catch (error) {
      logger.error({ error }, 'Blofin webhook error');
      throw error;
    }
  });

  // Generic webhook endpoint for testing
  fastify.post('/test', {
    schema: {
      tags: ['webhooks'],
      summary: 'Test webhook endpoint',
      description: 'For testing webhook integrations',
      body: {
        type: 'object',
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            received: { type: 'object' },
          },
        },
      },
    },
  }, async (request) => {
    logger.info({ body: request.body }, 'Test webhook received');
    
    // Store webhook in audit log for debugging
    await fastify.prisma.audit.create({
      data: {
        action: 'webhook_received',
        entity: 'webhook',
        metadata: {
          source: 'test',
          event: 'test',
          payload: JSON.stringify(request.body),
        },
      },
    });

    return {
      success: true,
      received: request.body,
    };
  });
};

// Helper functions
function verifyBlofinSignature(
  body: any,
  signature: string,
  timestamp: string,
  secret: string
): boolean {
  const message = `${timestamp}${JSON.stringify(body)}`;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(message)
    .digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

async function processCommand(
  fastify: any,
  userId: string,
  chatId: number,
  command: string,
  _args: string[]
) {
  switch (command) {
    case 'start':
      await fastify.redis.lpush(
        'telegram:outgoing',
        JSON.stringify({
          chatId,
          text: 'Welcome to HappeTrade! Use /help to see available commands.',
        })
      );
      break;
    
    case 'help':
      await fastify.redis.lpush(
        'telegram:outgoing',
        JSON.stringify({
          chatId,
          text: `Available commands:
/status - Check your current positions
/pending - View pending trade cards
/policy - View your risk policy
/panic - Emergency close all positions
/help - Show this help message`,
        })
      );
      break;
    
    case 'status':
      // Get user's active positions
      const activeOrders = await fastify.prisma.order.count({
        where: {
          userId,
          status: { in: ['open', 'partially_filled'] },
        },
      });
      
      await fastify.redis.lpush(
        'telegram:outgoing',
        JSON.stringify({
          chatId,
          text: `You have ${activeOrders} active orders.`,
        })
      );
      break;
    
    case 'pending':
      // Get pending trade cards
      const pendingCards = await fastify.prisma.tradeCard.findMany({
        where: {
          userId,
          state: 'awaiting_approval',
        },
        take: 5,
      });
      
      if (pendingCards.length === 0) {
        await fastify.redis.lpush(
          'telegram:outgoing',
          JSON.stringify({
            chatId,
            text: 'No pending trade cards.',
          })
        );
      } else {
        for (const card of pendingCards) {
          await fastify.redis.lpush(
            'telegram:outgoing',
            JSON.stringify({
              chatId,
              text: `Trade Card: ${card.symbol} - ${card.playbook}`,
              inlineKeyboard: [
                [
                  { text: 'Approve', callbackData: `approve:${card.id}` },
                  { text: 'Reject', callbackData: `reject:${card.id}` },
                ],
              ],
            })
          );
        }
      }
      break;
    
    case 'panic':
      // Emergency close all positions
      await fastify.redis.lpush(
        'telegram:outgoing',
        JSON.stringify({
          chatId,
          text: 'Are you sure you want to close all positions?',
          inlineKeyboard: [
            [
              { text: 'Yes, close all', callbackData: 'panic:confirm' },
              { text: 'Cancel', callbackData: 'panic:cancel' },
            ],
          ],
        })
      );
      break;
  }
}

async function processCallbackQuery(
  fastify: any,
  userId: string,
  callbackQueryId: string,
  data: string,
  chatId?: number
) {
  const [action, ...params] = data.split(':');
  
  switch (action) {
    case 'approve':
      const tradeCardId = params[0];
      // Process approval
      await fastify.redis.lpush(
        'trade_cards:telegram_approval',
        JSON.stringify({
          userId,
          tradeCardId,
          action: 'approve',
          chatId,
        })
      );
      
      await fastify.redis.lpush(
        'telegram:callback_answer',
        JSON.stringify({
          callbackQueryId,
          text: 'Trade card approved!',
        })
      );
      break;
    
    case 'reject':
      const rejectCardId = params[0];
      await fastify.redis.lpush(
        'trade_cards:telegram_approval',
        JSON.stringify({
          userId,
          tradeCardId: rejectCardId,
          action: 'reject',
          chatId,
        })
      );
      
      await fastify.redis.lpush(
        'telegram:callback_answer',
        JSON.stringify({
          callbackQueryId,
          text: 'Trade card rejected.',
        })
      );
      break;
    
    case 'panic':
      if (params[0] === 'confirm') {
        // Execute panic close
        await fastify.redis.lpush(
          'orders:panic_close',
          JSON.stringify({
            userId,
            triggeredAt: new Date().toISOString(),
          })
        );
        
        await fastify.redis.lpush(
          'telegram:callback_answer',
          JSON.stringify({
            callbackQueryId,
            text: 'Closing all positions...',
            showAlert: true,
          })
        );
      } else {
        await fastify.redis.lpush(
          'telegram:callback_answer',
          JSON.stringify({
            callbackQueryId,
            text: 'Panic close cancelled.',
          })
        );
      }
      break;
  }
}

async function processOrderUpdate(fastify: any, data: any) {
  // Update order status in database
  if (data.clientOrderId) {
    await fastify.prisma.order.update({
      where: { clientOrderId: data.clientOrderId },
      data: {
        status: data.status,
        filledQuantity: data.filledQuantity,
        avgFillPrice: data.avgFillPrice,
        updatedAt: new Date(),
      },
    });
  }
}

async function processFill(fastify: any, data: any) {
  // Record fill in database
  if (data.clientOrderId) {
    const order = await fastify.prisma.order.findUnique({
      where: { clientOrderId: data.clientOrderId },
    });
    
    if (order) {
      await fastify.prisma.orderFill.create({
        data: {
          id: `fill_${nanoid()}`,
          orderId: order.id,
          price: data.price,
          quantity: data.quantity,
          fee: 0, // TODO: Calculate fee
          feeCurrency: 'USDT',
          filledAt: new Date(),
        },
      });
    }
  }
}

async function processPositionUpdate(_fastify: any, data: any) {
  // Update position tracking
  logger.info('Position update received:', data);
  // TODO: Implement position tracking
}