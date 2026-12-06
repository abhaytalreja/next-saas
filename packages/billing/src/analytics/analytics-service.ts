import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import { PricingAnalyticsManager } from '@nextsaas/database'
import type { 
  PricingAnalytics, 
  ConversionFunnelResult, 
  CohortAnalysisResult, 
  AttributionResult,
  RealtimeMetrics 
} from '@nextsaas/database'

export interface AnalyticsQuery {
  organizationId: string
  startDate?: Date
  endDate?: Date
  eventTypes?: string[]
  experimentIds?: string[]
  planIds?: string[]
  currencies?: string[]
  userIds?: string[]
  sessionIds?: string[]
  pageTypes?: string[]
  limit?: number
  offset?: number
}

export interface AnalyticsDashboardData {
  overview: {
    totalViews: number
    totalConversions: number
    totalRevenue: number
    averageConversionRate: number
    averageRevenuePerUser: number
    uniqueUsers: number
    uniqueSessions: number
    topConvertingPages: Array<{ page: string; conversions: number; rate: number }>
  }
  trends: {
    daily: Array<{ date: string; views: number; conversions: number; revenue: number }>
    weekly: Array<{ week: string; views: number; conversions: number; revenue: number }>
    monthly: Array<{ month: string; views: number; conversions: number; revenue: number }>
  }
  experiments: Array<{
    experimentId: string
    experimentName: string
    status: string
    variants: Array<{
      variantId: string
      variantName: string
      views: number
      conversions: number
      conversionRate: number
      revenue: number
      lift: number
      isSignificant: boolean
    }>
  }>
  attribution: AttributionResult[]
  geographic: Array<{ country: string; users: number; conversions: number; revenue: number }>
  deviceBreakdown: Array<{ device: string; users: number; conversionRate: number }>
}

export interface ConversionFunnelConfig {
  name: string
  steps: Array<{
    step: string
    name: string
    eventType: string
    description?: string
  }>
}

export class AnalyticsService {
  private supabase = getSupabaseBrowserClient()

  /**
   * Get analytics data based on query parameters
   */
  async getAnalytics(query: AnalyticsQuery): Promise<PricingAnalytics[]> {
    try {
      let supabaseQuery = this.supabase
        .from('pricing_analytics')
        .select('*')
        .eq('organization_id', query.organizationId)

      // Apply date filters
      if (query.startDate) {
        supabaseQuery = supabaseQuery.gte('timestamp', query.startDate.toISOString())
      }
      if (query.endDate) {
        supabaseQuery = supabaseQuery.lte('timestamp', query.endDate.toISOString())
      }

      // Apply other filters
      if (query.eventTypes && query.eventTypes.length > 0) {
        supabaseQuery = supabaseQuery.in('event_type', query.eventTypes)
      }
      if (query.experimentIds && query.experimentIds.length > 0) {
        supabaseQuery = supabaseQuery.in('experiment_id', query.experimentIds)
      }
      if (query.planIds && query.planIds.length > 0) {
        supabaseQuery = supabaseQuery.in('plan_id', query.planIds)
      }
      if (query.currencies && query.currencies.length > 0) {
        supabaseQuery = supabaseQuery.in('currency', query.currencies)
      }
      if (query.userIds && query.userIds.length > 0) {
        supabaseQuery = supabaseQuery.in('user_id', query.userIds)
      }
      if (query.sessionIds && query.sessionIds.length > 0) {
        supabaseQuery = supabaseQuery.in('session_id', query.sessionIds)
      }
      if (query.pageTypes && query.pageTypes.length > 0) {
        supabaseQuery = supabaseQuery.in('page_type', query.pageTypes)
      }

      // Apply pagination
      if (query.offset) {
        supabaseQuery = supabaseQuery.range(query.offset, (query.offset + (query.limit || 100)) - 1)
      } else if (query.limit) {
        supabaseQuery = supabaseQuery.limit(query.limit)
      }

      // Order by timestamp
      supabaseQuery = supabaseQuery.order('timestamp', { ascending: false })

      const { data, error } = await supabaseQuery

      if (error) {
        console.error('Error fetching analytics:', error)
        return []
      }

      return data || []

    } catch (error) {
      console.error('Error in getAnalytics:', error)
      return []
    }
  }

