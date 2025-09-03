import { PrismaClient, RiskLevel, ExchangeEnv, AcknowledgmentType } from '@prisma/client'
import { PerformanceTracker, PerformanceMetrics } from './performance-tracker'

export interface GraduationRequirements {
  minTrades: number
  minWinRate: number
  maxDrawdown: number
  minDaysDemoTrading: number
  minSharpeRatio: number | null
  requireRiskAcknowledgment: boolean
}

export interface GraduationCheckResult {
  eligible: boolean
  requirements: RequirementCheck[]
  metrics: PerformanceMetrics
  warnings: string[]
  suspiciousPatterns: string[]
  cooldownRemaining?: number // minutes
}

export interface RequirementCheck {
  name: string
  description: string
  required: number | boolean
  actual: number | boolean
  passed: boolean
  critical: boolean
}

export class GraduationRules {
  private performanceTracker: PerformanceTracker
  private readonly COOLDOWN_MINUTES = 24 * 60 // 24 hours between attempts
  private readonly INITIAL_PRODUCTION_LIMITS = {
    maxLeverage: 1,
    perTradeCapPct: 0.01, // 1% max per trade for first week
    dailyLossLimitPct: 0.02 // 2% daily loss limit
  }

  constructor(private prisma: PrismaClient) {
    this.performanceTracker = new PerformanceTracker(prisma)
  }

  /**
   * Get graduation requirements based on risk profile
   */
  getRequirements(riskLevel: RiskLevel): GraduationRequirements {
    switch (riskLevel) {
      case RiskLevel.LOW:
        return {
          minTrades: 20,
          minWinRate: 45,
          maxDrawdown: 15,
          minDaysDemoTrading: 14,
          minSharpeRatio: 0.5,
          requireRiskAcknowledgment: true
        }
      
      case RiskLevel.MEDIUM:
        return {
          minTrades: 15,
          minWinRate: 40,
          maxDrawdown: 20,
          minDaysDemoTrading: 10,
          minSharpeRatio: 0.3,
          requireRiskAcknowledgment: true
        }
      
      case RiskLevel.HIGH:
        return {
          minTrades: 10,
          minWinRate: 35,
          maxDrawdown: 25,
          minDaysDemoTrading: 7,
          minSharpeRatio: null, // No Sharpe requirement for high risk
          requireRiskAcknowledgment: true
        }
      
      default:
        // Default to conservative requirements
        return this.getRequirements(RiskLevel.LOW)
    }
  }

