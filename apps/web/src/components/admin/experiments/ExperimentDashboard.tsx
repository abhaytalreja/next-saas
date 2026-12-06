'use client'

import { useState, useEffect } from 'react'
import { useExperimentMetrics } from '@nextsaas/billing'
import type { ExperimentMetrics } from '@nextsaas/billing'

interface ExperimentCardProps {
  experimentId: string
  experimentName: string
  organizationId: string
  onExperimentUpdate?: () => void
}

function ExperimentCard({ experimentId, experimentName, organizationId, onExperimentUpdate }: ExperimentCardProps) {
  const { 
    metrics, 
    isLoading, 
    error, 
    refresh,
    startExperiment,
    stopExperiment,
    implementWinner
  } = useExperimentMetrics({ 
    experimentId,
    refreshInterval: 30000 // Refresh every 30 seconds
  })

  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const handleStart = async () => {
    setActionLoading('start')
    try {
      const success = await startExperiment()
      if (success && onExperimentUpdate) {
        onExperimentUpdate()
      }
    } finally {
      setActionLoading(null)
    }
  }

  const handleStop = async (winnerVariantId?: string) => {
    setActionLoading('stop')
    try {
      const success = await stopExperiment(winnerVariantId, 'Manual stop by admin')
      if (success && onExperimentUpdate) {
        onExperimentUpdate()
      }
    } finally {
      setActionLoading(null)
    }
  }

  const handleImplement = async (variantId: string) => {
    setActionLoading('implement')
    try {
      const success = await implementWinner(variantId)
      if (success && onExperimentUpdate) {
        onExperimentUpdate()
      }
    } finally {
      setActionLoading(null)
    }
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg shadow p-6 animate-pulse">
        <div className="h-6 bg-gray-200 rounded mb-4"></div>
        <div className="h-4 bg-gray-200 rounded mb-2"></div>
        <div className="h-4 bg-gray-200 rounded mb-2"></div>
        <div className="h-4 bg-gray-200 rounded"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-red-800 mb-2">{experimentName}</h3>
        <p className="text-red-600">Error: {error}</p>
        <button 
          onClick={refresh}
          className="mt-2 px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!metrics) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-2">{experimentName}</h3>
        <p className="text-gray-600">No metrics available</p>
      </div>
    )
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'running': return 'text-green-600 bg-green-100'
      case 'completed': return 'text-blue-600 bg-blue-100'
      case 'stopped': return 'text-gray-600 bg-gray-100'
      default: return 'text-yellow-600 bg-yellow-100'
    }
  }

  const getActionColor = (action: string) => {
    switch (action) {
      case 'stop_and_implement': return 'text-green-600 bg-green-100'
      case 'stop_and_revert': return 'text-red-600 bg-red-100'
      case 'continue': return 'text-blue-600 bg-blue-100'
      default: return 'text-yellow-600 bg-yellow-100'
    }
  }

  return (
    <div className="bg-white rounded-lg shadow-md p-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-start">
        <div>
          <h3 className="text-xl font-semibold text-gray-900 mb-2">{experimentName}</h3>
          <div className="flex items-center space-x-4 text-sm text-gray-600">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(metrics.status)}`}>
              {metrics.status.charAt(0).toUpperCase() + metrics.status.slice(1)}
            </span>
            <span>{metrics.experimentDuration} days running</span>
            <span>{metrics.totalViews} total views</span>
            <span>{metrics.totalConversions} conversions</span>
          </div>
        </div>
        
        <div className="flex space-x-2">
          {metrics.status === 'draft' && (
            <button
              onClick={handleStart}
              disabled={actionLoading === 'start'}
              className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
            >
              {actionLoading === 'start' ? 'Starting...' : 'Start'}
            </button>
          )}
          
          {metrics.status === 'running' && (
            <button
              onClick={() => handleStop()}
              disabled={actionLoading === 'stop'}
              className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
            >
              {actionLoading === 'stop' ? 'Stopping...' : 'Stop'}
            </button>
          )}
          
          <button
            onClick={refresh}
            className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Recommendation */}
      {metrics.recommendations && (
        <div className={`p-4 rounded-lg ${getActionColor(metrics.recommendations.action)}`}>
          <h4 className="font-semibold mb-2">Recommendation</h4>
          <p className="text-sm mb-2">
            Action: <strong>{metrics.recommendations.action.replace(/_/g, ' ').toUpperCase()}</strong>
          </p>
          {metrics.recommendations.winningVariant && (
            <p className="text-sm mb-2">
              Winning Variant: <strong>{metrics.recommendations.winningVariant}</strong>
            </p>
          )}
          <p className="text-sm mb-2">
            Confidence: <strong>{metrics.recommendations.confidence.toFixed(1)}%</strong>
          </p>
          <ul className="text-sm space-y-1">
            {metrics.recommendations.reasoning.map((reason, index) => (
              <li key={index}>• {reason}</li>
            ))}
          </ul>
          
          {metrics.recommendations.action === 'stop_and_implement' && metrics.recommendations.winningVariant && (
            <button
              onClick={() => handleImplement(metrics.recommendations.winningVariant!)}
              disabled={actionLoading === 'implement'}
              className="mt-3 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
            >
              {actionLoading === 'implement' ? 'Implementing...' : 'Implement Winner'}
            </button>
          )}
        </div>
      )}

      {/* Variants Table */}
      <div>
        <h4 className="text-lg font-semibold mb-3">Variant Performance</h4>
        <div className="overflow-x-auto">
          <table className="min-w-full table-auto">
            <thead>
              <tr className="bg-gray-50">
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Variant</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Views</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Conversions</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Conv. Rate</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Revenue</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">ARPU</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Significance</th>
                <th className="px-4 py-2 text-left text-sm font-medium text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {metrics.variants.map((variant, index) => (
                <tr key={variant.variantId} className={index === 0 ? 'bg-blue-50' : ''}>
                  <td className="px-4 py-2 text-sm">
                    <div>
                      <span className="font-medium">{variant.variantName}</span>
                      {index === 0 && <span className="ml-2 text-xs text-blue-600">(Control)</span>}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-sm">{variant.views.toLocaleString()}</td>
                  <td className="px-4 py-2 text-sm">{variant.conversions.toLocaleString()}</td>
                  <td className="px-4 py-2 text-sm">
                    <span className={variant.conversionRate > (metrics.variants[0]?.conversionRate || 0) ? 'text-green-600' : 'text-red-600'}>
                      {variant.conversionRate.toFixed(2)}%
                    </span>
                  </td>
                  <td className="px-4 py-2 text-sm">${variant.revenue.toFixed(2)}</td>
                  <td className="px-4 py-2 text-sm">${variant.averageRevenuePerUser.toFixed(2)}</td>
                  <td className="px-4 py-2 text-sm">
                    {variant.statisticalSignificance ? (
                      <div>
                        <span className={variant.statisticalSignificance.isSignificant ? 'text-green-600' : 'text-gray-600'}>
                          {variant.statisticalSignificance.isSignificant ? 'Significant' : 'Not Significant'}
                        </span>
                        <div className="text-xs text-gray-500">
                          {variant.statisticalSignificance.liftPercentage > 0 ? '+' : ''}{variant.statisticalSignificance.liftPercentage.toFixed(1)}% lift
                        </div>
                      </div>
                    ) : (
                      <span className="text-gray-400">N/A</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-sm">
                    {metrics.status === 'running' && (
                      <div className="space-x-2">
                        <button
                          onClick={() => handleStop(variant.variantId)}
                          disabled={actionLoading === 'stop'}
                          className="text-blue-600 hover:text-blue-800 text-xs"
                        >
                          Stop & Use
                        </button>
                        {variant.statisticalSignificance?.isSignificant && (
                          <button
                            onClick={() => handleImplement(variant.variantId)}
                            disabled={actionLoading === 'implement'}
                            className="text-green-600 hover:text-green-800 text-xs"
                          >
                            Implement
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

interface ExperimentDashboardProps {
  organizationId: string
}

export default function ExperimentDashboard({ organizationId }: ExperimentDashboardProps) {
  const [experiments, setExperiments] = useState<Array<{ id: string; name: string }>>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchExperiments = async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const response = await fetch(`/api/admin/experiments?organizationId=${organizationId}`)
      if (!response.ok) {
        throw new Error('Failed to fetch experiments')
      }
      
      const data = await response.json()
      setExperiments(data.experiments || [])
    } catch (err) {
      console.error('Error fetching experiments:', err)
      setError(err instanceof Error ? err.message : 'Failed to load experiments')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (organizationId) {
      fetchExperiments()
    }
  }, [organizationId])

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold text-gray-900">Experiment Dashboard</h2>
        </div>
        <div className="grid gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white rounded-lg shadow p-6 animate-pulse">
              <div className="h-6 bg-gray-200 rounded mb-4"></div>
              <div className="h-4 bg-gray-200 rounded mb-2"></div>
              <div className="h-4 bg-gray-200 rounded mb-2"></div>
              <div className="h-32 bg-gray-200 rounded"></div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <div className="text-red-600 mb-4">Error: {error}</div>
        <button 
          onClick={fetchExperiments}
          className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    )
  }

  if (experiments.length === 0) {
    return (
      <div className="text-center py-12">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">Experiment Dashboard</h2>
        <p className="text-gray-600 mb-4">No experiments found for this organization.</p>
        <button 
          onClick={() => window.location.href = `/admin/experiments/new?organizationId=${organizationId}`}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Create First Experiment
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900">Experiment Dashboard</h2>
        <div className="flex space-x-3">
          <button 
            onClick={fetchExperiments}
            className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Refresh All
          </button>
          <button 
            onClick={() => window.location.href = `/admin/experiments/new?organizationId=${organizationId}`}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            New Experiment
          </button>
        </div>
      </div>

      <div className="grid gap-6">
        {experiments.map(experiment => (
          <ExperimentCard
            key={experiment.id}
            experimentId={experiment.id}
            experimentName={experiment.name}
            organizationId={organizationId}
            onExperimentUpdate={fetchExperiments}
          />
        ))}
      </div>
    </div>
  )
}