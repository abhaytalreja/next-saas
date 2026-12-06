import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { adminMiddleware } from '@/middleware/admin-middleware'

/**
 * Admin Pricing Management API
 * Handles CRUD operations for pricing plans and configurations
 */

export async function GET(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const { searchParams } = new URL(request.url)
    const supabase = getSupabaseRouteHandlerClient()
    
    const includeInactive = searchParams.get('includeInactive') === 'true'
    const currency = searchParams.get('currency') || 'USD'
    const organizationMode = searchParams.get('organizationMode')

    // Get plans with optional localization
    let plansQuery = supabase
      .from('plans')
      .select(`
        *,
        plan_localizations!inner(
          currency,
          country_code,
          price_monthly,
          price_yearly,
          stripe_price_id_monthly,
          stripe_price_id_yearly
        )
      `)
      .order('sort_order', { ascending: true })

    if (!includeInactive) {
      plansQuery = plansQuery.eq('is_active', true)
    }

    if (currency !== 'USD') {
      plansQuery = plansQuery.eq('plan_localizations.currency', currency)
    }

    const { data: plans, error: plansError } = await plansQuery

    if (plansError) {
      console.error('Error fetching plans:', plansError)
      return NextResponse.json(
        { error: 'Failed to fetch plans' },
        { status: 500 }
      )
    }

    // Get pricing configurations
    const { data: configurations, error: configError } = await supabase
      .from('pricing_configurations')
      .select('*')
      .eq('is_active', true)

    if (configError) {
      console.error('Error fetching configurations:', configError)
      return NextResponse.json(
        { error: 'Failed to fetch configurations' },
        { status: 500 }
      )
    }

    // Get active experiments
    const { data: experiments, error: experimentsError } = await supabase
      .from('pricing_experiments')
      .select('*')
      .eq('status', 'active')

    if (experimentsError) {
      console.error('Error fetching experiments:', experimentsError)
      return NextResponse.json(
        { error: 'Failed to fetch experiments' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      plans: plans || [],
      configurations: configurations || [],
      experiments: experiments || [],
      currency,
      organizationMode
    })

  } catch (error) {
    console.error('Admin pricing API error:', error)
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
    const { type, data } = body

    switch (type) {
      case 'plan':
        return await createPlan(supabase, data)
      case 'configuration':
        return await updateConfiguration(supabase, data)
      case 'experiment':
        return await createExperiment(supabase, data)
      default:
        return NextResponse.json(
          { error: 'Invalid operation type' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Admin pricing POST error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const supabase = getSupabaseRouteHandlerClient()
    const body = await request.json()
    const { type, id, data } = body

    switch (type) {
      case 'plan':
        return await updatePlan(supabase, id, data)
      case 'configuration':
        return await updateConfiguration(supabase, data)
      case 'experiment':
        return await updateExperiment(supabase, id, data)
      default:
        return NextResponse.json(
          { error: 'Invalid operation type' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Admin pricing PUT error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const middlewareResult = await adminMiddleware(request)
    if (middlewareResult instanceof NextResponse) return middlewareResult

    const { searchParams } = new URL(request.url)
    const supabase = getSupabaseRouteHandlerClient()
    
    const type = searchParams.get('type')
    const id = searchParams.get('id')

    if (!type || !id) {
      return NextResponse.json(
        { error: 'Type and ID are required' },
        { status: 400 }
      )
    }

    switch (type) {
      case 'plan':
        return await deletePlan(supabase, id)
      case 'experiment':
        return await deleteExperiment(supabase, id)
      default:
        return NextResponse.json(
          { error: 'Invalid operation type' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Admin pricing DELETE error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Helper functions
async function createPlan(supabase: any, planData: any) {
  const { data, error } = await supabase
    .from('plans')
    .insert([planData])
    .select()
    .single()

  if (error) {
    console.error('Error creating plan:', error)
    return NextResponse.json(
      { error: 'Failed to create plan' },
      { status: 500 }
    )
  }

  return NextResponse.json({ plan: data })
}

async function updatePlan(supabase: any, planId: string, planData: any) {
  const { data, error } = await supabase
    .from('plans')
    .update(planData)
    .eq('id', planId)
    .select()
    .single()

  if (error) {
    console.error('Error updating plan:', error)
    return NextResponse.json(
      { error: 'Failed to update plan' },
      { status: 500 }
    )
  }

  return NextResponse.json({ plan: data })
}

async function deletePlan(supabase: any, planId: string) {
  // Soft delete by marking as inactive
  const { data, error } = await supabase
    .from('plans')
    .update({ is_active: false })
    .eq('id', planId)
    .select()
    .single()

  if (error) {
    console.error('Error deleting plan:', error)
    return NextResponse.json(
      { error: 'Failed to delete plan' },
      { status: 500 }
    )
  }

  return NextResponse.json({ plan: data })
}

async function createExperiment(supabase: any, experimentData: any) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .insert([{ ...experimentData, created_by: (await supabase.auth.getUser()).data.user?.id }])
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

async function updateExperiment(supabase: any, experimentId: string, experimentData: any) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .update(experimentData)
    .eq('id', experimentId)
    .select()
    .single()

  if (error) {
    console.error('Error updating experiment:', error)
    return NextResponse.json(
      { error: 'Failed to update experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

async function deleteExperiment(supabase: any, experimentId: string) {
  const { data, error } = await supabase
    .from('pricing_experiments')
    .delete()
    .eq('id', experimentId)
    .select()
    .single()

  if (error) {
    console.error('Error deleting experiment:', error)
    return NextResponse.json(
      { error: 'Failed to delete experiment' },
      { status: 500 }
    )
  }

  return NextResponse.json({ experiment: data })
}

async function updateConfiguration(supabase: any, configData: any) {
  const { key, value, description } = configData

  const { data, error } = await supabase
    .from('pricing_configurations')
    .upsert({ key, value, description })
    .select()
    .single()

  if (error) {
    console.error('Error updating configuration:', error)
    return NextResponse.json(
      { error: 'Failed to update configuration' },
      { status: 500 }
    )
  }

  return NextResponse.json({ configuration: data })
}