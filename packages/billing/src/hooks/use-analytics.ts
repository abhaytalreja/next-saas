import { useState, useEffect, useCallback, useMemo } from 'react'
import { AnalyticsService } from '../analytics/analytics-service'
import type { 
  AnalyticsDashboardData, 
  ConversionFunnelResult, 
  CohortAnalysisResult,
  RealtimeMetrics,
  ConversionFunnelConfig 
} from '../analytics/analytics-service'

export interface UseAnalyticsOptions {
  organizationId: string
  startDate?: Date
  endDate?: Date
  refreshInterval?: number
  autoRefresh?: boolean
}

export interface AnalyticsHookResult {
  data: AnalyticsDashboardData | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
  trackEvent: (eventData: {
    eventType: string
    pageType?: string
    planId?: string
    experimentId?: string
    variantId?: string
    conversionValue?: number
    customData?: Record<string, any>
  }) => Promise<boolean>
}

export function useAnalytics(options: UseAnalyticsOptions): AnalyticsHookResult {
  const [data, setData] = useState<AnalyticsDashboardData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const analyticsService = useMemo(() => new AnalyticsService(), [])

  // Generate or get session ID
  const sessionId = useMemo(() => {
    if (typeof window !== 'undefined') {
      let stored = localStorage.getItem('analytics_session_id')
      if (!stored) {
        stored = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2)
        localStorage.setItem('analytics_session_id', stored)
      }
      return stored
    }
    return 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2)
  }, [])

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const dashboardData = await analyticsService.getDashboardData(
        options.organizationId,
        options.startDate,
        options.endDate
      )
      
      setData(dashboardData)
    } catch (err) {
      console.error('Error fetching analytics data:', err)
      setError(err instanceof Error ? err.message : 'Failed to load analytics')
    } finally {
      setIsLoading(false)
    }
  }, [analyticsService, options.organizationId, options.startDate, options.endDate])

  const trackEvent = useCallback(async (eventData: {
    eventType: string
    pageType?: string
    planId?: string
    experimentId?: string
    variantId?: string
    conversionValue?: number
    customData?: Record<string, any>
  }): Promise<boolean> => {
    try {
      return await analyticsService.trackEvent({
        organizationId: options.organizationId,
        sessionId,
        eventType: eventData.eventType,
        pageType: eventData.pageType,
        planId: eventData.planId,
        experimentId: eventData.experimentId,
        variantId: eventData.variantId,
        conversionValue: eventData.conversionValue,
        customData: eventData.customData,
        attributionData: {
          timestamp: new Date().toISOString(),
          user_agent: typeof window !== 'undefined' ? navigator.userAgent : undefined,
          referrer: typeof window !== 'undefined' ? document.referrer : undefined
        }
      })
    } catch (err) {
      console.error('Error tracking event:', err)
      return false
    }
  }, [analyticsService, options.organizationId, sessionId])

  // Initial load
  useEffect(() => {
    refresh()
  }, [refresh])

  // Auto-refresh
  useEffect(() => {
    if (options.autoRefresh && options.refreshInterval && options.refreshInterval > 0) {
      const interval = setInterval(refresh, options.refreshInterval)
      return () => clearInterval(interval)
    }
  }, [refresh, options.autoRefresh, options.refreshInterval])

  return {
    data,
    isLoading,
    error,
    refresh,
    trackEvent
  }
}

export interface UseConversionFunnelOptions {
  organizationId: string
  funnelConfig: ConversionFunnelConfig
  startDate?: Date
  endDate?: Date
  experimentId?: string
}

export interface ConversionFunnelHookResult {
  funnelData: ConversionFunnelResult[]
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useConversionFunnel(options: UseConversionFunnelOptions): ConversionFunnelHookResult {
  const [funnelData, setFunnelData] = useState<ConversionFunnelResult[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const analyticsService = useMemo(() => new AnalyticsService(), [])

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const data = await analyticsService.getConversionFunnel(
        options.organizationId,
        options.funnelConfig,
        options.startDate,
        options.endDate,
        options.experimentId
      )
      
      setFunnelData(data)
    } catch (err) {
      console.error('Error fetching funnel data:', err)
      setError(err instanceof Error ? err.message : 'Failed to load funnel data')
    } finally {
      setIsLoading(false)
    }
  }, [analyticsService, options])

  useEffect(() => {
    refresh()
  }, [refresh])

  return {
    funnelData,
    isLoading,
    error,
    refresh
  }
}

export interface UseCohortAnalysisOptions {
  organizationId: string
  cohortType?: 'daily' | 'weekly' | 'monthly'
  periods?: number
  startDate?: Date
  endDate?: Date
}

export interface CohortAnalysisHookResult {
  cohortData: CohortAnalysisResult[]
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useCohortAnalysis(options: UseCohortAnalysisOptions): CohortAnalysisHookResult {
  const [cohortData, setCohortData] = useState<CohortAnalysisResult[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const analyticsService = useMemo(() => new AnalyticsService(), [])

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const data = await analyticsService.getCohortAnalysis(
        options.organizationId,
        options.cohortType || 'monthly',
        options.periods || 12,
        options.startDate,
        options.endDate
      )
      
      setCohortData(data)
    } catch (err) {
      console.error('Error fetching cohort data:', err)
      setError(err instanceof Error ? err.message : 'Failed to load cohort data')
    } finally {
      setIsLoading(false)
    }
  }, [analyticsService, options])

  useEffect(() => {
    refresh()
  }, [refresh])

  return {
    cohortData,
    isLoading,
    error,
    refresh
  }
}

