import type { MyContext } from '../types.js'
import { apiClient } from '../services/api-client.js'
import { OpportunityPresenter } from '../services/opportunity-presenter.js'
import { logger } from '@happetrade/shared-utils'

export async function handleOpportunities(ctx: MyContext): Promise<void> {
  if (!ctx.session?.userId) {
    await ctx.reply('Please connect your account first. Use /start to begin.')
    return
  }
  
  try {
    // Fetch opportunities from API
    const opportunities = await apiClient.getOpportunities(ctx.session.userId)
    const balance = await apiClient.getUserBalance(ctx.session.userId)
    
    if (opportunities.length === 0) {
      await ctx.reply(
        '*No opportunities available*\n\n' +
        'The market conditions are not favorable right now. ' +
        'I\'ll notify you when new opportunities arise.\n\n' +
        '_Opportunities are evaluated every 5 minutes._',
        { parse_mode: 'Markdown' }
      )
      return
    }
    
    const presenter = new OpportunityPresenter()
    
    // Show first opportunity
    const firstCard = opportunities[0]
    const message = presenter.formatTradeCard(firstCard, balance)
    const keyboard = presenter.createApprovalKeyboard(
      firstCard.id,
      firstCard.estimates.margin_needed > balance.available * 0.05
    )
    
    await ctx.reply(message, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    })
    
    // Store current card in session
    if (ctx.session) {
      ctx.session.currentTradeCard = firstCard.id
    }
    
    // If there are more opportunities, mention them
    if (opportunities.length > 1) {
      await ctx.reply(
        `_${opportunities.length - 1} more ${opportunities.length === 2 ? 'opportunity' : 'opportunities'} available. Use the navigation buttons to browse._`,
        { parse_mode: 'Markdown' }
      )
    }
    
    logger.info('Opportunities presented', {
      userId: ctx.session.userId,
      count: opportunities.length
    })
  } catch (error) {
    logger.error('Failed to fetch opportunities:', error)
    await ctx.reply('Failed to fetch opportunities. Please try again later.')
  }
}