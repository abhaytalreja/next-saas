import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { headers } from 'next/headers'

/**
 * Public Pricing API
 * Handles pricing display with A/B testing and multi-currency support
 */

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const supabase = getSupabaseRouteHandlerClient()
    
    const currency = searchParams.get('currency') || 'USD'
    const countryCode = searchParams.get('country')
    const forceVariant = searchParams.get('variant') // For testing purposes
    
    // Get user session if available
    const { data: { user } } = await supabase.auth.getUser()
    const userId = user?.id
    
    // Get organization context if user is logged in
    let organizationId = null
    if (userId) {
      const orgId = searchParams.get('organizationId')
      if (orgId) {
        // Check if user has access to this organization
        const { data: membership } = await supabase
          .from('organization_members')
          .select('organization_id')
          .eq('organization_id', orgId)
          .eq('user_id', userId)
          .single()
        
        if (membership) {
          organizationId = orgId
        }
      }
    }

    // Check for active pricing experiments
    const experimentAssignment = await getExperimentAssignment(
      supabase, 
      userId, 
      organizationId, 
      forceVariant
    )

    // Get pricing data
    const pricingData = await getPricingData(
      supabase, 
      currency, 
      countryCode, 
      experimentAssignment
    )

    // Track analytics event
    await trackAnalyticsEvent(supabase, {
      event_type: 'pricing_view',
      user_id: userId,
      organization_id: organizationId,
      experiment_id: experimentAssignment?.experiment_id,
      variant_id: experimentAssignment?.variant_id,
      currency,
      country_code: countryCode,
      page_url: request.headers.get('referer'),
      user_agent: request.headers.get('user-agent'),
      ip_address: getClientIP(request)
    })

    return NextResponse.json({
      plans: pricingData.plans,
      currency,
      countryCode,
      experiment: experimentAssignment ? {
        id: experimentAssignment.experiment_id,
        variant_id: experimentAssignment.variant_id
      } : null,
      configurations: pricingData.configurations
    })

  } catch (error) {
    console.error('Pricing API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseRouteHandlerClient()
    const body = await request.json()
    const { action, data } = body

    switch (action) {
      case 'track_event':
        return await handleTrackEvent(supabase, data, request)
      case 'convert':
        return await handleConversion(supabase, data)
      case 'get_recommendation':
        return await handleGetRecommendation(supabase, data)
      default:
        return NextResponse.json(
          { error: 'Invalid action' },
          { status: 400 }
        )
    }

  } catch (error) {
    console.error('Pricing API POST error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Helper functions
async function getExperimentAssignment(
  supabase: any, 
  userId: string | null, 
  organizationId: string | null,
  forceVariant?: string | null
) {
  if (!userId && !organizationId) return null

  try {
    // Check for existing assignment
    const { data: existingAssignment } = await supabase
      .from('pricing_experiment_assignments')
      .select(`
        experiment_id,
        variant_id,
        pricing_experiments!inner(status, variants)
      `)
      .eq('user_id', userId)
      .eq('organization_id', organizationId)
      .eq('pricing_experiments.status', 'active')
      .single()

    if (existingAssignment) {
      return existingAssignment
    }

    // Get active experiments
    const { data: activeExperiments } = await supabase
      .from('pricing_experiments')
      .select('*')
      .eq('status', 'active')
      .lte('start_date', new Date().toISOString())
      .or('end_date.is.null,end_date.gte.' + new Date().toISOString())

    if (!activeExperiments || activeExperiments.length === 0) {
      return null
    }

    // Select experiment based on traffic allocation
    const selectedExperiment = selectExperimentForUser(activeExperiments, userId || organizationId || '')

    if (!selectedExperiment) return null

    // Assign variant
    const variantId = forceVariant || selectVariantForUser(selectedExperiment.variants, userId || organizationId || '')

    // Create assignment record
    const { data: newAssignment } = await supabase
      .from('pricing_experiment_assignments')
      .insert([{
        experiment_id: selectedExperiment.id,
        user_id: userId,
        organization_id: organizationId,
        variant_id: variantId
      }])
      .select()
      .single()

    return {
      experiment_id: selectedExperiment.id,
      variant_id: variantId
    }

  } catch (error) {
    console.error('Error getting experiment assignment:', error)
    return null
  }
}

async function getPricingData(
  supabase: any, 
  currency: string, 
  countryCode: string | null, 
  experimentAssignment: any
) {
  // Get base plans
  let plansQuery = supabase
    .from('plans')
    .select(`
      *,
      plan_localizations(
        currency,
        country_code,
        price_monthly,
        price_yearly,
        stripe_price_id_monthly,
        stripe_price_id_yearly
      )
    `)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })

  const { data: plans, error: plansError } = await plansQuery

  if (plansError) {
    console.error('Error fetching plans:', plansError)
    throw new Error('Failed to fetch plans')
  }

  // Apply experiment modifications if any
  let modifiedPlans = plans || []
  if (experimentAssignment && experimentAssignment.variant_id) {
    modifiedPlans = applyExperimentVariant(modifiedPlans, experimentAssignment)
  }

  // Apply currency localization
  const localizedPlans = await applyPricingLocalization(
    supabase,
    modifiedPlans,
    currency,
    countryCode
  )

  // Get public configurations
  const { data: configurations } = await supabase
    .from('pricing_configurations')
    .select('key, value')
    .eq('is_active', true)
    .in('key', ['default_currency', 'currency_auto_detect'])

  return {
    plans: localizedPlans,
    configurations: configurations || []
  }
}

function selectExperimentForUser(experiments: any[], userId: string): any | null {
  // Simple hash-based selection for consistent assignment
  const hash = hashString(userId)
  
  for (const experiment of experiments) {
    const threshold = experiment.traffic_allocation / 100
    const userScore = (hash % 1000) / 1000 // 0-1 range
    
    if (userScore <= threshold) {
      return experiment
    }
  }
  
  return null
}

function selectVariantForUser(variants: any[], userId: string): string {
  const hash = hashString(userId + 'variant')
  const totalAllocation = variants.reduce((sum: number, v: any) => sum + (v.allocation || 0), 0)
  
  if (totalAllocation === 0) {
    return variants[0]?.id || 'control'
  }
  
  const targetScore = (hash % 1000) / 1000 * totalAllocation
  let currentSum = 0
  
  for (const variant of variants) {
    currentSum += variant.allocation || 0
    if (targetScore <= currentSum) {
      return variant.id
    }
  }
  
  return variants[0]?.id || 'control'
}

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash)
}