export interface UseRealtimeMetricsOptions {
  organizationId: string
  timeWindow?: number // in milliseconds
  refreshInterval?: number // in milliseconds
}

export interface RealtimeMetricsHookResult {
  metrics: RealtimeMetrics | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useRealtimeMetrics(options: UseRealtimeMetricsOptions): RealtimeMetricsHookResult {
  const [metrics, setMetrics] = useState<RealtimeMetrics | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const analyticsService = useMemo(() => new AnalyticsService(), [])

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)
      
      const data = await analyticsService.getRealtimeMetrics(
        options.organizationId,
        options.timeWindow || 1000 * 60 * 60 // 1 hour default
      )
      
      setMetrics(data)
    } catch (err) {
      console.error('Error fetching realtime metrics:', err)
      setError(err instanceof Error ? err.message : 'Failed to load realtime metrics')
    } finally {
      setIsLoading(false)
    }
  }, [analyticsService, options.organizationId, options.timeWindow])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Auto-refresh for realtime data
  useEffect(() => {
    const interval = setInterval(refresh, options.refreshInterval || 30000) // 30 seconds default
    return () => clearInterval(interval)
  }, [refresh, options.refreshInterval])

  return {
    metrics,
    isLoading,
    error,
    refresh
  }
}

export interface UseAnalyticsTrackerOptions {
  organizationId: string
  autoTrackPageViews?: boolean
  autoTrackClicks?: boolean
  debugMode?: boolean
}

/**
 * Hook for automatic analytics tracking
 */
export function useAnalyticsTracker(options: UseAnalyticsTrackerOptions) {
  const analyticsService = useMemo(() => new AnalyticsService(), [])
  
  const sessionId = useMemo(() => {
    if (typeof window !== 'undefined') {
      let stored = localStorage.getItem('analytics_session_id')
      if (!stored) {
        stored = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2)
        localStorage.setItem('analytics_session_id', stored)
      }
      return stored
    }
    return 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2)
  }, [])

  const track = useCallback(async (eventData: {
    eventType: string
    pageType?: string
    planId?: string
    experimentId?: string
    variantId?: string
    conversionValue?: number
    customData?: Record<string, any>
  }) => {
    try {
      const success = await analyticsService.trackEvent({
        organizationId: options.organizationId,
        sessionId,
        eventType: eventData.eventType,
        pageType: eventData.pageType || (typeof window !== 'undefined' ? window.location.pathname : 'unknown'),
        planId: eventData.planId,
        experimentId: eventData.experimentId,
        variantId: eventData.variantId,
        conversionValue: eventData.conversionValue,
        customData: eventData.customData,
        attributionData: {
          timestamp: new Date().toISOString(),
          user_agent: typeof window !== 'undefined' ? navigator.userAgent : undefined,
          referrer: typeof window !== 'undefined' ? document.referrer : undefined,
          url: typeof window !== 'undefined' ? window.location.href : undefined,
          device_type: typeof window !== 'undefined' ? 
            (window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop') : 
            undefined
        }
      })

      if (options.debugMode) {
        console.log('Analytics event tracked:', eventData, 'Success:', success)
      }

      return success
    } catch (error) {
      if (options.debugMode) {
        console.error('Analytics tracking failed:', error)
      }
      return false
    }
  }, [analyticsService, options.organizationId, options.debugMode, sessionId])

  const trackPageView = useCallback((pageType?: string) => {
    return track({
      eventType: 'view',
      pageType: pageType || (typeof window !== 'undefined' ? window.location.pathname : 'unknown')
    })
  }, [track])

  const trackClick = useCallback((element: string, customData?: Record<string, any>) => {
    return track({
      eventType: 'click',
      customData: {
        element,
        ...customData
      }
    })
  }, [track])

  const trackConversion = useCallback((value?: number, planId?: string, customData?: Record<string, any>) => {
    return track({
      eventType: 'conversion',
      conversionValue: value,
      planId,
      customData
    })
  }, [track])

  // Auto-track page views
  useEffect(() => {
    if (options.autoTrackPageViews && typeof window !== 'undefined') {
      trackPageView()

      // Track page changes (for SPAs)
      const handleRouteChange = () => {
        setTimeout(() => trackPageView(), 100) // Small delay to ensure route change is complete
      }

      window.addEventListener('popstate', handleRouteChange)
      
      // Monitor pushState/replaceState for programmatic navigation
      const originalPushState = history.pushState
      const originalReplaceState = history.replaceState

      history.pushState = function(...args) {
        originalPushState.apply(history, args)
        handleRouteChange()
      }

      history.replaceState = function(...args) {
        originalReplaceState.apply(history, args)
        handleRouteChange()
      }

      return () => {
        window.removeEventListener('popstate', handleRouteChange)
        history.pushState = originalPushState
        history.replaceState = originalReplaceState
      }
    }
  }, [options.autoTrackPageViews, trackPageView])

  // Auto-track clicks
  useEffect(() => {
    if (options.autoTrackClicks && typeof window !== 'undefined') {
      const handleClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement
        if (target) {
          const elementInfo = {
            tagName: target.tagName.toLowerCase(),
            id: target.id,
            className: target.className,
            text: target.textContent?.substring(0, 100) || ''
          }
          
          trackClick(`${elementInfo.tagName}${elementInfo.id ? '#' + elementInfo.id : ''}`, elementInfo)
        }
      }

      document.addEventListener('click', handleClick, true)
      return () => document.removeEventListener('click', handleClick, true)
    }
  }, [options.autoTrackClicks, trackClick])

  return {
    track,
    trackPageView,
    trackClick,
    trackConversion,
    sessionId
  }
}