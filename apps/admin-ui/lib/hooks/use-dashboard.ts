import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "../authenticated-api-client"
import { toast } from "sonner"

// Types
export interface DashboardMetrics {
  totalUsers: number
  activeUsers: number
  totalVolume: number
  totalProfit: number
  profitChange: number
  volumeChange: number
  activeTradeCards: number
  pendingApprovals: number
  successRate: number
  avgExecutionTime: number
}

export interface RevenueData {
  date: string
  revenue: number
  profit: number
  volume: number
}

export interface Alert {
  id: string
  type: "info" | "warning" | "error" | "success"
  title: string
  message: string
  timestamp: string
  read: boolean
}

export interface TradeCard {
  id: string
  symbol: string
  playbook: string
  state: string
  params: any
  rationale: any
  estimates: any
  createdAt: string
  updatedAt: string
  approvedAmount?: number
  rejectionReason?: string
  _count?: {
    orders: number
  }
}

// Dashboard metrics hook
export function useDashboardMetrics() {
  const apiClient = useApiClient()
  
  return useQuery<DashboardMetrics>({
    queryKey: ["dashboard", "metrics"],
    queryFn: async () => {
      const response = await apiClient.get<DashboardMetrics>("/metrics/dashboard")
      return response
    },
    refetchInterval: 30000, // Auto-refresh every 30 seconds
    enabled: apiClient.isAuthenticated,
  })
}

// Revenue data hook
export function useRevenueData(period: "7d" | "30d" | "90d" | "1y" = "30d") {
  const apiClient = useApiClient()
  
  return useQuery<RevenueData[]>({
    queryKey: ["dashboard", "revenue", period],
    queryFn: async () => {
      const response = await apiClient.get<RevenueData[]>(`/metrics/revenue?period=${period}`)
      return response
    },
    enabled: apiClient.isAuthenticated,
  })
}

// Alerts hook
export function useAlerts(unreadOnly = false, limit = 10) {
  const apiClient = useApiClient()
  
  return useQuery<Alert[]>({
    queryKey: ["dashboard", "alerts", { unreadOnly, limit }],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (unreadOnly) params.append("unreadOnly", "true")
      params.append("limit", limit.toString())
      
      const response = await apiClient.get<Alert[]>(`/metrics/alerts?${params}`)
      return response
    },
    refetchInterval: 60000, // Auto-refresh every minute
    enabled: apiClient.isAuthenticated,
  })
}

// Mark alert as read mutation
export function useMarkAlertAsRead() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (alertId: string) => {
      const response = await apiClient.post(`/metrics/alerts/${alertId}/read`)
      return response
    },
    onSuccess: () => {
      // Invalidate alerts query to refetch
      queryClient.invalidateQueries({ queryKey: ["dashboard", "alerts"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to mark alert as read")
    },
  })
}

// Recent trade cards hook
export function useRecentTradeCards(limit = 5) {
  const apiClient = useApiClient()
  
  return useQuery<{ success: boolean; data: TradeCard[] }>({
    queryKey: ["trade-cards", "recent", limit],
    queryFn: async () => {
      const response = await apiClient.get<{ success: boolean; data: TradeCard[] }>(
        `/trade-cards/recent?limit=${limit}`
      )
      return response
    },
    refetchInterval: 30000, // Auto-refresh every 30 seconds
    enabled: apiClient.isAuthenticated,
  })
}

// Trade cards hook with filtering
export function useTradeCards(filters?: {
  state?: string
  playbook?: string
  symbol?: string
  limit?: number
  offset?: number
}) {
  const apiClient = useApiClient()
  
  return useQuery({
    queryKey: ["trade-cards", filters],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (filters?.state) params.append("state", filters.state)
      if (filters?.playbook) params.append("playbook", filters.playbook)
      if (filters?.symbol) params.append("symbol", filters.symbol)
      if (filters?.limit) params.append("limit", filters.limit.toString())
      if (filters?.offset) params.append("offset", filters.offset.toString())
      
      const response = await apiClient.get<{
        success: boolean
        data: TradeCard[]
        pagination: { total: number; limit: number; offset: number }
      }>(`/trade-cards?${params}`)
      return response
    },
    enabled: apiClient.isAuthenticated,
  })
}

// Approve trade card mutation
export function useApproveTradeCard() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async ({ id, amount, confirmationCode }: { 
      id: string
      amount: number
      confirmationCode?: string 
    }) => {
      const response = await apiClient.post(`/trade-cards/${id}/approve`, {
        amount,
        confirmationCode,
      })
      return response
    },
    onSuccess: () => {
      toast.success("Trade card approved successfully")
      // Invalidate related queries
      queryClient.invalidateQueries({ queryKey: ["trade-cards"] })
      queryClient.invalidateQueries({ queryKey: ["dashboard", "metrics"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to approve trade card")
    },
  })
}

// Reject trade card mutation
export function useRejectTradeCard() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const response = await apiClient.post(`/trade-cards/${id}/reject`, { reason })
      return response
    },
    onSuccess: () => {
      toast.success("Trade card rejected")
      // Invalidate related queries
      queryClient.invalidateQueries({ queryKey: ["trade-cards"] })
      queryClient.invalidateQueries({ queryKey: ["dashboard", "metrics"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to reject trade card")
    },
  })
}

// Cancel trade card mutation
export function useCancelTradeCard() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.post(`/trade-cards/${id}/cancel`)
      return response
    },
    onSuccess: () => {
      toast.success("Trade card cancelled")
      // Invalidate related queries
      queryClient.invalidateQueries({ queryKey: ["trade-cards"] })
      queryClient.invalidateQueries({ queryKey: ["dashboard", "metrics"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to cancel trade card")
    },
  })
}