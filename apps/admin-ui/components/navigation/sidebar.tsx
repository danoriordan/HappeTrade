"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Shield,
  Activity,
  Settings,
  Terminal,
  TrendingUp,
  AlertCircle,
  Database,
  Webhook,
  Bot,
} from "lucide-react"

const navigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Trade Cards", href: "/trade-cards", icon: CreditCard },
  { name: "Users", href: "/users", icon: Users },
  { name: "Risk Policies", href: "/policies", icon: Shield },
  { name: "Orders", href: "/orders", icon: TrendingUp },
  { name: "Opportunities", href: "/opportunities", icon: Bot },
  { name: "System Monitor", href: "/monitoring", icon: Activity },
  { name: "Audit Logs", href: "/audit", icon: Terminal },
  { name: "Webhooks", href: "/webhooks", icon: Webhook },
  { name: "Exchange Status", href: "/exchanges", icon: Database },
  { name: "Alerts", href: "/alerts", icon: AlertCircle },
  { name: "Settings", href: "/settings", icon: Settings },
]

export function Sidebar() {
  const pathname = usePathname()

  return (
    <div className="flex h-full w-64 flex-col border-r bg-card">
      <div className="flex h-16 items-center border-b px-6">
        <Link href="/" className="flex items-center space-x-2">
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
            <span className="text-primary-foreground font-bold text-lg">H</span>
          </div>
          <span className="text-xl font-bold gradient-text">HappeTrade</span>
        </Link>
      </div>
      <nav className="flex-1 space-y-1 p-4">
        {navigation.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center space-x-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.name}</span>
            </Link>
          )
        })}
      </nav>
      <div className="border-t p-4">
        <div className="flex items-center space-x-3 rounded-lg bg-muted/50 px-3 py-2">
          <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
          <span className="text-xs text-muted-foreground">System Online</span>
        </div>
      </div>
    </div>
  )
}