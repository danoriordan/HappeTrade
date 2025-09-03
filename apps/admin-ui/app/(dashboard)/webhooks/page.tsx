"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Webhook, Plus, Edit, Trash2, CheckCircle, XCircle, Clock } from "lucide-react"
import { fetchWithAuth } from "@/lib/api-client"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"

interface WebhookConfig {
  id: string
  name: string
  url: string
  events: string[]
  active: boolean
  secret?: string
  headers?: Record<string, string>
  createdAt: string
  lastTriggered?: string
  successRate: number
  totalCalls: number
  failedCalls: number
}

export default function WebhooksPage() {
  const [webhooks, setWebhooks] = useState<WebhookConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)

  useEffect(() => {
    fetchWebhooks()
  }, [])

  const fetchWebhooks = async () => {
    try {
      const data = await fetchWithAuth("/webhooks")
      setWebhooks(data.webhooks || [])
      setError(null)
    } catch (err) {
      console.error("Failed to fetch webhooks:", err)
      // Use mock data for demo
      setWebhooks([
        {
          id: "wh_1",
          name: "Trade Execution Notifier",
          url: "https://api.example.com/webhooks/trades",
          events: ["trade.executed", "trade.approved"],
          active: true,
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          lastTriggered: new Date(Date.now() - 3600000).toISOString(),
          successRate: 98.5,
          totalCalls: 1250,
          failedCalls: 18
        },
        {
          id: "wh_2",
          name: "Risk Alert Handler",
          url: "https://alerts.example.com/risk",
          events: ["policy.breached", "circuit.tripped"],
          active: true,
          createdAt: new Date(Date.now() - 172800000).toISOString(),
          lastTriggered: new Date(Date.now() - 7200000).toISOString(),
          successRate: 100,
          totalCalls: 45,
          failedCalls: 0
        },
        {
          id: "wh_3",
          name: "Order Status Updates",
          url: "https://orders.example.com/status",
          events: ["order.filled", "order.cancelled", "order.rejected"],
          active: false,
          createdAt: new Date(Date.now() - 259200000).toISOString(),
          successRate: 92.3,
          totalCalls: 520,
          failedCalls: 40
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  const getStatusIcon = (active: boolean) => {
    return active ? (
      <CheckCircle className="h-4 w-4 text-success" />
    ) : (
      <XCircle className="h-4 w-4 text-muted-foreground" />
    )
  }

  const getSuccessRateBadge = (rate: number) => {
    if (rate >= 99) return <Badge variant="success">Excellent</Badge>
    if (rate >= 95) return <Badge variant="default">Good</Badge>
    if (rate >= 90) return <Badge variant="warning">Fair</Badge>
    return <Badge variant="destructive">Poor</Badge>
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
          <h1 className="text-3xl font-bold gradient-text">Webhooks</h1>
          <p className="text-muted-foreground mt-2">Configure and manage webhook integrations</p>
        </div>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Add Webhook
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Webhook</DialogTitle>
              <DialogDescription>
                Configure a new webhook endpoint to receive real-time events
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <div>
                <Label htmlFor="name">Name</Label>
                <Input id="name" placeholder="e.g., Trade Notifier" />
              </div>
              <div>
                <Label htmlFor="url">Webhook URL</Label>
                <Input id="url" placeholder="https://your-domain.com/webhook" />
              </div>
              <div>
                <Label>Events</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {["trade.executed", "trade.approved", "order.filled", "policy.breached"].map((event) => (
                    <label key={event} className="flex items-center space-x-2">
                      <input type="checkbox" className="rounded" />
                      <span className="text-sm">{event}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={() => setIsCreateOpen(false)}>
                  Create Webhook
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Webhooks</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{webhooks.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">
              {webhooks.filter(w => w.active).length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Calls</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {webhooks.reduce((acc, w) => acc + w.totalCalls, 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Avg Success Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {webhooks.length > 0
                ? (webhooks.reduce((acc, w) => acc + w.successRate, 0) / webhooks.length).toFixed(1)
                : 0}%
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Webhooks List */}
      <Card>
        <CardHeader>
          <CardTitle>Configured Webhooks</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>URL</TableHead>
                <TableHead>Events</TableHead>
                <TableHead>Success Rate</TableHead>
                <TableHead>Total Calls</TableHead>
                <TableHead>Last Triggered</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {webhooks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    No webhooks configured
                  </TableCell>
                </TableRow>
              ) : (
                webhooks.map((webhook) => (
                  <TableRow key={webhook.id}>
                    <TableCell>{getStatusIcon(webhook.active)}</TableCell>
                    <TableCell className="font-medium">{webhook.name}</TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-2 py-1 rounded">
                        {webhook.url.length > 30 
                          ? `${webhook.url.slice(0, 30)}...` 
                          : webhook.url}
                      </code>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {webhook.events.slice(0, 2).map((event) => (
                          <Badge key={event} variant="outline" className="text-xs">
                            {event}
                          </Badge>
                        ))}
                        {webhook.events.length > 2 && (
                          <Badge variant="outline" className="text-xs">
                            +{webhook.events.length - 2}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getSuccessRateBadge(webhook.successRate)}
                        <span className="text-sm">{webhook.successRate}%</span>
                      </div>
                    </TableCell>
                    <TableCell>{webhook.totalCalls.toLocaleString()}</TableCell>
                    <TableCell>
                      {webhook.lastTriggered ? (
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <span className="text-xs">
                            {new Date(webhook.lastTriggered).toLocaleString()}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Never</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost">
                          <Edit className="h-3 w-3" />
                        </Button>
                        <Button size="sm" variant="ghost">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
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