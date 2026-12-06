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
    const cohortType = searchParams.get('cohortType') as 'daily' | 'weekly' | 'monthly' || 'monthly'
    const periods = parseInt(searchParams.get('periods') || '12')
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')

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
    
    const cohortData = await analyticsService.getCohortAnalysis(
      organizationId,
      cohortType,
      periods,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    )

    // Calculate summary metrics
    const summary = {
      totalCohorts: cohortData.length,
      totalUsers: cohortData.reduce((sum, cohort) => sum + cohort.totalUsers, 0),
      totalRevenue: cohortData.reduce((sum, cohort) => sum + cohort.totalRevenue, 0),
      averageRevenuePerUser: cohortData.length > 0 ? 
        cohortData.reduce((sum, cohort) => sum + cohort.revenuePerUser, 0) / cohortData.length : 0,
      cohortType,
      periods
    }

    return NextResponse.json({
      success: true,
      cohorts: cohortData,
      summary
    })

  } catch (error) {
    console.error('Error generating cohort analysis:', error)
    return NextResponse.json(
      { error: 'Failed to generate cohort analysis' },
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
      cohortType = 'monthly',
      periods = 12,
      startDate,
      endDate,
      segmentBy
    } = body

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId' },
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
    
    // Get cohort analysis
    const cohortData = await analyticsService.getCohortAnalysis(
      organizationId,
      cohortType,
      periods,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    )

    // If segmentation is requested, get additional segmented data
    let segmentedData = null
    if (segmentBy) {
      // This would be implemented based on segmentation needs
      // For now, return basic segmentation by plan or experiment
      segmentedData = await getSegmentedCohortData(
        analyticsService,
        organizationId,
        segmentBy,
        cohortType,
        periods,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined
      )
    }

    // Calculate retention trends
    const retentionTrends = calculateRetentionTrends(cohortData)

    return NextResponse.json({
      success: true,
      cohorts: cohortData,
      segmentedData,
      retentionTrends,
      analysis: {
        cohortType,
        periods,
        totalCohorts: cohortData.length,
        bestPerformingCohort: findBestPerformingCohort(cohortData),
        worstPerformingCohort: findWorstPerformingCohort(cohortData),
        averageRetentionByPeriod: calculateAverageRetention(cohortData)
      }
    })

  } catch (error) {
    console.error('Error generating advanced cohort analysis:', error)
    return NextResponse.json(
      { error: 'Failed to generate cohort analysis' },
      { status: 500 }
    )
  }
}

// Helper functions
async function getSegmentedCohortData(
  analyticsService: AnalyticsService,
  organizationId: string,
  segmentBy: string,
  cohortType: 'daily' | 'weekly' | 'monthly',
  periods: number,
  startDate?: Date,
  endDate?: Date
) {
  try {
    // This is a simplified implementation
    // In a real system, you'd want more sophisticated segmentation
    
    if (segmentBy === 'plan') {
      // Get analytics data and segment by plan
      const analytics = await analyticsService.getAnalytics({
        organizationId,
        startDate,
        endDate
      })

      // Group by plan and run cohort analysis for each
      const planSegments = new Map()
      analytics.forEach(event => {
        const planId = event.plan_id || 'unknown'
        if (!planSegments.has(planId)) {
          planSegments.set(planId, [])
        }
        planSegments.get(planId).push(event)
      })

      const segmentedResults = []
      for (const [planId, planEvents] of planSegments.entries()) {
        // This would need the full cohort analysis implementation
        // For now, return basic metrics
        segmentedResults.push({
          segment: planId,
          segmentType: 'plan',
          users: new Set(planEvents.filter((e: any) => e.user_id).map((e: any) => e.user_id)).size,
          events: planEvents.length
        })
      }

      return segmentedResults
    }

    return null
  } catch (error) {
    console.error('Error getting segmented cohort data:', error)
    return null
  }
}

function calculateRetentionTrends(cohortData: any[]) {
  // Calculate overall retention trends across cohorts
  const trends = {
    period1: 0,
    period2: 0,
    period3: 0,
    period6: 0,
    period12: 0
  }

  if (cohortData.length === 0) return trends

  cohortData.forEach(cohort => {
    const periods = Object.keys(cohort.retentionRates).sort()
    if (periods.length > 0) trends.period1 += cohort.retentionRates[periods[0]] || 0
    if (periods.length > 1) trends.period2 += cohort.retentionRates[periods[1]] || 0
    if (periods.length > 2) trends.period3 += cohort.retentionRates[periods[2]] || 0
    if (periods.length > 5) trends.period6 += cohort.retentionRates[periods[5]] || 0
    if (periods.length > 11) trends.period12 += cohort.retentionRates[periods[11]] || 0
  })

  const count = cohortData.length
  return {
    period1: trends.period1 / count,
    period2: trends.period2 / count,
    period3: trends.period3 / count,
    period6: trends.period6 / count,
    period12: trends.period12 / count
  }
}

function findBestPerformingCohort(cohortData: any[]) {
  if (cohortData.length === 0) return null
  
  return cohortData.reduce((best, current) => 
    current.revenuePerUser > best.revenuePerUser ? current : best
  )
}

function findWorstPerformingCohort(cohortData: any[]) {
  if (cohortData.length === 0) return null
  
  return cohortData.reduce((worst, current) => 
    current.revenuePerUser < worst.revenuePerUser ? current : worst
  )
}

function calculateAverageRetention(cohortData: any[]) {
  const allRetentionPeriods = new Set()
  cohortData.forEach(cohort => {
    Object.keys(cohort.retentionRates).forEach(period => {
      allRetentionPeriods.add(period)
    })
  })

  const averageRetention: Record<string, number> = {}
  
  allRetentionPeriods.forEach(period => {
    const rates = cohortData
      .map(cohort => cohort.retentionRates[period])
      .filter(rate => rate !== undefined)
    
    if (rates.length > 0) {
      averageRetention[period] = rates.reduce((sum, rate) => sum + rate, 0) / rates.length
    }
  })

  return averageRetention
}