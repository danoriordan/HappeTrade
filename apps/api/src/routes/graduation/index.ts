import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { GraduationRules, PerformanceTracker } from '@happetrade/core-policy'
import { ExchangeEnv, PeriodType } from '@prisma/client'

const GraduationStatusResponse = z.object({
  currentEnvironment: z.enum(['DEMO', 'PRODUCTION']),
  eligible: z.boolean(),
  requirements: z.array(z.object({
    name: z.string(),
    description: z.string(),
    required: z.union([z.number(), z.boolean()]),
    actual: z.union([z.number(), z.boolean()]),
    passed: z.boolean(),
    critical: z.boolean()
  })),
  metrics: z.object({
    totalTrades: z.number(),
    winningTrades: z.number(),
    losingTrades: z.number(),
    winRate: z.number(),
    totalPnL: z.number(),
    maxDrawdown: z.number(),
    sharpeRatio: z.number().nullable(),
    avgTradeReturn: z.number(),
    avgTradeDuration: z.number(),
    lastTradeAt: z.string().nullable()
  }),
  warnings: z.array(z.string()),
  suspiciousPatterns: z.array(z.string()),
  cooldownRemaining: z.number().optional()
})

const PerformanceMetricsResponse = z.object({
  week: z.object({
    totalTrades: z.number(),
    winRate: z.number(),
    totalPnL: z.number(),
    maxDrawdown: z.number(),
    sharpeRatio: z.number().nullable()
  }).nullable(),
  month: z.object({
    totalTrades: z.number(),
    winRate: z.number(),
    totalPnL: z.number(),
    maxDrawdown: z.number(),
    sharpeRatio: z.number().nullable()
  }).nullable(),
  quarter: z.object({
    totalTrades: z.number(),
    winRate: z.number(),
    totalPnL: z.number(),
    maxDrawdown: z.number(),
    sharpeRatio: z.number().nullable()
  }).nullable(),
  allTime: z.object({
    totalTrades: z.number(),
    winRate: z.number(),
    totalPnL: z.number(),
    maxDrawdown: z.number(),
    sharpeRatio: z.number().nullable()
  }).nullable()
})

const GraduateRequest = z.object({
  confirmationCode: z.string(),
  acknowledgeRisks: z.boolean()
})

const GraduateResponse = z.object({
  success: z.boolean(),
  message: z.string(),
  attemptId: z.string().optional()
})

const AcknowledgeRisksRequest = z.object({
  type: z.enum(['PRODUCTION_TRADING_RISKS', 'LEVERAGE_RISKS', 'MARKET_VOLATILITY_RISKS', 'REGULATORY_COMPLIANCE']),
  confirm: z.boolean()
})

