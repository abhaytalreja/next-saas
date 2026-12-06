import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { adminMiddleware } from '@/middleware/admin-middleware'

/**
 * Admin Pricing Analytics API
 * Provides insights and metrics for pricing optimization
 */

export async function GET(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const { searchParams } = new URL(request.url)
    const supabase = getSupabaseRouteHandlerClient()
    
    const type = searchParams.get('type') || 'overview'
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const experimentId = searchParams.get('experimentId')
    const currency = searchParams.get('currency') || 'USD'

    const dateFilter = buildDateFilter(startDate, endDate)

    switch (type) {
      case 'overview':
        return await getOverviewAnalytics(supabase, dateFilter, currency)
      case 'experiments':
        return await getExperimentAnalytics(supabase, dateFilter, experimentId)
      case 'funnel':
        return await getFunnelAnalytics(supabase, dateFilter)
      case 'conversion':
        return await getConversionAnalytics(supabase, dateFilter)
      case 'revenue':
        return await getRevenueAnalytics(supabase, dateFilter, currency)
      case 'cohort':
        return await getCohortAnalytics(supabase, dateFilter)
      default:
        return NextResponse.json(
          { error: 'Invalid analytics type' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Admin pricing analytics API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Analytics functions
async function getOverviewAnalytics(supabase: any, dateFilter: string, currency: string) {
  try {
    // Total pricing page views
    const { count: totalViews } = await supabase
      .from('pricing_analytics_events')
      .select('*', { count: 'exact', head: true })
      .eq('event_type', 'pricing_view')
      .filter('created_at', 'gte', dateFilter)

    // Total conversions
    const { count: totalConversions } = await supabase
      .from('pricing_analytics_events')
      .select('*', { count: 'exact', head: true })
      .eq('event_type', 'conversion')
      .filter('created_at', 'gte', dateFilter)

    // Revenue from conversions
    const { data: revenueData } = await supabase
      .from('pricing_analytics_events')
      .select('value')
      .eq('event_type', 'conversion')
      .eq('currency', currency)
      .filter('created_at', 'gte', dateFilter)
      .not('value', 'is', null)

    const totalRevenue = revenueData?.reduce((sum: number, item: any) => 
      sum + (item.value || 0), 0) || 0

    // Plan popularity
    const { data: planPopularity } = await supabase
      .from('pricing_analytics_events')
      .select('plan_id')
      .eq('event_type', 'plan_click')
      .filter('created_at', 'gte', dateFilter)
      .not('plan_id', 'is', null)

    const planStats = planPopularity?.reduce((acc: any, item: any) => {
      acc[item.plan_id] = (acc[item.plan_id] || 0) + 1
      return acc
    }, {}) || {}

    // Get plan names
    const planIds = Object.keys(planStats)
    const { data: plans } = await supabase
      .from('plans')
      .select('id, name')
      .in('id', planIds)

    const planPopularityWithNames = plans?.map((plan: any) => ({
      id: plan.id,
      name: plan.name,
      clicks: planStats[plan.id] || 0
    })) || []

    // Conversion rate over time (daily)
    const { data: dailyStats } = await supabase.rpc('get_daily_pricing_stats', {
      start_date: dateFilter,
      end_date: new Date().toISOString()
    })

    return NextResponse.json({
      overview: {
        totalViews: totalViews || 0,
        totalConversions: totalConversions || 0,
        conversionRate: totalViews ? (totalConversions || 0) / totalViews : 0,
        totalRevenue,
        averageRevenuePerConversion: totalConversions ? totalRevenue / totalConversions : 0
      },
      planPopularity: planPopularityWithNames,
      dailyStats: dailyStats || []
    })

  } catch (error) {
    console.error('Error getting overview analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get overview analytics' },
      { status: 500 }
    )
  }
}

async function getExperimentAnalytics(supabase: any, dateFilter: string, experimentId?: string | null) {
  try {
    let experimentsQuery = supabase
      .from('pricing_experiments')
      .select(`
        *,
        pricing_experiment_assignments(count),
        pricing_analytics_events(count)
      `)
      .filter('created_at', 'gte', dateFilter)

    if (experimentId) {
      experimentsQuery = experimentsQuery.eq('id', experimentId)
    }

    const { data: experiments } = await experimentsQuery

    const experimentStats = await Promise.all(
      (experiments || []).map(async (experiment: any) => {
        // Get variant performance
        const { data: variantData } = await supabase
          .from('pricing_experiment_assignments')
          .select('variant_id, converted_at, conversion_value')
          .eq('experiment_id', experiment.id)

        const variantStats = variantData?.reduce((acc: any, assignment: any) => {
          const variantId = assignment.variant_id
          if (!acc[variantId]) {
            acc[variantId] = {
              assignments: 0,
              conversions: 0,
              revenue: 0
            }
          }
          
          acc[variantId].assignments++
          if (assignment.converted_at) {
            acc[variantId].conversions++
            acc[variantId].revenue += assignment.conversion_value || 0
          }
          
          return acc
        }, {}) || {}

        // Calculate statistical significance
        const variants = Object.keys(variantStats)
        let significance = null
        
        if (variants.length === 2) {
          significance = calculateStatisticalSignificance(
            variantStats[variants[0]],
            variantStats[variants[1]]
          )
        }

        return {
          ...experiment,
          variantStats,
          significance
        }
      })
    )

    return NextResponse.json({
      experiments: experimentStats
    })

  } catch (error) {
    console.error('Error getting experiment analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get experiment analytics' },
      { status: 500 }
    )
  }
}

async function getFunnelAnalytics(supabase: any, dateFilter: string) {
  try {
    // Define funnel steps
    const funnelSteps = [
      'pricing_view',
      'plan_click', 
      'checkout_start',
      'conversion'
    ]

    const funnelData = await Promise.all(
      funnelSteps.map(async (step, index) => {
        const { count } = await supabase
          .from('pricing_analytics_events')
          .select('*', { count: 'exact', head: true })
          .eq('event_type', step)
          .filter('created_at', 'gte', dateFilter)

        return {
          step,
          stepNumber: index + 1,
          count: count || 0,
          dropoffRate: 0 // Will be calculated below
        }
      })
    )

    // Calculate dropoff rates
    for (let i = 1; i < funnelData.length; i++) {
      const previousStep = funnelData[i - 1]
      const currentStep = funnelData[i]
      
      if (previousStep.count > 0) {
        currentStep.dropoffRate = 1 - (currentStep.count / previousStep.count)
      }
    }

    return NextResponse.json({
      funnel: funnelData
    })

  } catch (error) {
    console.error('Error getting funnel analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get funnel analytics' },
      { status: 500 }
    )
  }
}

async function getConversionAnalytics(supabase: any, dateFilter: string) {
  try {
    // Conversion by plan
    const { data: conversionsByPlan } = await supabase
      .from('pricing_analytics_events') 
      .select('plan_id')
      .eq('event_type', 'conversion')
      .filter('created_at', 'gte', dateFilter)
      .not('plan_id', 'is', null)

    const planConversions = conversionsByPlan?.reduce((acc: any, item: any) => {
      acc[item.plan_id] = (acc[item.plan_id] || 0) + 1
      return acc
    }, {}) || {}

    // Get plan names
    const planIds = Object.keys(planConversions)
    const { data: plans } = await supabase
      .from('plans')
      .select('id, name, price_monthly, price_yearly')
      .in('id', planIds)

    const conversionsByPlanWithNames = plans?.map((plan: any) => ({
      ...plan,
      conversions: planConversions[plan.id] || 0
    })) || []

    // Conversion by traffic source
    const { data: conversionsBySource } = await supabase.rpc('get_conversions_by_source', {
      start_date: dateFilter
    })

    // Time to conversion distribution
    const { data: timeToConversion } = await supabase.rpc('get_time_to_conversion', {
      start_date: dateFilter
    })

    return NextResponse.json({
      conversionsByPlan: conversionsByPlanWithNames,
      conversionsBySource: conversionsBySource || [],
      timeToConversion: timeToConversion || []
    })

  } catch (error) {
    console.error('Error getting conversion analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get conversion analytics' },
      { status: 500 }
    )
  }
}

