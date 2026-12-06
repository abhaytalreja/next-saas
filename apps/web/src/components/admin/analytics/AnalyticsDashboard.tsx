'use client'

import { useState, useMemo } from 'react'
import { useAnalytics, useRealtimeMetrics, useConversionFunnel, useCohortAnalysis } from '@nextsaas/billing'

interface AnalyticsDashboardProps {
  organizationId: string
}

interface DateRange {
  startDate: Date
  endDate: Date
  label: string
}

export default function AnalyticsDashboard({ organizationId }: AnalyticsDashboardProps) {
  const [selectedDateRange, setSelectedDateRange] = useState<DateRange>(() => {
    const endDate = new Date()
    const startDate = new Date()
    startDate.setDate(endDate.getDate() - 30)
    return { startDate, endDate, label: 'Last 30 days' }
  })

  const [activeTab, setActiveTab] = useState<'overview' | 'funnel' | 'cohorts' | 'realtime'>('overview')

  const dateRanges: DateRange[] = useMemo(() => [
    {
      startDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      endDate: new Date(),
      label: 'Last 7 days'
    },
    {
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      endDate: new Date(),
      label: 'Last 30 days'
    },
    {
      startDate: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
      endDate: new Date(),
      label: 'Last 90 days'
    },
    {
      startDate: new Date(new Date().getFullYear(), 0, 1),
      endDate: new Date(),
      label: 'This year'
    }
  ], [])

  // Main analytics data
  const { 
    data: analyticsData, 
    isLoading: analyticsLoading, 
    error: analyticsError,
    refresh: refreshAnalytics 
  } = useAnalytics({
    organizationId,
    startDate: selectedDateRange.startDate,
    endDate: selectedDateRange.endDate,
    refreshInterval: 5 * 60 * 1000, // 5 minutes
    autoRefresh: true
  })

  // Realtime metrics
  const { 
    metrics: realtimeMetrics, 
    isLoading: realtimeLoading 
  } = useRealtimeMetrics({
    organizationId,
    refreshInterval: 30 * 1000 // 30 seconds
  })

  // Conversion funnel
  const { 
    funnelData, 
    isLoading: funnelLoading 
  } = useConversionFunnel({
    organizationId,
    funnelConfig: {
      name: 'Pricing Conversion Funnel',
      steps: [
        { step: 'view', name: 'Page View', eventType: 'view' },
        { step: 'pricing', name: 'Pricing Page', eventType: 'pricing_view' },
        { step: 'checkout', name: 'Checkout Start', eventType: 'checkout_start' },
        { step: 'conversion', name: 'Conversion', eventType: 'conversion' }
      ]
    },
    startDate: selectedDateRange.startDate,
    endDate: selectedDateRange.endDate
  })

  // Cohort analysis
  const { 
    cohortData, 
    isLoading: cohortLoading 
  } = useCohortAnalysis({
    organizationId,
    cohortType: 'monthly',
    periods: 12,
    startDate: selectedDateRange.startDate,
    endDate: selectedDateRange.endDate
  })

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount)
  }

  const formatPercentage = (value: number) => {
    return `${value.toFixed(2)}%`
  }

  if (analyticsLoading && !analyticsData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
          <p className="mt-4 text-gray-600">Loading analytics...</p>
        </div>
      </div>
    )
  }

  if (analyticsError) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 mb-4">
            <svg className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">Error Loading Analytics</h3>
          <p className="text-gray-600 mb-4">{analyticsError}</p>
          <button
            onClick={refreshAnalytics}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-3xl font-bold text-gray-900">Analytics Dashboard</h1>
            <div className="flex space-x-3">
              {/* Date Range Selector */}
              <select
                value={selectedDateRange.label}
                onChange={(e) => {
                  const range = dateRanges.find(r => r.label === e.target.value)
                  if (range) setSelectedDateRange(range)
                }}
                className="px-4 py-2 border border-gray-300 rounded-md focus:ring-blue-500 focus:border-blue-500"
              >
                {dateRanges.map(range => (
                  <option key={range.label} value={range.label}>
                    {range.label}
                  </option>
                ))}
              </select>
              
              <button
                onClick={refreshAnalytics}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                Refresh
              </button>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="border-b border-gray-200">
            <nav className="flex space-x-8">
              {[
                { id: 'overview', name: 'Overview' },
                { id: 'funnel', name: 'Conversion Funnel' },
                { id: 'cohorts', name: 'Cohort Analysis' },
                { id: 'realtime', name: 'Real-time' }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`py-2 px-1 border-b-2 font-medium text-sm ${
                    activeTab === tab.id
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  {tab.name}
                </button>
              ))}
            </nav>
          </div>
        </div>

        {/* Real-time Metrics Bar */}
        {realtimeMetrics && (
          <div className="mb-6 bg-white rounded-lg shadow p-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">{realtimeMetrics.activeUsers}</div>
                <div className="text-sm text-gray-600">Active Users</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-blue-600">{realtimeMetrics.activeSessions}</div>
                <div className="text-sm text-gray-600">Active Sessions</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-purple-600">{realtimeMetrics.currentConversions}</div>
                <div className="text-sm text-gray-600">Today's Conversions</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">{formatCurrency(realtimeMetrics.revenueToday)}</div>
                <div className="text-sm text-gray-600">Today's Revenue</div>
              </div>
            </div>
          </div>
        )}

        {/* Tab Content */}
        {activeTab === 'overview' && analyticsData && (
          <OverviewTab data={analyticsData} formatCurrency={formatCurrency} formatPercentage={formatPercentage} />
        )}

        {activeTab === 'funnel' && (
          <FunnelTab data={funnelData} isLoading={funnelLoading} formatPercentage={formatPercentage} />
        )}

        {activeTab === 'cohorts' && (
          <CohortsTab data={cohortData} isLoading={cohortLoading} formatCurrency={formatCurrency} formatPercentage={formatPercentage} />
        )}

        {activeTab === 'realtime' && realtimeMetrics && (
          <RealtimeTab metrics={realtimeMetrics} formatCurrency={formatCurrency} />
        )}
      </div>
    </div>
  )
}

// Overview Tab Component
function OverviewTab({ data, formatCurrency, formatPercentage }: any) {
  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard
          title="Total Views"
          value={data.overview.totalViews.toLocaleString()}
          icon="👁️"
          color="blue"
        />
        <MetricCard
          title="Conversions"
          value={data.overview.totalConversions.toLocaleString()}
          icon="🎯"
          color="green"
        />
        <MetricCard
          title="Revenue"
          value={formatCurrency(data.overview.totalRevenue)}
          icon="💰"
          color="purple"
        />
        <MetricCard
          title="Conversion Rate"
          value={formatPercentage(data.overview.averageConversionRate)}
          icon="📈"
          color="indigo"
        />
      </div>

      {/* Trends Chart */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Trends</h3>
        <div className="h-64 bg-gray-50 rounded flex items-center justify-center">
          <p className="text-gray-500">Chart would go here (integrate with Chart.js or similar)</p>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Experiments */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Active Experiments</h3>
          {data.experiments.length === 0 ? (
            <p className="text-gray-500">No active experiments</p>
          ) : (
            <div className="space-y-4">
              {data.experiments.slice(0, 3).map((experiment: any) => (
                <div key={experiment.experimentId} className="border rounded p-3">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-medium">{experiment.experimentName}</span>
                    <span className={`px-2 py-1 rounded text-xs ${
                      experiment.status === 'running' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                    }`}>
                      {experiment.status}
                    </span>
                  </div>
                  <div className="text-sm text-gray-600">
                    {experiment.variants.length} variants • 
                    Best: {experiment.variants.reduce((best: any, variant: any) => 
                      variant.conversionRate > best.conversionRate ? variant : best, experiment.variants[0]
                    )?.variantName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attribution */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Top Attribution Sources</h3>
          <div className="space-y-3">
            {data.attribution.slice(0, 5).map((source: any, index: number) => (
              <div key={index} className="flex justify-between items-center">
                <div>
                  <div className="font-medium">{source.source}</div>
                  <div className="text-sm text-gray-600">{source.medium}</div>
                </div>
                <div className="text-right">
                  <div className="font-medium">{source.users} users</div>
                  <div className="text-sm text-gray-600">{formatPercentage(source.conversionRate)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Geographic */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Geographic Distribution</h3>
          <div className="space-y-3">
            {data.geographic.slice(0, 5).map((geo: any, index: number) => (
              <div key={index} className="flex justify-between items-center">
                <span className="font-medium">{geo.country}</span>
                <div className="text-right">
                  <div>{geo.users} users</div>
                  <div className="text-sm text-gray-600">{formatCurrency(geo.revenue)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Device Breakdown */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Device Breakdown</h3>
          <div className="space-y-3">
            {data.deviceBreakdown.map((device: any, index: number) => (
              <div key={index} className="flex justify-between items-center">
                <span className="font-medium capitalize">{device.device}</span>
                <div className="text-right">
                  <div>{device.users} users</div>
                  <div className="text-sm text-gray-600">{formatPercentage(device.conversionRate)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// Conversion Funnel Tab
function FunnelTab({ data, isLoading, formatPercentage }: any) {
  if (isLoading) {
    return <div className="bg-white rounded-lg shadow p-6">Loading funnel data...</div>
  }

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h3 className="text-lg font-semibold mb-6">Conversion Funnel</h3>
      <div className="space-y-4">
        {data.map((step: any, index: number) => (
          <div key={step.step} className="relative">
            <div className="flex items-center space-x-4">
              <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center text-sm font-medium">
                {index + 1}
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <h4 className="font-medium">{step.name}</h4>
                  <div className="text-right">
                    <div className="font-medium">{step.totalUsers.toLocaleString()} users</div>
                    <div className="text-sm text-gray-600">{formatPercentage(step.conversionRate)} conversion</div>
                  </div>
                </div>
                <div className="mt-2 bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full"
                    style={{ width: `${step.conversionRate}%` }}
                  ></div>
                </div>
                {step.dropoffRate > 0 && (
                  <div className="text-sm text-red-600 mt-1">
                    {formatPercentage(step.dropoffRate)} drop-off
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Cohorts Tab
function CohortsTab({ data, isLoading, formatCurrency, formatPercentage }: any) {
  if (isLoading) {
    return <div className="bg-white rounded-lg shadow p-6">Loading cohort data...</div>
  }

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h3 className="text-lg font-semibold mb-6">Cohort Analysis</h3>
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="border-b">
              <th className="text-left py-2">Cohort</th>
              <th className="text-left py-2">Users</th>
              <th className="text-left py-2">Revenue/User</th>
              <th className="text-left py-2">Total Revenue</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(0, 10).map((cohort: any, index: number) => (
              <tr key={cohort.cohortPeriod} className={index % 2 === 0 ? 'bg-gray-50' : ''}>
                <td className="py-2">{cohort.cohortPeriod}</td>
                <td className="py-2">{cohort.totalUsers}</td>
                <td className="py-2">{formatCurrency(cohort.revenuePerUser)}</td>
                <td className="py-2">{formatCurrency(cohort.totalRevenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Real-time Tab
function RealtimeTab({ metrics, formatCurrency }: any) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Top Pages */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Top Pages (Last Hour)</h3>
          <div className="space-y-3">
            {metrics.topPages.map((page: any, index: number) => (
              <div key={index} className="flex justify-between items-center">
                <span className="font-medium">{page.page}</span>
                <span className="text-gray-600">{page.users} users</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top Experiments */}
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-semibold mb-4">Active Experiments</h3>
          <div className="space-y-3">
            {metrics.topExperiments.map((exp: any, index: number) => (
              <div key={index} className="flex justify-between items-center">
                <span className="font-medium">{exp.experimentId}</span>
                <span className="text-gray-600">{exp.activeUsers} users</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Geographic */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">Geographic Distribution (Last Hour)</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {metrics.geographicDistribution.map((geo: any, index: number) => (
            <div key={index} className="text-center">
              <div className="font-medium">{geo.country}</div>
              <div className="text-gray-600">{geo.users}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Metric Card Component
function MetricCard({ title, value, icon, color }: any) {
  const colorClasses = {
    blue: 'bg-blue-50 border-blue-200',
    green: 'bg-green-50 border-green-200',
    purple: 'bg-purple-50 border-purple-200',
    indigo: 'bg-indigo-50 border-indigo-200'
  }

  return (
    <div className={`border rounded-lg p-4 ${colorClasses[color]}`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-600">{title}</p>
          <p className="text-2xl font-bold">{value}</p>
        </div>
        <div className="text-2xl">{icon}</div>
      </div>
    </div>
  )
}