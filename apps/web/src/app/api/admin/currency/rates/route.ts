import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseRouteHandlerClient } from '@nextsaas/supabase'
import { CurrencyService } from '@nextsaas/billing'
import { withAdminAuth } from '@/lib/auth-helpers'

export async function GET(request: NextRequest) {
  return withAdminAuth(async (userId, orgId) => {
    try {
      const { searchParams } = new URL(request.url)
      const baseCurrency = searchParams.get('baseCurrency') || 'USD'
      const targetCurrencies = searchParams.get('targetCurrencies')?.split(',')
      const days = parseInt(searchParams.get('days') || '30')

      const currencyService = new CurrencyService()

      if (targetCurrencies) {
        // Get current rates
        const rates = await currencyService.getExchangeRates(baseCurrency, targetCurrencies)
        
        // Get historical data if requested
        let history: any[] = []
        if (days > 0) {
          for (const targetCurrency of targetCurrencies) {
            const currencyHistory = await currencyService.getCurrencyHistory(
              baseCurrency, 
              targetCurrency, 
              days
            )
            history.push({
              currency: targetCurrency,
              data: currencyHistory
            })
          }
        }

        return NextResponse.json({
          baseCurrency,
          rates,
          history: history.length > 0 ? history : undefined,
          timestamp: new Date().toISOString()
        })
      }

      // Return all supported currencies and their latest rates
      const supabase = getSupabaseRouteHandlerClient()
      const { data: ratesData, error } = await supabase
        .from('currency_exchange_rates')
        .select('*')
        .eq('base_currency', baseCurrency)
        .eq('status', 'active')
        .order('rate_date', { ascending: false })
        .limit(50)

      if (error) {
        throw error
      }

      return NextResponse.json({
        baseCurrency,
        rates: ratesData?.reduce((acc, rate) => {
          if (!acc[rate.target_currency]) {
            acc[rate.target_currency] = rate.exchange_rate
          }
          return acc
        }, {} as Record<string, number>) || {},
        lastUpdated: ratesData?.[0]?.rate_date || null
      })

    } catch (error) {
      console.error('Error fetching currency rates:', error)
      return NextResponse.json(
        { error: 'Failed to fetch currency rates' },
        { status: 500 }
      )
    }
  })
}

export async function POST(request: NextRequest) {
  return withAdminAuth(async (userId, orgId) => {
    try {
      const body = await request.json()
      const { 
        provider, 
        baseCurrencies = ['USD'], 
        targetCurrencies,
        forceRefresh = false 
      } = body

      const currencyService = new CurrencyService()
      
      const result = await currencyService.syncExchangeRates(
        provider,
        baseCurrencies,
        targetCurrencies
      )

      return NextResponse.json({
        success: result.success,
        ratesUpdated: result.ratesUpdated,
        errors: result.errors,
        timestamp: new Date().toISOString()
      })

    } catch (error) {
      console.error('Error syncing currency rates:', error)
      return NextResponse.json(
        { error: 'Failed to sync currency rates' },
        { status: 500 }
      )
    }
  })
}

export async function PUT(request: NextRequest) {
  return withAdminAuth(async (userId, orgId) => {
    try {
      const body = await request.json()
      const { baseCurrency, targetCurrency, exchangeRate, source = 'manual' } = body

      if (!baseCurrency || !targetCurrency || !exchangeRate) {
        return NextResponse.json(
          { error: 'Missing required fields: baseCurrency, targetCurrency, exchangeRate' },
          { status: 400 }
        )
      }

      const supabase = getSupabaseRouteHandlerClient()
      
      const { data, error } = await supabase
        .from('currency_exchange_rates')
        .upsert({
          base_currency: baseCurrency.toUpperCase(),
          target_currency: targetCurrency.toUpperCase(),
          exchange_rate: parseFloat(exchangeRate),
          rate_date: new Date().toISOString().split('T')[0],
          source,
          provider: 'manual',
          status: 'active',
          organization_id: orgId
        }, {
          onConflict: 'base_currency,target_currency,rate_date,organization_id'
        })
        .select()

      if (error) {
        throw error
      }

      return NextResponse.json({
        success: true,
        data: data?.[0],
        timestamp: new Date().toISOString()
      })

    } catch (error) {
      console.error('Error updating currency rate:', error)
      return NextResponse.json(
        { error: 'Failed to update currency rate' },
        { status: 500 }
      )
    }
  })
}