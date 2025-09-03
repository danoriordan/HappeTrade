import axios, { AxiosInstance } from 'axios'
import { logger } from '@happetrade/shared-utils'
import { config } from '../config.js'
import type { TradeCard, Policy } from '@happetrade/shared-schemas'

class ApiClient {
  private client: AxiosInstance
  
  constructor() {
    this.client = axios.create({
      baseURL: config.API_URL,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': config.API_KEY || ''
      }
    })
    
    // Request interceptor for logging
    this.client.interceptors.request.use(
      (req) => {
        logger.debug({
          method: req.method,
          url: req.url,
          params: req.params
        }, 'API Request')
        return req
      },
      (error) => {
        logger.error({ error }, 'API Request Error')
        return Promise.reject(error)
      }
    )
    
    // Response interceptor for error handling
    this.client.interceptors.response.use(
      (res) => res,
      (error) => {
        logger.error({
          status: error.response?.status,
          data: error.response?.data,
          url: error.config?.url
        }, 'API Response Error')
        return Promise.reject(error)
      }
    )
  }
  
  async getOpportunities(userId: string): Promise<TradeCard[]> {
    const { data } = await this.client.get(`/opportunities/${userId}`)
    return data
  }
  
  async getTradeCard(tradeCardId: string): Promise<TradeCard> {
    const { data } = await this.client.get(`/trade-cards/${tradeCardId}`)
    return data
  }
  
  async simulateTrade(tradeCardId: string, amount: number): Promise<any> {
    const { data } = await this.client.post(`/trade-cards/${tradeCardId}/simulate`, {
      amount
    })
    return data
  }
  
  async approveTradeCard(tradeCardId: string, amount: number, userId: string, confirmationCode?: string): Promise<any> {
    const { data } = await this.client.post(`/trade-cards/${tradeCardId}/approve`, {
      amount,
      confirmationCode
    })
    return data
  }
  
  async executeTrade(tradeCardId: string): Promise<any> {
    const { data } = await this.client.post(`/trade-cards/${tradeCardId}/execute`)
    return data
  }
  
  async getJobStatus(jobId: string): Promise<any> {
    const { data } = await this.client.get(`/jobs/${jobId}/status`)
    return data
  }
  
  async dismissTradeCard(tradeCardId: string): Promise<void> {
    await this.client.post(`/trade-cards/${tradeCardId}/dismiss`)
  }
  
  async getUserBalance(userId: string): Promise<any> {
    const { data } = await this.client.get(`/users/${userId}/balance`)
    return data
  }
  
  async getUserPolicy(userId: string): Promise<Policy> {
    const { data } = await this.client.get(`/users/${userId}/policy`)
    return data
  }
  
  async updateUserPolicy(userId: string, policy: Partial<Policy>): Promise<Policy> {
    const { data } = await this.client.patch(`/users/${userId}/policy`, policy)
    return data
  }
  
  async getPortfolioStatus(userId: string): Promise<any> {
    const { data } = await this.client.get(`/users/${userId}/portfolio`)
    return data
  }
  
  async getOpenPositions(userId: string): Promise<any[]> {
    const { data } = await this.client.get(`/users/${userId}/positions`)
    return data
  }
  
  async closePosition(positionId: string): Promise<any> {
    const { data } = await this.client.post(`/positions/${positionId}/close`)
    return data
  }
  
  async closeAllPositions(userId: string): Promise<any> {
    const { data } = await this.client.post(`/users/${userId}/positions/close-all`)
    return data
  }
  
  async getTradeHistory(userId: string, params?: { limit?: number; offset?: number }): Promise<any> {
    const { data } = await this.client.get(`/users/${userId}/trades`, { params })
    return data
  }
  
  async executePanic(userId: string): Promise<any> {
    const { data } = await this.client.post(`/users/${userId}/panic`)
    return data
  }
  
  async connectExchange(userId: string, credentials: any): Promise<any> {
    const { data } = await this.client.post(`/users/${userId}/connect`, credentials)
    return data
  }
  
  async getPosition(positionId: string): Promise<any> {
    const { data } = await this.client.get(`/positions/${positionId}`)
    return data
  }
  
  async getJobDetails(jobId: string): Promise<any> {
    const { data } = await this.client.get(`/jobs/${jobId}`)
    return data
  }
}

export const apiClient = new ApiClient()