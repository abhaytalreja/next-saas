import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { EnhancedCheckoutService } from '@nextsaas/billing'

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
      productId, 
      organizationId, 
      basePlanId, 
      currency = 'USD', 
      billingCycle = 'monthly' 
    } = body

    if (!productId || !organizationId || !basePlanId) {
      return NextResponse.json(
        { error: 'Missing required fields: productId, organizationId, basePlanId' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()
    
    const dynamicPrice = await checkoutService.createDynamicPrice(
      productId,
      organizationId,
      basePlanId,
      currency,
      billingCycle
    )

    return NextResponse.json({
      success: true,
      price: {
        id: dynamicPrice.id,
        currency: dynamicPrice.currency,
        unit_amount: dynamicPrice.unit_amount,
        recurring: dynamicPrice.recurring,
        metadata: dynamicPrice.metadata
      }
    })

  } catch (error) {
    console.error('Error creating dynamic price:', error)
    return NextResponse.json(
      { error: 'Failed to create dynamic price' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Verify admin authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { provider = 'fixer' } = body

    const checkoutService = new EnhancedCheckoutService()
    
    const result = await checkoutService.syncExchangeRates(provider)

    return NextResponse.json({
      success: result.success,
      ratesUpdated: result.ratesUpdated,
      message: `Successfully updated ${result.ratesUpdated} exchange rates`
    })

  } catch (error) {
    console.error('Error syncing exchange rates:', error)
    return NextResponse.json(
      { error: 'Failed to sync exchange rates' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Verify admin authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { productId, planId, currency, locale } = body

    if (!productId || !planId || !currency || !locale) {
      return NextResponse.json(
        { error: 'Missing required fields: productId, planId, currency, locale' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()
    
    const product = await checkoutService.updateProductLocalization(
      productId,
      planId,
      currency,
      locale
    )

    if (!product) {
      return NextResponse.json(
        { error: 'No localization found for the specified parameters' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      product: {
        id: product.id,
        name: product.name,
        description: product.description,
        metadata: product.metadata
      }
    })

  } catch (error) {
    console.error('Error updating product localization:', error)
    return NextResponse.json(
      { error: 'Failed to update product localization' },
      { status: 500 }
    )
  }
}