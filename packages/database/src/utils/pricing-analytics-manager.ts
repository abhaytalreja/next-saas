import type { AnalyticsEvent } from '../types'

export interface AnalyticsEventData {
  organizationId: string
  sessionId: string
  userId?: string
  pageType: 'pricing' | 'checkout' | 'dashboard' | 'billing'
  eventType: 'view' | 'click' | 'conversion' | 'abandonment' | 'error'
  planId?: string
  pricePoint?: number
  currency?: string
  experimentId?: string
  variantId?: string
  attributionData?: {
    utm_source?: string
    utm_medium?: string
    utm_campaign?: string
    utm_content?: string
    utm_term?: string
    referrer?: string
    device_type?: string
    user_agent?: string
    country_code?: string
  }
  eventData?: Record<string, any>
}

export interface ConversionFunnelStep {
  step: string
  eventType: string
  users: number
  conversionRate?: number
  dropoffRate?: number
}

export interface CohortAnalysis {
  cohortPeriod: string
  users: number
  revenue: number
  retentionRate: number
  averageOrderValue: number
}

export interface ExperimentMetrics {
  experimentId: string
  variantId: string
  views: number
  conversions: number
  conversionRate: number
  revenue: number
  averageOrderValue: number
  bounceRate: number
  timeToConversion: number
}

export class PricingAnalyticsManager {
  /**
   * Create a standardized analytics event
   */
  static createAnalyticsEvent(eventData: AnalyticsEventData): AnalyticsEvent {
    return {
      organization_id: eventData.organizationId,
      session_id: eventData.sessionId,
      user_id: eventData.userId,
      event_type: this.mapEventType(eventData.eventType, eventData.pageType),
      page_type: eventData.pageType,
      plan_id: eventData.planId,
      price_point: eventData.pricePoint,
      currency: eventData.currency || 'USD',
      experiment_id: eventData.experimentId,
      variant_id: eventData.variantId,
      attribution_data: eventData.attributionData || {},
      event_data: {
        timestamp: new Date().toISOString(),
        ...eventData.eventData
      },
      created_at: new Date().toISOString()
    }
  }

  /**
   * Map generic event types to specific analytics event types
   */
  private static mapEventType(eventType: string, pageType: string): string {
    const eventTypeMap: Record<string, Record<string, string>> = {
      pricing: {
        view: 'pricing_view',
        click: 'plan_click',
        conversion: 'checkout_start',
        abandonment: 'checkout_cancel'
      },
      checkout: {
        view: 'checkout_start',
        conversion: 'checkout_complete',
        abandonment: 'checkout_cancel'
      }
    }

    return eventTypeMap[pageType]?.[eventType] || `${pageType}_${eventType}`
  }

  /**
   * Calculate conversion funnel metrics
   */
  static calculateConversionFunnel(events: AnalyticsEvent[]): ConversionFunnelStep[] {
    const steps = [
      { step: 'Pricing View', eventType: 'pricing_view' },
      { step: 'Plan Click', eventType: 'plan_click' },
      { step: 'Checkout Start', eventType: 'checkout_start' },
      { step: 'Checkout Complete', eventType: 'checkout_complete' }
    ]

    const userCounts = new Map<string, Set<string>>()

    // Count unique users for each step
    events.forEach(event => {
      const userId = event.user_id || event.session_id
      steps.forEach(step => {
        if (event.event_type === step.eventType) {
          if (!userCounts.has(step.eventType)) {
            userCounts.set(step.eventType, new Set())
          }
          userCounts.get(step.eventType)!.add(userId)
        }
      })
    })

    // Calculate conversion rates
    const funnelSteps: ConversionFunnelStep[] = []
    let previousCount = 0

    steps.forEach((step, index) => {
      const users = userCounts.get(step.eventType)?.size || 0
      const conversionRate = index === 0 ? 100 : previousCount > 0 ? (users / previousCount) * 100 : 0
      const dropoffRate = index === 0 ? 0 : 100 - conversionRate

      funnelSteps.push({
        step: step.step,
        eventType: step.eventType,
        users,
        conversionRate: Number(conversionRate.toFixed(2)),
        dropoffRate: Number(dropoffRate.toFixed(2))
      })

      if (index === 0) {
        previousCount = users
      } else {
        previousCount = users
      }
    })

    return funnelSteps
  }

