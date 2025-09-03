import { create } from "zustand"
import { devtools, persist } from "zustand/middleware"

interface User {
  id: string
  email: string
  name: string
  role: string
}

interface AppState {
  // User state
  user: User | null
  setUser: (user: User | null) => void

  // UI state
  sidebarOpen: boolean
  toggleSidebar: () => void
  setSidebarOpen: (open: boolean) => void

  // Notifications
  notifications: Notification[]
  addNotification: (notification: Notification) => void
  removeNotification: (id: string) => void
  clearNotifications: () => void

  // WebSocket connection state
  wsConnected: boolean
  setWsConnected: (connected: boolean) => void

  // Trading state
  activeTradeCards: number
  setActiveTradeCards: (count: number) => void

  // System status
  systemStatus: "online" | "maintenance" | "degraded"
  setSystemStatus: (status: "online" | "maintenance" | "degraded") => void
}

interface Notification {
  id: string
  type: "info" | "success" | "warning" | "error"
  title: string
  message?: string
  timestamp: Date
  read: boolean
}

export const useAppStore = create<AppState>()(
  devtools(
    persist(
      (set) => ({
        // User state
        user: null,
        setUser: (user) => set({ user }),

        // UI state
        sidebarOpen: true,
        toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
        setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

        // Notifications
        notifications: [],
        addNotification: (notification) =>
          set((state) => ({
            notifications: [notification, ...state.notifications],
          })),
        removeNotification: (id) =>
          set((state) => ({
            notifications: state.notifications.filter((n) => n.id !== id),
          })),
        clearNotifications: () => set({ notifications: [] }),

        // WebSocket connection state
        wsConnected: false,
        setWsConnected: (wsConnected) => set({ wsConnected }),

        // Trading state
        activeTradeCards: 0,
        setActiveTradeCards: (activeTradeCards) => set({ activeTradeCards }),

        // System status
        systemStatus: "online",
        setSystemStatus: (systemStatus) => set({ systemStatus }),
      }),
      {
        name: "app-store",
        partialize: (state) => ({
          user: state.user,
          sidebarOpen: state.sidebarOpen,
        }),
      }
    )
  )
)