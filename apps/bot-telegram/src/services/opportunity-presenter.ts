import type { TradeCard } from '@happetrade/shared-schemas'
import type { Balance } from '../types.js'
import { formatCurrency, formatPercent } from '../utils/formatters.js'

export class OpportunityPresenter {
  formatTradeCard(card: TradeCard, balance: Balance): string {
    const emoji = this.getPlaybookEmoji(card.playbook)
    const risk = this.getRiskLevel(card)
    
    let message = `${emoji} *${card.symbol} — ${this.formatPlaybook(card.playbook)}*\n`
    message += `Risk: ${this.getRiskEmoji(risk)} ${risk}\n\n`
    
    if (card.playbook === 'NEUTRAL_GRID') {
      message += this.formatGridCard(card)
    } else if (card.playbook === 'MOMENTUM') {
      message += this.formatMomentumCard(card)
    }
    
    message += `\n*Investment Required:* ${formatCurrency(card.estimates.marginNeeded)}\n`
    message += `*Available Balance:* ${formatCurrency(balance.available)}\n`
    
    // Add rationale
    message += `\n*Why Now:*\n`
    if (card.rationale.signals && card.rationale.signals.length > 0) {
      card.rationale.signals.forEach((signal: string) => {
        message += `• ${signal}\n`
      })
    } else {
      message += `• Market regime: ${card.rationale.regime}\n`
      message += `• ATR: ${card.rationale.atr.toFixed(4)}\n`
      message += `• Funding Rate: ${(card.rationale.funding * 100).toFixed(2)}%\n`
    }
    
    return message
  }
  
  private formatGridCard(card: TradeCard): string {
    const params = card.params
    let message = `*Strategy Details:*\n`
    
    // Type guard for Grid params
    if ('range' in params && 'grids' in params && 'spacing' in params) {
      message += `• Range: $${params.range[0].toFixed(2)} - $${params.range[1].toFixed(2)}\n`
      message += `• Grids: ${params.grids} (${params.spacing})\n`
      message += `• Leverage: ${params.leverage}x\n`
      message += `• Per Grid Profit: ${formatPercent((card.estimates.perGridNetPct || 0) / 100)}\n`
      
      if (params.sl && params.tp) {
        message += `• Stop Loss: $${params.sl.toFixed(2)}\n`
        message += `• Take Profit: $${params.tp.toFixed(2)}\n`
      }
    }
    
    // Note: estimated_apr not available in current schema
    
    return message
  }
  
  private formatMomentumCard(card: TradeCard): string {
    const params = card.params
    let message = `*Strategy Details:*\n`
    
    // Type guard for Momentum params
    if ('direction' in params && 'entryPrice' in params) {
      message += `• Direction: ${params.direction.toUpperCase()}\n`
      message += `• Entry: $${params.entryPrice.toFixed(2)}\n`
      message += `• Leverage: ${params.leverage}x\n`
      message += `• Stop Loss: $${params.sl.toFixed(2)}\n`
      
      if (params.tp && Array.isArray(params.tp)) {
        message += `• Take Profits:\n`
        params.tp.forEach((tp: any, i: number) => {
          message += `  ${i + 1}. $${tp.price.toFixed(2)} (${tp.percentage}%)\n`
        })
      }
    }
    
    // Note: risk_reward not in current schema
    
    return message
  }
  
  createApprovalKeyboard(tradeCardId: string, requiresDoubleConfirm: boolean): any {
    const keyboard = [
      [
        { text: 'Simulate', callback_data: `tc_simulate_${tradeCardId}` },
        { text: 'Pick Amount', callback_data: `tc_amount_${tradeCardId}` }
      ],
      [
        { text: 'Dismiss', callback_data: `tc_dismiss_${tradeCardId}` },
        { text: 'Details', callback_data: `tc_details_${tradeCardId}` }
      ]
    ]
    
    if (requiresDoubleConfirm && keyboard[0]) {
      keyboard[0][1] = { 
        text: 'Pick Amount', 
        callback_data: `tc_amount_warn_${tradeCardId}` 
      }
    }
    
    return { inline_keyboard: keyboard }
  }
  
  private getPlaybookEmoji(playbook: string): string {
    switch (playbook) {
      case 'NEUTRAL_GRID':
        return '⚖️'
      case 'MOMENTUM':
        return '📈'
      default:
        return '📊'
    }
  }
  
  private formatPlaybook(playbook: string): string {
    switch (playbook) {
      case 'NEUTRAL_GRID':
        return 'Neutral Grid'
      case 'MOMENTUM':
        return 'Momentum'
      default:
        return playbook
    }
  }
  
  private getRiskLevel(card: TradeCard): string {
    const leverage = card.params.leverage
    if (leverage <= 2) return 'Low'
    if (leverage <= 5) return 'Medium'
    return 'High'
  }
  
  private getRiskEmoji(risk: string): string {
    switch (risk) {
      case 'Low':
        return '🟢'
      case 'Medium':
        return '🟡'
      case 'High':
        return '🔴'
      default:
        return '⚪'
    }
  }
}