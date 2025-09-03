"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import {
  TrendingUp,
  TrendingDown,
  Grid3X3,
  Zap,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  DollarSign,
  Percent,
  Shield,
  Target,
  ArrowRight,
  Eye,
  Play,
  Pause,
  RefreshCw,
} from "lucide-react"
import { formatCurrency, formatPercentage } from "@/lib/utils"

interface TradeCard {
  id: string
  symbol: string
  playbook: "neutral_grid" | "momentum"
  state: "awaiting_approval" | "approved" | "executing" | "completed" | "rejected"
  params: {
    range?: [number, number]
    grids?: number
    spacing?: string
    leverage: number
    sl: number
    tp: number
    entry?: number
    direction?: "long" | "short"
  }
  rationale: {
    regime: string
    atr: number
    funding: number
    confidence: number
  }
  estimates: {
    per_grid_net_pct?: number
    margin_needed: number
    potential_profit: number
    max_loss: number
  }
  createdAt: string
  updatedAt: string
  userId: string
  userName: string
}

// Sample data
const tradeCards: TradeCard[] = [
  {
    id: "tc_1",
    symbol: "BTCUSDT",
    playbook: "momentum",
    state: "awaiting_approval",
    params: {
      entry: 68500,
      direction: "long",
      leverage: 3,
      sl: 67000,
      tp: 71000,
    },
    rationale: {
      regime: "bullish",
      atr: 1200,
      funding: -0.01,
      confidence: 0.78,
    },
    estimates: {
      margin_needed: 2000,
      potential_profit: 750,
      max_loss: 450,
    },
    createdAt: "2024-09-01T10:00:00Z",
    updatedAt: "2024-09-01T10:00:00Z",
    userId: "user_1",
    userName: "John Doe",
  },
  {
    id: "tc_2",
    symbol: "ETHUSDT",
    playbook: "neutral_grid",
    state: "executing",
    params: {
      range: [2400, 2600],
      grids: 20,
      spacing: "geometric",
      leverage: 2,
      sl: 2350,
      tp: 2650,
    },
    rationale: {
      regime: "sideways",
      atr: 45,
      funding: 0.005,
      confidence: 0.82,
    },
    estimates: {
      per_grid_net_pct: 0.35,
      margin_needed: 1500,
      potential_profit: 420,
      max_loss: 300,
    },
    createdAt: "2024-09-01T09:30:00Z",
    updatedAt: "2024-09-01T09:45:00Z",
    userId: "user_2",
    userName: "Jane Smith",
  },
  {
    id: "tc_3",
    symbol: "SOLUSDT",
    playbook: "neutral_grid",
    state: "completed",
    params: {
      range: [140, 150],
      grids: 25,
      spacing: "arithmetic",
      leverage: 2.5,
      sl: 135,
      tp: 155,
    },
    rationale: {
      regime: "sideways",
      atr: 2.5,
      funding: 0.002,
      confidence: 0.75,
    },
    estimates: {
      per_grid_net_pct: 0.28,
      margin_needed: 800,
      potential_profit: 280,
      max_loss: 200,
    },
    createdAt: "2024-08-31T14:00:00Z",
    updatedAt: "2024-09-01T08:00:00Z",
    userId: "user_1",
    userName: "John Doe",
  },
]

