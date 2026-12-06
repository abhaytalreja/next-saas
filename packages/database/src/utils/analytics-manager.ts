import type { 
  PricingAnalytics, 
  ConversionFunnelStep, 
  ConversionFunnelResult,
  CohortRetentionResult,
  AnalyticsPeriodAggregate,
  RevenueAttributionResult
} from '../types'

export class PricingAnalyticsManager {

  /**
   * Calculate conversion rate between two event types
   */
  static calculateConversionRate(
    analytics: PricingAnalytics[],
    fromEventType: string,
    toEventType: string,
    planId?: string
  ): { viewCount: number; conversionCount: number; conversionRate: number } {
    const filteredAnalytics = planId 
      ? analytics.filter(a => a.plan_id === planId)
      : analytics

    const viewCount = filteredAnalytics.filter(a => a.event_type === fromEventType).length
    const conversionCount = filteredAnalytics.filter(a => a.event_type === toEventType).length

    const conversionRate = viewCount > 0 ? conversionCount / viewCount : 0

    return {
      viewCount,
      conversionCount,
      conversionRate
    }
  }

  /**
   * Calculate conversion funnel with drop-off rates
   */
  static calculateConversionFunnel(
    analytics: PricingAnalytics[],
    funnelSteps: ConversionFunnelStep[]
  ): ConversionFunnelResult[] {
    if (funnelSteps.length === 0) return []

    // Group analytics by session to track unique session progression
    const sessionMap = new Map<string, PricingAnalytics[]>()
    analytics.forEach(event => {
      if (!sessionMap.has(event.session_id)) {
        sessionMap.set(event.session_id, [])
      }
      sessionMap.get(event.session_id)!.push(event)
    })

    const results: ConversionFunnelResult[] = []
    let totalSessions = 0

    for (let i = 0; i < funnelSteps.length; i++) {
      const step = funnelSteps[i]
      let stepCount = 0

      // Count sessions that completed this step
      for (const [sessionId, sessionEvents] of sessionMap.entries()) {
        const hasStepEvent = sessionEvents.some(event => 
          event.event_type === step.eventType && 
          event.page_type === step.pageType
        )

        if (hasStepEvent) {
          stepCount++
          if (i === 0) totalSessions++ // Count total sessions from first step
        }
      }

      const percentage = i === 0 ? 100 : totalSessions > 0 ? (stepCount / totalSessions) * 100 : 0

      results.push({
        name: step.name,
        count: stepCount,
        percentage: Math.round(percentage * 100) / 100
      })
    }

    return results
  }

  /**
   * Calculate cohort retention rates
   */
  static calculateCohortRetention(
    analytics: PricingAnalytics[],
    cohortDate: string,
    retentionPeriods: number[]
  ): CohortRetentionResult {
    const cohortStart = new Date(cohortDate)
    const cohortEnd = new Date(cohortStart)
    cohortEnd.setDate(cohortEnd.getDate() + 1)

    // Find users who converted on the cohort date
    const cohortUsers = new Set(
      analytics
        .filter(a => 
          a.event_type === 'conversion' &&
          new Date(a.timestamp) >= cohortStart &&
          new Date(a.timestamp) < cohortEnd
        )
        .map(a => a.user_id)
    )

    const cohortSize = cohortUsers.size

    const retentionData = retentionPeriods.map(period => {
      const periodStart = new Date(cohortStart)
      periodStart.setDate(periodStart.getDate() + period)
      const periodEnd = new Date(periodStart)
      periodEnd.setDate(periodEnd.getDate() + 1)

      // Count cohort users who had activity during this period
      const retainedUsers = new Set(
        analytics
          .filter(a => 
            cohortUsers.has(a.user_id) &&
            new Date(a.timestamp) >= periodStart &&
            new Date(a.timestamp) < periodEnd
          )
          .map(a => a.user_id)
      ).size

      const retentionRate = cohortSize > 0 ? (retainedUsers / cohortSize) * 100 : 0

      return {
        period,
        retainedUsers,
        retentionRate: Math.round(retentionRate * 100) / 100
      }
    })

    return {
      cohortDate,
      cohortSize,
      retentionData
    }
  }