const graduation: FastifyPluginAsync = async (fastify, opts) => {
  const graduationRules = new GraduationRules(fastify.prisma)
  const performanceTracker = new PerformanceTracker(fastify.prisma)

  /**
   * Get graduation eligibility status
   */
  fastify.get('/status', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Check graduation eligibility status',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    
    // Get user
    const user = await fastify.prisma.user.findUnique({
      where: { id: userId }
    })
    
    if (!user) {
      return reply.code(404).send({ error: 'User not found' })
    }
    
    // Check eligibility
    const eligibility = await graduationRules.checkEligibility(userId)
    
    return {
      currentEnvironment: user.defaultExchangeEnv,
      eligible: eligibility.eligible,
      requirements: eligibility.requirements,
      metrics: {
        ...eligibility.metrics,
        lastTradeAt: eligibility.metrics.lastTradeAt?.toISOString() || null
      },
      warnings: eligibility.warnings,
      suspiciousPatterns: eligibility.suspiciousPatterns,
      cooldownRemaining: eligibility.cooldownRemaining
    }
  })

  /**
   * Get performance metrics
   */
  fastify.get('/metrics', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Get user performance metrics',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    const { environment = 'DEMO' } = request.query as { environment?: ExchangeEnv }
    
    // Get performance summary
    const summary = await performanceTracker.getPerformanceSummary(userId, environment)
    
    // Format response
    const formatMetrics = (metrics: any) => {
      if (!metrics) return null
      return {
        totalTrades: metrics.totalTrades,
        winRate: metrics.winRate,
        totalPnL: metrics.totalPnL,
        maxDrawdown: metrics.maxDrawdown,
        sharpeRatio: metrics.sharpeRatio
      }
    }
    
    return {
      week: formatMetrics(summary.week),
      month: formatMetrics(summary.month),
      quarter: formatMetrics(summary.quarter),
      allTime: formatMetrics(summary.allTime)
    }
  })

  /**
   * Graduate to production
   */
  fastify.post('/graduate', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Graduate from demo to production trading',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    const { confirmationCode, acknowledgeRisks } = request.body as any
    
    // Check if risks acknowledged
    if (!acknowledgeRisks) {
      return reply.code(400).send({
        success: false,
        message: 'You must acknowledge the risks before graduating to production'
      })
    }
    
    // Check if risk acknowledgment exists
    const acknowledgment = await fastify.prisma.riskAcknowledgment.findFirst({
      where: {
        userId,
        type: 'PRODUCTION_TRADING_RISKS',
        acknowledged: true
      }
    })
    
    if (!acknowledgment) {
      return reply.code(400).send({
        success: false,
        message: 'Please acknowledge production trading risks first'
      })
    }
    
    // Attempt graduation
    const result = await graduationRules.graduateToProduction(userId, confirmationCode)
    
    if (!result.success) {
      return reply.code(400).send(result)
    }
    
    // Send notification (if available)
    // TODO: Implement Telegram notification service
    fastify.log.info({ userId }, 'User graduated to production trading')
    
    return result
  })

  /**
   * Acknowledge risks
   */
  fastify.post('/acknowledge-risks', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Acknowledge trading risks',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    const { type, confirm } = request.body as any
    
    if (!confirm) {
      return reply.code(400).send({
        success: false,
        message: 'You must confirm to acknowledge the risks',
        content: ''
      })
    }
    
    // Create acknowledgment
    const content = await graduationRules.createRiskAcknowledgment(
      userId,
      request.ip,
      request.headers['user-agent']
    )
    
    // Log the acknowledgment
    await fastify.prisma.audit.create({
      data: {
        userId,
        action: 'RISK_ACKNOWLEDGMENT',
        entity: 'risk_acknowledgment',
        entityId: type,
        metadata: {
          type,
          ipAddress: request.ip,
          userAgent: request.headers['user-agent']
        },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent']
      }
    })
    
    return {
      success: true,
      message: 'Risks acknowledged successfully',
      content
    }
  })

  /**
   * Get graduation history
   */
  fastify.get('/history', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Get graduation attempt history',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    
    const attempts = await fastify.prisma.graduationAttempt.findMany({
      where: { userId },
      orderBy: { attemptedAt: 'desc' },
      take: 10
    })
    
    return attempts.map(attempt => ({
      id: attempt.id,
      status: attempt.status,
      passedChecks: attempt.passedChecks,
      totalChecks: attempt.totalChecks,
      failureReasons: attempt.failureReasons,
      attemptedAt: attempt.attemptedAt.toISOString(),
      completedAt: attempt.completedAt?.toISOString() || null
    }))
  })

  /**
   * Admin: Override graduation (admin only)
   */
  fastify.post('/admin/override', {
    preValidation: [fastify.authenticate, fastify.requireAdmin],
    schema: {
      description: 'Admin override for graduation',
      tags: ['graduation', 'admin']
    }
  }, async (request, reply) => {
    const adminId = request.user.userId
    const { userId, notes } = request.body as { userId: string; notes: string }
    
    await graduationRules.adminOverrideGraduation(userId, adminId, notes)
    
    // Send notification to user (if available)
    // TODO: Implement Telegram notification service
    fastify.log.info({ userId, adminId, notes }, 'Admin override graduation')
    
    return {
      success: true,
      message: 'Graduation override successful'
    }
  })

  /**
   * Recalculate performance metrics (triggered periodically)
   */
  fastify.post('/recalculate', {
    preValidation: [fastify.authenticate],
    schema: {
      description: 'Recalculate performance metrics',
      tags: ['graduation']
    }
  }, async (request, reply) => {
    const userId = (request as any).user.id
    
    // Recalculate metrics for all periods
    const periods: PeriodType[] = ['WEEK_1', 'MONTH_1', 'MONTH_3', 'ALL_TIME']
    const environments: ExchangeEnv[] = ['DEMO', 'PRODUCTION']
    
    for (const environment of environments) {
      for (const period of periods) {
        await performanceTracker.calculateMetrics(userId, environment, period)
      }
    }
    
    return {
      success: true,
      message: 'Performance metrics recalculated successfully'
    }
  })
}

export default graduation
export { graduation as graduationRoutes }