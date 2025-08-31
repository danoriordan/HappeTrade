/**
 * Format a number as currency
 */
export const formatCurrency = (
  amount: number,
  currency: string = 'USD',
  decimals: number = 2
): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(amount);
};

/**
 * Format a number as percentage
 */
export const formatPercentage = (
  value: number,
  decimals: number = 2,
  multiply: boolean = false
): string => {
  const percentage = multiply ? value * 100 : value;
  return `${percentage.toFixed(decimals)}%`;
};

/**
 * Format large numbers with abbreviations (1.2K, 3.4M, etc.)
 */
export const formatCompactNumber = (num: number): string => {
  const formatter = new Intl.NumberFormat('en', {
    notation: 'compact',
    compactDisplay: 'short'
  });
  return formatter.format(num);
};

/**
 * Round to specific decimal places
 */
export const roundToDecimals = (
  value: number,
  decimals: number
): number => {
  const multiplier = Math.pow(10, decimals);
  return Math.round(value * multiplier) / multiplier;
};

/**
 * Round to tick size (for exchange orders)
 */
export const roundToTickSize = (
  value: number,
  tickSize: number
): number => {
  return Math.round(value / tickSize) * tickSize;
};

/**
 * Format basis points to percentage
 */
export const basisPointsToPercentage = (bps: number): number => {
  return bps / 100;
};

/**
 * Format percentage to basis points
 */
export const percentageToBasisPoints = (percentage: number): number => {
  return Math.round(percentage * 100);
};

/**
 * Truncate string with ellipsis
 */
export const truncateString = (
  str: string,
  maxLength: number,
  ellipsis: string = '...'
): string => {
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength - ellipsis.length) + ellipsis;
};

/**
 * Format date for display
 */
export const formatDate = (
  date: Date | string,
  format: 'short' | 'long' | 'iso' = 'short'
): string => {
  const d = typeof date === 'string' ? new Date(date) : date;

  switch (format) {
    case 'iso':
      return d.toISOString();
    case 'long':
      return d.toLocaleString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    case 'short':
    default:
      return d.toLocaleString('en-US', {
        year: '2-digit',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
  }
};

/**
 * Format duration in human-readable format
 */
export const formatDuration = (milliseconds: number): string => {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    return `${days}d ${hours % 24}h`;
  } else if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
};

/**
 * Parse symbol to base and quote assets
 */
export const parseSymbol = (symbol: string): { base: string; quote: string } => {
  // Assuming format like "BTCUSDT" or "BTC-USDT"
  const match = symbol.match(/^([A-Z]+)[-]?([A-Z]+)$/);
  
  if (!match || !match[1] || !match[2]) {
    throw new Error(`Invalid symbol format: ${symbol}`);
  }

  return {
    base: match[1],
    quote: match[2]
  };
};

/**
 * Sanitize user input for display
 */
export const sanitizeInput = (input: string): string => {
  return input
    .replace(/[<>]/g, '') // Remove potential HTML tags
    .trim()
    .slice(0, 1000); // Limit length
};

/**
 * Format Telegram message with markdown
 */
export const formatTelegramMessage = (
  title: string,
  sections: Array<{ label: string; value: string }>
): string => {
  let message = `*${title}*\n\n`;
  
  for (const section of sections) {
    message += `${section.label}: \`${section.value}\`\n`;
  }
  
  return message;
};