  /**
   * Aggregate analytics by time period
   */
  static aggregateAnalyticsByPeriod(
    analytics: PricingAnalytics[],
    period: 'hourly' | 'daily' | 'weekly' | 'monthly'
  ): AnalyticsPeriodAggregate[] {
    if (analytics.length === 0) return []

    const aggregates = new Map<string, {
      totalRevenue: number
      eventCount: number
      conversions: number
    }>()

    analytics.forEach(event => {
      let periodKey: string

      try {
        const timestamp = new Date(event.timestamp)

        if (isNaN(timestamp.getTime())) {
          // Skip malformed timestamps
          return
        }

        switch (period) {
          case 'hourly':
            periodKey = `${timestamp.getUTCFullYear()}-${String(timestamp.getUTCMonth() + 1).padStart(2, '0')}-${String(timestamp.getUTCDate()).padStart(2, '0')}T${String(timestamp.getUTCHours()).padStart(2, '0')}`
            break
          case 'daily':
            periodKey = `${timestamp.getUTCFullYear()}-${String(timestamp.getUTCMonth() + 1).padStart(2, '0')}-${String(timestamp.getUTCDate()).padStart(2, '0')}`
            break
          case 'weekly':
            const year = timestamp.getUTCFullYear()
            const week = getWeekNumber(timestamp)
            periodKey = `${year}-W${String(week).padStart(2, '0')}`
            break
          case 'monthly':
            periodKey = `${timestamp.getUTCFullYear()}-${String(timestamp.getUTCMonth() + 1).padStart(2, '0')}`
            break
          default:
            periodKey = timestamp.toISOString().split('T')[0]
        }

        if (!aggregates.has(periodKey)) {
          aggregates.set(periodKey, {
            totalRevenue: 0,
            eventCount: 0,
            conversions: 0
          })
        }

        const aggregate = aggregates.get(periodKey)!
        aggregate.totalRevenue += event.conversion_value || 0
        aggregate.eventCount += 1
        
        if (event.event_type === 'conversion') {
          aggregate.conversions += 1
        }
      } catch (error) {
        // Skip events with invalid timestamps
        return
      }
    })

    return Array.from(aggregates.entries())
      .map(([period, data]) => ({
        period,
        totalRevenue: Math.round(data.totalRevenue * 100) / 100,
        eventCount: data.eventCount,
        conversions: data.conversions,
        averageOrderValue: data.conversions > 0 
          ? Math.round((data.totalRevenue / data.conversions) * 100) / 100 
          : data.totalRevenue
      }))
      .sort((a, b) => a.period.localeCompare(b.period))
  }

  /**
   * Calculate revenue attribution by UTM parameters
   */
  static calculateRevenueAttribution(
    analytics: PricingAnalytics[],
    attributionKey: string
  ): RevenueAttributionResult[] {
    const attributionMap = new Map<string, {
      revenue: number
      conversions: number
    }>()

    analytics
      .filter(a => a.event_type === 'conversion')
      .forEach(event => {
        const attributionData = (event as any).attribution_data
        const attributionValue = attributionData?.[attributionKey] || 'unknown'

        if (!attributionMap.has(attributionValue)) {
          attributionMap.set(attributionValue, {
            revenue: 0,
            conversions: 0
          })
        }

        const attribution = attributionMap.get(attributionValue)!
        attribution.revenue += event.conversion_value || 0
        attribution.conversions += 1
      })

    return Array.from(attributionMap.entries())
      .map(([attributionValue, data]) => ({
        attributionKey,
        attributionValue,
        revenue: Math.round(data.revenue * 100) / 100,
        conversions: data.conversions,
        averageOrderValue: data.conversions > 0 
          ? Math.round((data.revenue / data.conversions) * 100) / 100 
          : 0
      }))
      .sort((a, b) => b.revenue - a.revenue)
  }
}

/**
 * Helper function to get ISO week number
 */
function getWeekNumber(date: Date): number {
  const firstDayOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const pastDaysOfYear = (date.getTime() - firstDayOfYear.getTime()) / 86400000
  return Math.ceil((pastDaysOfYear + firstDayOfYear.getUTCDay() + 1) / 7)
}