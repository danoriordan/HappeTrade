import { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../../plugins/error-handler.js';

export const auditRoutes: FastifyPluginAsync = async (fastify) => {
  // List audit logs
  fastify.get('/', {
    schema: {
      tags: ['audit'],
      summary: 'List audit logs',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          action: { type: 'string' },
          entityType: { type: 'string' },
          entityId: { type: 'string' },
          startDate: { type: 'string', format: 'date-time' },
          endDate: { type: 'string', format: 'date-time' },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          offset: { type: 'integer', minimum: 0, default: 0 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  userId: { type: 'string' },
                  action: { type: 'string' },
                  entityType: { type: 'string' },
                  entityId: { type: 'string' },
                  metadata: { type: 'object' },
                  ipAddress: { type: 'string' },
                  userAgent: { type: 'string' },
                  createdAt: { type: 'string' },
                },
              },
            },
            pagination: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                limit: { type: 'integer' },
                offset: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const {
      action,
      entityType,
      entityId,
      startDate,
      endDate,
      limit = 10,
      offset = 0,
    } = request.query as any;

    const user = request.user as any;
    const where: any = { userId: user.id };
    if (action) where.action = action;
    if (entityType) where.entity = entityType;
    if (entityId) where.entityId = entityId;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const [logs, total] = await Promise.all([
      fastify.prisma.audit.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          userId: true,
          action: true,
          entity: true,
          entityId: true,
          metadata: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
        },
      }),
      fastify.prisma.audit.count({ where }),
    ]);

    return {
      success: true,
      data: logs,
      pagination: {
        total,
        limit,
        offset,
      },
    };
  });

  // Get audit log by ID
  fastify.get('/:id', {
    schema: {
      tags: ['audit'],
      summary: 'Get audit log by ID',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { id } = request.params as { id: string };

    const log = await fastify.prisma.audit.findFirst({
      where: {
        id,
        userId: (request.user as any).id,
      },
    });

    if (!log) {
      throw new ApiError(404, 'AUDIT_LOG_NOT_FOUND', 'Audit log not found');
    }

    return {
      success: true,
      data: log,
    };
  });

  // Get audit summary
  fastify.get('/summary', {
    schema: {
      tags: ['audit'],
      summary: 'Get audit summary',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            enum: ['24h', '7d', '30d', 'all'],
            default: '7d',
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                totalActions: { type: 'integer' },
                byAction: {
                  type: 'object',
                  additionalProperties: { type: 'integer' },
                },
                byEntityType: {
                  type: 'object',
                  additionalProperties: { type: 'integer' },
                },
                recentActivity: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      date: { type: 'string' },
                      count: { type: 'integer' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { period = '7d' } = request.query as any;
    const user = request.user as any;
    const userId = user.id;

    let startDate = new Date();
    switch (period) {
      case '24h':
        startDate.setDate(startDate.getDate() - 1);
        break;
      case '7d':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case '30d':
        startDate.setDate(startDate.getDate() - 30);
        break;
      case 'all':
        startDate = new Date(0);
        break;
    }

    const where = {
      userId,
      createdAt: { gte: startDate },
    };

    const [
      totalActions,
      byAction,
      byEntityType,
    ] = await Promise.all([
      fastify.prisma.audit.count({ where }),
      fastify.prisma.audit.groupBy({
        by: ['action'],
        where,
        _count: true,
      }),
      fastify.prisma.audit.groupBy({
        by: ['entity'],
        where,
        _count: true,
      }),
    ]);

    const actionMap = byAction.reduce((acc, item) => {
      acc[item.action] = item._count;
      return acc;
    }, {} as Record<string, number>);

    const entityTypeMap = byEntityType.reduce((acc, item) => {
      acc[item.entity] = item._count;
      return acc;
    }, {} as Record<string, number>);

    // Get daily activity for the period
    const recentActivity = await fastify.prisma.$queryRaw`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as count
      FROM audit
      WHERE user_id = ${userId}
        AND created_at >= ${startDate}
      GROUP BY DATE(created_at)
      ORDER BY date DESC
      LIMIT 30
    ` as Array<{ date: Date; count: bigint }>;

    return {
      success: true,
      data: {
        totalActions,
        byAction: actionMap,
        byEntityType: entityTypeMap,
        recentActivity: recentActivity.map(item => ({
          date: item.date.toISOString().split('T')[0],
          count: Number(item.count),
        })),
      },
    };
  });

  // Export audit logs
  fastify.get('/export', {
    schema: {
      tags: ['audit'],
      summary: 'Export audit logs as CSV',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          startDate: { type: 'string', format: 'date-time' },
          endDate: { type: 'string', format: 'date-time' },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { startDate, endDate } = request.query as any;

    const user = request.user as any;
    const where: any = { userId: user.id };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const logs = await fastify.prisma.audit.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        metadata: true,
        ipAddress: true,
        createdAt: true,
      },
    });

    // Convert to CSV
    const headers = ['ID', 'Action', 'Entity Type', 'Entity ID', 'Metadata', 'IP Address', 'Created At'];
    const rows = logs.map(log => [
      log.id,
      log.action,
      log.entity,
      log.entityId || '',
      JSON.stringify(log.metadata),
      log.ipAddress || '',
      log.createdAt.toISOString(),
    ]);

    const csv = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    return reply
      .type('text/csv')
      .header('Content-Disposition', 'attachment; filename="audit-logs.csv"')
      .send(csv);
  });

  // Admin: List all audit logs (admin only)
  fastify.get('/admin/all', {
    schema: {
      tags: ['audit'],
      summary: 'List all audit logs (admin only)',
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
          action: { type: 'string' },
          entityType: { type: 'string' },
          startDate: { type: 'string', format: 'date-time' },
          endDate: { type: 'string', format: 'date-time' },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          offset: { type: 'integer', minimum: 0, default: 0 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: {
                type: 'object',
              },
            },
            pagination: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                limit: { type: 'integer' },
                offset: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate, fastify.authorize(['admin'])],
  }, async (request) => {
    const {
      userId,
      action,
      entityType,
      startDate,
      endDate,
      limit = 10,
      offset = 0,
    } = request.query as any;

    const where: any = {};
    if (userId) where.userId = userId;
    if (action) where.action = action;
    if (entityType) where.entity = entityType;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const [logs, total] = await Promise.all([
      fastify.prisma.audit.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              email: true,
              telegramUsername: true,
            },
          },
        },
      }),
      fastify.prisma.audit.count({ where }),
    ]);

    return {
      success: true,
      data: logs,
      pagination: {
        total,
        limit,
        offset,
      },
    };
  });
};