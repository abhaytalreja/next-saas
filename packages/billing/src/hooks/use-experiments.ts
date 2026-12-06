import { useState, useEffect, useCallback, useMemo } from 'react'
import { ExperimentOrchestrator } from '../experiments/experiment-orchestrator'
import type { ExperimentContext, ExperimentResult, ExperimentMetrics } from '../experiments/experiment-orchestrator'
import { ExperimentSessionManager } from '@nextsaas/database'

export interface UseExperimentsOptions {
  organizationId: string
  userId?: string
  autoAssign?: boolean
  context?: Partial<ExperimentContext>
}

export interface ExperimentHookResult {
  experiments: ExperimentResult[]
  isLoading: boolean
  error: string | null
  assignToExperiment: (experimentId: string) => Promise<ExperimentResult | null>
  getVariant: (experimentId: string) => string | null
  isInVariant: (experimentId: string, variantId: string) => boolean
  trackConversion: (experimentId: string, value?: number) => Promise<void>
  trackEvent: (experimentId: string, eventType: string, data?: any) => Promise<void>
  sessionId: string
}

export function useExperiments(options: UseExperimentsOptions): ExperimentHookResult {
  const [experiments, setExperiments] = useState<ExperimentResult[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  
  const sessionId = useMemo(() => {
    if (typeof window !== 'undefined') {
      let stored = localStorage.getItem('experiment_session_id')
      if (!stored) {
        stored = ExperimentSessionManager.generateSessionId()
        localStorage.setItem('experiment_session_id', stored)
      }
      return stored
    }
    return ExperimentSessionManager.generateSessionId()
  }, [])

  const orchestrator = useMemo(() => new ExperimentOrchestrator(), [])

  const buildContext = useCallback((): ExperimentContext => {
    const baseContext: ExperimentContext = {
      organizationId: options.organizationId,
      userId: options.userId,
      sessionId,
      ...options.context
    }

    // Auto-detect browser context if available
    if (typeof window !== 'undefined') {
      baseContext.deviceType = window.innerWidth < 768 ? 'mobile' : 
                              window.innerWidth < 1024 ? 'tablet' : 'desktop'
      baseContext.userAgent = navigator.userAgent
      baseContext.referrer = document.referrer

      // Extract UTM parameters from URL
      const urlParams = new URLSearchParams(window.location.search)
      baseContext.utmParams = {
        source: urlParams.get('utm_source') || undefined,
        medium: urlParams.get('utm_medium') || undefined,
        campaign: urlParams.get('utm_campaign') || undefined
      }
    }

    return baseContext
  }, [options.organizationId, options.userId, sessionId, options.context])

  const assignToExperiment = useCallback(async (experimentId: string): Promise<ExperimentResult | null> => {
    try {
      const context = buildContext()
      const result = await orchestrator.assignToExperiment(experimentId, context)
      
      if (result) {
        setExperiments(prev => {
          const filtered = prev.filter(e => e.experimentId !== experimentId)
          return [...filtered, result]
        })
      }
      
      return result
    } catch (err) {
      console.error('Error assigning to experiment:', err)
      setError(err instanceof Error ? err.message : 'Failed to assign to experiment')
      return null
    }
  }, [orchestrator, buildContext])

  const getVariant = useCallback((experimentId: string): string | null => {
    const experiment = experiments.find(e => e.experimentId === experimentId)
    return experiment?.variantId || null
  }, [experiments])

  const isInVariant = useCallback((experimentId: string, variantId: string): boolean => {
    const currentVariant = getVariant(experimentId)
    return currentVariant === variantId
  }, [getVariant])

  const trackConversion = useCallback(async (experimentId: string, value?: number): Promise<void> => {
    try {
      const experiment = experiments.find(e => e.experimentId === experimentId)
      if (!experiment) return

      // Track conversion via the pricing service
      // This would integrate with your existing analytics tracking
      await fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: options.organizationId,
          sessionId,
          userId: options.userId,
          eventType: 'conversion',
          experimentId,
          variantId: experiment.variantId,
          conversionValue: value,
          timestamp: new Date().toISOString()
        })
      })
    } catch (err) {
      console.error('Error tracking conversion:', err)
    }
  }, [experiments, options.organizationId, options.userId, sessionId])

  const trackEvent = useCallback(async (
    experimentId: string, 
    eventType: string, 
    data?: any
  ): Promise<void> => {
    try {
      const experiment = experiments.find(e => e.experimentId === experimentId)
      if (!experiment) return

      await fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: options.organizationId,
          sessionId,
          userId: options.userId,
          eventType,
          experimentId,
          variantId: experiment.variantId,
          data,
          timestamp: new Date().toISOString()
        })
      })
    } catch (err) {
      console.error('Error tracking event:', err)
    }
  }, [experiments, options.organizationId, options.userId, sessionId])

  // Auto-assign to experiments on mount
  useEffect(() => {
    if (!options.autoAssign) {
      setIsLoading(false)
      return
    }

    const autoAssign = async () => {
      try {
        setIsLoading(true)
        setError(null)
        
        const context = buildContext()
        const assignments = await orchestrator.autoAssignToExperiments(context)
        
        setExperiments(assignments)
      } catch (err) {
        console.error('Error auto-assigning to experiments:', err)
        setError(err instanceof Error ? err.message : 'Failed to load experiments')
      } finally {
        setIsLoading(false)
      }
    }

    autoAssign()
  }, [options.autoAssign, options.organizationId, orchestrator, buildContext])

  return {
    experiments,
    isLoading,
    error,
    assignToExperiment,
    getVariant,
    isInVariant,
    trackConversion,
    trackEvent,
    sessionId
  }
}

