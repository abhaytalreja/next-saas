import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { EnhancedCheckoutService } from '@nextsaas/billing'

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
      customerId,
      planId,
      organizationId,
      currency = 'USD',
      billingCycle = 'monthly',
      quantity = 1,
      experimentId,
      variantId,
      trialDays
    } = body

    if (!customerId || !planId || !organizationId) {
      return NextResponse.json(
        { error: 'Missing required fields: customerId, planId, organizationId' },
        { status: 400 }
      )
    }

    // Verify user has access to the organization
    const { data: orgAccess } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', user.id)
      .single()

    if (!orgAccess) {
      return NextResponse.json({ error: 'Access denied to organization' }, { status: 403 })
    }

    const checkoutService = new EnhancedCheckoutService()
    
    const subscription = await checkoutService.createDynamicSubscription(
      customerId,
      planId,
      organizationId,
      {
        currency,
        billingCycle,
        quantity,
        experimentId,
        variantId,
        trialDays
      }
    )

    return NextResponse.json({
      success: true,
      subscription: {
        id: subscription.id,
        status: subscription.status,
        current_period_start: subscription.current_period_start,
        current_period_end: subscription.current_period_end,
        trial_end: subscription.trial_end,
        items: subscription.items.data.map(item => ({
          id: item.id,
          price: {
            id: item.price.id,
            currency: item.price.currency,
            unit_amount: item.price.unit_amount,
            recurring: item.price.recurring
          },
          quantity: item.quantity
        })),
        metadata: subscription.metadata
      }
    })

  } catch (error) {
    console.error('Error creating dynamic subscription:', error)
    return NextResponse.json(
      { error: 'Failed to create dynamic subscription' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    const searchParams = request.nextUrl.searchParams
    const organizationId = searchParams.get('organizationId')
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId parameter' },
        { status: 400 }
      )
    }

    // Verify user has access to the organization
    const { data: orgAccess } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', organizationId)
      .eq('user_id', user.id)
      .single()

    if (!orgAccess) {
      return NextResponse.json({ error: 'Access denied to organization' }, { status: 403 })
    }

    // Get active pricing configuration for the organization
    const { data: pricingConfig } = await supabase
      .rpc('get_active_pricing_config', { org_id: organizationId })
      .single()

    // Get available plans for the organization
    const { data: plans } = await supabase
      .from('plans')
      .select('*')
      .eq('is_active', true)
      .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
      .order('sort_order', { ascending: true })

    // Get current organization subscription info
    const { data: currentSub } = await supabase
      .from('organization_subscriptions')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('status', 'active')
      .single()

    return NextResponse.json({
      success: true,
      pricing_configuration: pricingConfig,
      available_plans: plans || [],
      current_subscription: currentSub,
      organization_id: organizationId
    })

  } catch (error) {
    console.error('Error fetching dynamic subscription info:', error)
    return NextResponse.json(
      { error: 'Failed to fetch subscription information' },
      { status: 500 }
    )
  }
}