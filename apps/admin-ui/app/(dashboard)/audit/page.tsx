"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Terminal, Search, Filter, Download, User, Shield, Activity } from "lucide-react"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface AuditLog {
  id: string
  timestamp: string
  userId: string
  userName?: string
  action: string
  resource: string
  resourceId?: string
  details: Record<string, any>
  ip: string
  userAgent: string
  status: "success" | "failure" | "warning"
  duration?: number
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [actionFilter, setActionFilter] = useState("all")

  useEffect(() => {
    fetchAuditLogs()
  }, [actionFilter])

  const fetchAuditLogs = async () => {
    try {
      const params = actionFilter !== "all" ? `?action=${actionFilter}` : ""
      const data = await fetchWithAuth(`/audit${params}`)
      setLogs(data.logs || [])
      setError(null)
    } catch (err) {
      console.error("Failed to fetch audit logs:", err)
      // Use mock data for demo
      setLogs([
        {
          id: "audit_1",
          timestamp: new Date().toISOString(),
          userId: "user_123",
          userName: "admin@happetrade.com",
          action: "policy.update",
          resource: "Policy",
          resourceId: "policy_456",
          details: { field: "risk_level", oldValue: "low", newValue: "medium" },
          ip: "192.168.1.1",
          userAgent: "Mozilla/5.0",
          status: "success",
          duration: 125
        },
        {
          id: "audit_2",
          timestamp: new Date(Date.now() - 3600000).toISOString(),
          userId: "user_124",
          userName: "trader@happetrade.com",
          action: "trade.approve",
          resource: "TradeCard",
          resourceId: "tc_789",
          details: { symbol: "BTCUSDT", amount: 1000 },
          ip: "192.168.1.2",
          userAgent: "Mozilla/5.0",
          status: "success",
          duration: 250
        },
        {
          id: "audit_3",
          timestamp: new Date(Date.now() - 7200000).toISOString(),
          userId: "user_125",
          userName: "operator@happetrade.com",
          action: "order.cancel",
          resource: "Order",
          resourceId: "order_321",
          details: { reason: "User requested panic close" },
          ip: "192.168.1.3",
          userAgent: "Telegram Bot",
          status: "warning",
          duration: 180
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  const getActionIcon = (action: string) => {
    if (action.includes("policy")) return <Shield className="h-4 w-4" />
    if (action.includes("trade")) return <Activity className="h-4 w-4" />
    return <Terminal className="h-4 w-4" />
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "success" | "warning" | "destructive"> = {
      success: "success",
      failure: "destructive",
      warning: "warning",
    }
    return <Badge variant={variants[status] || "default"}>{status}</Badge>
  }

  const filteredLogs = logs.filter(log =>
    searchTerm === "" ||
    log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.resource.toLowerCase().includes(searchTerm.toLowerCase())
  )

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
          <h1 className="text-3xl font-bold gradient-text">Audit Logs</h1>
          <p className="text-muted-foreground mt-2">Complete audit trail of all system activities</p>
        </div>
        <Button variant="outline" size="icon">
          <Download className="h-4 w-4" />
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by action, user, or resource..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by action" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Actions</SelectItem>
                <SelectItem value="policy">Policy Changes</SelectItem>
                <SelectItem value="trade">Trade Actions</SelectItem>
                <SelectItem value="order">Order Operations</SelectItem>
                <SelectItem value="auth">Authentication</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Logs Table */}
      <Card>
        <CardHeader>
          <CardTitle>Activity Log</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    No audit logs found
                  </TableCell>
                </TableRow>
              ) : (
                filteredLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs">
                      {new Date(log.timestamp).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <User className="h-3 w-3" />
                        <span className="text-sm">{log.userName || log.userId}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getActionIcon(log.action)}
                        <span className="font-mono text-xs">{log.action}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{log.resource}</Badge>
                      {log.resourceId && (
                        <span className="text-xs text-muted-foreground ml-1">
                          #{log.resourceId.slice(0, 8)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-1 py-0.5 rounded">
                        {JSON.stringify(log.details).slice(0, 50)}...
                      </code>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{log.ip}</TableCell>
                    <TableCell className="text-xs">
                      {log.duration ? `${log.duration}ms` : "-"}
                    </TableCell>
                    <TableCell>{getStatusBadge(log.status)}</TableCell>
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