import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { adminMiddleware } from '@/middleware/admin-middleware'

/**
 * Admin Pricing Experiments API
 * Handles A/B testing experiments for pricing
 */

export async function GET(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const { searchParams } = new URL(request.url)
    const supabase = getSupabaseRouteHandlerClient()
    
    const status = searchParams.get('status')
    const includeStats = searchParams.get('includeStats') === 'true'

    // Get experiments
    let experimentsQuery = supabase
      .from('pricing_experiments')
      .select('*')
      .order('created_at', { ascending: false })

    if (status) {
      experimentsQuery = experimentsQuery.eq('status', status)
    }

    const { data: experiments, error: experimentsError } = await experimentsQuery

    if (experimentsError) {
      console.error('Error fetching experiments:', experimentsError)
      return NextResponse.json(
        { error: 'Failed to fetch experiments' },
        { status: 500 }
      )
    }

    let experimentsWithStats = experiments

    if (includeStats && experiments) {
      // Get statistics for each experiment
      experimentsWithStats = await Promise.all(
        experiments.map(async (experiment) => {
          const stats = await getExperimentStats(supabase, experiment.id)
          return { ...experiment, stats }
        })
      )
    }

    return NextResponse.json({
      experiments: experimentsWithStats || []
    })

  } catch (error) {
    console.error('Admin pricing experiments API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const supabase = getSupabaseRouteHandlerClient()
    const body = await request.json()
    const { action, experimentId, ...experimentData } = body

    const user = await supabase.auth.getUser()
    if (!user.data.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    switch (action) {
      case 'create':
        return await createExperiment(supabase, { ...experimentData, created_by: user.data.user.id })
      case 'start':
        return await startExperiment(supabase, experimentId)
      case 'pause':
        return await pauseExperiment(supabase, experimentId)
      case 'complete':
        return await completeExperiment(supabase, experimentId)
      case 'clone':
        return await cloneExperiment(supabase, experimentId, user.data.user.id)
      default:
        return NextResponse.json(
          { error: 'Invalid action' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Admin pricing experiments POST error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Helper functions
async function getExperimentStats(supabase: any, experimentId: string) {
  try {
    // Get total assignments
    const { count: totalAssignments } = await supabase
      .from('pricing_experiment_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('experiment_id', experimentId)

    // Get conversions
    const { count: totalConversions } = await supabase
      .from('pricing_experiment_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('experiment_id', experimentId)
      .not('converted_at', 'is', null)

    // Get variant breakdown
    const { data: variantStats } = await supabase
      .from('pricing_experiment_assignments')
      .select('variant_id')
      .eq('experiment_id', experimentId)

    const variantBreakdown = variantStats?.reduce((acc: any, assignment: any) => {
      acc[assignment.variant_id] = (acc[assignment.variant_id] || 0) + 1
      return acc
    }, {}) || {}

    // Get conversion value
    const { data: conversionData } = await supabase
      .from('pricing_experiment_assignments')
      .select('conversion_value')
      .eq('experiment_id', experimentId)
      .not('conversion_value', 'is', null)

    const totalRevenue = conversionData?.reduce((sum: number, item: any) => 
      sum + (item.conversion_value || 0), 0) || 0

    // Get analytics events for this experiment
    const { count: analyticsEvents } = await supabase
      .from('pricing_analytics_events')
      .select('*', { count: 'exact', head: true })
      .eq('experiment_id', experimentId)

    return {
      totalAssignments: totalAssignments || 0,
      totalConversions: totalConversions || 0,
      conversionRate: totalAssignments ? (totalConversions || 0) / totalAssignments : 0,
      totalRevenue,
      variantBreakdown,
      analyticsEvents: analyticsEvents || 0
    }

  } catch (error) {
    console.error('Error getting experiment stats:', error)
    return {
      totalAssignments: 0,
      totalConversions: 0,
      conversionRate: 0,
      totalRevenue: 0,
      variantBreakdown: {},
      analyticsEvents: 0
    }
  }
}

async function createExperiment(supabase: any, experimentData: any) {
  // Validate experiment data
  const validation = validateExperimentData(experimentData)
  if (!validation.isValid) {
    return NextResponse.json(
      { error: 'Invalid experiment data', details: validation.errors },
      { status: 400 }
    )
  }

  const { data, error } = await supabase
    .from('pricing_experiments')
    .insert([{
      ...experimentData,
      status: 'draft'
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

  return NextResponse.json({ experiment: data })
}

async function startExperiment(supabase: any, experimentId: string) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .update({ 
      status: 'active',
      start_date: new Date().toISOString()
    })
    .eq('id', experimentId)
    .select()
    .single()

  if (error) {
    console.error('Error starting experiment:', error)
    return NextResponse.json(
      { error: 'Failed to start experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

async function pauseExperiment(supabase: any, experimentId: string) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .update({ status: 'paused' })
    .eq('id', experimentId)
    .select()
    .single()

  if (error) {
    console.error('Error pausing experiment:', error)
    return NextResponse.json(
      { error: 'Failed to pause experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

async function completeExperiment(supabase: any, experimentId: string) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .update({ 
      status: 'completed',
      end_date: new Date().toISOString()
    })
    .eq('id', experimentId)
    .select()
    .single()

  if (error) {
    console.error('Error completing experiment:', error)
    return NextResponse.json(
      { error: 'Failed to complete experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

async function cloneExperiment(supabase: any, experimentId: string, userId: string) {
  // Get original experiment
  const { data: originalExperiment, error: fetchError } = await supabase
    .from('pricing_experiments')
    .select('*')
    .eq('id', experimentId)
    .single()

  if (fetchError || !originalExperiment) {
    return NextResponse.json(
      { error: 'Experiment not found' },
      { status: 404 }
    )
  }

  // Create clone
  const cloneData = {
    ...originalExperiment,
    name: `${originalExperiment.name} (Copy)`,
    status: 'draft',
    start_date: null,
    end_date: null,
    created_by: userId
  }
  delete cloneData.id
  delete cloneData.created_at
  delete cloneData.updated_at

  const { data, error } = await supabase
    .from('pricing_experiments')
    .insert([cloneData])
    .select()
    .single()

  if (error) {
    console.error('Error cloning experiment:', error)
    return NextResponse.json(
      { error: 'Failed to clone experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

function validateExperimentData(data: any) {
  const errors: string[] = []

  if (!data.name || data.name.trim().length === 0) {
    errors.push('Experiment name is required')
  }

  if (!data.variants || !Array.isArray(data.variants) || data.variants.length < 2) {
    errors.push('At least 2 variants are required')
  }

  if (data.traffic_allocation !== undefined) {
    if (data.traffic_allocation < 0 || data.traffic_allocation > 100) {
      errors.push('Traffic allocation must be between 0 and 100')
    }
  }

  if (data.variants && Array.isArray(data.variants)) {
    const totalAllocation = data.variants.reduce((sum: number, variant: any) => 
      sum + (variant.allocation || 0), 0)
    
    if (totalAllocation > 100) {
      errors.push('Total variant allocation cannot exceed 100%')
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  }
}