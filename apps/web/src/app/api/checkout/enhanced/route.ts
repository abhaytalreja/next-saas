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
      priceId,
      customerId,
      customerEmail,
      organizationId,
      planId,
      successUrl,
      cancelUrl,
      currency = 'USD',
      countryCode,
      experimentId,
      variantId,
      trialPeriodDays,
      allowPromotionCodes = true,
      automaticTax = false,
      taxIdCollection = false
    } = body

    if (!priceId || (!customerId && !customerEmail) || !successUrl || !cancelUrl) {
      return NextResponse.json(
        { error: 'Missing required fields: priceId, customerId/customerEmail, successUrl, cancelUrl' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()
    
    const config = {
      success_url: successUrl,
      cancel_url: cancelUrl,
      trial_period_days: trialPeriodDays,
      allow_promotion_codes: allowPromotionCodes,
      automatic_tax: automaticTax,
      tax_id_collection: taxIdCollection,
      currency,
      country_code: countryCode,
      experiment_id: experimentId,
      variant_id: variantId,
      user_id: user.id,
      organization_id: organizationId,
      plan_id: planId,
      metadata: {
        user_id: user.id,
        organization_id: organizationId || '',
        plan_id: planId || ''
      }
    }

    let session
    if (customerId) {
      session = await checkoutService.createEnhancedCheckout(priceId, customerId, config)
    } else {
      session = await checkoutService.createEnhancedEmailCheckout(priceId, customerEmail, config)
    }

    return NextResponse.json({
      success: true,
      sessionId: session.id,
      url: session.url,
      paymentStatus: session.payment_status
    })

  } catch (error) {
    console.error('Error creating enhanced checkout:', error)
    return NextResponse.json(
      { error: 'Failed to create checkout session' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const sessionId = searchParams.get('sessionId')
    const action = searchParams.get('action')

    if (!sessionId) {
      return NextResponse.json(
        { error: 'Missing sessionId parameter' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()

    if (action === 'success') {
      const result = await checkoutService.handleCheckoutSuccess(sessionId)
      return NextResponse.json({
        success: true,
        subscription: result.subscription,
        customer: result.customer,
        conversionValue: result.conversionValue
      })
    } else if (action === 'cancel') {
      const result = await checkoutService.handleCheckoutCancel(sessionId)
      return NextResponse.json({
        success: true,
        message: 'Checkout cancellation tracked'
      })
    } else {
      return NextResponse.json(
        { error: 'Invalid action. Use "success" or "cancel"' },
        { status: 400 }
      )
    }

  } catch (error) {
    console.error('Error handling checkout result:', error)
    return NextResponse.json(
      { error: 'Failed to handle checkout result' },
      { status: 500 }
    )
  }
}