  /**
   * Calculate experiment performance metrics
   */
  static calculateExperimentMetrics(
    events: AnalyticsEvent[],
    experimentId: string
  ): Map<string, ExperimentMetrics> {
    const variantMetrics = new Map<string, ExperimentMetrics>()

    // Group events by variant
    const variantEvents = new Map<string, AnalyticsEvent[]>()
    events
      .filter(event => event.experiment_id === experimentId)
      .forEach(event => {
        if (event.variant_id) {
          if (!variantEvents.has(event.variant_id)) {
            variantEvents.set(event.variant_id, [])
          }
          variantEvents.get(event.variant_id)!.push(event)
        }
      })

    // Calculate metrics for each variant
    variantEvents.forEach((eventList, variantId) => {
      const views = eventList.filter(e => e.event_type === 'pricing_view').length
      const conversions = eventList.filter(e => e.event_type === 'checkout_complete').length
      const conversionRate = views > 0 ? (conversions / views) * 100 : 0

      const revenue = eventList
        .filter(e => e.event_type === 'checkout_complete')
        .reduce((sum, e) => sum + (e.price_point || 0), 0)

      const averageOrderValue = conversions > 0 ? revenue / conversions : 0

      // Calculate bounce rate (users who only had one view)
      const userSessions = new Map<string, number>()
      eventList.forEach(event => {
        const userId = event.user_id || event.session_id
        userSessions.set(userId, (userSessions.get(userId) || 0) + 1)
      })

      const bounces = Array.from(userSessions.values()).filter(count => count === 1).length
      const bounceRate = userSessions.size > 0 ? (bounces / userSessions.size) * 100 : 0

      // Calculate average time to conversion
      const conversionTimes: number[] = []
      const userFirstView = new Map<string, Date>()
      const userConversion = new Map<string, Date>()

      eventList.forEach(event => {
        const userId = event.user_id || event.session_id
        const eventTime = new Date(event.created_at)

        if (event.event_type === 'pricing_view' && !userFirstView.has(userId)) {
          userFirstView.set(userId, eventTime)
        }
        if (event.event_type === 'checkout_complete') {
          userConversion.set(userId, eventTime)
        }
      })

      userConversion.forEach((conversionTime, userId) => {
        const firstViewTime = userFirstView.get(userId)
        if (firstViewTime) {
          const timeToConversion = conversionTime.getTime() - firstViewTime.getTime()
          conversionTimes.push(timeToConversion / 1000 / 60) // Convert to minutes
        }
      })

      const timeToConversion = conversionTimes.length > 0 
        ? conversionTimes.reduce((sum, time) => sum + time, 0) / conversionTimes.length
        : 0

      variantMetrics.set(variantId, {
        experimentId,
        variantId,
        views,
        conversions,
        conversionRate: Number(conversionRate.toFixed(2)),
        revenue,
        averageOrderValue: Number(averageOrderValue.toFixed(2)),
        bounceRate: Number(bounceRate.toFixed(2)),
        timeToConversion: Number(timeToConversion.toFixed(2))
      })
    })

    return variantMetrics
  }

  /**
   * Perform cohort analysis
   */
  static performCohortAnalysis(
    events: AnalyticsEvent[],
    cohortPeriod: 'weekly' | 'monthly' = 'monthly'
  ): CohortAnalysis[] {
    const cohorts = new Map<string, {
      users: Set<string>
      revenue: number
      firstPurchase: Map<string, Date>
      repeatPurchases: Set<string>
    }>()

    // Group events by cohort period
    events.forEach(event => {
      const eventDate = new Date(event.created_at)
      const cohortKey = this.getCohortKey(eventDate, cohortPeriod)
      const userId = event.user_id || event.session_id

      if (!cohorts.has(cohortKey)) {
        cohorts.set(cohortKey, {
          users: new Set(),
          revenue: 0,
          firstPurchase: new Map(),
          repeatPurchases: new Set()
        })
      }

      const cohort = cohorts.get(cohortKey)!
      cohort.users.add(userId)

      if (event.event_type === 'checkout_complete') {
        cohort.revenue += event.price_point || 0

        if (!cohort.firstPurchase.has(userId)) {
          cohort.firstPurchase.set(userId, eventDate)
        } else {
          cohort.repeatPurchases.add(userId)
        }
      }
    })

    // Calculate cohort metrics
    const cohortAnalysis: CohortAnalysis[] = []
    
    cohorts.forEach((cohortData, cohortKey) => {
      const totalUsers = cohortData.users.size
      const returningUsers = cohortData.repeatPurchases.size
      const retentionRate = totalUsers > 0 ? (returningUsers / totalUsers) * 100 : 0
      const purchasingUsers = cohortData.firstPurchase.size
      const averageOrderValue = purchasingUsers > 0 ? cohortData.revenue / purchasingUsers : 0

      cohortAnalysis.push({
        cohortPeriod: cohortKey,
        users: totalUsers,
        revenue: cohortData.revenue,
        retentionRate: Number(retentionRate.toFixed(2)),
        averageOrderValue: Number(averageOrderValue.toFixed(2))
      })
    })

    return cohortAnalysis.sort((a, b) => a.cohortPeriod.localeCompare(b.cohortPeriod))
  }

