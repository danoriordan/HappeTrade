import Fastify from 'fastify'
import { logger } from '@happetrade/shared-utils'
import { config } from './config.js'
import { webhookRoutes } from './routes/webhook.js'

export async function startWebhookServer(port: number = 3001): Promise<void> {
  const fastify = Fastify({
    logger: false, // We use our own logger
    trustProxy: true
  })
  
  // Register webhook routes
  await fastify.register(webhookRoutes, { prefix: '/api/bot' })
  
  // Start server
  try {
    await fastify.listen({ 
      port, 
      host: '0.0.0.0' 
    })
    
    logger.info({ port }, 'Bot webhook server started')
  } catch (error) {
    logger.error({ error }, 'Failed to start webhook server')
    throw error
  }
}