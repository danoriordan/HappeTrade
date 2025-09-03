import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "@/lib/authenticated-api-client"
import { toast } from "sonner"

// Mark alert as read mutation
export function useMarkAlertAsRead() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (alertId: string) => {
      const response = await apiClient.patch(`/alerts/${alertId}`, {
        read: true
      })
      return response
    },
    onSuccess: () => {
      // Invalidate alerts query to refetch
      queryClient.invalidateQueries({ queryKey: ["alerts"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to mark alert as read")
    },
  })
}

// Dismiss alert mutation
export function useDismissAlert() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (alertId: string) => {
      const response = await apiClient.delete(`/alerts/${alertId}`)
      return response
    },
    onSuccess: () => {
      toast.success("Alert dismissed")
      queryClient.invalidateQueries({ queryKey: ["alerts"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to dismiss alert")
    },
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
      queryClient.invalidateQueries({ queryKey: ["metrics"] })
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
      queryClient.invalidateQueries({ queryKey: ["metrics"] })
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
      queryClient.invalidateQueries({ queryKey: ["metrics"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to cancel trade card")
    },
  })
}