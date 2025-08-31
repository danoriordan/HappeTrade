import { NextFunction } from 'grammy'
import type { MyContext } from '../types.js'

export async function activityTracker(ctx: MyContext, next: NextFunction): Promise<void> {
  if (ctx.session) {
    ctx.session.lastActivity = new Date()
  }
  
  return next()
}