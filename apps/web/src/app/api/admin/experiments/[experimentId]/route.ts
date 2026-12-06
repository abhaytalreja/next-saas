import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { ExperimentOrchestrator } from '@nextsaas/billing'

export async function GET(
  request: NextRequest,
  { params }: { params: { experimentId: string } }
) {
  try {
    const supabase = getSupabaseServerClient()
    const { experimentId } = params
    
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

    const orchestrator = new ExperimentOrchestrator()
    const metrics = await orchestrator.getExperimentMetrics(experimentId)

    if (!metrics) {
      return NextResponse.json(
        { error: 'Experiment not found' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      metrics
    })

  } catch (error) {
    console.error('Error fetching experiment metrics:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { experimentId: string } }
) {
  try {
    const supabase = getSupabaseServerClient()
    const { experimentId } = params
    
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
    const { action, winnerVariantId, reason } = body

    const orchestrator = new ExperimentOrchestrator()
    let success = false

    switch (action) {
      case 'start':
        success = await orchestrator.startExperiment(experimentId)
        break
      case 'stop':
        success = await orchestrator.stopExperiment(experimentId, winnerVariantId, reason)
        break
      case 'implement':
        if (!winnerVariantId) {
          return NextResponse.json(
            { error: 'winnerVariantId is required for implement action' },
            { status: 400 }
          )
        }
        success = await orchestrator.implementWinningVariant(experimentId, winnerVariantId)
        break
      default:
        return NextResponse.json(
          { error: 'Invalid action. Use start, stop, or implement' },
          { status: 400 }
        )
    }

    if (!success) {
      return NextResponse.json(
        { error: `Failed to ${action} experiment` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: `Experiment ${action} successful`
    })

  } catch (error) {
    console.error('Error updating experiment:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { experimentId: string } }
) {
  try {
    const supabase = getSupabaseServerClient()
    const { experimentId } = params
    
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

    // Soft delete the experiment
    const { error } = await supabase
      .from('pricing_experiments')
      .update({ 
        status: 'deleted',
        deleted_at: new Date().toISOString()
      })
      .eq('id', experimentId)

    if (error) {
      console.error('Error deleting experiment:', error)
      return NextResponse.json(
        { error: 'Failed to delete experiment' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Experiment deleted successfully'
    })

  } catch (error) {
    console.error('Error deleting experiment:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}