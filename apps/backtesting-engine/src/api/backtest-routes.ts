import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import Bull from 'bull';
import { BacktestEngine } from '../core/engine';
import { MovingAverageStrategy } from '../strategies/moving-average-strategy';
import { BacktestConfigSchema } from '../types';
import type { BacktestConfig, BacktestResult } from '../types';

// In-memory storage for MVP (use database in production)
const backtestResults = new Map<string, BacktestResult>();
const backtestJobs = new Map<string, any>();

// Create job queue for background processing
const backtestQueue = new Bull('backtest', {
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379')
  }
});

// Process backtest jobs
backtestQueue.process(async (job) => {
  const { id, strategy, config } = job.data;
  
  try {
    // Update job status
    backtestJobs.set(id, { status: 'running', progress: 0 });
    
    // Create strategy instance
    let strategyInstance;
    switch (strategy) {
      case 'moving_average':
        strategyInstance = new MovingAverageStrategy(config.parameters);
        break;
      default:
        throw new Error(`Unknown strategy: ${strategy}`);
    }
    
    // Run backtest
    const engine = new BacktestEngine();
    
    // Listen to progress events
    engine.on('progress', (data) => {
      const progress = (data.processed / data.total) * 100;
      job.progress(progress);
      backtestJobs.set(id, { 
        status: 'running', 
        progress,
        currentEquity: data.equity 
      });
    });
    
    const result = await engine.runBacktest(strategyInstance, config);
    
    // Store result
    backtestResults.set(id, result);
    backtestJobs.set(id, { status: 'completed', progress: 100 });
    
    return result;
  } catch (error) {
    backtestJobs.set(id, { 
      status: 'failed', 
      error: error.message 
    });
    throw error;
  }
});

