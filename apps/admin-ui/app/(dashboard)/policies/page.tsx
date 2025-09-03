"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "@/lib/authenticated-api-client"
import { toast } from "sonner"
import { Shield, AlertTriangle, TrendingUp, Settings, Save, RefreshCw } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertDescription } from "@/components/ui/alert"

interface Policy {
  id: string
  userId: string
  riskLevel: "LOW" | "MEDIUM" | "HIGH"
  dailyLossLimitPct: number
  perTradeCapPct: number
  maxLeverage: number
  allowedPlaybooks: string[]
  makerBias: boolean
  fundingCeilingBp: number
  slippageBps: number
  requireDoubleConfirmAbovePct: number
  createdAt: string
  updatedAt: string
  user?: {
    email: string
    telegramUsername?: string
  }
}

export default function PoliciesPage() {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [formData, setFormData] = useState<Partial<Policy>>({})

  // Fetch all policies
  const { data: policiesData, isLoading: policiesLoading } = useQuery({
    queryKey: ["policies"],
    queryFn: async () => {
      const response = await apiClient.get<{ success: boolean; data: Policy[] }>("/policies")
      return response.data
    },
    enabled: apiClient.isAuthenticated,
  })

  // Fetch users for the dropdown
  const { data: usersData } = useQuery({
    queryKey: ["users-for-policies"],
    queryFn: async () => {
      const response = await apiClient.get<{ 
        success: boolean; 
        data: Array<{ id: string; email: string; telegramUsername?: string }> 
      }>("/users?limit=100")
      return response.data
    },
    enabled: apiClient.isAuthenticated,
  })

  // Update policy mutation
  const updatePolicyMutation = useMutation({
    mutationFn: async ({ policyId, data }: { policyId: string; data: Partial<Policy> }) => {
      const response = await apiClient.patch(`/policies/${policyId}`, data)
      return response
    },
    onSuccess: () => {
      toast.success("Policy updated successfully")
      queryClient.invalidateQueries({ queryKey: ["policies"] })
      setEditMode(false)
      setFormData({})
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update policy")
    },
  })

  const selectedPolicy = policiesData?.find(p => p.userId === selectedUserId)

  const handleSave = () => {
    if (selectedPolicy && formData) {
      updatePolicyMutation.mutate({
        policyId: selectedPolicy.id,
        data: formData,
      })
    }
  }

  const getRiskLevelColor = (level: string) => {
    switch (level) {
      case "LOW":
        return "success"
      case "MEDIUM":
        return "warning"
      case "HIGH":
        return "destructive"
      default:
        return "secondary"
    }
  }

  const formatPercentage = (value: number) => {
    return `${(value * 100).toFixed(1)}%`
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Risk Policies</h1>
          <p className="text-muted-foreground mt-1">
            Manage trading risk policies and guardrails for users
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => queryClient.invalidateQueries({ queryKey: ["policies"] })}
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* User Selection */}
      <Card>
        <CardHeader>
          <CardTitle>Select User</CardTitle>
          <CardDescription>Choose a user to view or edit their risk policy</CardDescription>
        </CardHeader>
        <CardContent>
          <Select value={selectedUserId || ""} onValueChange={setSelectedUserId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a user..." />
            </SelectTrigger>
            <SelectContent>
              {usersData?.map(user => (
                <SelectItem key={user.id} value={user.id}>
                  {user.email} {user.telegramUsername && `(@${user.telegramUsername})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Policy Details */}
      {selectedPolicy && (
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle>Policy Configuration</CardTitle>
                <CardDescription>
                  Risk parameters for {selectedPolicy.user?.email}
                </CardDescription>
              </div>
              <div className="flex gap-2">
                {editMode ? (
                  <>
                    <Button variant="outline" onClick={() => {
                      setEditMode(false)
                      setFormData({})
                    }}>
                      Cancel
                    </Button>
                    <Button onClick={handleSave}>
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => {
                    setEditMode(true)
                    setFormData(selectedPolicy)
                  }}>
                    <Settings className="h-4 w-4 mr-2" />
                    Edit Policy
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="risk" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="risk">Risk Limits</TabsTrigger>
                <TabsTrigger value="trading">Trading Settings</TabsTrigger>
                <TabsTrigger value="advanced">Advanced</TabsTrigger>
              </TabsList>

              <TabsContent value="risk" className="space-y-4">
                <div className="grid gap-4">
                  <div className="space-y-2">
                    <Label>Risk Level</Label>
                    {editMode ? (
                      <Select
                        value={formData.riskLevel || selectedPolicy.riskLevel}
                        onValueChange={(value) => setFormData({ ...formData, riskLevel: value as Policy["riskLevel"] })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="LOW">Low Risk</SelectItem>
                          <SelectItem value="MEDIUM">Medium Risk</SelectItem>
                          <SelectItem value="HIGH">High Risk</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <div>
                        <Badge variant={getRiskLevelColor(selectedPolicy.riskLevel)}>
                          {selectedPolicy.riskLevel}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Daily Loss Limit</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        step="0.001"
                        value={formData.dailyLossLimitPct ?? selectedPolicy.dailyLossLimitPct}
                        onChange={(e) => setFormData({ ...formData, dailyLossLimitPct: parseFloat(e.target.value) })}
                      />
                    ) : (
                      <p className="text-2xl font-semibold">{formatPercentage(selectedPolicy.dailyLossLimitPct)}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Per Trade Capital Limit</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        step="0.001"
                        value={formData.perTradeCapPct ?? selectedPolicy.perTradeCapPct}
                        onChange={(e) => setFormData({ ...formData, perTradeCapPct: parseFloat(e.target.value) })}
                      />
                    ) : (
                      <p className="text-2xl font-semibold">{formatPercentage(selectedPolicy.perTradeCapPct)}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Maximum Leverage</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        step="0.5"
                        value={formData.maxLeverage ?? selectedPolicy.maxLeverage}
                        onChange={(e) => setFormData({ ...formData, maxLeverage: parseFloat(e.target.value) })}
                      />
                    ) : (
                      <p className="text-2xl font-semibold">{selectedPolicy.maxLeverage}x</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="trading" className="space-y-4">
                <div className="grid gap-4">
                  <div className="space-y-2">
                    <Label>Allowed Playbooks</Label>
                    <div className="flex gap-2">
                      {selectedPolicy.allowedPlaybooks.map(playbook => (
                        <Badge key={playbook} variant="secondary">
                          {playbook.replace('_', ' ')}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <Label>Maker Bias</Label>
                    {editMode ? (
                      <Switch
                        checked={formData.makerBias ?? selectedPolicy.makerBias}
                        onCheckedChange={(checked) => setFormData({ ...formData, makerBias: checked })}
                      />
                    ) : (
                      <Badge variant={selectedPolicy.makerBias ? "success" : "secondary"}>
                        {selectedPolicy.makerBias ? "Enabled" : "Disabled"}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Funding Ceiling (bps)</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        value={formData.fundingCeilingBp ?? selectedPolicy.fundingCeilingBp}
                        onChange={(e) => setFormData({ ...formData, fundingCeilingBp: parseInt(e.target.value) })}
                      />
                    ) : (
                      <p className="text-lg">{selectedPolicy.fundingCeilingBp} bps</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Slippage Tolerance (bps)</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        value={formData.slippageBps ?? selectedPolicy.slippageBps}
                        onChange={(e) => setFormData({ ...formData, slippageBps: parseInt(e.target.value) })}
                      />
                    ) : (
                      <p className="text-lg">{selectedPolicy.slippageBps} bps</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="advanced" className="space-y-4">
                <div className="grid gap-4">
                  <div className="space-y-2">
                    <Label>Double Confirmation Threshold</Label>
                    {editMode ? (
                      <Input
                        type="number"
                        step="0.001"
                        value={formData.requireDoubleConfirmAbovePct ?? selectedPolicy.requireDoubleConfirmAbovePct}
                        onChange={(e) => setFormData({ ...formData, requireDoubleConfirmAbovePct: parseFloat(e.target.value) })}
                      />
                    ) : (
                      <p className="text-lg">{formatPercentage(selectedPolicy.requireDoubleConfirmAbovePct)}</p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      Trades above this percentage of portfolio require double confirmation
                    </p>
                  </div>

                  <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      Policy changes take effect immediately and apply to all future trades.
                      Existing open positions are not affected.
                    </AlertDescription>
                  </Alert>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Loading State */}
      {policiesLoading && (
        <Card>
          <CardContent className="p-6">
            <div className="space-y-3">
              <Skeleton className="h-4 w-[250px]" />
              <Skeleton className="h-4 w-[200px]" />
              <Skeleton className="h-10 w-full" />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {!policiesLoading && !selectedUserId && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Shield className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No User Selected</h3>
            <p className="text-muted-foreground text-center max-w-md">
              Select a user from the dropdown above to view and manage their risk policy settings.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}