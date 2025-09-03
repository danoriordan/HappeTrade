"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Loader2, Activity, Server, Database, Cpu, HardDrive, RefreshCw, AlertTriangle } from "lucide-react"
import { fetchWithAuth } from "@/lib/api-client"

interface SystemMetrics {
  cpu: {
    usage: number
    cores: number
  }
  memory: {
    used: number
    total: number
    percentage: number
  }
  disk: {
    used: number
    total: number
    percentage: number
  }
  services: {
    name: string
    status: "healthy" | "degraded" | "down"
    uptime: number
    latency: number
    errors: number
  }[]
  database: {
    connections: number
    maxConnections: number
    queryTime: number
    status: string
  }
  redis: {
    connected: boolean
    memory: number
    keys: number
    hitRate: number
  }
}

export default function MonitoringPage() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    fetchMetrics()
    const interval = setInterval(fetchMetrics, 5000) // Refresh every 5 seconds
    return () => clearInterval(interval)
  }, [])

  const fetchMetrics = async () => {
    try {
      const data = await fetchWithAuth("/metrics")
      setMetrics(data)
      setError(null)
    } catch (err) {
      console.error("Failed to fetch metrics:", err)
      setError("Failed to load system metrics")
      // Use mock data for demo
      setMetrics({
        cpu: { usage: 45, cores: 8 },
        memory: { used: 4.2, total: 16, percentage: 26 },
        disk: { used: 120, total: 500, percentage: 24 },
        services: [
          { name: "API Server", status: "healthy", uptime: 3600, latency: 12, errors: 0 },
          { name: "Telegram Bot", status: "healthy", uptime: 3600, latency: 45, errors: 0 },
          { name: "Opportunity Engine", status: "healthy", uptime: 3600, latency: 8, errors: 0 },
          { name: "Order Executor", status: "healthy", uptime: 3600, latency: 15, errors: 0 },
        ],
        database: {
          connections: 12,
          maxConnections: 100,
          queryTime: 2.3,
          status: "healthy"
        },
        redis: {
          connected: true,
          memory: 256,
          keys: 1024,
          hitRate: 0.92
        }
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const handleRefresh = () => {
    setRefreshing(true)
    fetchMetrics()
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "success" | "warning" | "destructive"> = {
      healthy: "success",
      degraded: "warning",
      down: "destructive",
    }
    return <Badge variant={variants[status] || "default"}>{status}</Badge>
  }

  const getStatusIcon = (status: string) => {
    return (
      <div className={`h-2 w-2 rounded-full animate-pulse ${
        status === "healthy" ? "bg-success" :
        status === "degraded" ? "bg-warning" :
        "bg-destructive"
      }`} />
    )
  }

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
          <h1 className="text-3xl font-bold gradient-text">System Monitor</h1>
          <p className="text-muted-foreground mt-2">Real-time system health and performance metrics</p>
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={handleRefresh}
          disabled={refreshing}
        >
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Resource Usage */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Cpu className="h-4 w-4" />
              CPU Usage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold">{metrics?.cpu.usage || 0}%</div>
            <Progress value={metrics?.cpu.usage || 0} />
            <p className="text-xs text-muted-foreground">
              {metrics?.cpu.cores || 0} cores available
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Server className="h-4 w-4" />
              Memory Usage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold">{metrics?.memory.percentage || 0}%</div>
            <Progress value={metrics?.memory.percentage || 0} />
            <p className="text-xs text-muted-foreground">
              {metrics?.memory.used?.toFixed(1) || 0}GB / {metrics?.memory.total || 0}GB
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <HardDrive className="h-4 w-4" />
              Disk Usage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-bold">{metrics?.disk.percentage || 0}%</div>
            <Progress value={metrics?.disk.percentage || 0} />
            <p className="text-xs text-muted-foreground">
              {metrics?.disk.used || 0}GB / {metrics?.disk.total || 0}GB
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Services Status */}
      <Card>
        <CardHeader>
          <CardTitle>Service Health</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {metrics?.services.map((service) => (
              <div key={service.name} className="flex items-center justify-between p-4 rounded-lg border">
                <div className="flex items-center gap-3">
                  {getStatusIcon(service.status)}
                  <div>
                    <p className="font-medium">{service.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Uptime: {Math.floor(service.uptime / 3600)}h {Math.floor((service.uptime % 3600) / 60)}m
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-sm font-medium">{service.latency}ms</p>
                    <p className="text-xs text-muted-foreground">Latency</p>
                  </div>
                  {service.errors > 0 && (
                    <Badge variant="destructive" className="gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {service.errors} errors
                    </Badge>
                  )}
                  {getStatusBadge(service.status)}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Database & Cache */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              Database Status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Status</span>
              {getStatusBadge(metrics?.database.status || "unknown")}
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Connections</span>
              <span className="font-medium">
                {metrics?.database.connections || 0} / {metrics?.database.maxConnections || 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Avg Query Time</span>
              <span className="font-medium">{metrics?.database.queryTime?.toFixed(2) || 0}ms</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Redis Cache
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Status</span>
              {metrics?.redis.connected ? (
                <Badge variant="success">Connected</Badge>
              ) : (
                <Badge variant="destructive">Disconnected</Badge>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Memory Usage</span>
              <span className="font-medium">{metrics?.redis.memory || 0}MB</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Total Keys</span>
              <span className="font-medium">{metrics?.redis.keys || 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Hit Rate</span>
              <span className="font-medium">
                {((metrics?.redis.hitRate || 0) * 100).toFixed(1)}%
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}