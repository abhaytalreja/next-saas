import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Get authenticated user (optional for analytics)
    const { data: { user } } = await supabase.auth.getUser()

    const body = await request.json()
    const {
      organizationId,
      sessionId,
      userId,
      eventType,
      experimentId,
      variantId,
      planId,
      currency = 'USD',
      conversionValue,
      pageType = 'unknown',
      attributionData = {},
      data = {},
      timestamp
    } = body

    if (!organizationId || !sessionId || !eventType) {
      return NextResponse.json(
        { error: 'Missing required fields: organizationId, sessionId, eventType' },
        { status: 400 }
      )
    }

    // Prepare analytics record
    const analyticsRecord = {
      organization_id: organizationId,
      user_id: userId || user?.id,
      session_id: sessionId,
      event_type: eventType,
      page_type: pageType,
      experiment_id: experimentId,
      variant_id: variantId,
      plan_id: planId,
      currency: currency.toUpperCase(),
      conversion_value: conversionValue,
      timestamp: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString(),
      attribution_data: {
        ...attributionData,
        user_agent: request.headers.get('user-agent'),
        ip_address: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip'),
        ...data
      }
    }

    // Insert analytics record
    const { error } = await supabase
      .from('pricing_analytics')
      .insert([analyticsRecord])

    if (error) {
      console.error('Error inserting analytics record:', error)
      return NextResponse.json(
        { error: 'Failed to track event' },
        { status: 500 }
      )
    }

    // If this is a conversion event, also update experiment metrics
    if (eventType === 'conversion' && experimentId && variantId) {
      try {
        // Update experiment conversion counts (this could be done via a database function)
        await supabase.rpc('increment_experiment_conversion', {
          p_experiment_id: experimentId,
          p_variant_id: variantId,
          p_conversion_value: conversionValue || 0
        })
      } catch (rpcError) {
        // Log error but don't fail the request
        console.error('Error updating experiment metrics:', rpcError)
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Event tracked successfully',
      eventId: analyticsRecord.timestamp // Use timestamp as a simple ID
    })

  } catch (error) {
    console.error('Error tracking analytics event:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    const searchParams = request.nextUrl.searchParams
    
    // Verify authentication for analytics access
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const organizationId = searchParams.get('organizationId')
    const experimentId = searchParams.get('experimentId')
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const eventTypes = searchParams.get('eventTypes')?.split(',')
    const limit = parseInt(searchParams.get('limit') || '100')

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

    // Build query
    let query = supabase
      .from('pricing_analytics')
      .select('*')
      .eq('organization_id', organizationId)
      .order('timestamp', { ascending: false })
      .limit(limit)

    if (experimentId) {
      query = query.eq('experiment_id', experimentId)
    }

    if (startDate) {
      query = query.gte('timestamp', new Date(startDate).toISOString())
    }

    if (endDate) {
      query = query.lte('timestamp', new Date(endDate).toISOString())
    }

    if (eventTypes && eventTypes.length > 0) {
      query = query.in('event_type', eventTypes)
    }

    const { data: analytics, error } = await query

    if (error) {
      console.error('Error fetching analytics:', error)
      return NextResponse.json(
        { error: 'Failed to fetch analytics' },
        { status: 500 }
      )
    }

    // Calculate summary metrics
    const summary = {
      totalEvents: analytics?.length || 0,
      eventTypes: analytics?.reduce((acc: Record<string, number>, event) => {
        acc[event.event_type] = (acc[event.event_type] || 0) + 1
        return acc
      }, {}) || {},
      totalRevenue: analytics?.filter(e => e.event_type === 'conversion')
        .reduce((sum, e) => sum + (e.conversion_value || 0), 0) || 0,
      uniqueSessions: new Set(analytics?.map(e => e.session_id) || []).size,
      experiments: analytics?.filter(e => e.experiment_id)
        .reduce((acc: Record<string, any>, event) => {
          if (!acc[event.experiment_id]) {
            acc[event.experiment_id] = {
              variants: {},
              totalEvents: 0
            }
          }
          acc[event.experiment_id].totalEvents++
          if (event.variant_id) {
            acc[event.experiment_id].variants[event.variant_id] = 
              (acc[event.experiment_id].variants[event.variant_id] || 0) + 1
          }
          return acc
        }, {}) || {}
    }

    return NextResponse.json({
      success: true,
      analytics: analytics || [],
      summary,
      pagination: {
        limit,
        hasMore: (analytics?.length || 0) === limit
      }
    })

  } catch (error) {
    console.error('Error fetching analytics:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}