function applyExperimentVariant(plans: any[], experimentAssignment: any): any[] {
  // This would apply experiment-specific pricing modifications
  // For now, return plans as-is
  return plans
}

async function applyPricingLocalization(
  supabase: any,
  plans: any[],
  currency: string,
  countryCode: string | null
): Promise<any[]> {
  if (currency === 'USD' && !countryCode) {
    return plans // No localization needed
  }

  // Get exchange rate if needed
  let exchangeRate = 1
  if (currency !== 'USD') {
    const { data: rateData } = await supabase
      .from('currency_exchange_rates')
      .select('rate')
      .eq('base_currency', 'USD')
      .eq('target_currency', currency)
      .lte('valid_from', new Date().toISOString())
      .or('valid_until.is.null,valid_until.gte.' + new Date().toISOString())
      .order('valid_from', { ascending: false })
      .limit(1)
      .single()

    if (rateData) {
      exchangeRate = rateData.rate
    }
  }

  return plans.map(plan => {
    // Check for specific localization first
    const localization = plan.plan_localizations?.find((loc: any) => 
      loc.currency === currency && (!countryCode || loc.country_code === countryCode)
    )

    if (localization) {
      return {
        ...plan,
        price_monthly: localization.price_monthly,
        price_yearly: localization.price_yearly,
        currency: localization.currency,
        stripe_price_id_monthly: localization.stripe_price_id_monthly,
        stripe_price_id_yearly: localization.stripe_price_id_yearly
      }
    }

    // Apply exchange rate conversion
    return {
      ...plan,
      price_monthly: plan.price_monthly ? Math.round(plan.price_monthly * exchangeRate) : null,
      price_yearly: plan.price_yearly ? Math.round(plan.price_yearly * exchangeRate) : null,
      currency
    }
  })
}

async function trackAnalyticsEvent(supabase: any, eventData: any) {
  try {
    await supabase
      .from('pricing_analytics_events')
      .insert([{
        ...eventData,
        session_id: generateSessionId(),
        created_at: new Date().toISOString()
      }])
  } catch (error) {
    console.error('Error tracking analytics event:', error)
  }
}

async function handleTrackEvent(supabase: any, data: any, request: NextRequest) {
  const eventData = {
    ...data,
    user_agent: request.headers.get('user-agent'),
    ip_address: getClientIP(request),
    session_id: generateSessionId()
  }

  await trackAnalyticsEvent(supabase, eventData)
  
  return NextResponse.json({ success: true })
}

async function handleConversion(supabase: any, data: any) {
  const { userId, organizationId, experimentId, value } = data

  if (experimentId) {
    await supabase
      .from('pricing_experiment_assignments')
      .update({
        converted_at: new Date().toISOString(),
        conversion_value: value
      })
      .eq('experiment_id', experimentId)
      .eq('user_id', userId)
      .eq('organization_id', organizationId)
  }

  return NextResponse.json({ success: true })
}

async function handleGetRecommendation(supabase: any, data: any) {
  // Implement recommendation logic based on usage data
  return NextResponse.json({ recommendation: null })
}

function getClientIP(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const realIP = request.headers.get('x-real-ip')
  
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  
  if (realIP) {
    return realIP
  }
  
  return 'unknown'
}

function generateSessionId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36)
}