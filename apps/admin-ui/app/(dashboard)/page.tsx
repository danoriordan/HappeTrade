"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { cn } from "@/lib/utils"
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts"
import {
  TrendingUp,
  TrendingDown,
  Users,
  CreditCard,
  Activity,
  DollarSign,
  AlertCircle,
  CheckCircle,
  Clock,
  Shield,
  AlertTriangle,
  Info,
  XCircle,
  RefreshCw,
} from "lucide-react"
import {
  useDashboardMetrics,
  useRevenueChart,
  useTradingVolume,
  useStrategyDistribution,
  useRecentTradeCards,
  useSystemAlerts,
} from "@/hooks/use-metrics"
import {
  MetricCardSkeleton,
  ChartSkeleton,
  TradeCardsListSkeleton,
  AlertsListSkeleton,
} from "@/components/skeletons/dashboard-skeletons"
import { ChartErrorBoundary } from "@/components/error-boundary"
import { formatDistanceToNow } from "date-fns"
import { useState, useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

// Helper function to format currency
const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value)
}

// Helper function to format percentage
const formatPercentage = (value: number) => {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

// Custom tooltip for charts
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-background/95 backdrop-blur-sm border rounded-lg p-3 shadow-lg">
        <p className="text-sm font-medium mb-1">{label}</p>
        {payload.map((entry: any, index: number) => (
          <p key={index} className="text-xs" style={{ color: entry.color }}>
            {entry.name}: {formatCurrency(entry.value)}
          </p>
        ))}
      </div>
    )
  }
  return null
}