export default function TradeCardsPage() {
  const [selectedTab, setSelectedTab] = useState("all")

  const getStateColor = (state: string) => {
    switch (state) {
      case "awaiting_approval":
        return "warning"
      case "approved":
        return "success"
      case "executing":
        return "default"
      case "completed":
        return "secondary"
      case "rejected":
        return "destructive"
      default:
        return "outline"
    }
  }

  const getPlaybookIcon = (playbook: string) => {
    return playbook === "neutral_grid" ? <Grid3X3 className="h-4 w-4" /> : <Zap className="h-4 w-4" />
  }

  const filteredCards = selectedTab === "all" 
    ? tradeCards 
    : tradeCards.filter(card => card.state === selectedTab)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Trade Cards</h1>
          <p className="text-muted-foreground">
            Manage and approve trading opportunities
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
          <Button>
            Generate Opportunities
          </Button>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid gap-4 md:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">12</div>
            <p className="text-xs text-muted-foreground">
              Awaiting approval
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Executing</CardTitle>
            <Play className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">8</div>
            <p className="text-xs text-muted-foreground">
              Currently active
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completed</CardTitle>
            <CheckCircle className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">145</div>
            <p className="text-xs text-muted-foreground">
              This month
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Win Rate</CardTitle>
            <Target className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">68%</div>
            <p className="text-xs text-muted-foreground">
              Last 30 days
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total P&L</CardTitle>
            <DollarSign className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">+$12,450</div>
            <p className="text-xs text-muted-foreground">
              This month
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Trade Cards Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <TabsList>
          <TabsTrigger value="all">All Cards</TabsTrigger>
          <TabsTrigger value="awaiting_approval">Pending</TabsTrigger>
          <TabsTrigger value="executing">Executing</TabsTrigger>
          <TabsTrigger value="completed">Completed</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
        </TabsList>

        <TabsContent value={selectedTab} className="mt-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredCards.map((card) => (
              <Card key={card.id} className="glass-card hover:shadow-xl transition-shadow">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        {getPlaybookIcon(card.playbook)}
                      </div>
                      <div>
                        <CardTitle className="text-lg">{card.symbol}</CardTitle>
                        <CardDescription className="capitalize">
                          {card.playbook.replace("_", " ")}
                        </CardDescription>
                      </div>
                    </div>
                    <Badge variant={getStateColor(card.state)}>
                      {card.state.replace("_", " ")}
                    </Badge>
                  </div>
                </CardHeader>
                
                <CardContent className="space-y-4">
                  {/* Parameters */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Leverage</span>
                      <span className="font-medium">{card.params.leverage}x</span>
                    </div>
                    {card.playbook === "neutral_grid" && card.params.range && (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Range</span>
                          <span className="font-medium">
                            ${card.params.range[0]} - ${card.params.range[1]}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Grids</span>
                          <span className="font-medium">{card.params.grids}</span>
                        </div>
                      </>
                    )}
                    {card.playbook === "momentum" && (
                      <>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Direction</span>
                          <Badge variant={card.params.direction === "long" ? "success" : "destructive"}>
                            {card.params.direction}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Entry</span>
                          <span className="font-medium">${card.params.entry}</span>
                        </div>
                      </>
                    )}
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Stop Loss</span>
                      <span className="font-medium text-destructive">${card.params.sl}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Take Profit</span>
                      <span className="font-medium text-success">${card.params.tp}</span>
                    </div>
                  </div>

                  {/* Rationale */}
                  <div className="border-t pt-3 space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Regime</span>
                      <Badge variant="outline" className="capitalize">
                        {card.rationale.regime}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Confidence</span>
                      <div className="flex items-center space-x-2">
                        <Progress value={card.rationale.confidence * 100} className="w-20 h-2" />
                        <span className="font-medium">
                          {formatPercentage(card.rationale.confidence, 0)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Estimates */}
                  <div className="border-t pt-3 space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Margin</span>
                      <span className="font-medium">
                        {formatCurrency(card.estimates.margin_needed)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Potential</span>
                      <span className="font-medium text-success">
                        +{formatCurrency(card.estimates.potential_profit)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Max Risk</span>
                      <span className="font-medium text-destructive">
                        -{formatCurrency(card.estimates.max_loss)}
                      </span>
                    </div>
                  </div>

                  {/* User Info */}
                  <div className="border-t pt-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Requested by {card.userName}</span>
                      <span>2 hours ago</span>
                    </div>
                  </div>
                </CardContent>

                <CardFooter className="flex justify-between">
                  {card.state === "awaiting_approval" && (
                    <>
                      <Button variant="outline" size="sm">
                        <XCircle className="mr-2 h-4 w-4" />
                        Reject
                      </Button>
                      <Button size="sm">
                        <CheckCircle className="mr-2 h-4 w-4" />
                        Approve
                      </Button>
                    </>
                  )}
                  {card.state === "executing" && (
                    <>
                      <Button variant="outline" size="sm">
                        <Pause className="mr-2 h-4 w-4" />
                        Pause
                      </Button>
                      <Button variant="outline" size="sm">
                        <Eye className="mr-2 h-4 w-4" />
                        Monitor
                      </Button>
                    </>
                  )}
                  {(card.state === "completed" || card.state === "rejected") && (
                    <Button variant="outline" size="sm" className="w-full">
                      <Eye className="mr-2 h-4 w-4" />
                      View Details
                    </Button>
                  )}
                </CardFooter>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}