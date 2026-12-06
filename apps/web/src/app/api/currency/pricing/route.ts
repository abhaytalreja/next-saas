import { NextRequest, NextResponse } from 'next/server'
import { CurrencyService } from '@nextsaas/billing'
import { headers } from 'next/headers'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      organizationId,
      basePrice,
      baseCurrency = 'USD',
      targetCurrency,
      countryCode,
      customerContext,
      includeAlternatives = false,
      forceRefreshRates = false
    } = body

    if (!organizationId || !basePrice) {
      return NextResponse.json(
        { error: 'Missing required fields: organizationId, basePrice' },
        { status: 400 }
      )
    }

    // Get headers for currency detection if needed
    const headersList = headers()
    const acceptLanguage = headersList.get('accept-language')
    const userAgent = headersList.get('user-agent')
    const xForwardedFor = headersList.get('x-forwarded-for')
    const xRealIp = headersList.get('x-real-ip')
    
    const ipAddress = xForwardedFor?.split(',')[0] || xRealIp || '127.0.0.1'

    const currencyService = new CurrencyService()
    
    const localizationOptions = {
      organizationId,
      basePrice: parseFloat(basePrice),
      baseCurrency,
      targetCurrency,
      countryCode,
      customerContext,
      includeAlternatives,
      forceRefreshRates
    }

    const result = await currencyService.getPricingLocalization(localizationOptions)

    return NextResponse.json({
      primary: result.primary,
      alternatives: result.alternatives,
      detectionInfo: result.detectionInfo,
      rateSourceInfo: result.rateSourceInfo,
      recommendations: result.recommendations,
      timestamp: new Date().toISOString()
    })

  } catch (error) {
    console.error('Error getting pricing localization:', error)
    return NextResponse.json(
      { error: 'Failed to get pricing localization' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const organizationId = searchParams.get('organizationId')
    const basePrice = searchParams.get('basePrice')
    const baseCurrency = searchParams.get('baseCurrency') || 'USD'
    const targetCurrency = searchParams.get('targetCurrency')
    const countryCode = searchParams.get('countryCode')
    const includeAlternatives = searchParams.get('includeAlternatives') === 'true'

    if (!organizationId || !basePrice) {
      return NextResponse.json(
        { error: 'Missing required query parameters: organizationId, basePrice' },
        { status: 400 }
      )
    }

    const currencyService = new CurrencyService()
    
    const localizationOptions = {
      organizationId,
      basePrice: parseFloat(basePrice),
      baseCurrency,
      targetCurrency: targetCurrency || undefined,
      countryCode: countryCode || undefined,
      includeAlternatives
    }

    const result = await currencyService.getPricingLocalization(localizationOptions)

    return NextResponse.json(result)

  } catch (error) {
    console.error('Error getting pricing localization:', error)
    return NextResponse.json(
      { error: 'Failed to get pricing localization' },
      { status: 500 }
    )
  }
}