export interface UseExperimentMetricsOptions {
  experimentId: string
  refreshInterval?: number
}

export interface ExperimentMetricsHookResult {
  metrics: ExperimentMetrics | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
  startExperiment: () => Promise<boolean>
  stopExperiment: (winnerVariantId?: string, reason?: string) => Promise<boolean>
  implementWinner: (variantId: string) => Promise<boolean>
}

export function useExperimentMetrics(
  options: UseExperimentMetricsOptions
): ExperimentMetricsHookResult {
  const [metrics, setMetrics] = useState<ExperimentMetrics | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const orchestrator = useMemo(() => new ExperimentOrchestrator(), [])

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const data = await orchestrator.getExperimentMetrics(options.experimentId)
      setMetrics(data)
    } catch (err) {
      console.error('Error fetching experiment metrics:', err)
      setError(err instanceof Error ? err.message : 'Failed to load metrics')
    } finally {
      setIsLoading(false)
    }
  }, [orchestrator, options.experimentId])

  const startExperiment = useCallback(async (): Promise<boolean> => {
    try {
      const success = await orchestrator.startExperiment(options.experimentId)
      if (success) {
        await refresh()
      }
      return success
    } catch (err) {
      console.error('Error starting experiment:', err)
      setError(err instanceof Error ? err.message : 'Failed to start experiment')
      return false
    }
  }, [orchestrator, options.experimentId, refresh])

  const stopExperiment = useCallback(async (
    winnerVariantId?: string, 
    reason?: string
  ): Promise<boolean> => {
    try {
      const success = await orchestrator.stopExperiment(options.experimentId, winnerVariantId, reason)
      if (success) {
        await refresh()
      }
      return success
    } catch (err) {
      console.error('Error stopping experiment:', err)
      setError(err instanceof Error ? err.message : 'Failed to stop experiment')
      return false
    }
  }, [orchestrator, options.experimentId, refresh])

  const implementWinner = useCallback(async (variantId: string): Promise<boolean> => {
    try {
      const success = await orchestrator.implementWinningVariant(options.experimentId, variantId)
      if (success) {
        await refresh()
      }
      return success
    } catch (err) {
      console.error('Error implementing winner:', err)
      setError(err instanceof Error ? err.message : 'Failed to implement winner')
      return false
    }
  }, [orchestrator, options.experimentId, refresh])

  // Initial load and periodic refresh
  useEffect(() => {
    refresh()

    if (options.refreshInterval && options.refreshInterval > 0) {
      const interval = setInterval(refresh, options.refreshInterval)
      return () => clearInterval(interval)
    }
  }, [refresh, options.refreshInterval])

  return {
    metrics,
    isLoading,
    error,
    refresh,
    startExperiment,
    stopExperiment,
    implementWinner
  }
}

export interface UseVariantOptions {
  experimentId: string
  defaultVariant?: string
  organizationId: string
  userId?: string
  autoTrack?: boolean
}

/**
 * Simple hook for getting and using a specific experiment variant
 */
export function useVariant(options: UseVariantOptions) {
  const { 
    experiments, 
    isLoading, 
    assignToExperiment, 
    getVariant, 
    isInVariant,
    trackConversion,
    trackEvent 
  } = useExperiments({
    organizationId: options.organizationId,
    userId: options.userId,
    autoAssign: true
  })

  const variant = getVariant(options.experimentId) || options.defaultVariant || 'control'
  const isAssigned = experiments.some(e => e.experimentId === options.experimentId)

  // Auto-assign if not already assigned
  useEffect(() => {
    if (!isLoading && !isAssigned && options.experimentId) {
      assignToExperiment(options.experimentId)
    }
  }, [isLoading, isAssigned, options.experimentId, assignToExperiment])

  // Auto-track view event
  useEffect(() => {
    if (options.autoTrack && isAssigned && variant !== 'control') {
      trackEvent(options.experimentId, 'view')
    }
  }, [options.autoTrack, isAssigned, variant, options.experimentId, trackEvent])

  return {
    variant,
    isLoading,
    isAssigned,
    isInVariant: (variantId: string) => isInVariant(options.experimentId, variantId),
    trackConversion: (value?: number) => trackConversion(options.experimentId, value),
    trackEvent: (eventType: string, data?: any) => trackEvent(options.experimentId, eventType, data)
  }
}