"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Loader2, AlertCircle, AlertTriangle, Info, Bell, BellOff, CheckCircle, XCircle } from "lucide-react"
import { fetchWithAuth } from "@/lib/api-client"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

interface Alert {
  id: string
  type: "info" | "warning" | "error" | "success"
  category: "risk" | "trade" | "system" | "market"
  title: string
  message: string
  timestamp: string
  acknowledged: boolean
  acknowledgedAt?: string
  acknowledgedBy?: string
  priority: "low" | "medium" | "high" | "critical"
  metadata?: Record<string, any>
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "unacknowledged">("unacknowledged")

  useEffect(() => {
    fetchAlerts()
    const interval = setInterval(fetchAlerts, 10000) // Refresh every 10 seconds
    return () => clearInterval(interval)
  }, [filter])

  const fetchAlerts = async () => {
    try {
      const params = filter === "unacknowledged" ? "?acknowledged=false" : ""
      const data = await fetchWithAuth(`/alerts${params}`)
      setAlerts(data.alerts || [])
      setError(null)
    } catch (err) {
      console.error("Failed to fetch alerts:", err)
      // Use mock data for demo
      setAlerts([
        {
          id: "alert_1",
          type: "error",
          category: "risk",
          title: "Risk Limit Breached",
          message: "Daily loss limit exceeded for user_123. Current loss: -2.5%",
          timestamp: new Date(Date.now() - 600000).toISOString(),
          acknowledged: false,
          priority: "high"
        },
        {
          id: "alert_2",
          type: "warning",
          category: "market",
          title: "High Volatility Detected",
          message: "BTC/USDT volatility spike detected. ATR increased by 150% in last hour",
          timestamp: new Date(Date.now() - 1800000).toISOString(),
          acknowledged: false,
          priority: "medium"
        },
        {
          id: "alert_3",
          type: "info",
          category: "trade",
          title: "Large Trade Executed",
          message: "Trade card tc_456 executed with size $50,000 on ETHUSDT",
          timestamp: new Date(Date.now() - 3600000).toISOString(),
          acknowledged: true,
          acknowledgedAt: new Date(Date.now() - 3000000).toISOString(),
          acknowledgedBy: "admin@happetrade.com",
          priority: "low"
        },
        {
          id: "alert_4",
          type: "warning",
          category: "system",
          title: "API Rate Limit Warning",
          message: "Blofin API rate limit at 85% capacity",
          timestamp: new Date(Date.now() - 7200000).toISOString(),
          acknowledged: false,
          priority: "medium"
        },
        {
          id: "alert_5",
          type: "success",
          category: "trade",
          title: "Target Reached",
          message: "Trade tc_789 reached take profit target. Profit: +3.2%",
          timestamp: new Date(Date.now() - 10800000).toISOString(),
          acknowledged: true,
          acknowledgedAt: new Date(Date.now() - 10000000).toISOString(),
          acknowledgedBy: "trader@happetrade.com",
          priority: "low"
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  const handleAcknowledge = async (alertId: string) => {
    // Simulate acknowledging an alert
    setAlerts(prev => prev.map(alert => 
      alert.id === alertId 
        ? { ...alert, acknowledged: true, acknowledgedAt: new Date().toISOString() }
        : alert
    ))
  }

  const getTypeIcon = (type: string) => {
    switch (type) {
      case "error":
        return <XCircle className="h-4 w-4 text-destructive" />
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-warning" />
      case "info":
        return <Info className="h-4 w-4 text-info" />
      case "success":
        return <CheckCircle className="h-4 w-4 text-success" />
      default:
        return <AlertCircle className="h-4 w-4" />
    }
  }

  const getPriorityBadge = (priority: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "warning"> = {
      critical: "destructive",
      high: "destructive",
      medium: "warning",
      low: "secondary",
    }
    return <Badge variant={variants[priority] || "default"}>{priority}</Badge>
  }

  const getCategoryBadge = (category: string) => {
    return <Badge variant="outline" className="capitalize">{category}</Badge>
  }

  const filteredAlerts = filter === "unacknowledged" 
    ? alerts.filter(a => !a.acknowledged)
    : alerts

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold gradient-text">System Alerts</h1>
          <p className="text-muted-foreground mt-2">Monitor and manage system notifications</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={filter === "unacknowledged" ? "default" : "outline"}
            onClick={() => setFilter("unacknowledged")}
          >
            <BellOff className="h-4 w-4 mr-2" />
            Unacknowledged
          </Button>
          <Button
            variant={filter === "all" ? "default" : "outline"}
            onClick={() => setFilter("all")}
          >
            <Bell className="h-4 w-4 mr-2" />
            All Alerts
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Alerts</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{alerts.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Unacknowledged</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning">
              {alerts.filter(a => !a.acknowledged).length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Critical</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">
              {alerts.filter(a => a.priority === "critical" || a.priority === "high").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Recent (1h)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {alerts.filter(a => 
                new Date(a.timestamp) > new Date(Date.now() - 3600000)
              ).length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alerts Table */}
      <Card>
        <CardHeader>
          <CardTitle>Alert History</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAlerts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    No alerts found
                  </TableCell>
                </TableRow>
              ) : (
                filteredAlerts.map((alert) => (
                  <TableRow key={alert.id}>
                    <TableCell>{getTypeIcon(alert.type)}</TableCell>
                    <TableCell>{getCategoryBadge(alert.category)}</TableCell>
                    <TableCell className="font-medium">{alert.title}</TableCell>
                    <TableCell className="max-w-xs truncate">
                      {alert.message}
                    </TableCell>
                    <TableCell>{getPriorityBadge(alert.priority)}</TableCell>
                    <TableCell className="text-xs">
                      {new Date(alert.timestamp).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {alert.acknowledged ? (
                        <Badge variant="secondary">Acknowledged</Badge>
                      ) : (
                        <Badge variant="warning">Pending</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {!alert.acknowledged && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleAcknowledge(alert.id)}
                        >
                          Acknowledge
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}