  /**
   * Generate cohort key based on date and period
   */
  private static getCohortKey(date: Date, period: 'weekly' | 'monthly'): string {
    if (period === 'weekly') {
      const year = date.getFullYear()
      const week = this.getWeekNumber(date)
      return `${year}-W${week.toString().padStart(2, '0')}`
    } else {
      const year = date.getFullYear()
      const month = date.getMonth() + 1
      return `${year}-${month.toString().padStart(2, '0')}`
    }
  }

  /**
   * Get week number for date
   */
  private static getWeekNumber(date: Date): number {
    const target = new Date(date.valueOf())
    const dayNr = (date.getDay() + 6) % 7
    target.setDate(target.getDate() - dayNr + 3)
    const firstThursday = target.valueOf()
    target.setMonth(0, 1)
    if (target.getDay() !== 4) {
      target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7)
    }
    return 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000)
  }

  /**
   * Calculate revenue attribution
   */
  static calculateRevenueAttribution(events: AnalyticsEvent[]): Map<string, {
    source: string
    revenue: number
    conversions: number
    averageOrderValue: number
  }> {
    const attribution = new Map<string, {
      source: string
      revenue: number
      conversions: number
      averageOrderValue: number
    }>()

    // Group conversions by attribution source
    events
      .filter(event => event.event_type === 'checkout_complete')
      .forEach(event => {
        const source = event.attribution_data?.utm_source || 'direct'
        
        if (!attribution.has(source)) {
          attribution.set(source, {
            source,
            revenue: 0,
            conversions: 0,
            averageOrderValue: 0
          })
        }

        const attr = attribution.get(source)!
        attr.revenue += event.price_point || 0
        attr.conversions += 1
      })

    // Calculate average order values
    attribution.forEach(attr => {
      attr.averageOrderValue = attr.conversions > 0 ? attr.revenue / attr.conversions : 0
    })

    return attribution
  }

  /**
   * Generate analytics insights
   */
  static generateInsights(events: AnalyticsEvent[]): {
    totalViews: number
    totalConversions: number
    overallConversionRate: number
    totalRevenue: number
    averageOrderValue: number
    topPerformingPlans: Array<{ planId: string; conversions: number; revenue: number }>
    conversionTrends: Array<{ date: string; conversions: number; revenue: number }>
  } {
    const totalViews = events.filter(e => e.event_type === 'pricing_view').length
    const conversions = events.filter(e => e.event_type === 'checkout_complete')
    const totalConversions = conversions.length
    const overallConversionRate = totalViews > 0 ? (totalConversions / totalViews) * 100 : 0
    const totalRevenue = conversions.reduce((sum, e) => sum + (e.price_point || 0), 0)
    const averageOrderValue = totalConversions > 0 ? totalRevenue / totalConversions : 0

    // Top performing plans
    const planPerformance = new Map<string, { conversions: number; revenue: number }>()
    conversions.forEach(event => {
      if (event.plan_id) {
        if (!planPerformance.has(event.plan_id)) {
          planPerformance.set(event.plan_id, { conversions: 0, revenue: 0 })
        }
        const perf = planPerformance.get(event.plan_id)!
        perf.conversions += 1
        perf.revenue += event.price_point || 0
      }
    })

    const topPerformingPlans = Array.from(planPerformance.entries())
      .map(([planId, perf]) => ({ planId, ...perf }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)

    // Conversion trends by day
    const dailyConversions = new Map<string, { conversions: number; revenue: number }>()
    conversions.forEach(event => {
      const date = new Date(event.created_at).toISOString().split('T')[0]
      if (!dailyConversions.has(date)) {
        dailyConversions.set(date, { conversions: 0, revenue: 0 })
      }
      const daily = dailyConversions.get(date)!
      daily.conversions += 1
      daily.revenue += event.price_point || 0
    })

    const conversionTrends = Array.from(dailyConversions.entries())
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => a.date.localeCompare(b.date))

    return {
      totalViews,
      totalConversions,
      overallConversionRate: Number(overallConversionRate.toFixed(2)),
      totalRevenue,
      averageOrderValue: Number(averageOrderValue.toFixed(2)),
      topPerformingPlans,
      conversionTrends
    }
  }
}