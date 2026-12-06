import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { EnhancedCheckoutService } from '@nextsaas/billing/stripe/enhanced-checkout-service'
import { headers } from 'next/headers'

/**
 * Enhanced Billing Checkout API
 * Handles checkout with A/B testing, multi-currency, and analytics tracking
 */

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseRouteHandlerClient()
    const body = await request.json()
    
    const {
      price_id,
      plan_id,
      customer_id,
      customer_email,
      currency = 'USD',
      country_code,
      success_url,
      cancel_url,
      trial_period_days,
      allow_promotion_codes = true,
      automatic_tax = true,
      tax_id_collection = false,
      experiment_id,
      variant_id,
      metadata = {}
    } = body

    // Get user session
    const { data: { user } } = await supabase.auth.getUser()
    
    // Get organization context if user is logged in
    let organizationId = null
    if (user && body.organization_id) {
      const { data: membership } = await supabase
        .from('organization_members')
        .select('organization_id')
        .eq('organization_id', body.organization_id)
        .eq('user_id', user.id)
        .single()
      
      if (membership) {
        organizationId = body.organization_id
      }
    }

    // Validate required fields
    if (!price_id) {
      return NextResponse.json(
        { error: 'Price ID is required' },
        { status: 400 }
      )
    }

    if (!customer_id && !customer_email) {
      return NextResponse.json(
        { error: 'Either customer_id or customer_email is required' },
        { status: 400 }
      )
    }

    if (!success_url || !cancel_url) {
      return NextResponse.json(
        { error: 'Success URL and cancel URL are required' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()

    // Get client info for analytics
    const clientIP = getClientIP(request)
    const userAgent = request.headers.get('user-agent')

    const checkoutConfig = {
      success_url,
      cancel_url,
      trial_period_days,
      allow_promotion_codes,
      automatic_tax,
      tax_id_collection,
      currency,
      country_code,
      experiment_id,
      variant_id,
      user_id: user?.id,
      organization_id: organizationId,
      plan_id,
      metadata: {
        ...metadata,
        client_ip: clientIP,
        user_agent: userAgent,
        source: 'enhanced_checkout_api'
      }
    }

    let session
    if (customer_id) {
      session = await checkoutService.createEnhancedCheckout(
        price_id,
        customer_id,
        checkoutConfig
      )
    } else {
      session = await checkoutService.createEnhancedEmailCheckout(
        price_id,
        customer_email,
        checkoutConfig
      )
    }

    return NextResponse.json({
      session_id: session.id,
      url: session.url,
      success: true
    })

  } catch (error) {
    console.error('Enhanced checkout API error:', error)
    
    // Return appropriate error based on error type
    if (error instanceof Error) {
      if (error.message.includes('No such price')) {
        return NextResponse.json(
          { error: 'Invalid price ID' },
          { status: 400 }
        )
      }
      
      if (error.message.includes('No such customer')) {
        return NextResponse.json(
          { error: 'Invalid customer ID' },
          { status: 400 }
        )
      }
    }

    return NextResponse.json(
      { error: 'Failed to create checkout session' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const sessionId = searchParams.get('session_id')
    const action = searchParams.get('action')

    if (!sessionId) {
      return NextResponse.json(
        { error: 'Session ID is required' },
        { status: 400 }
      )
    }

    const checkoutService = new EnhancedCheckoutService()

    switch (action) {
      case 'success':
        const successResult = await checkoutService.handleCheckoutSuccess(sessionId)
        return NextResponse.json(successResult)

      case 'cancel':
        const cancelResult = await checkoutService.handleCheckoutCancel(sessionId)
        return NextResponse.json(cancelResult)

      case 'status':
        // Just get session status without side effects
        const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY)
        const session = await stripe.checkout.sessions.retrieve(sessionId)
        
        return NextResponse.json({
          status: session.status,
          payment_status: session.payment_status,
          success: true
        })

      default:
        return NextResponse.json(
          { error: 'Invalid action. Use: success, cancel, or status' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Enhanced checkout GET API error:', error)
    return NextResponse.json(
      { error: 'Failed to process checkout action' },
      { status: 500 }
    )
  }
}

// Utility functions
function getClientIP(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const realIP = request.headers.get('x-real-ip')
  const clientIP = request.headers.get('x-client-ip')
  
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  
  if (realIP) {
    return realIP
  }
  
  if (clientIP) {
    return clientIP
  }
  
  return 'unknown'
}