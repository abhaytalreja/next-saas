import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { CurrencyManager } from '@nextsaas/database'
import { withAdminAuth } from '@/lib/auth-helpers'

export async function GET(request: NextRequest) {
  return withAdminAuth(async (userId, orgId) => {
    try {
      const { searchParams } = new URL(request.url)
      const includeRules = searchParams.get('includeRules') === 'true'

      // Get supported currencies
      const supportedCurrencies = CurrencyManager.getSupportedCurrencies()

      // Get organization-specific currency preferences
      const supabase = getSupabaseRouteHandlerClient()
      const { data: preferences, error: prefsError } = await supabase
        .from('organization_currency_preferences')
        .select('*')
        .eq('organization_id', orgId)
        .single()

      let geographicRules = undefined
      if (includeRules) {
        const { data: rulesData, error: rulesError } = await supabase
          .from('geographic_pricing_rules')
          .select('*')
          .eq('organization_id', orgId)
          .eq('is_active', true)
          .order('priority', { ascending: true })

        if (!rulesError) {
          geographicRules = rulesData
        }
      }

      return NextResponse.json({
        supportedCurrencies,
        preferences: preferences || {
          defaultCurrency: 'USD',
          enableMultiCurrency: true,
          autoDetectCurrency: true,
          supportedCurrencies: ['USD', 'EUR', 'GBP']
        },
        geographicRules
      })

    } catch (error) {
      console.error('Error fetching currency config:', error)
      return NextResponse.json(
        { error: 'Failed to fetch currency configuration' },
        { status: 500 }
      )
    }
  })
}

export async function PUT(request: NextRequest) {
  return withAdminAuth(async (userId, orgId) => {
    try {
      const body = await request.json()
      const {
        defaultCurrency,
        enableMultiCurrency,
        autoDetectCurrency,
        supportedCurrencies,
        geographicRules
      } = body

      const supabase = getSupabaseRouteHandlerClient()

      // Update organization currency preferences
      const { data: prefsData, error: prefsError } = await supabase
        .from('organization_currency_preferences')
        .upsert({
          organization_id: orgId,
          default_currency: defaultCurrency,
          enable_multi_currency: enableMultiCurrency,
          auto_detect_currency: autoDetectCurrency,
          supported_currencies: supportedCurrencies,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'organization_id'
        })
        .select()

      if (prefsError) {
        throw prefsError
      }

      // Update geographic rules if provided
      if (geographicRules && Array.isArray(geographicRules)) {
        // First, deactivate existing rules
        await supabase
          .from('geographic_pricing_rules')
          .update({ is_active: false })
          .eq('organization_id', orgId)

        // Then insert/update new rules
        for (const rule of geographicRules) {
          const { data: ruleData, error: ruleError } = await supabase
            .from('geographic_pricing_rules')
            .upsert({
              ...rule,
              organization_id: orgId,
              updated_at: new Date().toISOString()
            }, {
              onConflict: 'id'
            })

          if (ruleError) {
            console.error('Error updating geographic rule:', ruleError)
          }
        }
      }

      return NextResponse.json({
        success: true,
        preferences: prefsData?.[0],
        rulesUpdated: geographicRules ? geographicRules.length : 0
      })

    } catch (error) {
      console.error('Error updating currency config:', error)
      return NextResponse.json(
        { error: 'Failed to update currency configuration' },
        { status: 500 }
      )
    }
  })
}