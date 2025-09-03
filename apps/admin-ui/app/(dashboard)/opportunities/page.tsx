"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Loader2, Bot, TrendingUp, Grid3x3, RefreshCw, Eye } from "lucide-react"
import { fetchWithAuth } from "@/lib/api-client"
import { useSession } from "next-auth/react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

interface Opportunity {
  id: string
  symbol: string
  playbook: "neutral_grid" | "momentum"
  regime: string
  confidence: number
  estimatedReturn: number
  riskScore: number
  params: {
    range?: [number, number]
    grids?: number
    leverage?: number
    sl?: number
    tp?: number
    entry?: number
    target?: number
  }
  rationale: {
    regime?: string
    atr?: number
    funding?: number
    signal?: string
  }
  createdAt: string
  expiresAt: string
  status: "active" | "expired" | "converted"
}

export default function OpportunitiesPage() {
  const { data: session } = useSession()
  const [opportunities, setOpportunities] = useState<Opportunity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (session?.user?.id) {
      fetchOpportunities()
      const interval = setInterval(fetchOpportunities, 30000) // Refresh every 30 seconds
      return () => clearInterval(interval)
    }
  }, [session])

  const fetchOpportunities = async () => {
    if (!session?.user?.id || !session?.accessToken) {
      setLoading(false)
      return
    }
    
    try {
      // The API expects /opportunities/:userId
      const data = await fetchWithAuth(`/opportunities/${session.user.id}`, {
        token: session.accessToken as string
      })
      
      // Transform the raw data to match the expected interface
      const transformedOpportunities = (data || []).map((opp: any) => ({
        id: opp.id,
        symbol: opp.symbol,
        playbook: opp.playbook.toLowerCase(),
        regime: opp.rationale?.regime || 'unknown',
        confidence: extractConfidence(opp.rationale),
        estimatedReturn: opp.estimates?.expectedPnl ? 
          (opp.estimates.expectedPnl / (opp.estimates.marginNeeded || 1)) : 
          (opp.estimates?.expected_return_pct || 0) / 100,
        riskScore: opp.estimates?.maxDrawdown ? 
          Math.min(1, opp.estimates.maxDrawdown / 100) : 
          (opp.estimates?.max_loss_pct || 0) / 10,
        params: opp.params,
        rationale: opp.rationale,
        createdAt: opp.createdAt,
        expiresAt: opp.expiresAt,
        status: new Date(opp.expiresAt) > new Date() ? 'active' : 'expired'
      }))
      
      setOpportunities(transformedOpportunities)
      setError(null)
    } catch (err) {
      console.error("Failed to fetch opportunities:", err)
      setError("Failed to load opportunities")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }
  
  const extractConfidence = (rationale: any): number => {
    if (rationale?.signals && Array.isArray(rationale.signals)) {
      const confidenceSignal = rationale.signals.find((s: string) => 
        s.includes('Confidence:')
      )
      if (confidenceSignal) {
        const match = confidenceSignal.match(/(\d+)%/)
        if (match) {
          return parseFloat(match[1]) / 100
        }
      }
    }
    return 0.7 // Default confidence
  }

  const handleRefresh = () => {
    setRefreshing(true)
    fetchOpportunities()
  }

  const getPlaybookIcon = (playbook: string) => {
    return playbook === "neutral_grid" ? (
      <Grid3x3 className="h-4 w-4" />
    ) : (
      <TrendingUp className="h-4 w-4" />
    )
  }

  const getConfidenceBadge = (confidence: number) => {
    if (confidence >= 0.8) return <Badge variant="success">High</Badge>
    if (confidence >= 0.6) return <Badge variant="warning">Medium</Badge>
    return <Badge variant="secondary">Low</Badge>
  }

  const getRiskBadge = (risk: number) => {
    if (risk <= 0.3) return <Badge variant="success">Low Risk</Badge>
    if (risk <= 0.6) return <Badge variant="warning">Medium Risk</Badge>
    return <Badge variant="destructive">High Risk</Badge>
  }

  // Check if user is logged in
  if (!session) {
    return (
      <div className="p-8">
        <Card>
          <CardContent className="p-6 text-center">
            <p className="text-muted-foreground mb-4">Please log in to view trading opportunities</p>
            <Button onClick={() => window.location.href = '/api/auth/signin'}>
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-8">
        <div className="rounded-lg bg-destructive/10 p-4 text-destructive">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold gradient-text">Trading Opportunities</h1>
          <p className="text-muted-foreground mt-2">AI-generated trading opportunities and signals</p>
        </div>
        <div className="flex gap-2">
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
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Active Opportunities</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {opportunities.filter(o => o.status === "active").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Neutral Grid</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {opportunities.filter(o => o.playbook === "neutral_grid").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Momentum</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {opportunities.filter(o => o.playbook === "momentum").length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Avg. Confidence</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {opportunities.length > 0
                ? Math.round(
                    opportunities.reduce((acc, o) => acc + o.confidence, 0) /
                    opportunities.length * 100
                  )
                : 0}%
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Opportunities Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {opportunities.map((opp) => (
          <Card key={opp.id} className="hover:shadow-lg transition-shadow">
            <CardHeader>
              <div className="flex justify-between items-start">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    {getPlaybookIcon(opp.playbook)}
                    {opp.symbol}
                  </CardTitle>
                  <CardDescription className="capitalize">
                    {opp.playbook.replace("_", " ")} Strategy
                  </CardDescription>
                </div>
                <Badge variant={opp.status === "active" ? "default" : "secondary"}>
                  {opp.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Confidence</span>
                  {getConfidenceBadge(opp.confidence)}
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Risk Level</span>
                  {getRiskBadge(opp.riskScore)}
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Est. Return</span>
                  <span className="font-medium text-success">
                    +{(opp.estimatedReturn * 100).toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Market Regime</span>
                  <Badge variant="outline" className="capitalize">
                    {opp.regime}
                  </Badge>
                </div>
              </div>

              {opp.playbook === "neutral_grid" && opp.params.range && (
                <div className="pt-2 border-t space-y-1">
                  <div className="text-xs text-muted-foreground">
                    Range: ${opp.params.range[0].toFixed(4)} - ${opp.params.range[1].toFixed(4)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Grids: {opp.params.grids} | Leverage: {opp.params.leverage}x
                  </div>
                </div>
              )}

              {opp.playbook === "momentum" && (
                <div className="pt-2 border-t space-y-1">
                  <div className="text-xs text-muted-foreground">
                    Entry: ${opp.params.entry?.toFixed(4) || "N/A"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Target: ${opp.params.target?.toFixed(4) || "N/A"} | SL: ${opp.params.sl?.toFixed(4) || "N/A"}
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <Button size="sm" className="flex-1" variant="outline">
                  <Eye className="h-3 w-3 mr-1" />
                  View Details
                </Button>
                <Button size="sm" className="flex-1">
                  Convert to Trade
                </Button>
              </div>

              <div className="text-xs text-muted-foreground pt-2">
                Expires: {new Date(opp.expiresAt).toLocaleString()}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {opportunities.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Bot className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">No opportunities available at the moment</p>
            <p className="text-sm text-muted-foreground mt-2">
              The opportunity engine is scanning the markets...
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}