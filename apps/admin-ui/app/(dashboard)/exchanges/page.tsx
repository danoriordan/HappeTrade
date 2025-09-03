"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Loader2, Database, CheckCircle, XCircle, AlertCircle, RefreshCw, TrendingUp, TrendingDown } from "lucide-react"
import { fetchWithAuth } from "@/lib/api-client"

interface ExchangeStatus {
  id: string
  name: string
  status: "operational" | "degraded" | "down"
  latency: number
  uptime: number
  lastCheck: string
  features: {
    spot: boolean
    futures: boolean
    margin: boolean
    staking: boolean
  }
  limits: {
    requestsPerMinute: number
    ordersPerDay: number
    withdrawalDaily: number
  }
  markets: number
  volume24h: number
  maintenance?: {
    scheduled: boolean
    startTime?: string
    endTime?: string
    description?: string
  }
}

export default function ExchangesPage() {
  const [exchanges, setExchanges] = useState<ExchangeStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    fetchExchangeStatus()
    const interval = setInterval(fetchExchangeStatus, 30000) // Refresh every 30 seconds
    return () => clearInterval(interval)
  }, [])

  const fetchExchangeStatus = async () => {
    try {
      const data = await fetchWithAuth("/exchanges")
      setExchanges(data.exchanges || [])
      setError(null)
    } catch (err) {
      console.error("Failed to fetch exchange status:", err)
      // Use mock data for demo
      setExchanges([
        {
          id: "blofin",
          name: "Blofin",
          status: "operational",
          latency: 45,
          uptime: 99.98,
          lastCheck: new Date().toISOString(),
          features: {
            spot: true,
            futures: true,
            margin: true,
            staking: false
          },
          limits: {
            requestsPerMinute: 1200,
            ordersPerDay: 10000,
            withdrawalDaily: 100000
          },
          markets: 245,
          volume24h: 1234567890
        },
        {
          id: "binance",
          name: "Binance",
          status: "operational",
          latency: 23,
          uptime: 99.99,
          lastCheck: new Date().toISOString(),
          features: {
            spot: true,
            futures: true,
            margin: true,
            staking: true
          },
          limits: {
            requestsPerMinute: 6000,
            ordersPerDay: 200000,
            withdrawalDaily: 1000000
          },
          markets: 1200,
          volume24h: 45678901234
        },
        {
          id: "okx",
          name: "OKX",
          status: "degraded",
          latency: 125,
          uptime: 98.5,
          lastCheck: new Date().toISOString(),
          features: {
            spot: true,
            futures: true,
            margin: true,
            staking: true
          },
          limits: {
            requestsPerMinute: 3000,
            ordersPerDay: 50000,
            withdrawalDaily: 500000
          },
          markets: 650,
          volume24h: 12345678901,
          maintenance: {
            scheduled: true,
            startTime: new Date(Date.now() + 86400000).toISOString(),
            endTime: new Date(Date.now() + 90000000).toISOString(),
            description: "System upgrade for improved performance"
          }
        }
      ])
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const handleRefresh = () => {
    setRefreshing(true)
    fetchExchangeStatus()
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "operational":
        return <CheckCircle className="h-5 w-5 text-success" />
      case "degraded":
        return <AlertCircle className="h-5 w-5 text-warning" />
      case "down":
        return <XCircle className="h-5 w-5 text-destructive" />
      default:
        return null
    }
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "success" | "warning" | "destructive"> = {
      operational: "success",
      degraded: "warning",
      down: "destructive",
    }
    return <Badge variant={variants[status]}>{status}</Badge>
  }

  const formatVolume = (volume: number) => {
    if (volume >= 1e9) return `$${(volume / 1e9).toFixed(2)}B`
    if (volume >= 1e6) return `$${(volume / 1e6).toFixed(2)}M`
    return `$${volume.toLocaleString()}`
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
          <h1 className="text-3xl font-bold gradient-text">Exchange Status</h1>
          <p className="text-muted-foreground mt-2">Monitor exchange connectivity and performance</p>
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

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Connected Exchanges</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{exchanges.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Operational</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">
              {exchanges.filter(e => e.status === "operational").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Markets</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {exchanges.reduce((acc, e) => acc + e.markets, 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">24h Volume</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatVolume(exchanges.reduce((acc, e) => acc + e.volume24h, 0))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Exchange Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {exchanges.map((exchange) => (
          <Card key={exchange.id} className="hover:shadow-lg transition-shadow">
            <CardHeader>
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  {getStatusIcon(exchange.status)}
                  <CardTitle>{exchange.name}</CardTitle>
                </div>
                {getStatusBadge(exchange.status)}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Performance Metrics */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Latency</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{exchange.latency}ms</span>
                    {exchange.latency > 100 ? (
                      <TrendingUp className="h-3 w-3 text-destructive" />
                    ) : (
                      <TrendingDown className="h-3 w-3 text-success" />
                    )}
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Uptime</span>
                  <span className="font-medium">{exchange.uptime}%</span>
                </div>
                <Progress value={exchange.uptime} className="h-2" />
              </div>

              {/* Features */}
              <div className="pt-2 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-2">Features</p>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(exchange.features).map(([feature, enabled]) => (
                    <Badge
                      key={feature}
                      variant={enabled ? "default" : "secondary"}
                      className="text-xs capitalize"
                    >
                      {feature}
                    </Badge>
                  ))}
                </div>
              </div>

              {/* Limits */}
              <div className="pt-2 border-t space-y-1">
                <p className="text-xs font-medium text-muted-foreground mb-2">Limits</p>
                <div className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Requests/min</span>
                    <span>{exchange.limits.requestsPerMinute.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Orders/day</span>
                    <span>{exchange.limits.ordersPerDay.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Market Info */}
              <div className="pt-2 border-t flex justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Markets</p>
                  <p className="font-medium">{exchange.markets}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">24h Volume</p>
                  <p className="font-medium">{formatVolume(exchange.volume24h)}</p>
                </div>
              </div>

              {/* Maintenance Notice */}
              {exchange.maintenance?.scheduled && (
                <div className="pt-2 border-t">
                  <div className="flex items-center gap-2 text-warning">
                    <AlertCircle className="h-4 w-4" />
                    <span className="text-xs font-medium">Scheduled Maintenance</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {exchange.maintenance.description}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(exchange.maintenance.startTime!).toLocaleString()}
                  </p>
                </div>
              )}

              <div className="text-xs text-muted-foreground pt-2 border-t">
                Last checked: {new Date(exchange.lastCheck).toLocaleTimeString()}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}