import { useQuery } from "@tanstack/react-query"
import { useApiClient } from "@/lib/authenticated-api-client"

// Types based on API responses
export interface DashboardMetrics {
  totalVolume: number
  volumeChange: number
  activeUsers: number
  totalUsers: number
  activeTradeCards: number
  pendingApprovals: number
  successRate: number
  avgExecutionTime: number
  totalRevenue?: number
  revenueChange?: number
  totalProfit?: number
  profitChange?: number
}

export interface RevenueChartData {
  date: string
  revenue: number
  profit: number
  volume?: number
}

export interface VolumeData {
  hour: string
  volume: number
  count: number
}

export interface StrategyDistribution {
  strategy: string
  count: number
  percentage: number
  volume: number
}

export interface SystemAlert {
  id: string
  type: "info" | "warning" | "error" | "success"
  title: string
  message: string
  timestamp: string
  read: boolean
  metadata?: Record<string, any>
}

export interface TradeCard {
  id: string
  userId: string
  symbol: string
  playbook: string
  state: string
  params: {
    range?: [number, number]
    grids?: number
    spacing?: string
    leverage?: number
    sl?: number
    tp?: number
    direction?: string
    entryPrice?: number
    targetPrice?: number
  }
  rationale: {
    regime?: string
    atr?: number
    funding?: number
    confidence?: number
    signals?: string[]
  }
  estimates: {
    per_grid_net_pct?: number
    margin_needed?: number
    potential_profit?: number
    max_loss?: number
  }
  approvedAmount?: number
  rejectionReason?: string
  createdAt: string
  updatedAt: string
}

// Dashboard metrics hook
export function useDashboardMetrics() {
  const apiClient = useApiClient()
  
  return useQuery<DashboardMetrics>({
    queryKey: ["metrics", "dashboard"],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const response = await apiClient.get<{ success: boolean; data: DashboardMetrics }>("/metrics/dashboard")
      return response.data || response
    },
    enabled: apiClient.isAuthenticated,
    refetchInterval: 30000, // Auto-refresh every 30 seconds
    staleTime: 10000, // Consider data stale after 10 seconds
  })
}

// Revenue chart data hook
export function useRevenueChart(period: "7d" | "30d" | "90d" | "1y" = "30d") {
  const apiClient = useApiClient()
  
  return useQuery<RevenueChartData[]>({
    queryKey: ["metrics", "revenue", period],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const response = await apiClient.get<{ success: boolean; data: RevenueChartData[] }>(
        `/metrics/revenue?period=${period}`
      )
      return response.data || []
    },
    enabled: apiClient.isAuthenticated,
    staleTime: 60000, // Consider data stale after 1 minute
  })
}

// Trading volume hook
export function useTradingVolume() {
  const apiClient = useApiClient()
  
  return useQuery<VolumeData[]>({
    queryKey: ["metrics", "volume"],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const response = await apiClient.get<{ success: boolean; data: VolumeData[] }>("/metrics/volume")
      return response.data || []
    },
    enabled: apiClient.isAuthenticated,
    refetchInterval: 60000, // Auto-refresh every minute
    staleTime: 30000,
  })
}

// Strategy distribution hook
export function useStrategyDistribution() {
  const apiClient = useApiClient()
  
  return useQuery<StrategyDistribution[]>({
    queryKey: ["metrics", "strategies"],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const response = await apiClient.get<{ success: boolean; data: StrategyDistribution[] }>("/metrics/strategies")
      return response.data || []
    },
    enabled: apiClient.isAuthenticated,
    refetchInterval: 60000,
    staleTime: 30000,
  })
}

// Recent trade cards hook
export function useRecentTradeCards(limit = 5) {
  const apiClient = useApiClient()
  
  return useQuery<TradeCard[]>({
    queryKey: ["trade-cards", "recent", limit],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const response = await apiClient.get<{ success: boolean; data: TradeCard[] }>(
        `/trade-cards/recent?limit=${limit}`
      )
      return response.data || []
    },
    enabled: apiClient.isAuthenticated,
    refetchInterval: 30000,
    staleTime: 10000,
  })
}

// System alerts hook
export function useSystemAlerts(limit = 10, unreadOnly = false) {
  const apiClient = useApiClient()
  
  return useQuery<SystemAlert[]>({
    queryKey: ["alerts", { limit, unreadOnly }],
    queryFn: async () => {
      if (!apiClient.isAuthenticated) {
        throw new Error('Not authenticated')
      }
      const params = new URLSearchParams()
      params.append("limit", limit.toString())
      if (unreadOnly) params.append("unreadOnly", "true")
      
      const response = await apiClient.get<{ success: boolean; data: SystemAlert[] }>(
        `/alerts?${params}`
      )
      return response.data || []
    },
    enabled: apiClient.isAuthenticated,
    refetchInterval: 60000, // Auto-refresh every minute
    staleTime: 30000,
  })
}

// Combined dashboard data hook for efficient loading
export function useDashboardData() {
  const metrics = useDashboardMetrics()
  const volume = useTradingVolume()
  const strategies = useStrategyDistribution()
  const alerts = useSystemAlerts(5)
  const tradeCards = useRecentTradeCards(5)

  return {
    metrics,
    volume,
    strategies,
    alerts,
    tradeCards,
    isLoading: metrics.isLoading || volume.isLoading || strategies.isLoading,
    isError: metrics.isError || volume.isError || strategies.isError,
  }
}