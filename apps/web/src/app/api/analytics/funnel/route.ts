import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { AnalyticsService } from '@nextsaas/billing'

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
      organizationId,
      funnelConfig,
      startDate,
      endDate,
      experimentId
    } = body

    if (!organizationId || !funnelConfig) {
      return NextResponse.json(
        { error: 'Missing required fields: organizationId, funnelConfig' },
        { status: 400 }
      )
    }

    // Validate funnel config
    if (!funnelConfig.name || !funnelConfig.steps || !Array.isArray(funnelConfig.steps)) {
      return NextResponse.json(
        { error: 'Invalid funnelConfig: must have name and steps array' },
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

    const analyticsService = new AnalyticsService()
    
    const funnelData = await analyticsService.getConversionFunnel(
      organizationId,
      funnelConfig,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined,
      experimentId
    )

    return NextResponse.json({
      success: true,
      funnel: funnelData,
      config: funnelConfig
    })

  } catch (error) {
    console.error('Error generating funnel analysis:', error)
    return NextResponse.json(
      { error: 'Failed to generate funnel analysis' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const organizationId = searchParams.get('organizationId')

    if (!organizationId) {
      return NextResponse.json(
        { error: 'Missing organizationId parameter' },
        { status: 400 }
      )
    }

    // Return predefined funnel templates
    const funnelTemplates = [
      {
        id: 'pricing_funnel',
        name: 'Pricing Conversion Funnel',
        description: 'Track users from initial view to pricing conversion',
        steps: [
          { step: 'view', name: 'Landing Page View', eventType: 'view', description: 'User visits any page' },
          { step: 'pricing_view', name: 'Pricing Page View', eventType: 'pricing_view', description: 'User views pricing page' },
          { step: 'plan_select', name: 'Plan Selection', eventType: 'plan_select', description: 'User selects a plan' },
          { step: 'checkout_start', name: 'Checkout Start', eventType: 'checkout_start', description: 'User starts checkout process' },
          { step: 'conversion', name: 'Conversion', eventType: 'conversion', description: 'User completes purchase' }
        ]
      },
      {
        id: 'signup_funnel',
        name: 'User Signup Funnel',
        description: 'Track user registration and onboarding process',
        steps: [
          { step: 'landing', name: 'Landing Page', eventType: 'view', description: 'User visits landing page' },
          { step: 'signup_start', name: 'Signup Start', eventType: 'signup_start', description: 'User clicks signup' },
          { step: 'signup_form', name: 'Signup Form', eventType: 'signup_form_view', description: 'User views signup form' },
          { step: 'signup_complete', name: 'Signup Complete', eventType: 'signup_complete', description: 'User completes registration' },
          { step: 'onboarding_complete', name: 'Onboarding Complete', eventType: 'onboarding_complete', description: 'User completes onboarding' }
        ]
      },
      {
        id: 'trial_funnel',
        name: 'Trial Conversion Funnel',
        description: 'Track trial users to paid conversion',
        steps: [
          { step: 'trial_start', name: 'Trial Start', eventType: 'trial_start', description: 'User starts trial' },
          { step: 'feature_usage', name: 'Feature Usage', eventType: 'feature_usage', description: 'User uses key features' },
          { step: 'upgrade_prompt', name: 'Upgrade Prompt', eventType: 'upgrade_prompt_view', description: 'User sees upgrade prompt' },
          { step: 'upgrade_click', name: 'Upgrade Click', eventType: 'upgrade_click', description: 'User clicks upgrade' },
          { step: 'paid_conversion', name: 'Paid Conversion', eventType: 'paid_conversion', description: 'User converts to paid plan' }
        ]
      },
      {
        id: 'experiment_funnel',
        name: 'A/B Test Funnel',
        description: 'Track experiment participants through conversion',
        steps: [
          { step: 'assignment', name: 'Experiment Assignment', eventType: 'assignment', description: 'User assigned to experiment' },
          { step: 'exposure', name: 'Feature Exposure', eventType: 'exposure', description: 'User exposed to test feature' },
          { step: 'interaction', name: 'Feature Interaction', eventType: 'interaction', description: 'User interacts with feature' },
          { step: 'micro_conversion', name: 'Micro Conversion', eventType: 'micro_conversion', description: 'User completes micro goal' },
          { step: 'primary_conversion', name: 'Primary Conversion', eventType: 'conversion', description: 'User completes primary goal' }
        ]
      }
    ]

    return NextResponse.json({
      success: true,
      templates: funnelTemplates
    })

  } catch (error) {
    console.error('Error fetching funnel templates:', error)
    return NextResponse.json(
      { error: 'Failed to fetch funnel templates' },
      { status: 500 }
    )
  }
}