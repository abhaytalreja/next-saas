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
    
    const dashboardData = await analyticsService.getDashboardData(
      organizationId,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    )

    return NextResponse.json({
      success: true,
      data: dashboardData
    })

  } catch (error) {
    console.error('Error fetching dashboard data:', error)
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Get authenticated user (optional for tracking)
    const { data: { user } } = await supabase.auth.getUser()

    const body = await request.json()
    const {
      organizationId,
      sessionId,
      userId,
      eventType,
      pageType,
      planId,
      experimentId,
      variantId,
      currency,
      conversionValue,
      customData,
      attributionData
    } = body

    if (!organizationId || !sessionId || !eventType) {
      return NextResponse.json(
        { error: 'Missing required fields: organizationId, sessionId, eventType' },
        { status: 400 }
      )
    }

    const analyticsService = new AnalyticsService()
    
    // Enhance attribution data with request headers
    const enhancedAttributionData = {
      ...attributionData,
      ip_address: request.headers.get('x-forwarded-for') || 
                  request.headers.get('x-real-ip') || 
                  request.ip,
      user_agent: request.headers.get('user-agent'),
      accept_language: request.headers.get('accept-language'),
      timestamp: new Date().toISOString()
    }

    const success = await analyticsService.trackEvent({
      organizationId,
      sessionId,
      userId: userId || user?.id,
      eventType,
      pageType,
      planId,
      experimentId,
      variantId,
      currency,
      conversionValue,
      customData,
      attributionData: enhancedAttributionData
    })

    if (!success) {
      return NextResponse.json(
        { error: 'Failed to track event' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Event tracked successfully'
    })

  } catch (error) {
    console.error('Error tracking analytics event:', error)
    return NextResponse.json(
      { error: 'Failed to track event' },
      { status: 500 }
    )
  }
}