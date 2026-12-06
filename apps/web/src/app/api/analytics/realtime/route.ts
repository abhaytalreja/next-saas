import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { AnalyticsService } from '@nextsaas/billing'

export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    const searchParams = request.nextUrl.searchParams
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const organizationId = searchParams.get('organizationId')
    const timeWindow = parseInt(searchParams.get('timeWindow') || (1000 * 60 * 60).toString()) // 1 hour default

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId parameter' },
        { status: 400 }
      )
    }

    // Check user access to organization
    const { data: orgAccess } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', user.id)
      .single()

    if (!orgAccess) {
      return NextResponse.json({ error: 'Access denied to organization' }, { status: 403 })
    }

    const analyticsService = new AnalyticsService()
    
    // Get real-time metrics
    const realtimeMetrics = await analyticsService.getRealtimeMetrics(organizationId, timeWindow)

    // Get recent events for activity feed
    const recentEvents = await analyticsService.getAnalytics({
      organizationId,
      startDate: new Date(Date.now() - timeWindow),
      limit: 50
    })

    // Calculate additional real-time insights
    const insights = calculateRealtimeInsights(recentEvents, timeWindow)

    return NextResponse.json({
      success: true,
      metrics: realtimeMetrics,
      recentEvents: recentEvents.slice(0, 20), // Last 20 events for activity feed
      insights,
      timeWindow,
      lastUpdated: new Date().toISOString()
    })

  } catch (error) {
    console.error('Error fetching realtime analytics:', error)
    return NextResponse.json(
      { error: 'Failed to fetch realtime analytics' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const {
      organizationId,
      alertConfigs
    } = body

    if (!organizationId || !alertConfigs) {
      return NextResponse.json(
        { error: 'Missing organizationId or alertConfigs' },
        { status: 400 }
      )
    }

    // Check user access to organization
    const { data: orgAccess } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', user.id)
      .single()

    if (!orgAccess || orgAccess.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    // Save alert configurations
    const { error: saveError } = await supabase
      .from('analytics_alert_configs')
      .upsert({
        organization_id: organizationId,
        user_id: user.id,
        alert_configs: alertConfigs,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'organization_id,user_id'
      })

    if (saveError) {
      console.error('Error saving alert configs:', saveError)
      return NextResponse.json(
        { error: 'Failed to save alert configurations' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Alert configurations saved'
    })

  } catch (error) {
    console.error('Error saving realtime alert configs:', error)
    return NextResponse.json(
      { error: 'Failed to save alert configurations' },
      { status: 500 }
    )
  }
}

function calculateRealtimeInsights(events: any[], timeWindow: number) {
  const now = Date.now()
  const windowStart = now - timeWindow
  
  // Calculate trends compared to previous period
  const currentPeriodEvents = events.filter(e => 
    new Date(e.timestamp).getTime() >= windowStart
  )
  
  const previousPeriodStart = windowStart - timeWindow
  const previousPeriodEvents = events.filter(e => {
    const eventTime = new Date(e.timestamp).getTime()
    return eventTime >= previousPeriodStart && eventTime < windowStart
  })

  const currentViews = currentPeriodEvents.filter(e => e.event_type === 'view').length
  const previousViews = previousPeriodEvents.filter(e => e.event_type === 'view').length
  const viewsTrend = previousViews > 0 ? ((currentViews - previousViews) / previousViews) * 100 : 0

  const currentConversions = currentPeriodEvents.filter(e => e.event_type === 'conversion').length
  const previousConversions = previousPeriodEvents.filter(e => e.event_type === 'conversion').length
  const conversionsTrend = previousConversions > 0 ? 
    ((currentConversions - previousConversions) / previousConversions) * 100 : 0

  const currentRevenue = currentPeriodEvents
    .filter(e => e.event_type === 'conversion')
    .reduce((sum, e) => sum + (e.conversion_value || 0), 0)
  
  const previousRevenue = previousPeriodEvents
    .filter(e => e.event_type === 'conversion')
    .reduce((sum, e) => sum + (e.conversion_value || 0), 0)
  
  const revenueTrend = previousRevenue > 0 ? 
    ((currentRevenue - previousRevenue) / previousRevenue) * 100 : 0

  // Top performing pages/experiments in current period
  const pagePerformance = new Map()
  const experimentPerformance = new Map()

  currentPeriodEvents.forEach(event => {
    // Page performance
    if (!pagePerformance.has(event.page_type)) {
      pagePerformance.set(event.page_type, { views: 0, conversions: 0 })
    }
    const pageData = pagePerformance.get(event.page_type)
    if (event.event_type === 'view') pageData.views++
    if (event.event_type === 'conversion') pageData.conversions++

    // Experiment performance
    if (event.experiment_id) {
      if (!experimentPerformance.has(event.experiment_id)) {
        experimentPerformance.set(event.experiment_id, { 
          views: 0, 
          conversions: 0, 
          variants: new Set() 
        })
      }
      const expData = experimentPerformance.get(event.experiment_id)
      if (event.event_type === 'view') expData.views++
      if (event.event_type === 'conversion') expData.conversions++
      if (event.variant_id) expData.variants.add(event.variant_id)
    }
  })

  // Convert to sorted arrays
  const topPages = Array.from(pagePerformance.entries())
    .map(([page, data]) => ({
      page,
      views: data.views,
      conversions: data.conversions,
      conversionRate: data.views > 0 ? (data.conversions / data.views) * 100 : 0
    }))
    .sort((a, b) => b.conversionRate - a.conversionRate)
    .slice(0, 5)

  const topExperiments = Array.from(experimentPerformance.entries())
    .map(([experimentId, data]) => ({
      experimentId,
      views: data.views,
      conversions: data.conversions,
      conversionRate: data.views > 0 ? (data.conversions / data.views) * 100 : 0,
      variantCount: data.variants.size
    }))
    .sort((a, b) => b.conversionRate - a.conversionRate)
    .slice(0, 3)

  // Traffic quality indicators
  const uniqueUsers = new Set(
    currentPeriodEvents
      .filter(e => e.user_id)
      .map(e => e.user_id)
  ).size

  const uniqueSessions = new Set(
    currentPeriodEvents.map(e => e.session_id)
  ).size

  const averageSessionEvents = uniqueSessions > 0 ? 
    currentPeriodEvents.length / uniqueSessions : 0

  // Bounce rate approximation (sessions with only 1 event)
  const sessionEventCounts = new Map()
  currentPeriodEvents.forEach(event => {
    sessionEventCounts.set(
      event.session_id, 
      (sessionEventCounts.get(event.session_id) || 0) + 1
    )
  })
  
  const singleEventSessions = Array.from(sessionEventCounts.values())
    .filter(count => count === 1).length
  
  const bounceRate = uniqueSessions > 0 ? 
    (singleEventSessions / uniqueSessions) * 100 : 0

  return {
    trends: {
      views: {
        current: currentViews,
        previous: previousViews,
        change: viewsTrend,
        trending: viewsTrend > 5 ? 'up' : viewsTrend < -5 ? 'down' : 'stable'
      },
      conversions: {
        current: currentConversions,
        previous: previousConversions,
        change: conversionsTrend,
        trending: conversionsTrend > 5 ? 'up' : conversionsTrend < -5 ? 'down' : 'stable'
      },
      revenue: {
        current: currentRevenue,
        previous: previousRevenue,
        change: revenueTrend,
        trending: revenueTrend > 5 ? 'up' : revenueTrend < -5 ? 'down' : 'stable'
      }
    },
    performance: {
      topPages,
      topExperiments,
      trafficQuality: {
        uniqueUsers,
        uniqueSessions,
        averageSessionEvents: Math.round(averageSessionEvents * 100) / 100,
        bounceRate: Math.round(bounceRate * 100) / 100
      }
    },
    alerts: generateAlerts(currentPeriodEvents, {
      viewsTrend,
      conversionsTrend,
      revenueTrend,
      bounceRate
    })
  }
}

function generateAlerts(events: any[], metrics: any) {
  const alerts = []

  // Alert conditions
  if (metrics.conversionsTrend < -20) {
    alerts.push({
      type: 'warning',
      message: `Conversions dropped by ${Math.abs(metrics.conversionsTrend).toFixed(1)}%`,
      severity: 'high'
    })
  }

  if (metrics.bounceRate > 80) {
    alerts.push({
      type: 'warning',
      message: `High bounce rate: ${metrics.bounceRate.toFixed(1)}%`,
      severity: 'medium'
    })
  }

  if (metrics.revenueTrend > 50) {
    alerts.push({
      type: 'success',
      message: `Revenue spike: +${metrics.revenueTrend.toFixed(1)}%`,
      severity: 'low'
    })
  }

  // Check for unusual experiment performance
  const experimentEvents = events.filter(e => e.experiment_id)
  if (experimentEvents.length > 0) {
    const experimentConversions = experimentEvents.filter(e => e.event_type === 'conversion')
    if (experimentConversions.length > 10) {
      alerts.push({
        type: 'info',
        message: `High experiment activity: ${experimentConversions.length} conversions`,
        severity: 'low'
      })
    }
  }

  return alerts
}