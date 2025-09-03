import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "../authenticated-api-client"
import { toast } from "sonner"

// Types
export interface User {
  id: string
  email: string
  name?: string
  telegramId?: string
  role: string
  status: string
  createdAt: string
  updatedAt: string
  lastActiveAt?: string
  apiKeys?: Array<{
    id: string
    exchange: string
    scope: string
    isActive: boolean
  }>
  policy?: {
    riskLevel: string
    dailyLossLimitPct: number
    perTradeCapPct: number
    maxLeverage: number
  }
}

export interface CreateUserData {
  email: string
  name?: string
  password: string
  role?: string
  telegramUsername?: string
}

export interface UpdateUserData {
  email?: string
  name?: string
  role?: string
  status?: string
}

// Users list hook
export function useUsers(params?: {
  search?: string
  role?: string
  status?: string
  limit?: number
  offset?: number
}) {
  const apiClient = useApiClient()
  
  return useQuery({
    queryKey: ["users", params],
    queryFn: async () => {
      const searchParams = new URLSearchParams()
      if (params?.search) searchParams.append("search", params.search)
      if (params?.role) searchParams.append("role", params.role)
      if (params?.status) searchParams.append("status", params.status)
      if (params?.limit) searchParams.append("limit", params.limit.toString())
      if (params?.offset) searchParams.append("offset", params.offset.toString())
      
      const response = await apiClient.get<{
        success: boolean
        data: User[]
        pagination: { total: number; limit: number; offset: number }
      }>(`/users?${searchParams}`)
      return response
    },
    enabled: apiClient.isAuthenticated,
  })
}

// Single user hook
export function useUser(userId: string) {
  const apiClient = useApiClient()
  
  return useQuery({
    queryKey: ["users", userId],
    queryFn: async () => {
      const response = await apiClient.get<{ success: boolean; data: User }>(
        `/users/${userId}`
      )
      return response.data
    },
    enabled: !!userId && apiClient.isAuthenticated,
  })
}

// Create user mutation
export function useCreateUser() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (data: CreateUserData) => {
      // Use the auth/register endpoint for creating users
      // Map name to telegramUsername if not provided
      const payload = {
        email: data.email,
        password: data.password,
        telegramUsername: data.telegramUsername || data.name || data.email.split('@')[0],
        telegramId: `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      }
      
      const response = await apiClient.post<{ success: boolean; data: { user: User } }>(
        "/auth/register",
        payload
      )
      return response
    },
    onSuccess: () => {
      toast.success("User created successfully")
      queryClient.invalidateQueries({ queryKey: ["users"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to create user")
    },
  })
}

// Update user mutation
export function useUpdateUser() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateUserData }) => {
      const response = await apiClient.patch<{ success: boolean; data: User }>(
        `/users/${id}`,
        data
      )
      return response
    },
    onSuccess: (_, variables) => {
      toast.success("User updated successfully")
      queryClient.invalidateQueries({ queryKey: ["users"] })
      queryClient.invalidateQueries({ queryKey: ["users", variables.id] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update user")
    },
  })
}

// Delete user mutation
export function useDeleteUser() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiClient.delete(`/users/${userId}`)
      return response
    },
    onSuccess: () => {
      toast.success("User deleted successfully")
      queryClient.invalidateQueries({ queryKey: ["users"] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to delete user")
    },
  })
}

// Suspend user mutation
export function useSuspendUser() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiClient.post(`/users/${userId}/suspend`)
      return response
    },
    onSuccess: (_, userId) => {
      toast.success("User suspended successfully")
      queryClient.invalidateQueries({ queryKey: ["users"] })
      queryClient.invalidateQueries({ queryKey: ["users", userId] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to suspend user")
    },
  })
}

// Reactivate user mutation
export function useReactivateUser() {
  const queryClient = useQueryClient()
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiClient.post(`/users/${userId}/reactivate`)
      return response
    },
    onSuccess: (_, userId) => {
      toast.success("User reactivated successfully")
      queryClient.invalidateQueries({ queryKey: ["users"] })
      queryClient.invalidateQueries({ queryKey: ["users", userId] })
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to reactivate user")
    },
  })
}

// Reset user password mutation
export function useResetUserPassword() {
  const apiClient = useApiClient()
  
  return useMutation({
    mutationFn: async (userId: string) => {
      const response = await apiClient.post<{ success: boolean; temporaryPassword: string }>(
        `/users/${userId}/reset-password`
      )
      return response
    },
    onSuccess: (data) => {
      toast.success(`Password reset. Temporary password: ${data.temporaryPassword}`)
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to reset password")
    },
  })
}