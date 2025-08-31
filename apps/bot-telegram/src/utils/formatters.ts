import { format, formatDistanceToNow } from 'date-fns'

export function formatCurrency(amount: number): string {
  const absAmount = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  
  if (absAmount >= 1000000) {
    return `${sign}$${(absAmount / 1000000).toFixed(2)}M`
  } else if (absAmount >= 1000) {
    return `${sign}$${(absAmount / 1000).toFixed(2)}K`
  } else {
    return `${sign}$${absAmount.toFixed(2)}`
  }
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return format(d, 'MMM dd, yyyy')
}

export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return formatDistanceToNow(d, { addSuffix: true })
}

export function formatDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return format(d, 'MMM dd, yyyy HH:mm')
}

export function formatNumber(value: number, decimals: number = 2): string {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(decimals)}M`
  } else if (value >= 1000) {
    return `${(value / 1000).toFixed(decimals)}K`
  } else {
    return value.toFixed(decimals)
  }
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  
  if (hours > 0) {
    return `${hours}h ${minutes}m`
  } else if (minutes > 0) {
    return `${minutes}m`
  } else {
    return '<1m'
  }
}

export function truncateText(text: string, maxLength: number = 100): string {
  if (text.length <= maxLength) return text
  return text.substring(0, maxLength - 3) + '...'
}

export function escapeMarkdown(text: string): string {
  return text.replace(/[_*[\]()~`>#+=|{}.!-]/g, '\\$&')
}