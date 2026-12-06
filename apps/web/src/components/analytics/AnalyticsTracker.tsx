'use client'

import { useEffect } from 'react'
import { useAnalyticsTracker } from '@nextsaas/billing'

interface AnalyticsTrackerProps {
  organizationId: string
  autoTrackPageViews?: boolean
  autoTrackClicks?: boolean
  debugMode?: boolean
  children?: React.ReactNode
}

/**
 * Analytics tracking wrapper component
 * Place this high in your component tree to automatically track analytics
 */
export default function AnalyticsTracker({
  organizationId,
  autoTrackPageViews = true,
  autoTrackClicks = false,
  debugMode = false,
  children
}: AnalyticsTrackerProps) {
  const { track, trackPageView, trackClick, trackConversion, sessionId } = useAnalyticsTracker({
    organizationId,
    autoTrackPageViews,
    autoTrackClicks,
    debugMode
  })

  // Expose tracking functions globally for easy access
  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).analytics = {
        track,
        trackPageView,
        trackClick,
        trackConversion,
        sessionId
      }

      if (debugMode) {
        console.log('Analytics tracker initialized for organization:', organizationId)
        console.log('Session ID:', sessionId)
      }
    }
  }, [track, trackPageView, trackClick, trackConversion, sessionId, organizationId, debugMode])

  // Track initial page load
  useEffect(() => {
    if (autoTrackPageViews) {
      trackPageView()
    }
  }, [autoTrackPageViews, trackPageView])

  return <>{children}</>
}

/**
 * Hook for manual analytics tracking anywhere in the app
 */
export function useGlobalAnalytics() {
  if (typeof window !== 'undefined' && (window as any).analytics) {
    return (window as any).analytics
  }
  
  return {
    track: () => Promise.resolve(false),
    trackPageView: () => Promise.resolve(false),
    trackClick: () => Promise.resolve(false),
    trackConversion: () => Promise.resolve(false),
    sessionId: 'no-session'
  }
}

/**
 * Simple analytics widget for debugging/monitoring
 */
export function AnalyticsDebugWidget({ organizationId }: { organizationId: string }) {
  const { sessionId } = useGlobalAnalytics()
  
  if (process.env.NODE_ENV === 'production') {
    return null
  }

  return (
    <div className="fixed bottom-4 right-4 bg-black bg-opacity-80 text-white p-3 rounded-lg text-sm z-50">
      <div className="font-semibold mb-1">Analytics Debug</div>
      <div>Org: {organizationId.substring(0, 8)}...</div>
      <div>Session: {sessionId.substring(0, 12)}...</div>
      <div className="mt-2 text-xs opacity-75">
        Check console for tracking events
      </div>
    </div>
  )
}

/**
 * Analytics tracking for specific events
 */
export function trackCustomEvent(
  eventType: string, 
  data?: Record<string, any>
) {
  if (typeof window !== 'undefined' && (window as any).analytics) {
    return (window as any).analytics.track({
      eventType,
      customData: data
    })
  }
  return Promise.resolve(false)
}

/**
 * Conversion tracking helper
 */
export function trackPricingConversion(
  planId: string, 
  value: number, 
  experimentId?: string,
  variantId?: string
) {
  if (typeof window !== 'undefined' && (window as any).analytics) {
    return (window as any).analytics.track({
      eventType: 'conversion',
      planId,
      conversionValue: value,
      experimentId,
      variantId
    })
  }
  return Promise.resolve(false)
}

/**
 * Page view tracking helper for SPAs
 */
export function trackPageChange(pageName: string, additionalData?: Record<string, any>) {
  if (typeof window !== 'undefined' && (window as any).analytics) {
    return (window as any).analytics.track({
      eventType: 'view',
      pageType: pageName,
      customData: additionalData
    })
  }
  return Promise.resolve(false)
}