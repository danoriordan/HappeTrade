import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../../plugins/error-handler.js';
import { JobStatus, QueueMetrics } from '../../queues/types.js';

const getJobStatusSchema = z.object({
  jobId: z.string(),
});

const getMultipleJobStatusesSchema = z.object({
  jobIds: z.array(z.string()).min(1).max(100),
});

export const jobRoutes: FastifyPluginAsync = async (fastify) => {
  // Get job status by ID
  fastify.get('/:jobId', {
    schema: {
      tags: ['jobs'],
      summary: 'Get job status by ID',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
        },
        required: ['jobId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                jobId: { type: 'string' },
                name: { type: 'string' },
                status: { 
                  type: 'string',
                  enum: ['waiting', 'active', 'completed', 'failed', 'delayed', 'paused'],
                },
                progress: { type: 'number' },
                result: { type: 'object' },
                error: { type: 'string' },
                createdAt: { type: 'string', format: 'date-time' },
                updatedAt: { type: 'string', format: 'date-time' },
                attemptsMade: { type: 'number' },
                finishedAt: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
        404: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const { jobId } = getJobStatusSchema.parse(request.params);
    
    const jobStatus = await fastify.executionQueue.getJobStatus(jobId);
    
    if (!jobStatus) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'Job not found');
    }
    
    // TODO: Verify the job belongs to the requesting user
    // This would require storing userId in job metadata
    
    return {
      success: true,
      data: jobStatus,
    };
  });

  // Get multiple job statuses
  fastify.post('/batch/status', {
    schema: {
      tags: ['jobs'],
      summary: 'Get multiple job statuses',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          jobIds: {
            type: 'array',
            items: { type: 'string' },
            minItems: 1,
            maxItems: 100,
          },
        },
        required: ['jobIds'],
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
                nullable: true,
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { jobIds } = getMultipleJobStatusesSchema.parse(request.body);
    
    const jobStatuses = await fastify.executionQueue.getJobStatuses(jobIds);
    
    return {
      success: true,
      data: jobStatuses,
    };
  });

  // Get queue metrics
  fastify.get('/metrics/queue', {
    schema: {
      tags: ['jobs'],
      summary: 'Get queue metrics',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                waiting: { type: 'number' },
                active: { type: 'number' },
                completed: { type: 'number' },
                failed: { type: 'number' },
                delayed: { type: 'number' },
                paused: { type: 'number' },
                averageProcessingTime: { type: 'number' },
                throughput: { type: 'number' },
              },
            },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async () => {
    const metrics = await fastify.executionQueue.getMetrics();
    
    return {
      success: true,
      data: metrics,
    };
  });

  // Retry a failed job
  fastify.post('/:jobId/retry', {
    schema: {
      tags: ['jobs'],
      summary: 'Retry a failed job',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
        },
        required: ['jobId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { jobId } = getJobStatusSchema.parse(request.params);
    
    try {
      await fastify.executionQueue.retryJob(jobId);
      return {
        success: true,
        message: 'Job retried successfully',
      };
    } catch (error: any) {
      throw new ApiError(400, 'RETRY_FAILED', error.message);
    }
  });

  // Remove a job
  fastify.delete('/:jobId', {
    schema: {
      tags: ['jobs'],
      summary: 'Remove a job from the queue',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
        },
        required: ['jobId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const { jobId } = getJobStatusSchema.parse(request.params);
    const user = request.user as any;
    
    // TODO: Verify user has permission to remove this job
    if (user.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Only admins can remove jobs');
    }
    
    try {
      await fastify.executionQueue.removeJob(jobId);
      return {
        success: true,
        message: 'Job removed successfully',
      };
    } catch (error: any) {
      throw new ApiError(400, 'REMOVE_FAILED', error.message);
    }
  });

  // Pause the queue (admin only)
  fastify.post('/queue/pause', {
    schema: {
      tags: ['jobs'],
      summary: 'Pause the execution queue',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const user = request.user as any;
    
    if (user.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Only admins can pause the queue');
    }
    
    await fastify.executionQueue.pause();
    
    return {
      success: true,
      message: 'Queue paused successfully',
    };
  });

  // Resume the queue (admin only)
  fastify.post('/queue/resume', {
    schema: {
      tags: ['jobs'],
      summary: 'Resume the execution queue',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const user = request.user as any;
    
    if (user.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Only admins can resume the queue');
    }
    
    await fastify.executionQueue.resume();
    
    return {
      success: true,
      message: 'Queue resumed successfully',
    };
  });

  // Clean old jobs (admin only)
  fastify.post('/queue/clean', {
    schema: {
      tags: ['jobs'],
      summary: 'Clean old jobs from the queue',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          grace: { 
            type: 'number',
            description: 'Grace period in milliseconds',
            default: 3600000,
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
          },
        },
      },
    },
    preHandler: [fastify.authenticate],
  }, async (request) => {
    const user = request.user as any;
    const { grace = 3600000 } = request.body as { grace?: number };
    
    if (user.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Only admins can clean the queue');
    }
    
    await fastify.executionQueue.clean(grace);
    
    return {
      success: true,
      message: 'Queue cleaned successfully',
    };
  });
};