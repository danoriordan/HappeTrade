import { FastifyPluginAsync } from 'fastify';
import { WebSocket } from 'ws';
import { logger } from '@happetrade/shared-utils';
import { z } from 'zod';

interface WSClient {
  id: string;
  userId: string;
  ws: WebSocket;
  subscriptions: Set<string>;
  isAlive: boolean;
}

const clients = new Map<string, WSClient>();

// Message schemas
const wsMessageSchema = z.object({
  type: z.enum(['subscribe', 'unsubscribe', 'ping']),
  channel: z.string().optional(),
  params: z.any().optional(),
});

const subscriptionChannels = [
  'orders',
  'trade_cards',
  'fills',
  'positions',
  'alerts',
  'market_data',
] as const;

export const wsRoutes: FastifyPluginAsync = async (fastify) => {
  // WebSocket endpoint
  fastify.get('/', { websocket: true }, (connection, request) => {
    const ws = connection as unknown as WebSocket;
    
    // Authenticate WebSocket connection
    const token = request.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      ws.send(JSON.stringify({
        type: 'error',
        message: 'Authentication required',
      }));
      ws.close(1008, 'Authentication required');
      return;
    }

    // Verify JWT token
    fastify.jwt.verify(token, (err, decoded) => {
      if (err) {
        ws.send(JSON.stringify({
          type: 'error',
          message: 'Invalid token',
        }));
        ws.close(1008, 'Invalid token');
        return;
      }

      const userId = (decoded as any).id;
      const clientId = `ws_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Create client
      const client: WSClient = {
        id: clientId,
        userId,
        ws,
        subscriptions: new Set(),
        isAlive: true,
      };
      
      clients.set(clientId, client);
      
      logger.info(`WebSocket client connected: ${clientId} (user: ${userId})`);
      
      // Send welcome message
      ws.send(JSON.stringify({
        type: 'connected',
        clientId,
        timestamp: new Date().toISOString(),
      }));

      // Handle messages
      ws.on('message', async (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          const parsed = wsMessageSchema.parse(message);
          
          await handleMessage(client, parsed);
        } catch (error) {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Invalid message format',
          }));
        }
      });

      // Handle pong for heartbeat
      ws.on('pong', () => {
        client.isAlive = true;
      });

      // Handle close
      ws.on('close', () => {
        logger.info(`WebSocket client disconnected: ${clientId}`);
        clients.delete(clientId);
      });

      // Handle errors
      ws.on('error', (error: Error) => {
        logger.error({ error, clientId }, 'WebSocket error for client');
        clients.delete(clientId);
      });
    });
  });

  // Start heartbeat interval
  const heartbeatInterval = setInterval(() => {
    clients.forEach((client) => {
      if (!client.isAlive) {
        logger.info(`Terminating inactive WebSocket client: ${client.id}`);
        client.ws.terminate();
        clients.delete(client.id);
        return;
      }
      
      client.isAlive = false;
      client.ws.ping();
    });
  }, 30000); // 30 seconds

  // Subscribe to Redis pub/sub for broadcasting updates
  const subscriber = fastify.redis.duplicate();
  
  subscriber.on('message', async (channel: string, message: string) => {
    try {
      const data = JSON.parse(message);
      await broadcastToChannel(channel, data);
    } catch (error) {
      logger.error({ error }, 'Error broadcasting message');
    }
  });

  // Subscribe to channels
  await subscriber.subscribe(
    'updates:orders',
    'updates:trade_cards',
    'updates:fills',
    'updates:positions',
    'updates:alerts'
  );

  // Cleanup on server close
  fastify.addHook('onClose', async () => {
    clearInterval(heartbeatInterval);
    await subscriber.quit();
    
    // Close all WebSocket connections
    clients.forEach((client) => {
      client.ws.close(1001, 'Server shutting down');
    });
    clients.clear();
  });
};

// Handle incoming WebSocket messages
async function handleMessage(client: WSClient, message: any) {
  switch (message.type) {
    case 'subscribe':
      if (message.channel && subscriptionChannels.includes(message.channel)) {
        client.subscriptions.add(message.channel);
        client.ws.send(JSON.stringify({
          type: 'subscribed',
          channel: message.channel,
          timestamp: new Date().toISOString(),
        }));
        
        logger.info(`Client ${client.id} subscribed to ${message.channel}`);
      } else {
        client.ws.send(JSON.stringify({
          type: 'error',
          message: `Invalid channel: ${message.channel}`,
        }));
      }
      break;
    
    case 'unsubscribe':
      if (message.channel) {
        client.subscriptions.delete(message.channel);
        client.ws.send(JSON.stringify({
          type: 'unsubscribed',
          channel: message.channel,
          timestamp: new Date().toISOString(),
        }));
        
        logger.info(`Client ${client.id} unsubscribed from ${message.channel}`);
      }
      break;
    
    case 'ping':
      client.ws.send(JSON.stringify({
        type: 'pong',
        timestamp: new Date().toISOString(),
      }));
      break;
  }
}

// Broadcast message to subscribed clients
async function broadcastToChannel(channel: string, data: any) {
  const channelName = channel.replace('updates:', '');
  
  clients.forEach((client) => {
    if (client.subscriptions.has(channelName)) {
      // Check if the update is for this user
      if (data.userId && data.userId !== client.userId) {
        return; // Skip if not for this user
      }
      
      try {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(JSON.stringify({
            type: 'update',
            channel: channelName,
            data,
            timestamp: new Date().toISOString(),
          }));
        }
      } catch (error) {
        logger.error({ error, clientId: client.id }, 'Error sending to client');
      }
    }
  });
}

// Export utility functions for broadcasting
export const broadcast = {
  orderUpdate: (userId: string, order: any) => {
    broadcastToChannel('orders', { userId, order });
  },
  
  tradeCardUpdate: (userId: string, tradeCard: any) => {
    broadcastToChannel('trade_cards', { userId, tradeCard });
  },
  
  fillUpdate: (userId: string, fill: any) => {
    broadcastToChannel('fills', { userId, fill });
  },
  
  positionUpdate: (userId: string, position: any) => {
    broadcastToChannel('positions', { userId, position });
  },
  
  alert: (userId: string, alert: any) => {
    broadcastToChannel('alerts', { userId, alert });
  },
  
  marketData: (symbol: string, data: any) => {
    broadcastToChannel('market_data', { symbol, data });
  },
};