export default function DashboardPage() {
  const [revenuePeriod, setRevenuePeriod] = useState<"7d" | "30d" | "90d" | "1y">("30d")
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const queryClient = useQueryClient()
  
  // Fetch data using React Query hooks
  const { data: metrics, isLoading: metricsLoading, error: metricsError, refetch: refetchMetrics } = useDashboardMetrics()
  const { data: revenueData, isLoading: revenueLoading, refetch: refetchRevenue } = useRevenueChart(revenuePeriod)
  const { data: volumeData, isLoading: volumeLoading } = useTradingVolume()
  const { data: strategyData, isLoading: strategyLoading } = useStrategyDistribution()
  const { data: alerts, isLoading: alertsLoading } = useSystemAlerts(5)
  const { data: recentTradeCards, isLoading: tradeCardsLoading } = useRecentTradeCards(5)
  
  // Update last refresh time when data changes
  useEffect(() => {
    if (metrics || revenueData || volumeData) {
      setLastRefresh(new Date())
    }
  }, [metrics, revenueData, volumeData])
  
  // Manual refresh function
  const handleRefresh = async () => {
    try {
      await queryClient.invalidateQueries()
      toast.success("Dashboard refreshed successfully")
      setLastRefresh(new Date())
    } catch (error) {
      toast.error("Failed to refresh dashboard")
    }
  }

  // Format strategy data for pie chart
  const strategyChartData = strategyData?.map(item => ({
    name: item?.strategy ? 
      item.strategy.replace('_', ' ').split(' ').map(word => 
        word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
      ).join(' ') : 'Unknown',
    value: item?.count || 0,
    percentage: item?.percentage || 0,
    color: item?.strategy === 'neutral_grid' ? '#3b82f6' : 
           item?.strategy === 'momentum' ? '#10b981' : '#f59e0b'
  })) || []

  // Format volume data for bar chart
  const volumeChartData = volumeData?.map(item => ({
    time: item?.hour || '00:00',
    volume: item?.volume || 0,
    count: item?.count || 0
  })) || []

  // Handle alert marking as read (placeholder for now)
  const handleAlertClick = async (alertId: string) => {
    try {
      // TODO: Implement proper API call when alert update endpoint is available
      await queryClient.invalidateQueries({ queryKey: ["alerts"] })
      console.log("Marking alert as read:", alertId)
    } catch (error) {
      toast.error("Failed to mark alert as read")
    }
  }

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'warning':
        return <AlertTriangle className="h-4 w-4" />
      case 'success':
        return <CheckCircle className="h-4 w-4" />
      case 'error':
        return <XCircle className="h-4 w-4" />
      default:
        return <Info className="h-4 w-4" />
    }
  }

  const getTradeCardStatusVariant = (state: string) => {
    if (!state) return 'default'
    
    switch (state.toLowerCase()) {
      case 'awaiting_approval':
        return 'warning'
      case 'approved':
      case 'executing':
        return 'success'
      case 'completed':
        return 'secondary'
      case 'rejected':
      case 'cancelled':
        return 'destructive'
      default:
        return 'default'
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            Real-time overview of HappeTrade platform performance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Last updated: {formatDistanceToNow(lastRefresh, { addSuffix: true })}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRefresh}
            className="gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Error Alert */}
      {metricsError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Failed to load dashboard metrics. Please try refreshing the page.
          </AlertDescription>
        </Alert>
      )}

      {/* Key Metrics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {metricsLoading ? (
          <>
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
          </>
        ) : metrics ? (
          <>
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Volume</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatCurrency(metrics.totalVolume || 0)}
                </div>
                <div className={cn(
                  "flex items-center space-x-1 text-xs",
                  metrics.volumeChange > 0 ? "text-success" : "text-destructive"
                )}>
                  {metrics.volumeChange > 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  <span>{formatPercentage(metrics.volumeChange || 0)} from last period</span>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Active Users</CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(metrics.activeUsers || 0).toLocaleString()}
                </div>
                <div className="flex items-center space-x-1 text-xs text-muted-foreground">
                  <Activity className="h-3 w-3" />
                  <span>{(metrics.totalUsers || 0).toLocaleString()} total users</span>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Active Trades</CardTitle>
                <CreditCard className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{metrics.activeTradeCards || 0}</div>
                <div className="flex items-center space-x-1 text-xs text-warning">
                  <Clock className="h-3 w-3" />
                  <span>{metrics.pendingApprovals || 0} pending approval</span>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
                <Shield className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(metrics.successRate || 0).toFixed(1)}%
                </div>
                <div className="flex items-center space-x-1 text-xs text-success">
                  <CheckCircle className="h-3 w-3" />
                  <span>Avg execution: {metrics.avgExecutionTime || 0}ms</span>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {/* Revenue Chart */}
        <Card className="col-span-2 glass-card">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Revenue & Profit</CardTitle>
                <CardDescription>Revenue and profit trends</CardDescription>
              </div>
              <div className="flex gap-2">
                {(["7d", "30d", "90d", "1y"] as const).map((period) => (
                  <button
                    key={period}
                    onClick={() => setRevenuePeriod(period)}
                    className={cn(
                      "px-2 py-1 text-xs rounded transition-colors",
                      revenuePeriod === period
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                    )}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {revenueLoading ? (
              <ChartSkeleton />
            ) : revenueData && revenueData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={revenueData}>
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.8}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
                  <XAxis 
                    dataKey="date" 
                    stroke="#9ca3af"
                    tickFormatter={(value) => {
                      const date = new Date(value)
                      return `${date.getMonth() + 1}/${date.getDate()}`
                    }}
                  />
                  <YAxis stroke="#9ca3af" />
                  <Tooltip content={<CustomTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#3b82f6"
                    fillOpacity={1}
                    fill="url(#colorRevenue)"
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    stroke="#10b981"
                    fillOpacity={1}
                    fill="url(#colorProfit)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                No data available
              </div>
            )}
          </CardContent>
        </Card>

        {/* Strategy Performance */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle>Strategy Distribution</CardTitle>
            <CardDescription>Active trades by strategy</CardDescription>
          </CardHeader>
          <CardContent>
            {strategyLoading ? (
              <ChartSkeleton height={200} />
            ) : strategyChartData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={strategyChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {strategyChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'rgba(17, 24, 39, 0.9)',
                        border: '1px solid #374151',
                        borderRadius: '8px'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="mt-4 space-y-2">
                  {strategyChartData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <div 
                          className="h-3 w-3 rounded-full" 
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-sm">{item.name}</span>
                      </div>
                      <span className="text-sm font-medium">
                        {item.value} ({item.percentage?.toFixed(1) || 0}%)
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                No active trades
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Trading Volume */}
      <Card className="glass-card">
        <CardHeader>
          <CardTitle>24h Trading Volume</CardTitle>
          <CardDescription>Hourly trading volume distribution</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartErrorBoundary>
            {volumeLoading ? (
              <ChartSkeleton height={200} />
            ) : volumeChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
              <BarChart data={volumeChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
              <XAxis dataKey="time" stroke="#9ca3af" />
              <YAxis stroke="#9ca3af" />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: 'rgba(17, 24, 39, 0.9)',
                  border: '1px solid #374151',
                  borderRadius: '8px'
                }}
              />
              <Bar dataKey="volume" fill="#3b82f6" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[200px] text-muted-foreground">
              No volume data available
            </div>
          )}
          </ChartErrorBoundary>
        </CardContent>
      </Card>

      {/* Recent Activity */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Recent Trades */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle>Recent Trade Cards</CardTitle>
            <CardDescription>Latest trading opportunities</CardDescription>
          </CardHeader>
          <CardContent>
            {tradeCardsLoading ? (
              <TradeCardsListSkeleton count={4} />
            ) : recentTradeCards && recentTradeCards.length > 0 ? (
              <div className="space-y-4">
                {recentTradeCards.map((trade) => (
                  <div key={trade.id} className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <span className="text-xs font-bold">
                          {trade.symbol?.slice(0, 3) || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-medium">{trade.symbol || 'Unknown'}</p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {trade.playbook?.replace('_', ' ') || 'N/A'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      {trade.approvedAmount && (
                        <span className="text-sm font-medium">
                          {formatCurrency(trade.approvedAmount)}
                        </span>
                      )}
                      <Badge variant={getTradeCardStatusVariant(trade.state || 'unknown')}>
                        {trade.state?.replace('_', ' ').toLowerCase() || 'unknown'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                No recent trade cards
              </div>
            )}
          </CardContent>
        </Card>

        {/* System Alerts */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle>System Alerts</CardTitle>
            <CardDescription>Recent system notifications</CardDescription>
          </CardHeader>
          <CardContent>
            {alertsLoading ? (
              <AlertsListSkeleton count={4} />
            ) : alerts && alerts.length > 0 ? (
              <div className="space-y-4">
                {alerts.map((alert) => (
                  <div 
                    key={alert.id} 
                    className={cn(
                      "flex items-start space-x-3 cursor-pointer transition-opacity",
                      alert.read && "opacity-60"
                    )}
                    onClick={() => !alert.read && handleAlertClick(alert.id)}
                  >
                    <div className={cn(
                      "mt-1",
                      alert.type === "warning" && "text-warning",
                      alert.type === "success" && "text-success",
                      alert.type === "error" && "text-destructive",
                      alert.type === "info" && "text-primary"
                    )}>
                      {getAlertIcon(alert.type)}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{alert.title}</p>
                      <p className="text-xs text-muted-foreground">{alert.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatDistanceToNow(new Date(alert.timestamp), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                No recent alerts
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}