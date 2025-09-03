import { PrismaClient, NewsAlert, AlertSeverity } from '@prisma/client';
import axios from 'axios';
import { logger } from '@happetrade/shared-utils';

export interface TelegramAlertConfig {
  botApiUrl: string;
  enabled: boolean;
}

export class TelegramIntegration {
  private prisma: PrismaClient;
  private config: TelegramAlertConfig;

  constructor(prisma: PrismaClient, config: TelegramAlertConfig) {
    this.prisma = prisma;
    this.config = config;
  }

  /**
   * Process pending news alerts
   */
  async processPendingAlerts(): Promise<void> {
    if (!this.config.enabled) {
      return;
    }

    try {
      // Get undelivered alerts
      const alerts = await this.prisma.newsAlert.findMany({
        where: {
          delivered: false
        },
        include: {
          news: true,
          user: true
        },
        orderBy: {
          severity: 'desc' // Critical first
        },
        take: 50 // Process in batches
      });

      logger.info(`Processing ${alerts.length} pending news alerts`);

      for (const alert of alerts) {
        await this.sendAlert(alert);
      }
    } catch (error) {
      logger.error('Error processing news alerts:', error);
    }
  }

  /**
   * Send a single alert
   */
  private async sendAlert(alert: any): Promise<void> {
    try {
      const { user, news } = alert;
      
      if (!user.telegramId) {
        logger.warn(`User ${user.id} has no Telegram ID, skipping alert`);
        return;
      }

      // Format message based on severity
      const message = this.formatAlertMessage(alert, news);

      // Send via Telegram bot API
      await this.sendTelegramMessage(user.telegramId, message, alert.severity);

      // Mark as delivered
      await this.prisma.newsAlert.update({
        where: { id: alert.id },
        data: {
          delivered: true,
          deliveredAt: new Date()
        }
      });

      logger.info(`Alert ${alert.id} delivered to user ${user.id}`);
    } catch (error) {
      logger.error(`Failed to send alert ${alert.id}:`, error);
    }
  }

  /**
   * Format alert message
   */
  private formatAlertMessage(alert: any, news: any): string {
    const severityEmoji = {
      CRITICAL: '🚨',
      WARNING: '⚠️',
      INFO: 'ℹ️'
    }[alert.severity];

    const sentimentEmoji = 
      news.sentiment > 0.3 ? '📈' :
      news.sentiment < -0.3 ? '📉' : '➖';

    let message = `${severityEmoji} <b>News Alert</b>\n\n`;
    
    if (alert.symbol) {
      message += `Symbol: <b>${alert.symbol}</b>\n`;
    }
    
    message += `${sentimentEmoji} Sentiment: ${(news.sentiment * 100).toFixed(0)}%\n\n`;
    message += `<b>${news.title}</b>\n\n`;
    
    if (news.content && news.content.length > 200) {
      message += `${news.content.substring(0, 200)}...\n\n`;
    }
    
    message += `Source: ${news.source}\n`;
    message += `<a href="${news.url}">Read more</a>`;

    return message;
  }

  /**
   * Send message via Telegram
   */
  private async sendTelegramMessage(
    telegramId: string,
    message: string,
    severity: AlertSeverity
  ): Promise<void> {
    try {
      // Call the Telegram bot webhook endpoint
      const response = await axios.post(`${this.config.botApiUrl}/webhook/news-alert`, {
        telegramId,
        message,
        severity,
        parseMode: 'HTML'
      });

      if (!response.data.success) {
        throw new Error(response.data.error || 'Failed to send message');
      }
    } catch (error) {
      logger.error(`Failed to send Telegram message to ${telegramId}:`, error);
      throw error;
    }
  }

  /**
   * Send bulk news summary
   */
  async sendNewsSummary(
    userId: string,
    symbols: string[],
    hours: number = 24
  ): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId }
      });

      if (!user?.telegramId) {
        logger.warn(`User ${userId} has no Telegram ID`);
        return;
      }

      // Get news for each symbol
      const summaries: string[] = [];
      
      for (const symbol of symbols) {
        const news = await this.prisma.newsItem.findMany({
          where: {
            correlations: {
              some: {
                symbol: symbol.toUpperCase()
              }
            },
            publishedAt: {
              gte: new Date(Date.now() - hours * 60 * 60 * 1000)
            }
          },
          orderBy: {
            sentiment: 'desc'
          },
          take: 3
        });

        if (news.length > 0) {
          const avgSentiment = news.reduce((sum, n) => sum + n.sentiment, 0) / news.length;
          const emoji = avgSentiment > 0.2 ? '📈' : avgSentiment < -0.2 ? '📉' : '➖';
          
          summaries.push(
            `${emoji} <b>${symbol}</b>: ${(avgSentiment * 100).toFixed(0)}% sentiment (${news.length} articles)`
          );
        }
      }

      if (summaries.length === 0) {
        return;
      }

      const message = `📰 <b>News Summary (${hours}h)</b>\n\n${summaries.join('\n')}`;
      
      await this.sendTelegramMessage(user.telegramId, message, 'INFO');
    } catch (error) {
      logger.error(`Failed to send news summary to user ${userId}:`, error);
    }
  }

  /**
   * Check for high-impact news and alert all users
   */
  async checkHighImpactNews(): Promise<void> {
    try {
      // Get recent high-impact news
      const news = await this.prisma.newsItem.findMany({
        where: {
          publishedAt: {
            gte: new Date(Date.now() - 15 * 60 * 1000) // Last 15 minutes
          },
          OR: [
            {
              sentiment: { lte: -0.8 }
            },
            {
              sentiment: { gte: 0.8 }
            }
          ],
          confidence: { gte: 0.7 }
        }
      });

      for (const item of news) {
        // Check if we already sent alerts for this news
        const existingAlerts = await this.prisma.newsAlert.count({
          where: { newsId: item.id }
        });

        if (existingAlerts > 0) {
          continue;
        }

        // Get users with positions in affected symbols
        const entities = item.entities as any;
        const symbols = entities?.symbols || [];
        
        if (symbols.length === 0) {
          continue;
        }

        // Find users with active positions in these symbols
        const users = await this.prisma.user.findMany({
          where: {
            orders: {
              some: {
                symbol: {
                  in: symbols.map((s: string) => `${s}USDT`)
                },
                status: {
                  in: ['PENDING', 'SUBMITTED', 'PARTIALLY_FILLED']
                }
              }
            }
          }
        });

        // Create alerts for affected users
        for (const user of users) {
          await this.prisma.newsAlert.create({
            data: {
              userId: user.id,
              newsId: item.id,
              type: 'HIGH_IMPACT',
              severity: Math.abs(item.sentiment) > 0.9 ? 'CRITICAL' : 'WARNING',
              symbol: symbols[0],
              message: `High-impact news: ${item.title}`,
              delivered: false
            }
          });
        }

        logger.info(`Created ${users.length} alerts for high-impact news: ${item.title}`);
      }
    } catch (error) {
      logger.error('Error checking high-impact news:', error);
    }
  }
}