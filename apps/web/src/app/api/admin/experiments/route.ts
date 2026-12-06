import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { ExperimentOrchestrator } from '@nextsaas/billing'

export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    const searchParams = request.nextUrl.searchParams
    const organizationId = searchParams.get('organizationId')
    
    // Verify admin authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check admin permissions
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId parameter' },
        { status: 400 }
      )
    }

    // Get all experiments for the organization
    const { data: experiments, error } = await supabase
      .from('pricing_experiments')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching experiments:', error)
      return NextResponse.json(
        { error: 'Failed to fetch experiments' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      experiments: experiments || []
    })

  } catch (error) {
    console.error('Error in experiments GET:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Verify admin authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check admin permissions
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('user_id', user.id)
      .single()

    if (profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const {
      organizationId,
      name,
      description,
      experimentType = 'pricing',
      startDate,
      endDate,
      confidenceLevel = 95,
      variants,
      successMetrics = ['conversion_rate'],
      conversionGoals = {},
      targeting = {}
    } = body

    if (!organizationId || !name || !variants || variants.length < 2) {
      return NextResponse.json(
        { 
          error: 'Missing required fields: organizationId, name, variants (minimum 2)' 
        },
        { status: 400 }
      )
    }

    // Validate variants
    const totalWeight = variants.reduce((sum: number, variant: any) => sum + (variant.weight || 0), 0)
    if (Math.abs(totalWeight - 100) > 1) {
      return NextResponse.json(
        { error: 'Variant weights must sum to 100' },
        { status: 400 }
      )
    }

    // Calculate traffic allocation
    const trafficAllocation: Record<string, number> = {}
    variants.forEach((variant: any) => {
      trafficAllocation[variant.id] = Math.round((variant.weight / totalWeight) * 100)
    })

    // Create experiment
    const { data: experiment, error } = await supabase
      .from('pricing_experiments')
      .insert([{
        organization_id: organizationId,
        name,
        description,
        experiment_type: experimentType,
        start_date: startDate ? new Date(startDate).toISOString() : null,
        end_date: endDate ? new Date(endDate).toISOString() : null,
        confidence_level: confidenceLevel,
        variants,
        traffic_allocation: trafficAllocation,
        success_metrics: successMetrics,
        conversion_goals: conversionGoals,
        status: 'draft',
        configuration_data: {
          targeting,
          created_by: user.id
        }
      }])
      .select()
      .single()

    if (error) {
      console.error('Error creating experiment:', error)
      return NextResponse.json(
        { error: 'Failed to create experiment' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      experiment
    })

  } catch (error) {
    console.error('Error in experiments POST:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}