async function getRevenueAnalytics(supabase: any, dateFilter: string, currency: string) {
  try {
    // Revenue over time
    const { data: revenueOverTime } = await supabase.rpc('get_revenue_over_time', {
      start_date: dateFilter,
      target_currency: currency
    })

    // Revenue by plan
    const { data: revenueByPlan } = await supabase.rpc('get_revenue_by_plan', {
      start_date: dateFilter,
      target_currency: currency
    })

    // Monthly recurring revenue (MRR) trend
    const { data: mrrTrend } = await supabase.rpc('get_mrr_trend', {
      start_date: dateFilter,
      target_currency: currency
    })

    return NextResponse.json({
      revenueOverTime: revenueOverTime || [],
      revenueByPlan: revenueByPlan || [],
      mrrTrend: mrrTrend || []
    })

  } catch (error) {
    console.error('Error getting revenue analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get revenue analytics' },
      { status: 500 }
    )
  }
}

async function getCohortAnalytics(supabase: any, dateFilter: string) {
  try {
    // User cohort analysis based on when they first viewed pricing
    const { data: cohortData } = await supabase.rpc('get_pricing_cohort_analysis', {
      start_date: dateFilter
    })

    return NextResponse.json({
      cohorts: cohortData || []
    })

  } catch (error) {
    console.error('Error getting cohort analytics:', error)
    return NextResponse.json(
      { error: 'Failed to get cohort analytics' },
      { status: 500 }
    )
  }
}

// Helper functions
function buildDateFilter(startDate?: string | null, endDate?: string | null): string {
  if (startDate) {
    return startDate
  }
  
  // Default to last 30 days
  const thirtyDaysAgo = new Date()
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
  return thirtyDaysAgo.toISOString()
}

function calculateStatisticalSignificance(variantA: any, variantB: any): {
  isSignificant: boolean
  confidence: number
  pValue: number
} {
  // Simple z-test for conversion rate difference
  const rateA = variantA.assignments > 0 ? variantA.conversions / variantA.assignments : 0
  const rateB = variantB.assignments > 0 ? variantB.conversions / variantB.assignments : 0
  
  const n1 = variantA.assignments
  const n2 = variantB.assignments
  
  if (n1 < 30 || n2 < 30) {
    return {
      isSignificant: false,
      confidence: 0,
      pValue: 1
    }
  }
  
  const pooledRate = (variantA.conversions + variantB.conversions) / (n1 + n2)
  const se = Math.sqrt(pooledRate * (1 - pooledRate) * (1/n1 + 1/n2))
  
  if (se === 0) {
    return {
      isSignificant: false,
      confidence: 0,
      pValue: 1
    }
  }
  
  const zScore = Math.abs(rateA - rateB) / se
  const pValue = 2 * (1 - normalCDF(Math.abs(zScore)))
  
  return {
    isSignificant: pValue < 0.05,
    confidence: (1 - pValue) * 100,
    pValue
  }
}

function normalCDF(x: number): number {
  // Approximation of standard normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(x))
  const d = 0.3989423 * Math.exp(-x * x / 2)
  const prob = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
  
  return x > 0 ? 1 - prob : prob
}