export async function registerBacktestRoutes(fastify: FastifyInstance) {
  // Run backtest
  fastify.post('/api/backtest/run', {
    schema: {
      body: z.object({
        strategy: z.string(),
        parameters: z.record(z.any()).optional(),
        symbols: z.array(z.string()),
        startDate: z.string().transform(s => new Date(s)),
        endDate: z.string().transform(s => new Date(s)),
        initialCapital: z.number().positive(),
        config: z.object({
          leverage: z.number().min(1).max(100).optional(),
          commission: z.number().min(0).max(0.01).optional(),
          slippage: z.number().min(0).max(0.01).optional(),
          dataFrequency: z.enum(['1m', '5m', '15m', '30m', '1h', '4h', '1d']).optional()
        }).optional()
      })
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as any;
    
    // Merge config
    const config: BacktestConfig = {
      strategy: body.strategy,
      symbols: body.symbols,
      startDate: body.startDate,
      endDate: body.endDate,
      initialCapital: body.initialCapital,
      leverage: body.config?.leverage || 1,
      commission: body.config?.commission || 0.001,
      slippage: body.config?.slippage || 0.0001,
      spread: 0.0001,
      minOrderSize: 1,
      maxPositions: 10,
      riskPerTrade: 0.02,
      dataFrequency: body.config?.dataFrequency || '5m',
      warmupBars: 100
    };
    
    // Generate backtest ID
    const backtestId = `bt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Queue the backtest job
    const job = await backtestQueue.add({
      id: backtestId,
      strategy: body.strategy,
      config: {
        ...config,
        parameters: body.parameters
      }
    });
    
    // Initialize job status
    backtestJobs.set(backtestId, { 
      status: 'queued', 
      progress: 0,
      jobId: job.id 
    });
    
    return reply.code(202).send({
      id: backtestId,
      status: 'queued',
      message: 'Backtest job queued for processing'
    });
  });
  
  // Get backtest status
  fastify.get('/api/backtest/status/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    
    const jobStatus = backtestJobs.get(id);
    if (!jobStatus) {
      return reply.code(404).send({
        error: 'Backtest not found'
      });
    }
    
    return reply.send(jobStatus);
  });
  
  // Get backtest results
  fastify.get('/api/backtest/results/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    
    const result = backtestResults.get(id);
    if (!result) {
      // Check if job is still running
      const jobStatus = backtestJobs.get(id);
      if (jobStatus) {
        return reply.code(202).send({
          status: jobStatus.status,
          message: 'Backtest is still processing'
        });
      }
      
      return reply.code(404).send({
        error: 'Backtest results not found'
      });
    }
    
    return reply.send(result);
  });
  
  // List all backtests
  fastify.get('/api/backtest/list', async (request: FastifyRequest, reply: FastifyReply) => {
    const list = Array.from(backtestJobs.entries()).map(([id, status]) => ({
      id,
      ...status,
      hasResults: backtestResults.has(id)
    }));
    
    return reply.send(list);
  });
  
  // Delete backtest results
  fastify.delete('/api/backtest/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    
    const deleted = backtestResults.delete(id);
    backtestJobs.delete(id);
    
    if (!deleted) {
      return reply.code(404).send({
        error: 'Backtest not found'
      });
    }
    
    return reply.send({
      message: 'Backtest deleted successfully'
    });
  });
  
  // Run parameter optimization
  fastify.post('/api/backtest/optimize', {
    schema: {
      body: z.object({
        strategy: z.string(),
        parameterSpace: z.record(z.object({
          type: z.enum(['continuous', 'discrete', 'categorical']),
          min: z.number().optional(),
          max: z.number().optional(),
          step: z.number().optional(),
          values: z.array(z.any()).optional()
        })),
        objective: z.enum(['sharpe', 'returns', 'calmar', 'sortino', 'profit_factor']),
        method: z.enum(['grid', 'random']),
        iterations: z.number().positive().optional(),
        symbols: z.array(z.string()),
        startDate: z.string(),
        endDate: z.string(),
        initialCapital: z.number().positive()
      })
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as any;
    
    // For MVP, implement simple grid search
    const results: any[] = [];
    const paramSpace = body.parameterSpace;
    
    // Generate parameter combinations
    const combinations = generateParameterCombinations(paramSpace, body.method, body.iterations);
    
    for (const params of combinations) {
      // Create strategy with parameters
      const strategy = new MovingAverageStrategy(params);
      
      // Run backtest
      const config: BacktestConfig = {
        strategy: body.strategy,
        symbols: body.symbols,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        initialCapital: body.initialCapital,
        leverage: 1,
        commission: 0.001,
        slippage: 0.0001,
        spread: 0.0001,
        minOrderSize: 1,
        maxPositions: 10,
        riskPerTrade: 0.02,
        dataFrequency: '5m',
        warmupBars: 100
      };
      
      const engine = new BacktestEngine();
      const result = await engine.runBacktest(strategy, config);
      
      // Extract objective metric
      let score = 0;
      switch (body.objective) {
        case 'sharpe':
          score = result.metrics.sharpeRatio;
          break;
        case 'returns':
          score = result.metrics.totalReturnPct;
          break;
        case 'calmar':
          score = result.metrics.calmarRatio;
          break;
        case 'sortino':
          score = result.metrics.sortinoRatio;
          break;
        case 'profit_factor':
          score = result.metrics.profitFactor;
          break;
      }
      
      results.push({
        params,
        score,
        metrics: result.metrics
      });
    }
    
    // Sort by score
    results.sort((a, b) => b.score - a.score);
    
    return reply.send({
      bestParams: results[0]?.params || {},
      bestScore: results[0]?.score || 0,
      iterations: results
    });
  });
}

function generateParameterCombinations(
  paramSpace: any,
  method: string,
  iterations?: number
): any[] {
  const combinations: any[] = [];
  
  if (method === 'grid') {
    // Generate all combinations
    const keys = Object.keys(paramSpace);
    const values: any[][] = [];
    
    for (const key of keys) {
      const param = paramSpace[key];
      const paramValues: any[] = [];
      
      if (param.type === 'continuous' || param.type === 'discrete') {
        const min = param.min || 0;
        const max = param.max || 100;
        const step = param.step || (max - min) / 10;
        
        for (let v = min; v <= max; v += step) {
          paramValues.push(v);
        }
      } else if (param.type === 'categorical') {
        paramValues.push(...(param.values || []));
      }
      
      values.push(paramValues);
    }
    
    // Generate cartesian product
    const cartesian = (...arrays: any[][]) => {
      return arrays.reduce((a, b) =>
        a.flatMap(d => b.map(e => [...d, e])),
        [[]]
      );
    };
    
    const allCombinations = cartesian(...values);
    
    for (const combo of allCombinations) {
      const params: any = {};
      for (let i = 0; i < keys.length; i++) {
        params[keys[i]] = combo[i];
      }
      combinations.push(params);
    }
  } else if (method === 'random') {
    // Random sampling
    const numIterations = iterations || 20;
    
    for (let i = 0; i < numIterations; i++) {
      const params: any = {};
      
      for (const [key, param] of Object.entries(paramSpace) as any) {
        if (param.type === 'continuous' || param.type === 'discrete') {
          const min = param.min || 0;
          const max = param.max || 100;
          params[key] = min + Math.random() * (max - min);
          
          if (param.type === 'discrete') {
            params[key] = Math.round(params[key]);
          }
        } else if (param.type === 'categorical') {
          const values = param.values || [];
          params[key] = values[Math.floor(Math.random() * values.length)];
        }
      }
      
      combinations.push(params);
    }
  }
  
  return combinations;
}