  /**
   * Check if user is eligible for graduation
   */
  async checkEligibility(userId: string): Promise<GraduationCheckResult> {
    // Get user and policy
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { policies: { where: { isActive: true } } }
    })
    
    if (!user) {
      throw new Error('User not found')
    }
    
    // Check if already in production
    if (user.defaultExchangeEnv === ExchangeEnv.PRODUCTION) {
      return {
        eligible: false,
        requirements: [],
        metrics: {} as PerformanceMetrics,
        warnings: ['User is already trading in production environment'],
        suspiciousPatterns: []
      }
    }
    
    // Check cooldown from last attempt
    const cooldownRemaining = await this.checkCooldown(userId)
    if (cooldownRemaining > 0) {
      return {
        eligible: false,
        requirements: [],
        metrics: {} as PerformanceMetrics,
        warnings: [`Cooldown active. Please wait ${Math.ceil(cooldownRemaining / 60)} hours before next attempt`],
        suspiciousPatterns: [],
        cooldownRemaining
      }
    }
    
    // Get user's risk level
    const policy = user.policies[0]
    const riskLevel = policy?.riskLevel || RiskLevel.LOW
    const requirements = this.getRequirements(riskLevel)
    
    // Calculate performance metrics
    const metrics = await this.performanceTracker.calculateMetrics(
      userId,
      ExchangeEnv.DEMO,
      'ALL_TIME'
    )
    
    // Check each requirement
    const checks: RequirementCheck[] = []
    
    // 1. Minimum trades
    checks.push({
      name: 'Minimum Trades',
      description: `Complete at least ${requirements.minTrades} trades`,
      required: requirements.minTrades,
      actual: metrics.totalTrades,
      passed: metrics.totalTrades >= requirements.minTrades,
      critical: true
    })
    
    // 2. Win rate
    checks.push({
      name: 'Win Rate',
      description: `Maintain win rate above ${requirements.minWinRate}%`,
      required: requirements.minWinRate,
      actual: Math.round(metrics.winRate * 100) / 100,
      passed: metrics.winRate >= requirements.minWinRate,
      critical: true
    })
    
    // 3. Max drawdown
    checks.push({
      name: 'Maximum Drawdown',
      description: `Keep drawdown below ${requirements.maxDrawdown}%`,
      required: requirements.maxDrawdown,
      actual: Math.round(metrics.maxDrawdown * 100) / 100,
      passed: metrics.maxDrawdown <= requirements.maxDrawdown,
      critical: true
    })
    
    // 4. Trading days
    const tradingDays = await this.calculateTradingDays(userId)
    checks.push({
      name: 'Demo Trading Days',
      description: `Trade for at least ${requirements.minDaysDemoTrading} days`,
      required: requirements.minDaysDemoTrading,
      actual: tradingDays,
      passed: tradingDays >= requirements.minDaysDemoTrading,
      critical: true
    })
    
    // 5. Sharpe ratio (if required)
    if (requirements.minSharpeRatio !== null) {
      const sharpe = metrics.sharpeRatio || 0
      checks.push({
        name: 'Sharpe Ratio',
        description: `Achieve Sharpe ratio above ${requirements.minSharpeRatio}`,
        required: requirements.minSharpeRatio,
        actual: Math.round(sharpe * 100) / 100,
        passed: sharpe >= requirements.minSharpeRatio,
        critical: false // Not critical for graduation
      })
    }
    
    // 6. Risk acknowledgment
    const hasAcknowledged = await this.checkRiskAcknowledgment(userId)
    checks.push({
      name: 'Risk Acknowledgment',
      description: 'Acknowledge production trading risks',
      required: true,
      actual: hasAcknowledged,
      passed: hasAcknowledged,
      critical: true
    })
    
    // Check for suspicious patterns
    const suspiciousCheck = await this.performanceTracker.detectSuspiciousPatterns(
      userId,
      ExchangeEnv.DEMO
    )
    
    // Determine overall eligibility
    const criticalChecksPassed = checks.filter(c => c.critical).every(c => c.passed)
    const eligible = criticalChecksPassed && !suspiciousCheck.suspicious
    
    // Generate warnings
    const warnings: string[] = []
    
    if (metrics.totalPnL < 0) {
      warnings.push('Overall P&L is negative. Consider more practice before graduation.')
    }
    
    if (metrics.avgTradeDuration < 30) {
      warnings.push('Average trade duration is very short. Ensure you understand position management.')
    }
    
    if (metrics.sharpeRatio && metrics.sharpeRatio < 0) {
      warnings.push('Negative Sharpe ratio indicates poor risk-adjusted returns.')
    }
    
    const failedChecks = checks.filter(c => !c.passed)
    if (failedChecks.length > 0) {
      warnings.push(`Failed ${failedChecks.length} requirement(s). Continue practicing to meet all criteria.`)
    }
    
    return {
      eligible,
      requirements: checks,
      metrics,
      warnings,
      suspiciousPatterns: suspiciousCheck.reasons
    }
  }

  /**
   * Graduate user to production
   */
  async graduateToProduction(
    userId: string,
    confirmationCode: string
  ): Promise<{
    success: boolean
    message: string
    attemptId?: string
  }> {
    // Verify confirmation code
    if (confirmationCode !== 'CONFIRM_PRODUCTION') {
      return {
        success: false,
        message: 'Invalid confirmation code'
      }
    }
    
    // Check eligibility
    const eligibility = await this.checkEligibility(userId)
    
    // Create graduation attempt record
    const attempt = await this.prisma.graduationAttempt.create({
      data: {
        userId,
        status: eligibility.eligible ? 'APPROVED' : 'REJECTED',
        metrics: eligibility.metrics as any,
        requirements: eligibility.requirements as any,
        passedChecks: eligibility.requirements.filter(r => r.passed).length,
        totalChecks: eligibility.requirements.length,
        failureReasons: eligibility.eligible ? [] : [
          ...eligibility.warnings,
          ...eligibility.suspiciousPatterns
        ],
        completedAt: eligibility.eligible ? new Date() : null
      }
    })
    
    if (!eligibility.eligible) {
      return {
        success: false,
        message: 'Graduation requirements not met. Please review your performance and try again.',
        attemptId: attempt.id
      }
    }
    
    // Update user environment
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        defaultExchangeEnv: ExchangeEnv.PRODUCTION
      }
    })
    
    // Apply initial production limits
    await this.applyInitialProductionLimits(userId)
    
    // Log the graduation event
    await this.prisma.audit.create({
      data: {
        userId,
        action: 'GRADUATED_TO_PRODUCTION',
        entity: 'user',
        entityId: userId,
        metadata: {
          attemptId: attempt.id,
          metrics: JSON.parse(JSON.stringify(eligibility.metrics)),
          requirements: JSON.parse(JSON.stringify(eligibility.requirements))
        }
      }
    })
    
    return {
      success: true,
      message: 'Successfully graduated to production trading! Initial safety limits have been applied for your first week.',
      attemptId: attempt.id
    }
  }

  /**
   * Apply reduced limits for new production users
   */
  private async applyInitialProductionLimits(userId: string): Promise<void> {
    const policy = await this.prisma.policy.findFirst({
      where: { userId, isActive: true }
    })
    
    if (policy) {
      await this.prisma.policy.update({
        where: { id: policy.id },
        data: {
          maxLeverage: Math.min(policy.maxLeverage, this.INITIAL_PRODUCTION_LIMITS.maxLeverage),
          perTradeCapPct: Math.min(policy.perTradeCapPct, this.INITIAL_PRODUCTION_LIMITS.perTradeCapPct),
          dailyLossLimitPct: Math.min(policy.dailyLossLimitPct, this.INITIAL_PRODUCTION_LIMITS.dailyLossLimitPct)
        }
      })
    }
  }

  /**
   * Check if user is in cooldown period
   */
  private async checkCooldown(userId: string): Promise<number> {
    const lastAttempt = await this.prisma.graduationAttempt.findFirst({
      where: {
        userId,
        status: 'REJECTED'
      },
      orderBy: {
        attemptedAt: 'desc'
      }
    })
    
    if (!lastAttempt) {
      return 0
    }
    
    const timeSinceLastAttempt = Date.now() - lastAttempt.attemptedAt.getTime()
    const cooldownMs = this.COOLDOWN_MINUTES * 60 * 1000
    
    if (timeSinceLastAttempt < cooldownMs) {
      return (cooldownMs - timeSinceLastAttempt) / 1000 / 60 // Return remaining minutes
    }
    
    return 0
  }

  /**
   * Calculate number of days user has been demo trading
   */
  private async calculateTradingDays(userId: string): Promise<number> {
    const firstOrder = await this.prisma.order.findFirst({
      where: {
        userId,
        status: { in: ['FILLED', 'PARTIALLY_FILLED'] }
      },
      orderBy: {
        filledAt: 'asc'
      }
    })
    
    if (!firstOrder || !firstOrder.filledAt) {
      return 0
    }
    
    const daysSinceFirst = (Date.now() - firstOrder.filledAt.getTime()) / (1000 * 60 * 60 * 24)
    return Math.floor(daysSinceFirst)
  }

  /**
   * Check if user has acknowledged risks
   */
  private async checkRiskAcknowledgment(userId: string): Promise<boolean> {
    const acknowledgment = await this.prisma.riskAcknowledgment.findFirst({
      where: {
        userId,
        type: AcknowledgmentType.PRODUCTION_TRADING_RISKS,
        acknowledged: true
      }
    })
    
    return acknowledgment !== null
  }

  /**
   * Create risk acknowledgment for user
   */
  async createRiskAcknowledgment(
    userId: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<string> {
    const content = `
PRODUCTION TRADING RISK ACKNOWLEDGMENT

By acknowledging this document, you understand and accept that:

1. REAL MONEY RISK: Production trading involves real money and you can lose your entire investment.

2. NO GUARANTEES: Past performance in demo trading does not guarantee future results in production.

3. MARKET VOLATILITY: Cryptocurrency markets are highly volatile and prices can change rapidly.

4. LEVERAGE RISKS: Using leverage amplifies both gains and losses. You can lose more than your initial margin.

5. TECHNICAL RISKS: System failures, network issues, or exchange problems may affect your trades.

6. REGULATORY COMPLIANCE: You are responsible for compliance with local laws and regulations.

7. TAX OBLIGATIONS: You are responsible for any tax obligations arising from your trading activities.

8. NO FINANCIAL ADVICE: This platform does not provide financial advice. All trading decisions are your own.

9. ADDICTION RISK: Trading can be addictive. Trade responsibly and within your means.

10. WITHDRAWAL RESTRICTIONS: Some exchanges may have withdrawal limits or verification requirements.

By proceeding, you confirm that:
- You are of legal age in your jurisdiction
- You understand the risks involved
- You will trade responsibly
- You will not hold the platform liable for losses
    `.trim()
    
    await this.prisma.riskAcknowledgment.upsert({
      where: {
        userId_type_version: {
          userId,
          type: AcknowledgmentType.PRODUCTION_TRADING_RISKS,
          version: '1.0'
        }
      },
      update: {
        content,
        acknowledged: true,
        acknowledgedAt: new Date(),
        ipAddress,
        userAgent
      },
      create: {
        userId,
        type: AcknowledgmentType.PRODUCTION_TRADING_RISKS,
        version: '1.0',
        content,
        acknowledged: true,
        acknowledgedAt: new Date(),
        ipAddress,
        userAgent
      }
    })
    
    return content
  }

  /**
   * Admin override for graduation
   */
  async adminOverrideGraduation(
    userId: string,
    adminId: string,
    notes: string
  ): Promise<void> {
    // Create approved attempt
    await this.prisma.graduationAttempt.create({
      data: {
        userId,
        status: 'APPROVED',
        metrics: {},
        requirements: {},
        passedChecks: 0,
        totalChecks: 0,
        approvedBy: adminId,
        notes,
        completedAt: new Date()
      }
    })
    
    // Update user environment
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        defaultExchangeEnv: ExchangeEnv.PRODUCTION
      }
    })
    
    // Log the override
    await this.prisma.audit.create({
      data: {
        userId: adminId,
        action: 'ADMIN_GRADUATION_OVERRIDE',
        entity: 'user',
        entityId: userId,
        metadata: {
          targetUserId: userId,
          notes
        }
      }
    })
  }
}