  /**
   * Get comprehensive dashboard data
   */
  async getDashboardData(
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<AnalyticsDashboardData> {
    try {
      const analytics = await this.getAnalytics({
        organizationId,
        startDate,
        endDate
      })

      // Calculate overview metrics
      const overview = this.calculateOverviewMetrics(analytics)
      
      // Calculate trends
      const trends = this.calculateTrends(analytics)
      
      // Get experiment data
      const experiments = await this.getExperimentAnalytics(organizationId, startDate, endDate)
      
      // Calculate attribution
      const attribution = PricingAnalyticsManager.analyzeAttribution(analytics)
      
      // Calculate geographic breakdown
      const geographic = this.calculateGeographicBreakdown(analytics)
      
      // Calculate device breakdown
      const deviceBreakdown = this.calculateDeviceBreakdown(analytics)

      return {
        overview,
        trends,
        experiments,
        attribution,
        geographic,
        deviceBreakdown
      }

    } catch (error) {
      console.error('Error getting dashboard data:', error)
      throw error
    }
  }

  /**
   * Get conversion funnel analysis
   */
  async getConversionFunnel(
    organizationId: string,
    funnelConfig: ConversionFunnelConfig,
    startDate?: Date,
    endDate?: Date,
    experimentId?: string
  ): Promise<ConversionFunnelResult[]> {
    try {
      const query: AnalyticsQuery = {
        organizationId,
        startDate,
        endDate
      }

      if (experimentId) {
        query.experimentIds = [experimentId]
      }

      const analytics = await this.getAnalytics(query)

      const funnelSteps = funnelConfig.steps.map((step, index) => ({
        step: step.step,
        name: step.name,
        order: index,
        eventType: step.eventType,
        description: step.description
      }))

      return PricingAnalyticsManager.calculateConversionFunnel(analytics, funnelSteps)

    } catch (error) {
      console.error('Error calculating conversion funnel:', error)
      return []
    }
  }

  /**
   * Get cohort analysis
   */
  async getCohortAnalysis(
    organizationId: string,
    cohortType: 'daily' | 'weekly' | 'monthly' = 'monthly',
    periods: number = 12,
    startDate?: Date,
    endDate?: Date
  ): Promise<CohortAnalysisResult[]> {
    try {
      const analytics = await this.getAnalytics({
        organizationId,
        startDate,
        endDate
      })

      return PricingAnalyticsManager.performCohortAnalysis(analytics, cohortType, periods)

    } catch (error) {
      console.error('Error performing cohort analysis:', error)
      return []
    }
  }

  /**
   * Get real-time metrics
   */
  async getRealtimeMetrics(
    organizationId: string,
    timeWindow: number = 1000 * 60 * 60 // 1 hour
  ): Promise<RealtimeMetrics> {
    try {
      const windowStart = new Date(Date.now() - timeWindow)
      
      const analytics = await this.getAnalytics({
        organizationId,
        startDate: windowStart
      })

      return PricingAnalyticsManager.generateRealtimeMetrics(analytics, timeWindow)

    } catch (error) {
      console.error('Error getting realtime metrics:', error)
      return {
        activeUsers: 0,
        activeSessions: 0,
        currentConversions: 0,
        revenueToday: 0,
        topPages: [],
        topExperiments: [],
        geographicDistribution: []
      }
    }
  }

  /**
   * Track custom event
   */
  async trackEvent(eventData: {
    organizationId: string
    sessionId: string
    userId?: string
    eventType: string
    pageType?: string
    planId?: string
    experimentId?: string
    variantId?: string
    currency?: string
    conversionValue?: number
    customData?: Record<string, any>
    attributionData?: Record<string, any>
  }): Promise<boolean> {
    try {
      const analyticsEvent = PricingAnalyticsManager.createAnalyticsEvent({
        organizationId: eventData.organizationId,
        sessionId: eventData.sessionId,
        userId: eventData.userId,
        pageType: eventData.pageType || 'unknown',
        eventType: eventData.eventType,
        planId: eventData.planId,
        experimentId: eventData.experimentId,
        variantId: eventData.variantId,
        currency: eventData.currency,
        conversionValue: eventData.conversionValue,
        attributionData: {
          ...eventData.attributionData,
          custom_data: eventData.customData
        }
      })

      const { error } = await this.supabase
        .from('pricing_analytics')
        .insert([analyticsEvent])

      return !error

    } catch (error) {
      console.error('Error tracking event:', error)
      return false
    }
  }

  /**
   * Get experiment analytics
   */
  private async getExperimentAnalytics(
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ) {
    try {
      // Get active experiments
      const { data: experiments } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('organization_id', organizationId)
        .neq('status', 'deleted')

      if (!experiments || experiments.length === 0) {
        return []
      }

      const experimentAnalytics = []

      for (const experiment of experiments) {
        const experimentData = await this.getAnalytics({
          organizationId,
          experimentIds: [experiment.id],
          startDate,
          endDate
        })

        // Group by variant
        const variantMetrics = new Map()
        experiment.variants.forEach((variant: any) => {
          variantMetrics.set(variant.id, {
            variantId: variant.id,
            variantName: variant.name,
            views: 0,
            conversions: 0,
            revenue: 0
          })
        })

        // Calculate metrics for each variant
        experimentData.forEach(event => {
          const variantId = event.variant_id || 'control'
          if (variantMetrics.has(variantId)) {
            const metrics = variantMetrics.get(variantId)
            
            if (event.event_type === 'view' || event.event_type === 'assignment') {
              metrics.views++
            }
            if (event.event_type === 'conversion') {
              metrics.conversions++
              metrics.revenue += event.conversion_value || 0
            }
          }
        })

        // Calculate conversion rates and lift
        const variants = Array.from(variantMetrics.values()).map((metrics: any) => {
          const conversionRate = metrics.views > 0 ? (metrics.conversions / metrics.views) * 100 : 0
          return {
            ...metrics,
            conversionRate
          }
        })

        // Calculate lift compared to control (first variant)
        const controlVariant = variants[0]
        const variantsWithLift = variants.map((variant, index) => {
          if (index === 0) {
            return { ...variant, lift: 0, isSignificant: false }
          }

          const liftData = PricingAnalyticsManager.calculateExperimentLift(
            { 
              views: controlVariant.views, 
              conversions: controlVariant.conversions, 
              revenue: controlVariant.revenue 
            },
            { 
              views: variant.views, 
              conversions: variant.conversions, 
              revenue: variant.revenue 
            }
          )

          return {
            ...variant,
            lift: liftData.conversionLift,
            isSignificant: liftData.isSignificant
          }
        })

        experimentAnalytics.push({
          experimentId: experiment.id,
          experimentName: experiment.name,
          status: experiment.status,
          variants: variantsWithLift
        })
      }

      return experimentAnalytics

    } catch (error) {
      console.error('Error getting experiment analytics:', error)
      return []
    }
  }

  /**
   * Calculate overview metrics
   */
  private calculateOverviewMetrics(analytics: PricingAnalytics[]) {
    const views = analytics.filter(e => e.event_type === 'view').length
    const conversions = analytics.filter(e => e.event_type === 'conversion').length
    const revenue = analytics
      .filter(e => e.event_type === 'conversion')
      .reduce((sum, e) => sum + (e.conversion_value || 0), 0)

    const uniqueUsers = new Set(analytics.filter(e => e.user_id).map(e => e.user_id)).size
    const uniqueSessions = new Set(analytics.map(e => e.session_id)).size

    const conversionRate = views > 0 ? (conversions / views) * 100 : 0
    const revenuePerUser = uniqueUsers > 0 ? revenue / uniqueUsers : 0

    // Top converting pages
    const pageConversions = new Map<string, { views: number; conversions: number }>()
    analytics.forEach(event => {
      if (!pageConversions.has(event.page_type)) {
        pageConversions.set(event.page_type, { views: 0, conversions: 0 })
      }
      const pageData = pageConversions.get(event.page_type)!
      
      if (event.event_type === 'view') {
        pageData.views++
      }
      if (event.event_type === 'conversion') {
        pageData.conversions++
      }
    })

    const topConvertingPages = Array.from(pageConversions.entries())
      .map(([page, data]) => ({
        page,
        conversions: data.conversions,
        rate: data.views > 0 ? (data.conversions / data.views) * 100 : 0
      }))
      .sort((a, b) => b.rate - a.rate)
      .slice(0, 5)

    return {
      totalViews: views,
      totalConversions: conversions,
      totalRevenue: revenue,
      averageConversionRate: conversionRate,
      averageRevenuePerUser: revenuePerUser,
      uniqueUsers,
      uniqueSessions,
      topConvertingPages
    }
  }

  /**
   * Calculate trends (daily, weekly, monthly)
   */
  private calculateTrends(analytics: PricingAnalytics[]) {
    const daily = this.groupByPeriod(analytics, 'daily')
    const weekly = this.groupByPeriod(analytics, 'weekly')
    const monthly = this.groupByPeriod(analytics, 'monthly')

    return { daily, weekly, monthly }
  }

  /**
   * Group analytics by time period
   */
  private groupByPeriod(analytics: PricingAnalytics[], period: 'daily' | 'weekly' | 'monthly') {
    const grouped = new Map<string, { views: number; conversions: number; revenue: number }>()

    analytics.forEach(event => {
      const date = new Date(event.timestamp)
      let key: string

      switch (period) {
        case 'daily':
          key = date.toISOString().split('T')[0]
          break
        case 'weekly':
          const weekStart = new Date(date)
          weekStart.setDate(date.getDate() - date.getDay())
          key = weekStart.toISOString().split('T')[0]
          break
        case 'monthly':
          key = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`
          break
      }

      if (!grouped.has(key)) {
        grouped.set(key, { views: 0, conversions: 0, revenue: 0 })
      }

      const data = grouped.get(key)!
      if (event.event_type === 'view') {
        data.views++
      }
      if (event.event_type === 'conversion') {
        data.conversions++
        data.revenue += event.conversion_value || 0
      }
    })

    return Array.from(grouped.entries())
      .map(([key, data]) => ({
        [period === 'daily' ? 'date' : period === 'weekly' ? 'week' : 'month']: key,
        ...data
      }))
      .sort((a, b) => {
        const aKey = period === 'daily' ? a.date : period === 'weekly' ? a.week : a.month
        const bKey = period === 'daily' ? b.date : period === 'weekly' ? b.week : b.month
        return aKey.localeCompare(bKey)
      })
  }

  /**
   * Calculate geographic breakdown
   */
  private calculateGeographicBreakdown(analytics: PricingAnalytics[]) {
    const geoData = new Map<string, { users: Set<string>; conversions: number; revenue: number }>()

    analytics.forEach(event => {
      const country = event.attribution_data?.country_code || 'unknown'
      
      if (!geoData.has(country)) {
        geoData.set(country, { users: new Set(), conversions: 0, revenue: 0 })
      }

      const data = geoData.get(country)!
      if (event.user_id) {
        data.users.add(event.user_id)
      }
      if (event.event_type === 'conversion') {
        data.conversions++
        data.revenue += event.conversion_value || 0
      }
    })

    return Array.from(geoData.entries())
      .map(([country, data]) => ({
        country,
        users: data.users.size,
        conversions: data.conversions,
        revenue: data.revenue
      }))
      .sort((a, b) => b.users - a.users)
      .slice(0, 10)
  }

  /**
   * Calculate device breakdown
   */
  private calculateDeviceBreakdown(analytics: PricingAnalytics[]) {
    const deviceData = new Map<string, { users: Set<string>; views: number; conversions: number }>()

    analytics.forEach(event => {
      const device = event.attribution_data?.device_type || 'unknown'
      
      if (!deviceData.has(device)) {
        deviceData.set(device, { users: new Set(), views: 0, conversions: 0 })
      }

      const data = deviceData.get(device)!
      if (event.user_id) {
        data.users.add(event.user_id)
      }
      if (event.event_type === 'view') {
        data.views++
      }
      if (event.event_type === 'conversion') {
        data.conversions++
      }
    })

    return Array.from(deviceData.entries())
      .map(([device, data]) => ({
        device,
        users: data.users.size,
        conversionRate: data.views > 0 ? (data.conversions / data.views) * 100 : 0
      }))
      .sort((a, b) => b.users - a.users)
  }
}