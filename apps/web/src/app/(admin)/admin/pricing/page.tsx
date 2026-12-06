'use client'

import { useState, useEffect } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs } from '@/components/ui/tabs'
import { Button } from '@nextsaas/ui'
import { 
  PlusIcon, 
  ChartBarIcon, 
  CogIcon, 
  BeakerIcon,
  CurrencyDollarIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon
} from '@heroicons/react/24/outline'

interface Plan {
  id: string
  name: string
  slug: string
  description?: string
  price_monthly?: number
  price_yearly?: number
  currency: string
  features: string[]
  limits: Record<string, number>
  is_active: boolean
  is_default: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

interface PricingExperiment {
  id: string
  name: string
  description?: string
  status: 'draft' | 'active' | 'paused' | 'completed'
  start_date?: string
  end_date?: string
  traffic_allocation: number
  variants: any[]
  stats?: {
    totalAssignments: number
    totalConversions: number
    conversionRate: number
    totalRevenue: number
  }
}

interface PricingConfiguration {
  key: string
  value: any
  description?: string
}

export default function AdminPricingPage() {
  const [activeTab, setActiveTab] = useState('plans')
  const [plans, setPlans] = useState<Plan[]>([])
  const [experiments, setExperiments] = useState<PricingExperiment[]>([])
  const [configurations, setConfigurations] = useState<PricingConfiguration[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedCurrency, setSelectedCurrency] = useState('USD')

  useEffect(() => {
    loadPricingData()
  }, [selectedCurrency])

  const loadPricingData = async () => {
    try {
      setLoading(true)
      const [pricingResponse, experimentsResponse] = await Promise.all([
        fetch(`/api/admin/pricing?currency=${selectedCurrency}&includeInactive=true`),
        fetch('/api/admin/pricing/experiments?includeStats=true')
      ])

      if (pricingResponse.ok) {
        const pricingData = await pricingResponse.json()
        setPlans(pricingData.plans || [])
        setConfigurations(pricingData.configurations || [])
      }

      if (experimentsResponse.ok) {
        const experimentsData = await experimentsResponse.json()
        setExperiments(experimentsData.experiments || [])
      }
    } catch (error) {
      console.error('Error loading pricing data:', error)
    } finally {
      setLoading(false)
    }
  }

  const handlePlanAction = async (action: string, planId?: string, planData?: any) => {
    try {
      let response
      switch (action) {
        case 'create':
          response = await fetch('/api/admin/pricing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'plan', data: planData })
          })
          break
        case 'update':
          response = await fetch('/api/admin/pricing', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'plan', id: planId, data: planData })
          })
          break
        case 'delete':
          response = await fetch(`/api/admin/pricing?type=plan&id=${planId}`, {
            method: 'DELETE'
          })
          break
      }

      if (response?.ok) {
        await loadPricingData()
      }
    } catch (error) {
      console.error('Error with plan action:', error)
    }
  }

  const handleExperimentAction = async (action: string, experimentId?: string, experimentData?: any) => {
    try {
      const response = await fetch('/api/admin/pricing/experiments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, experimentId, ...experimentData })
      })

      if (response.ok) {
        await loadPricingData()
      }
    } catch (error) {
      console.error('Error with experiment action:', error)
    }
  }

  if (loading) {
    return (
      <div className="container mx-auto py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-1/4"></div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-64 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="container mx-auto py-8 space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Pricing Management</h1>
          <p className="mt-2 text-gray-600">
            Manage pricing plans, run experiments, and track performance
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <select
            value={selectedCurrency}
            onChange={(e) => setSelectedCurrency(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
          >
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="CAD">CAD ($)</option>
          </select>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="p-6">
          <div className="flex items-center">
            <CurrencyDollarIcon className="h-8 w-8 text-green-600" />
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-600">Active Plans</p>
              <p className="text-2xl font-bold text-gray-900">
                {plans.filter(p => p.is_active).length}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center">
            <BeakerIcon className="h-8 w-8 text-blue-600" />
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-600">Active Experiments</p>
              <p className="text-2xl font-bold text-gray-900">
                {experiments.filter(e => e.status === 'active').length}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center">
            <ChartBarIcon className="h-8 w-8 text-purple-600" />
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-600">Total Conversions</p>
              <p className="text-2xl font-bold text-gray-900">
                {experiments.reduce((sum, e) => sum + (e.stats?.totalConversions || 0), 0)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center">
            <EyeIcon className="h-8 w-8 text-orange-600" />
            <div className="ml-4">
              <p className="text-sm font-medium text-gray-600">Avg Conversion Rate</p>
              <p className="text-2xl font-bold text-gray-900">
                {experiments.length > 0 
                  ? `${(experiments.reduce((sum, e) => sum + (e.stats?.conversionRate || 0), 0) / experiments.length * 100).toFixed(1)}%`
                  : '0%'
                }
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Main Content */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <Tabs.List className="grid w-full grid-cols-4">
          <Tabs.Trigger value="plans">Plans</Tabs.Trigger>
          <Tabs.Trigger value="experiments">Experiments</Tabs.Trigger>
          <Tabs.Trigger value="analytics">Analytics</Tabs.Trigger>
          <Tabs.Trigger value="settings">Settings</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="plans" className="mt-6">
          <PlansTab 
            plans={plans} 
            currency={selectedCurrency}
            onPlanAction={handlePlanAction}
          />
        </Tabs.Content>

        <Tabs.Content value="experiments" className="mt-6">
          <ExperimentsTab 
            experiments={experiments}
            onExperimentAction={handleExperimentAction}
          />
        </Tabs.Content>

        <Tabs.Content value="analytics" className="mt-6">
          <AnalyticsTab currency={selectedCurrency} />
        </Tabs.Content>

        <Tabs.Content value="settings" className="mt-6">
          <SettingsTab 
            configurations={configurations}
            onConfigurationUpdate={loadPricingData}
          />
        </Tabs.Content>
      </Tabs>
    </div>
  )
}

// Plans Tab Component
function PlansTab({ plans, currency, onPlanAction }: {
  plans: Plan[]
  currency: string
  onPlanAction: (action: string, planId?: string, planData?: any) => void
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-900">Pricing Plans</h2>
        <Button onClick={() => {/* TODO: Open create plan modal */}}>
          <PlusIcon className="h-4 w-4 mr-2" />
          Create Plan
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {plans.map((plan) => (
          <Card key={plan.id} className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{plan.name}</h3>
                <p className="text-sm text-gray-600">{plan.description}</p>
              </div>
              <div className="flex items-center space-x-2">
                {plan.is_default && (
                  <Badge variant="secondary">Default</Badge>
                )}
                <Badge variant={plan.is_active ? "success" : "outline"}>
                  {plan.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </div>
            </div>

            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Monthly</span>
                <span className="font-semibold">
                  {plan.price_monthly ? `${currency} ${(plan.price_monthly / 100).toFixed(2)}` : 'Free'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Yearly</span>
                <span className="font-semibold">
                  {plan.price_yearly ? `${currency} ${(plan.price_yearly / 100).toFixed(2)}` : 'Free'}
                </span>
              </div>
            </div>

            <div className="mb-4">
              <p className="text-sm font-medium text-gray-900 mb-2">Features:</p>
              <ul className="text-sm text-gray-600 space-y-1">
                {plan.features.slice(0, 3).map((feature, index) => (
                  <li key={index}>• {feature}</li>
                ))}
                {plan.features.length > 3 && (
                  <li className="text-gray-500">+{plan.features.length - 3} more</li>
                )}
              </ul>
            </div>

            <div className="flex items-center space-x-2">
              <Button variant="outline" size="sm">
                <PencilIcon className="h-4 w-4 mr-1" />
                Edit
              </Button>
              <Button variant="outline" size="sm">
                <EyeIcon className="h-4 w-4 mr-1" />
                Preview
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => onPlanAction('delete', plan.id)}
                className="text-red-600 hover:text-red-700"
              >
                <TrashIcon className="h-4 w-4 mr-1" />
                Delete
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

// Experiments Tab Component
function ExperimentsTab({ experiments, onExperimentAction }: {
  experiments: PricingExperiment[]
  onExperimentAction: (action: string, experimentId?: string, experimentData?: any) => void
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-900">Pricing Experiments</h2>
        <Button onClick={() => {/* TODO: Open create experiment modal */}}>
          <BeakerIcon className="h-4 w-4 mr-2" />
          Create Experiment
        </Button>
      </div>

      <div className="space-y-4">
        {experiments.map((experiment) => (
          <Card key={experiment.id} className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{experiment.name}</h3>
                <p className="text-sm text-gray-600">{experiment.description}</p>
              </div>
              <Badge 
                variant={
                  experiment.status === 'active' ? 'success' :
                  experiment.status === 'completed' ? 'secondary' :
                  experiment.status === 'paused' ? 'warning' : 'outline'
                }
              >
                {experiment.status}
              </Badge>
            </div>

            {experiment.stats && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                <div>
                  <p className="text-sm text-gray-600">Assignments</p>
                  <p className="text-lg font-semibold">{experiment.stats.totalAssignments}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Conversions</p>
                  <p className="text-lg font-semibold">{experiment.stats.totalConversions}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Conversion Rate</p>
                  <p className="text-lg font-semibold">
                    {(experiment.stats.conversionRate * 100).toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Revenue</p>
                  <p className="text-lg font-semibold">
                    ${experiment.stats.totalRevenue.toFixed(2)}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center space-x-2">
              {experiment.status === 'draft' && (
                <Button 
                  size="sm"
                  onClick={() => onExperimentAction('start', experiment.id)}
                >
                  Start Experiment
                </Button>
              )}
              {experiment.status === 'active' && (
                <>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => onExperimentAction('pause', experiment.id)}
                  >
                    Pause
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => onExperimentAction('complete', experiment.id)}
                  >
                    Complete
                  </Button>
                </>
              )}
              <Button variant="outline" size="sm">
                <PencilIcon className="h-4 w-4 mr-1" />
                Edit
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => onExperimentAction('clone', experiment.id)}
              >
                Clone
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

// Analytics Tab Component
function AnalyticsTab({ currency }: { currency: string }) {
  // TODO: Implement analytics dashboard
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-gray-900">Pricing Analytics</h2>
      <Card className="p-6">
        <p className="text-gray-600">Analytics dashboard coming soon...</p>
      </Card>
    </div>
  )
}

// Settings Tab Component
function SettingsTab({ configurations, onConfigurationUpdate }: {
  configurations: PricingConfiguration[]
  onConfigurationUpdate: () => void
}) {
  // TODO: Implement settings interface
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-gray-900">Pricing Settings</h2>
      <Card className="p-6">
        <p className="text-gray-600">Settings interface coming soon...</p>
      </Card>
    </div>
  )
}